import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('@/shared/lib/api', () => ({
  apiGet: vi.fn().mockResolvedValue({ modules: { customers: false, monitoring: true } }),
}));
import { useModuleAllowed } from './useModuleAllowed';

describe('useModuleAllowed', () => {
  it('denies a module the server marks false, allows true and unknown ones', async () => {
    const c = renderHook(() => useModuleAllowed('customers'));
    const m = renderHook(() => useModuleAllowed('monitoring'));
    const n = renderHook(() => useModuleAllowed('notes'));
    await waitFor(() => expect(c.result.current.ready).toBe(true));
    expect(c.result.current.allowed).toBe(false);
    expect(m.result.current.allowed).toBe(true);
    expect(n.result.current.allowed).toBe(true);
  });
});
