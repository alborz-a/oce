import { useEffect, useState } from 'react';
import { apiGet } from '@/shared/lib/api';
import { useAuthStore } from '@/stores/useAuthStore';

type Prefs = Record<string, boolean>;
let cache: { user: string; at: number; p: Promise<Prefs> } | null = null;

function load(user: string): Promise<Prefs> {
  if (cache && cache.user === user && Date.now() - cache.at < 60_000) return cache.p;
  const p = apiGet<{ modules?: Prefs }>('/v1/users/me/module-preferences/')
    .then((r) => r.modules ?? {})
    .catch(() => ({}) as Prefs); // a failed request never locks a user out
  cache = { user, at: Date.now(), p };
  return p;
}

/**
 * Per-user module visibility set by an admin (Module Access dialog -> `module_preferences`).
 * `allowed` stays true until the server says `false` for the module; `ready` is false while loading
 * (route guards wait for it). No react-query provider needed, so bare nav renders in tests keep working.
 */
export function useModuleAllowed(moduleId: string): { allowed: boolean; ready: boolean } {
  const user = useAuthStore((s) => s.userId) ?? '';
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  useEffect(() => {
    let live = true;
    void load(user).then((p) => live && setPrefs(p));
    return () => {
      live = false;
    };
  }, [user]);
  return { allowed: prefs?.[moduleId] !== false, ready: prefs !== null };
}
