import { describe, expect, it } from 'vitest';
import {
  decidePriceSignals,
  decidePricing,
  parseRef,
  refIsEffectivelyStale,
  type RefValue,
} from './signals.ts';

const freshRef = (price = 100, now = new Date('2026-08-31T15:00:00Z')): RefValue => ({
  price,
  publishTime: now.toISOString(),
  stale: false,
});

describe('parseRef', () => {
  it('parses the pyth-job shape', () => {
    const raw = JSON.stringify({ price: 230.5, publishTime: '2026-08-31T15:00:00.000Z', stale: false });
    expect(parseRef(raw)).toEqual({ price: 230.5, publishTime: '2026-08-31T15:00:00.000Z', stale: false });
  });

  it('returns null for missing, garbage, or wrong-shaped values', () => {
    expect(parseRef(null)).toBeNull();
    expect(parseRef('not json')).toBeNull();
    expect(parseRef(JSON.stringify({ price: '230' }))).toBeNull();
  });
});

describe('refIsEffectivelyStale', () => {
  const now = new Date('2026-08-31T15:00:00Z');

  it('trusts the stale flag', () => {
    expect(refIsEffectivelyStale({ ...freshRef(100, now), stale: true }, 15, now)).toBe(true);
    expect(refIsEffectivelyStale(freshRef(100, now), 15, now)).toBe(false);
  });

  it('re-checks publishTime: a frozen ref from a dead pyth job goes stale', () => {
    const frozen: RefValue = { price: 100, publishTime: '2026-08-31T14:30:00Z', stale: false };
    expect(refIsEffectivelyStale(frozen, 15, now)).toBe(true);
  });

  it('treats an unparseable publishTime as stale, never fresh', () => {
    expect(refIsEffectivelyStale({ price: 100, publishTime: 'garbage', stale: false }, 15, now)).toBe(true);
  });
});

describe('decidePriceSignals (price_point-Dedupe + Volatilitäts-Trigger)', () => {
  it('first sighting: changed, but no volatility (no baseline)', () => {
    expect(decidePriceSignals(null, 100, 30)).toEqual({ changed: true, volatile: false });
  });

  it('unchanged price: no price_point row', () => {
    expect(decidePriceSignals(100, 100, 30)).toEqual({ changed: false, volatile: false });
  });

  it('small move: changed but below trigger', () => {
    // 100 -> 100.2 = 20 bps < 30 bps
    expect(decidePriceSignals(100, 100.2, 30)).toEqual({ changed: true, volatile: false });
  });

  it('move above trigger fires volatility, both directions', () => {
    expect(decidePriceSignals(100, 100.5, 30)).toEqual({ changed: true, volatile: true });
    expect(decidePriceSignals(100, 99.5, 30)).toEqual({ changed: true, volatile: true });
  });

  it('lastPrice 0 (dead token) cannot produce a bps move', () => {
    expect(decidePriceSignals(0, 5, 30)).toEqual({ changed: true, volatile: false });
    expect(decidePriceSignals(0, 0, 30)).toEqual({ changed: false, volatile: false });
  });
});

describe('decidePricing (gemeinsamer Kern von Sweep und Scheduler)', () => {
  const now = new Date('2026-08-31T15:00:00Z');
  const base = {
    multiplier: 1.28,
    usdPriceIsScaled: false,
    lastPrice: null,
    triggerBps: 30,
    staleMaxAgeMin: 15,
    now,
  };

  it('no usdPrice from Jupiter: raw null, nothing changed, no spread', () => {
    const d = decidePricing({ ...base, usdPrice: undefined, ref: freshRef(100, now) });
    expect(d.raw).toBeNull();
    expect(d.changed).toBe(false);
    expect(d.spread).toBeNull();
    // die Referenz selbst bleibt nutzbar
    expect(d.fairValue).toBeCloseTo(128);
  });

  it('fresh ref: fair = pyth × mult, spread in bps', () => {
    const d = decidePricing({ ...base, usdPrice: 129.28, ref: freshRef(100, now) });
    expect(d.raw).toBe(129.28);
    expect(d.priceScaled).toBeCloseTo(101, 6);
    expect(d.fairValue).toBeCloseTo(128);
    expect(d.spread).toBeCloseTo(100, 3); // 1% über fair
    expect(d.refStale).toBe(false);
  });

  it('scaled usdPrice semantics multiply back to raw', () => {
    const d = decidePricing({ ...base, usdPrice: 101, usdPriceIsScaled: true, ref: null });
    expect(d.raw).toBeCloseTo(129.28);
  });

  it('stale ref: fair and spread are NULL, never 0 (plan.md §3.3)', () => {
    const staleRef: RefValue = { ...freshRef(100, now), stale: true };
    const d = decidePricing({ ...base, usdPrice: 129.28, ref: staleRef });
    expect(d.fairValue).toBeNull();
    expect(d.spread).toBeNull();
    expect(d.refStale).toBe(true);
    expect(d.refPrice).toBe(100); // Kurs selbst wird weiter ausgewiesen
  });

  it('no ref key (kein Pyth-Feed): refPrice null, stale, no spread', () => {
    const d = decidePricing({ ...base, usdPrice: 129.28, ref: null });
    expect(d.refPrice).toBeNull();
    expect(d.refStale).toBe(true);
    expect(d.fairValue).toBeNull();
    expect(d.spread).toBeNull();
  });

  it('multiplier 0 (kaputte Daten): scaled and fair are null, not Infinity/0', () => {
    const d = decidePricing({ ...base, multiplier: 0, usdPrice: 10, ref: freshRef(100, now) });
    expect(d.priceScaled).toBeNull();
    expect(d.fairValue).toBeNull();
    expect(d.spread).toBeNull();
  });
});
