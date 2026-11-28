import { useEffect, useState } from 'react';
import { useAuthStore } from '@/stores/useAuthStore';

/**
 * Customer file and monitoring access, decided by the Mizito gateway (same rule as its shell menu:
 * permissions crm_access / monitoring_access, default admin/manager/owner). Answer is cached per token.
 * Fail closed: until the gateway answers (or when it fails) a non-admin sees neither.
 */
export interface GwAccess {
  ready: boolean;
  crm: boolean;
  monitoring: boolean;
}

const cache = new Map<string, Promise<{ crm: boolean; monitoring: boolean }>>();

function load(token: string) {
  let p = cache.get(token);
  if (!p) {
    p = fetch('/_rs/api/workspace/getAccess', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: '{}',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((a) => ({ crm: !!a?.crm, monitoring: !!a?.monitoring }))
      .catch(() => ({ crm: false, monitoring: false }));
    cache.set(token, p);
  }
  return p;
}

export function useGwAccess(): GwAccess {
  const token = useAuthStore((s) => s.accessToken);
  const role = (useAuthStore((s) => s.userRole) ?? '').trim().toLowerCase();
  const [state, setState] = useState<{ token: string; crm: boolean; monitoring: boolean } | null>(null);
  useEffect(() => {
    if (!token) return;
    let live = true;
    load(token).then((a) => live && setState({ token, ...a }));
    return () => {
      live = false;
    };
  }, [token]);
  if (state && state.token === token) return { ready: true, crm: state.crm, monitoring: state.monitoring };
  // Admin never loses the pages while the gateway is slow; everyone else waits for the answer.
  if (role === 'admin') return { ready: true, crm: true, monitoring: true };
  return { ready: false, crm: false, monitoring: false };
}
