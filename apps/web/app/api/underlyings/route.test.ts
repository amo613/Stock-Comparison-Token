import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  listUnderlyings: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  tokensForUnderlyings: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
}));
vi.mock('@ssc/shared/db/client', () => ({ getDb: () => ({}) }));
vi.mock('@ssc/shared/db/queries/underlyings', () => ({
  listUnderlyings: mocks.listUnderlyings,
  tokensForUnderlyings: mocks.tokensForUnderlyings,
}));

import { GET } from './route.ts';

const get = (qs = '') => GET(new Request(`http://test/api/underlyings${qs}`));

beforeEach(() => {
  vi.resetAllMocks();
});

describe('GET /api/underlyings', () => {
  it('400 bei ungültiger Kategorie, ohne DB-Zugriff', async () => {
    const res = await get('?category=stocks');
    expect(res.status).toBe(400);
    expect(mocks.listUnderlyings).not.toHaveBeenCalled();
  });

  it('400 bei limit=0', async () => {
    expect((await get('?limit=0')).status).toBe(400);
  });

  it('reicht Filter durch (comparable als Boolean)', async () => {
    mocks.listUnderlyings.mockResolvedValue([]);
    mocks.tokensForUnderlyings.mockResolvedValue([]);
    await get('?q=app&comparable=true&limit=10&offset=5');
    expect(mocks.listUnderlyings).toHaveBeenCalledWith(expect.anything(), {
      q: 'app',
      comparable: true,
      limit: 10,
      offset: 5,
    });
  });

  it('gruppiert Token-Zusammenfassungen unter ihre Underlyings', async () => {
    mocks.listUnderlyings.mockResolvedValue([
      { id: 1, ticker: 'AAPL', name: 'Apple', issuerCount: 2 },
      { id: 2, ticker: 'TSLA', name: 'Tesla', issuerCount: 1 },
    ]);
    mocks.tokensForUnderlyings.mockResolvedValue([
      {
        token: { mint: 'M1', symbol: 'AAPLx', category: 'spot', tradability: 'liquid', underlyingId: 1 },
        issuer: { slug: 'backed', name: 'Backed' },
        latest: {
          priceScaled: '230.5',
          spreadVsFairBps: 12,
          srcUpdatedAt: '2026-08-31T10:00:00.000Z',
          price: '230.5',
        },
      },
      {
        token: { mint: 'M2', symbol: 'AAPLon', category: 'spot', tradability: 'illiquid', underlyingId: 1 },
        issuer: { slug: 'ondo', name: 'Ondo' },
        latest: null,
      },
    ]);
    const res = await get();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.underlyings).toHaveLength(2);
    expect(body.underlyings[0].tokens).toEqual([
      {
        mint: 'M1',
        symbol: 'AAPLx',
        category: 'spot',
        tradability: 'liquid',
        issuer: { slug: 'backed', name: 'Backed' },
        latest: {
          priceScaled: '230.5',
          spreadVsFairBps: 12,
          srcUpdatedAt: '2026-08-31T10:00:00.000Z',
        },
      },
      {
        mint: 'M2',
        symbol: 'AAPLon',
        category: 'spot',
        tradability: 'illiquid',
        issuer: { slug: 'ondo', name: 'Ondo' },
        latest: null,
      },
    ]);
    expect(body.underlyings[1].tokens).toEqual([]);
  });
});
