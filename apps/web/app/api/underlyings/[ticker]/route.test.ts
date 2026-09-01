import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUnderlyingByTicker: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  tokensForUnderlyings: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  accessRoutesForTokens: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
}));
vi.mock('@ssc/shared/db/client', () => ({ getDb: () => ({}) }));
vi.mock('@ssc/shared/db/queries/underlyings', () => mocks);

import { GET } from './route.ts';

const get = (ticker: string) =>
  GET(new Request(`http://test/api/underlyings/${ticker}`), {
    params: Promise.resolve({ ticker }),
  });

beforeEach(() => {
  vi.resetAllMocks();
});

describe('GET /api/underlyings/[ticker]', () => {
  it('404 bei unbekanntem Ticker', async () => {
    mocks.getUnderlyingByTicker.mockResolvedValue(null);
    const res = await get('NOPE');
    expect(res.status).toBe(404);
    expect((await res.json()).error).toContain('NOPE');
  });

  it('trennt Kategorien und setzt den Leveraged-Warnhinweis', async () => {
    mocks.getUnderlyingByTicker.mockResolvedValue({ id: 1, ticker: 'TSLA' });
    mocks.tokensForUnderlyings.mockResolvedValue([
      { token: { id: 10, category: 'spot', symbol: 'TSLAx' }, issuer: { slug: 'backed' }, latest: null },
      {
        token: { id: 11, category: 'leveraged', symbol: 'TSL2L', leverageFactor: 2 },
        issuer: { slug: 'shift' },
        latest: null,
      },
    ]);
    mocks.accessRoutesForTokens.mockResolvedValue([
      { id: 1, tokenId: 10, kind: 'amm' },
      { id: 2, tokenId: 10, kind: 'issuer_mint' },
    ]);
    const res = await get('TSLA');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.categories.spot).toHaveLength(1);
    expect(body.categories.leveraged).toHaveLength(1);
    expect(body.categories.pre_ipo).toHaveLength(0);
    // spot und leveraged NIE vermischt (plan.md §2)
    expect(body.categories.spot[0].symbol).toBe('TSLAx');
    expect(body.categories.leveraged[0].symbol).toBe('TSL2L');
    expect(body.leveragedWarning).toBeTruthy();
    // Access-Routes hängen am richtigen Token
    expect(body.categories.spot[0].accessRoutes).toHaveLength(2);
    expect(body.categories.leveraged[0].accessRoutes).toHaveLength(0);
  });

  it('leveragedWarning null ohne gehebelte Token', async () => {
    mocks.getUnderlyingByTicker.mockResolvedValue({ id: 1, ticker: 'AAPL' });
    mocks.tokensForUnderlyings.mockResolvedValue([
      { token: { id: 10, category: 'spot', symbol: 'AAPLx' }, issuer: { slug: 'backed' }, latest: null },
    ]);
    mocks.accessRoutesForTokens.mockResolvedValue([]);
    const body = await (await get('AAPL')).json();
    expect(body.leveragedWarning).toBeNull();
  });
});
