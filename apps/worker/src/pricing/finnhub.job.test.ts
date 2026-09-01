import { describe, expect, it } from 'vitest';
import { needsDelayedRef, pickTargets } from './finnhub.job.ts';
import type { RefValue } from './signals.ts';

const now = Date.parse('2026-09-01T12:00:00Z');
const ref = (over: Partial<RefValue>): RefValue => ({
  price: 100,
  publishTime: '2026-09-01T11:59:00Z',
  stale: false,
  ...over,
});

describe('needsDelayedRef (Live gewinnt immer)', () => {
  it('kein Ref vorhanden => Delayed übernimmt', () => {
    expect(needsDelayedRef(null, now)).toBe(true);
  });

  it('frische Live-Referenz (pyth) => NICHT anfassen', () => {
    expect(needsDelayedRef(ref({ source: 'pyth' }), now)).toBe(false);
    // Alt-Werte ohne source-Feld gelten als pyth
    expect(needsDelayedRef(ref({}), now)).toBe(false);
  });

  it('Live-Quelle eingeschlafen (>26h, PLTR-Fall) => Delayed übernimmt', () => {
    const old = ref({ source: 'pyth', publishTime: '2026-08-29T12:00:00Z' });
    expect(needsDelayedRef(old, now)).toBe(true);
  });

  it('eigener Finnhub-Wert wird refresht — und live verdrängt ihn wieder', () => {
    expect(needsDelayedRef(ref({ source: 'finnhub' }), now)).toBe(true);
    // sobald pyth wieder frisch schreibt, greift der pyth-Zweig oben (false)
    expect(needsDelayedRef(ref({ source: 'pyth' }), now)).toBe(false);
  });
});

describe('pickTargets (Budget + Cursor-Rotation)', () => {
  const items = ['a', 'b', 'c', 'd', 'e'];

  it('Budget begrenzt, Cursor rotiert über Läufe', () => {
    const r1 = pickTargets(items, () => false, 0, 2);
    expect(r1.picked).toEqual(['a', 'b']);
    const r2 = pickTargets(items, () => false, r1.nextCursor, 2);
    expect(r2.picked).toEqual(['c', 'd']);
    const r3 = pickTargets(items, () => false, r2.nextCursor, 2);
    expect(r3.picked).toEqual(['e', 'a']);
  });

  it('Budget >= Menge: alle, Cursor bleibt konsistent', () => {
    const r = pickTargets(items, () => false, 3, 10);
    expect(r.picked).toHaveLength(5);
  });

  it('leere Menge crasht nicht', () => {
    expect(pickTargets([], () => false, 7, 5).picked).toEqual([]);
  });
});
