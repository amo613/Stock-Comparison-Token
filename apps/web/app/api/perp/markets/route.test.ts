import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  listPerpMarkets: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
}));
vi.mock('@ssc/shared/db/client', () => ({ getDb: () => ({}) }));
vi.mock('@ssc/shared/redis', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ssc/shared/redis')>()),
  createRedis: () => ({}),
}));
vi.mock('../../../../features/perp/markets.ts', () => ({
  listPerpMarkets: mocks.listPerpMarkets,
}));

import { GET } from './route.ts';

const get = () => GET(new Request('http://test/api/perp/markets'));

beforeEach(() => {
  vi.resetAllMocks();
});

describe('GET /api/perp/markets', () => {
  it('liefert die Märkte unter `markets`', async () => {
    mocks.listPerpMarkets.mockResolvedValue([{ id: 1, symbol: 'TSLA', index: null }]);
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ markets: [{ id: 1, symbol: 'TSLA', index: null }] });
  });

  it('500 als JSON, wenn die Abfrage wirft (kein Next-HTML)', async () => {
    mocks.listPerpMarkets.mockRejectedValue(new Error('Neon wach küssen fehlgeschlagen'));
    const res = await get();
    expect(res.status).toBe(500);
    expect((await res.json()).error).toContain('Neon');
  });
});
