import { beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '@ssc/shared/env';

const mocks = vi.hoisted(() => ({
  listCandidates: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
}));
vi.mock('@ssc/shared/db/client', () => ({ getDb: () => ({}) }));
vi.mock('@ssc/shared/db/queries/admin', () => ({ listCandidates: mocks.listCandidates }));

import { GET } from './route.ts';

const get = (qs = '', token?: string) =>
  GET(
    new Request(`http://test/api/admin/candidates${qs}`, {
      headers: token != null ? { 'x-admin-token': token } : {},
    }),
  );

beforeEach(() => {
  vi.resetAllMocks();
});

describe('GET /api/admin/candidates', () => {
  it('401 ohne Token, 403 bei falschem Token — ohne DB-Zugriff', async () => {
    expect((await get()).status).toBe(401);
    expect((await get('', 'falsch')).status).toBe(403);
    expect(mocks.listCandidates).not.toHaveBeenCalled();
  });

  it('503 fail-closed ohne konfiguriertes ADMIN_TOKEN', async () => {
    const saved = env.ADMIN_TOKEN;
    env.ADMIN_TOKEN = undefined;
    try {
      expect((await get('', 'test-admin-token')).status).toBe(503);
    } finally {
      env.ADMIN_TOKEN = saved;
    }
  });

  it('listet Kandidaten, Default-Status pending_review', async () => {
    mocks.listCandidates.mockResolvedValue([{ mint: 'M1', status: 'pending_review' }]);
    const res = await get('', 'test-admin-token');
    expect(res.status).toBe(200);
    expect(mocks.listCandidates).toHaveBeenCalledWith(expect.anything(), 'pending_review');
    expect((await res.json()).candidates).toHaveLength(1);
  });

  it('reicht ?status= durch', async () => {
    mocks.listCandidates.mockResolvedValue([]);
    await get('?status=mapped', 'test-admin-token');
    expect(mocks.listCandidates).toHaveBeenCalledWith(expect.anything(), 'mapped');
  });
});
