import { describe, expect, it } from 'vitest';
import { captionRequiredFor, isCaptionValid } from '../lib/captionRule';
import { mergePhotoRuns } from '../hooks/useProjectWorkspaceStream';
import type { StreamItem } from '../types';

describe('isCaptionValid', () => {
  it('passes two words with 8+ chars', () => {
    expect(isCaptionValid('نقشه طبقه اول')).toBe(true);
    expect(isCaptionValid('  site photo  ')).toBe(true);
  });
  it('fails short, one word, emoji-only, ZWNJ padding', () => {
    expect(isCaptionValid('')).toBe(false);
    expect(isCaptionValid('نقشه')).toBe(false);
    expect(isCaptionValid('یک دو')).toBe(false);
    expect(isCaptionValid('خیلی‌خوبه‌ولی')).toBe(false);
    expect(isCaptionValid('😀 😀 😀 😀 😀')).toBe(false);
    expect(isCaptionValid('سلام 😀')).toBe(false);
  });
});

describe('captionRequiredFor', () => {
  it('project and group only', () => {
    expect(captionRequiredFor('project')).toBe(true);
    expect(captionRequiredFor('group')).toBe(true);
    expect(captionRequiredFor('dm')).toBe(false);
    expect(captionRequiredFor(undefined)).toBe(false);
  });
});

const photo = (id: string, at: string, author = 'u1', text = ''): StreamItem =>
  ({ id, kind: 'photo', createdAt: at, authorId: author, authorName: 'a', isCurrentUser: false, text,
    rawChatMessage: { id } as never, rawPhotos: [{ id: `p${id}` } as never], pendingPhotoIds: [] }) as StreamItem;

describe('mergePhotoRuns', () => {
  it('folds same sender within 2 min, keeps first id', () => {
    const out = mergePhotoRuns([
      photo('a', '2026-11-29T10:00:00Z', 'u1', 'cap'),
      photo('b', '2026-11-29T10:01:00Z'),
      photo('c', '2026-11-29T10:01:50Z'),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]!.rawPhotos).toHaveLength(3);
    expect(out[0]!.mergedIds).toEqual(['b', 'c']);
  });
  it('keeps apart other sender, gap > 2 min, captioned follow-up', () => {
    const out = mergePhotoRuns([
      photo('a', '2026-11-29T10:00:00Z'),
      photo('b', '2026-11-29T10:00:30Z', 'u2'),
      photo('c', '2026-11-29T10:05:00Z', 'u2'),
      photo('d', '2026-11-29T10:05:20Z', 'u2', 'new caption'),
    ]);
    expect(out.map((i) => i.id)).toEqual(['a', 'b', 'c', 'd']);
  });
});
