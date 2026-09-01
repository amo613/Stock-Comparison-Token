import { afterEach, describe, expect, it, vi } from 'vitest';
import { getQuote } from './finnhub.ts';

afterEach(() => vi.unstubAllGlobals());

const stub = (body: unknown, status = 200) => {
  const fn = vi
    .fn()
    .mockImplementation(() => Promise.resolve(new Response(JSON.stringify(body), { status })));
  vi.stubGlobal('fetch', fn);
  return fn;
};

describe('finnhub client', () => {
  it('mappt Quote auf Preis + ehrliche publishTime (Feld t)', async () => {
    stub({ c: 183.34, pc: 182.9, t: 1_756_753_200 });
    const q = await getQuote('pltr');
    expect(q?.price).toBe(183.34);
    expect(q?.publishTime.getTime()).toBe(1_756_753_200_000);
    expect(q?.prevClose).toBe(182.9);
  });

  it('unbekanntes Symbol (c=0, t=0) => null, nie erfundene Werte', async () => {
    stub({ c: 0, pc: 0, t: 0 });
    expect(await getQuote('GIBTSNICHT')).toBeNull();
  });

  it('sendet Header-Token und uppercase-Symbol', async () => {
    const fn = stub({ c: 1, pc: 1, t: 1 });
    await getQuote('pltr');
    const [url, init] = fn.mock.calls[0]!;
    expect(String(url)).toContain('symbol=PLTR');
    expect((init.headers as Record<string, string>)['X-Finnhub-Token']).toBeDefined();
  });

  it('429 wird als Rate-Limit-Fehler geworfen', async () => {
    stub('rate limit', 429);
    await expect(getQuote('AAPL')).rejects.toThrow(/rate limited/);
  });
});
