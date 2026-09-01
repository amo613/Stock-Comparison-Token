import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUnderlyingByTicker: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  getChartSeries: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
}));
vi.mock('@ssc/shared/db/client', () => ({ getDb: () => ({}) }));
vi.mock('@ssc/shared/db/queries/underlyings', () => ({
  getUnderlyingByTicker: mocks.getUnderlyingByTicker,
}));
vi.mock('@ssc/shared/db/queries/chart', () => ({ getChartSeries: mocks.getChartSeries }));

import { GET } from './route.ts';

const get = (ticker: string, qs: string) =>
  GET(new Request(`http://test/api/underlyings/${ticker}/chart${qs}`), {
    params: Promise.resolve({ ticker }),
  });

beforeEach(() => {
  vi.resetAllMocks();
});

describe('GET /api/underlyings/[ticker]/chart', () => {
  it('400 bei ungültiger Range', async () => {
    expect((await get('AAPL', '?range=5m')).status).toBe(400);
    expect((await get('AAPL', '')).status).toBe(400);
    expect(mocks.getChartSeries).not.toHaveBeenCalled();
  });

  it('404 bei unbekanntem Ticker', async () => {
    mocks.getUnderlyingByTicker.mockResolvedValue(null);
    expect((await get('NOPE', '?range=1d')).status).toBe(404);
  });

  it('mappt Range auf Intervall und skaliert mit historischem Multiplikator', async () => {
    mocks.getUnderlyingByTicker.mockResolvedValue({ id: 7, ticker: 'AAPL' });
    mocks.getChartSeries.mockResolvedValue({
      tokens: [
        {
          tokenId: 10,
          symbol: 'AAPLx',
          currentMultiplier: 4,
          multiplierHistory: [{ changedAt: new Date('2026-01-01T00:00:00Z'), multiplier: 2 }],
          points: [{ ts: new Date('2026-02-01T00:00:00Z'), price: 100 }],
        },
      ],
      reference: [{ ts: new Date('2026-02-01T00:00:00Z'), price: 48, isStale: true }],
    });

    const res = await get('AAPL', '?range=1d');
    expect(res.status).toBe(200);
    // 1d => 1m-Rollup
    expect(mocks.getChartSeries.mock.calls[0]?.[2]).toBe('1m');

    const body = await res.json();
    expect(body.interval).toBe('1m');
    // Multiplikator zum Zeitpunkt des Punkts (2), nicht der aktuelle (4)
    expect(body.tokens[0].points[0].priceScaled).toBe(50);
    expect(body.tokens[0].currentMultiplier).toBe(4);
    // Referenzlinie mit is_stale-Flag fürs Ausgrauen
    expect(body.reference[0].isStale).toBe(true);
  });

  it('1h => raw, 1w => 1h', async () => {
    mocks.getUnderlyingByTicker.mockResolvedValue({ id: 7 });
    mocks.getChartSeries.mockResolvedValue({ tokens: [], reference: [] });
    await get('AAPL', '?range=1h');
    await get('AAPL', '?range=1w');
    expect(mocks.getChartSeries.mock.calls.map((c) => c[2])).toEqual(['raw', '1h']);
  });
});
