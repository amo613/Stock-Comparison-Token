import { describe, expect, it } from 'vitest';
import { multiplierAt, scaleSeries } from './multiplier-history.ts';

const d = (s: string) => new Date(s);

describe('multiplierAt', () => {
  const history = [
    { changedAt: d('2026-01-01T00:00:00Z'), multiplier: 1.0 },
    { changedAt: d('2026-06-01T00:00:00Z'), multiplier: 2.0 }, // Split
  ];

  it('picks the value valid at the given time', () => {
    expect(multiplierAt(history, d('2026-03-01T00:00:00Z'), 2.0)).toBe(1.0);
    expect(multiplierAt(history, d('2026-07-01T00:00:00Z'), 2.0)).toBe(2.0);
  });

  it('exactly at the change: new value applies', () => {
    expect(multiplierAt(history, d('2026-06-01T00:00:00Z'), 2.0)).toBe(2.0);
  });

  it('before any history / empty history: fallback', () => {
    expect(multiplierAt(history, d('2025-01-01T00:00:00Z'), 9)).toBe(9);
    expect(multiplierAt([], d('2026-01-01T00:00:00Z'), 1.5)).toBe(1.5);
  });
});

describe('scaleSeries', () => {
  it('scales across a split without a fake price jump', () => {
    // Roher Preis verdoppelt sich beim 2:1-Split-Multiplikator —
    // skaliert bleibt die Linie glatt bei 100.
    const history = [
      { changedAt: d('2026-01-01T00:00:00Z'), multiplier: 1.0 },
      { changedAt: d('2026-06-01T00:00:00Z'), multiplier: 2.0 },
    ];
    const points = [
      { ts: d('2026-05-31T00:00:00Z'), price: 100 },
      { ts: d('2026-06-02T00:00:00Z'), price: 200 },
    ];
    const scaled = scaleSeries(points, history, 2.0);
    expect(scaled[0]!.priceScaled).toBe(100);
    expect(scaled[1]!.priceScaled).toBe(100);
  });
});
