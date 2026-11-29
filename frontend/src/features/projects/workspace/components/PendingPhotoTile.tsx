import { useEffect, useRef, useState } from 'react';
import { apiGet } from '@/shared/lib/api';
import { formatNumber } from '@/shared/lib/formatters';
import { useAuthStore } from '@/stores/useAuthStore';
import { MzIcon } from './MzIcon';

type PhotoUrlKind = 'thumb' | 'file';

interface PhotoUrlResponse {
  url?: string | null;
}

const MAX_CONCURRENT_URL_REQUESTS = 6;
const urlCache = new Map<string, Promise<string | null>>();
let activeRequests = 0;
const waitingRequests: Array<() => void> = [];

function acquireSlot(): Promise<void> {
  if (activeRequests < MAX_CONCURRENT_URL_REQUESTS) {
    activeRequests += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waitingRequests.push(() => {
      activeRequests += 1;
      resolve();
    });
  });
}

function releaseSlot(): void {
  activeRequests -= 1;
  const next = waitingRequests.shift();
  if (next) next();
}

/**
 * Presigned URL of one photo by id (`thumb` for the bubble, `file` for the full image).
 * In-memory cache by id; at most 6 requests in flight. Failed lookups are not cached.
 */
export function getPhotoUrl(photoId: string, kind: PhotoUrlKind): Promise<string | null> {
  const key = `${kind}:${photoId}`;
  const cached = urlCache.get(key);
  if (cached) return cached;

  const pending = (async (): Promise<string | null> => {
    await acquireSlot();
    try {
      const res = await apiGet<PhotoUrlResponse>(
        `/v1/documents/photos/${encodeURIComponent(photoId)}/${kind}-url/`,
      );
      return res?.url || null;
    } catch {
      return null;
    } finally {
      releaseSlot();
    }
  })().then((url) => {
    if (!url) urlCache.delete(key);
    return url;
  });

  urlCache.set(key, pending);
  return pending;
}

const SAFE_RASTER = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

export interface RoomFile {
  url: string;
  mime: string;
  name: string;
}

/**
 * Chat file of a DM/group room: not a project photo, so it is read through the room-authorised
 * route (readable only by members of a room whose message links it). Returns a blob URL.
 */
export async function fetchRoomFile(docId: string): Promise<RoomFile | null> {
  try {
    const token = useAuthStore.getState().accessToken;
    const res = await fetch(`/api/v1/team-chat/files/${encodeURIComponent(docId)}/`, {
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'X-DDC-Client': 'OE/1.0' },
    });
    if (!res.ok) return null;
    const cd = res.headers.get('content-disposition') ?? '';
    const star = /filename\*=UTF-8''([^;]+)/i.exec(cd);
    const plain = /filename="?([^";]+)"?/i.exec(cd);
    let name = 'فایل';
    try {
      name = star?.[1] ? decodeURIComponent(star[1]) : (plain?.[1] ?? name);
    } catch { /* keep default */ }
    const raw = await res.blob();
    // Pin the blob type: only fixed raster types are previewable; SVG/HTML/anything else is download-only.
    const declared = (raw.type || res.headers.get('content-type') || '').split(';')[0]?.trim().toLowerCase() ?? '';
    const mime = SAFE_RASTER.includes(declared) ? declared : 'application/octet-stream';
    return { url: URL.createObjectURL(new Blob([raw], { type: mime })), mime, name };
  } catch {
    return null;
  }
}

export interface PendingPhotoTileProps {
  photoId: string;
  /** Square tile that fills a grid cell instead of the fixed 260x195 box. */
  grid?: boolean;
  /** «+N» cover when this is the last visible tile of a longer set. */
  extra?: number;
  /** Open the full-size url (blob or presigned) in the lightbox instead of a new tab. */
  onOpen?: (url: string) => void;
}

/**
 * Chat photo attachment that is not in the loaded photo list. Loads its thumbnail
 * by id when it scrolls into view. Shows a skeleton while loading and
 * «تصویر در دسترس نیست» on failure, never a blank bubble.
 */
export function PendingPhotoTile({ photoId, grid, extra, onOpen }: PendingPhotoTileProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [roomFile, setRoomFile] = useState<RoomFile | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void getPhotoUrl(photoId, 'thumb').then((url) => {
      if (cancelled) return;
      if (url) {
        setSrc(url);
        return;
      }
      void fetchRoomFile(photoId).then((f) => {
        if (cancelled) return;
        if (f) setRoomFile(f);
        else setFailed(true);
      });
    });
    return () => {
      cancelled = true;
    };
  }, [visible, photoId]);

  const openFull = () => {
    void getPhotoUrl(photoId, 'file').then((url) => {
      if (!url) return;
      if (onOpen) onOpen(url);
      else window.open(url, '_blank', 'noopener,noreferrer');
    });
  };

  return (
    <div
      ref={ref}
      className={`im-entity-photo relative flex items-center justify-center bg-[#f2f4f7] ${
        grid ? '!aspect-square !h-auto !w-full' : ''
      }`}
      data-testid={`pending-photo-${photoId}`}
      onClick={src ? openFull : undefined}
    >
      {roomFile ? (
        roomFile.mime.startsWith('image/') ? (
          <img
            src={roomFile.url}
            alt={roomFile.name}
            onClick={() =>
              onOpen ? onOpen(roomFile.url) : window.open(roomFile.url, '_blank', 'noopener,noreferrer')
            }
          />
        ) : (
          <a
            href={roomFile.url}
            download={roomFile.name}
            className="flex h-full w-full items-center justify-center gap-2 px-2 text-[12px] text-[#3078ab]"
          >
            <MzIcon name="description" size={22} />
            <span className="truncate">{roomFile.name}</span>
          </a>
        )
      ) : failed ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-[11px] text-[#909090]">
          <MzIcon name="image" size={22} />
          <span>تصویر در دسترس نیست</span>
        </div>
      ) : src ? (
        <img
          src={src}
          alt="تصویر پروژه"
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="flex h-full w-full animate-pulse items-center justify-center text-[#909090]">
          <MzIcon name="image" size={24} />
        </div>
      )}
      {extra ? (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/50 text-base font-bold text-white">
          +{formatNumber(extra)}
        </span>
      ) : null}
    </div>
  );
}
