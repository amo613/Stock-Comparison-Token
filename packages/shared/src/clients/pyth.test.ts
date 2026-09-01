import { afterEach, describe, expect, it, vi } from 'vitest';
import { getLatestPrices, isStale, normalizeEquitySymbol, searchEquityFeeds } from './pyth.ts';

afterEach(() => vi.unstubAllGlobals());

describe('pyth/hermes client', () => {
  it('applies the exponent to price and confidence', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            parsed: [
              {
                id: 'feed1',
                price: { price: '23012345678', conf: '1234567', expo: -8, publish_time: 1756640400 },
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );
    const [p] = await getLatestPrices(['feed1']);
    expect(p!.price).toBeCloseTo(230.12345678, 8);
    expect(p!.conf).toBeCloseTo(0.01234567, 8);
    expect(p!.publishTime.toISOString()).toBe('2025-08-31T11:40:00.000Z');
  });

  it('builds ids[] params, empty input short-circuits', async () => {
    const fn = vi.fn().mockResolvedValue(new Response(JSON.stringify({ parsed: [] }), { status: 200 }));
    vi.stubGlobal('fetch', fn);
    await expect(getLatestPrices([])).resolves.toEqual([]);
    expect(fn).not.toHaveBeenCalled();
    await getLatestPrices(['a', 'b']);
    expect(String(fn.mock.calls[0]![0])).toContain('ids%5B%5D=a&ids%5B%5D=b');
  });

  it('leitet baseSymbol aus attributes.symbol ab (attributes.base existiert nicht, Messung 5)', async () => {
    const fn = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify([{ id: 'f1', attributes: { symbol: 'Equity.US.NFLX/USD' } }]),
          { status: 200 },
        ),
      ),
    );
    vi.stubGlobal('fetch', fn);
    const feeds = await searchEquityFeeds('nflx');
    expect(feeds[0]?.baseSymbol).toBe('NFLX');
    // Suche normalisiert Klassen-Aktien: BRK.B -> BRK-B
    await searchEquityFeeds('BRK.B');
    expect(String(fn.mock.calls[1]![0])).toContain('query=BRK-B');
  });

  it('normalizeEquitySymbol: Punkte zu Bindestrichen, uppercase', () => {
    expect(normalizeEquitySymbol('brk.b')).toBe('BRK-B');
    expect(normalizeEquitySymbol('AAPL')).toBe('AAPL');
  });

  it('staleness: Pyth liefert am Wochenende nichts — das IST die Erkennung', () => {
    const now = new Date('2026-08-31T12:00:00Z');
    expect(isStale(new Date('2026-08-31T11:50:00Z'), 15, now)).toBe(false);
    expect(isStale(new Date('2026-08-31T11:44:59Z'), 15, now)).toBe(true);
  });
});
