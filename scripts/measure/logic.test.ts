import { describe, expect, it } from 'vitest';
import type { JupiterToken } from '@ssc/shared/clients/jupiter';
import {
  ageStats,
  exactBaseMatch,
  median,
  parseSuffix,
  pctDiff,
  topUnderlyings,
  usdPriceVerdict,
} from './logic.ts';

describe('parseSuffix', () => {
  it('erkennt xStocks- und Ondo-Suffixe', () => {
    expect(parseSuffix('AAPLx')).toEqual({ ticker: 'AAPL', issuer: 'xstocks' });
    expect(parseSuffix('AAPLon')).toEqual({ ticker: 'AAPL', issuer: 'ondo' });
    expect(parseSuffix('SPYx')).toEqual({ ticker: 'SPY', issuer: 'xstocks' });
  });
  it('null ohne Suffix und bei Suffix-only', () => {
    expect(parseSuffix('AAPL')).toBeNull();
    expect(parseSuffix('x')).toBeNull();
    expect(parseSuffix('on')).toBeNull();
  });
  it('case-sensitiv: Großbuchstaben-Endungen sind KEINE Suffixe', () => {
    expect(parseSuffix('MOON')).toBeNull(); // endet auf "ON", nicht "on"
    expect(parseSuffix('NFLX')).toBeNull(); // endet auf "X", nicht "x"
  });
  it('dokumentierte Decke: lowercase-Endung ohne Emittenten-Herkunft wird falsch geparst', () => {
    expect(parseSuffix('Salmon')).toEqual({ ticker: 'Salm', issuer: 'ondo' });
  });
});

describe('median', () => {
  it('null bei leer, Mitte bei ungerade, Mittelwert bei gerade', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});

describe('ageStats', () => {
  const now = new Date('2026-08-31T12:00:00Z');
  it('Alter in Sekunden, fehlende/kaputte Timestamps als missing', () => {
    const s = ageStats(
      ['2026-08-31T11:59:50Z', '2026-08-31T11:59:00Z', undefined, 'kaputt'],
      now,
    );
    expect(s).toEqual({ count: 2, missing: 2, minS: 10, medianS: 35, maxS: 60 });
  });
  it('leere Liste: alles null, nichts erfunden', () => {
    expect(ageStats([], now)).toEqual({ count: 0, missing: 0, minS: null, medianS: null, maxS: null });
  });
});

describe('usdPriceVerdict', () => {
  it('usdPrice ≈ pyth => SKALIERT', () => {
    expect(usdPriceVerdict(100.5, 100, 1.28).verdict).toBe('scaled');
  });
  it('usdPrice ≈ pyth × mult => ROH', () => {
    expect(usdPriceVerdict(128.5, 100, 1.28).verdict).toBe('raw');
  });
  it('Multiplikator ~1: nicht entscheidbar', () => {
    expect(usdPriceVerdict(100, 100, 1.001).verdict).toBe('inconclusive');
  });
  it('beide Hypothesen weit daneben: nicht entscheidbar', () => {
    expect(usdPriceVerdict(300, 100, 1.28).verdict).toBe('inconclusive');
  });
  it('äquidistant (usd = pyth × √mult): kein klarer Sieger', () => {
    expect(usdPriceVerdict(100 * Math.sqrt(1.28), 100, 1.28).verdict).toBe('inconclusive');
  });
  it('nicht-positive Eingaben: nicht entscheidbar', () => {
    expect(usdPriceVerdict(0, 100, 1.28).verdict).toBe('inconclusive');
    expect(usdPriceVerdict(100, 0, 1.28).verdict).toBe('inconclusive');
  });
});

describe('pctDiff', () => {
  it('signierte Abweichung relativ zur Basis', () => {
    expect(pctDiff(128, 100)).toBeCloseTo(28);
    expect(pctDiff(90, 100)).toBeCloseTo(-10);
  });
});

const tok = (symbol: string, liquidity: number, usdPrice: number, id = symbol): JupiterToken => ({
  id,
  name: symbol,
  symbol,
  decimals: 8,
  liquidity,
  usdPrice,
});

describe('topUnderlyings', () => {
  it('gruppiert je Underlying, max. Liquidität zählt, sortiert absteigend', () => {
    const t = topUnderlyings(
      [tok('AAPLx', 100, 1), tok('AAPLon', 900, 1), tok('TSLAx', 500, 1), tok('NOSUFFIX', 9999, 1)],
      2,
    );
    expect(t).toEqual([
      { ticker: 'AAPL', liquidity: 900, symbols: ['AAPLx', 'AAPLon'] },
      { ticker: 'TSLA', liquidity: 500, symbols: ['TSLAx'] },
    ]);
  });
});

describe('exactBaseMatch', () => {
  const feeds = [
    { feedId: 'f1', symbol: 'Equity.US.AAPL/USD', baseSymbol: 'AAPL' },
    { feedId: 'f2', symbol: 'Equity.US.AAPL24/USD', baseSymbol: 'AAPL24' },
  ];
  it('nur exakter base-Match zählt (case-insensitiv)', () => {
    expect(exactBaseMatch(feeds, 'aapl')?.feedId).toBe('f1');
    expect(exactBaseMatch(feeds, 'AAP')).toBeNull();
  });
  it('Hermes-Realität: baseSymbol leer => Ableitung aus symbol', () => {
    const real = [{ feedId: 'f3', symbol: 'Equity.US.NFLX/USD', baseSymbol: '' }];
    expect(exactBaseMatch(real, 'NFLX')?.feedId).toBe('f3');
    expect(exactBaseMatch(real, 'NFL')).toBeNull();
  });
  it('Klassen-Aktien: Jupiter "BRK.B" matcht Pyth "BRK-B"', () => {
    const real = [{ feedId: 'f4', symbol: 'Equity.US.BRK-B/USD', baseSymbol: '' }];
    expect(exactBaseMatch(real, 'BRK.B')?.feedId).toBe('f4');
  });
});
