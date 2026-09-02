import { describe, expect, it } from 'vitest';
import {
  activityFactor,
  computeIntervalMs,
  ema,
  fairTokenPrice,
  normalizeUsdPrice,
  scaledPrice,
  spreadBps,
} from './pricing.ts';

describe('pricing math (plan.md §3.2)', () => {
  it('fair value = pyth × multiplier', () => {
    expect(fairTokenPrice(230, 1.0523)).toBeCloseTo(242.029, 3);
  });

  it('scaled price = raw / multiplier', () => {
    expect(scaledPrice(242.029, 1.0523)).toBeCloseTo(230, 3);
    expect(scaledPrice(10, 0)).toBeNull();
  });

  it('spread in bps, symmetric around fair', () => {
    expect(spreadBps(101, 100)).toBeCloseTo(100, 6);
    expect(spreadBps(99, 100)).toBeCloseTo(-100, 6);
  });

  it('spread is NULL (never 0) without usable reference', () => {
    expect(spreadBps(101, null)).toBeNull();
    expect(spreadBps(101, 0)).toBeNull();
    expect(spreadBps(0, 100)).toBeNull();
  });

  it('MRNA phantom spread collapses after normalization', () => {
    // Gemessen (plan.md §1): 28% Abweichung im Roh-usdPrice. Wenn Ondo-Token
    // z.B. 1.28 Aktien je Token verbriefen, ist der faire Tokenpreis um den
    // Multiplikator höher — der "Spread" gegen den skalierten Preis ~0.
    const pyth = 100;
    const rawOndo = 128.1;
    const mult = 1.281;
    const fair = fairTokenPrice(pyth, mult);
    expect(spreadBps(rawOndo, fair)!).toBeCloseTo(0, 1);
  });

  it('normalizeUsdPrice respects measured semantics', () => {
    expect(normalizeUsdPrice(230, 1.28, true)).toBeCloseTo(294.4);
    expect(normalizeUsdPrice(294.4, 1.28, false)).toBeCloseTo(294.4);
  });
});

describe('ema', () => {
  it('starts at first value, then smooths', () => {
    expect(ema(null, 10)).toBe(10);
    expect(ema(10, 20, 0.5)).toBe(15);
  });
});

describe('scheduler interval (plan.md §6)', () => {
  const base = {
    baseMs: 60000,
    minMs: 2000,
    tradersEma: 0,
    viewerActive: false,
    viewerFactor: 10,
    volatilityActive: false,
    marketOpen: true,
  };

  it('idle token gets base interval', () => {
    expect(computeIntervalMs(base)).toBe(60000);
  });

  it('viewer factor pushes a hot token below 5s (Woche-3-Akzeptanz)', () => {
    const ms = computeIntervalMs({ ...base, viewerActive: true, tradersEma: 30 });
    expect(ms).toBeLessThan(5000);
    expect(ms).toBeGreaterThanOrEqual(2000);
  });

  it('never goes below min interval', () => {
    const ms = computeIntervalMs({
      ...base,
      viewerActive: true,
      volatilityActive: true,
      tradersEma: 1000,
    });
    expect(ms).toBe(2000);
  });

  it('closed market stretches the interval 4x', () => {
    expect(computeIntervalMs({ ...base, marketOpen: false })).toBe(240000);
  });

  it('Hebel 1: tote/illiquide Token werden selten gepollt, Viewer hebt das auf', () => {
    expect(computeIntervalMs({ ...base, tradability: 'illiquid' })).toBe(300_000); // 5 min
    expect(computeIntervalMs({ ...base, tradability: 'issuer_only' })).toBe(1_200_000); // 20 min
    expect(computeIntervalMs({ ...base, tradability: 'dead', marketOpen: false })).toBe(1_800_000); // Deckel 30 min
    expect(computeIntervalMs({ ...base, tradability: 'liquid' })).toBe(60_000);
    // Seite offen ⇒ Ampel egal, Viewer-Faktor greift voll
    expect(computeIntervalMs({ ...base, tradability: 'dead', viewerActive: true })).toBe(6_000);
  });

  it('activity factor is bounded 1..10', () => {
    expect(activityFactor(0)).toBe(1);
    expect(activityFactor(10_000)).toBe(10);
  });
});
