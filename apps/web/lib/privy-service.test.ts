import { describe, expect, it, vi } from 'vitest';
import { createPrivyService, type PrivyRootApi } from './privy-service.ts';

const rootApi = (result: 'signed-in' | 'cancelled', authenticated = true): PrivyRootApi => ({
  signIn: vi.fn(async () => result),
  completeSignIn: vi.fn(async () => result),
  refreshSession: vi.fn(async () => authenticated),
  signTransaction: vi.fn(async ({ transaction }) => `signed:${transaction}`),
  identityToken: vi.fn(async () => (authenticated ? 'token' : null)),
});

describe('createPrivyService', () => {
  it('lädt den Root genau einmal, auch bei parallelen Aufrufen, und reicht Ergebnisse durch', async () => {
    const api = rootApi('signed-in');
    const load = vi.fn(async () => api);
    const svc = createPrivyService(load);
    const [a, b, c, d, e, f] = await Promise.all([
      svc.signIn(),
      svc.signIn(),
      svc.refreshSession(),
      svc.completeSignIn(),
      svc.signTransaction({ address: 'A', transaction: 'tx' }),
      svc.identityToken(),
    ]);
    expect([a, b, c, d, e, f]).toEqual(['signed-in', 'signed-in', true, 'signed-in', 'signed:tx', 'token']);
    expect(load).toHaveBeenCalledTimes(1);
    expect(api.signIn).toHaveBeenCalledTimes(2);
    expect(api.completeSignIn).toHaveBeenCalledTimes(1);
  });

  it('Abbruch kommt als "cancelled" zurück — auch beim OAuth-Abschluss', async () => {
    const svc = createPrivyService(async () => rootApi('cancelled'));
    expect(await svc.signIn()).toBe('cancelled');
    expect(await svc.completeSignIn()).toBe('cancelled');
  });

  it('nach einem fehlgeschlagenen Laden wird beim nächsten Aufruf erneut geladen', async () => {
    const api = rootApi('signed-in');
    const load = vi
      .fn<() => Promise<PrivyRootApi>>()
      .mockRejectedValueOnce(new Error('chunk offline'))
      .mockResolvedValue(api);
    const svc = createPrivyService(load);
    await expect(svc.signIn()).rejects.toThrow('chunk offline');
    expect(await svc.signIn()).toBe('signed-in');
    expect(load).toHaveBeenCalledTimes(2);
  });
});
