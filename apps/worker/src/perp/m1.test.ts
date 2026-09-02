import { describe, expect, it } from 'vitest';
import { PERP_QUALITY } from '@ssc/shared/redis';
import type { RefValue } from '../pricing/signals.ts';
import { computeM1 } from './m1.ts';

const now = new Date('2026-09-08T14:00:00Z'); // Di 10:00 ET
const ref = (over: Partial<RefValue> = {}): RefValue => ({
  price: 300,
  publishTime: now.toISOString(),
  stale: false,
  source: 'pyth',
  ...over,
});
const base = {
  staleMaxAgeMin: 15,
  adjustmentFactor: 1,
  maxLeverageOpenX10: 50,
  maxLeverageClosedX10: 20,
  now,
};
const rth = { tradingDay: true, rth: true, nyDate: '2026-09-08' };
const overnight = { tradingDay: true, rth: false, nyDate: '2026-09-08' };
const weekend = { tradingDay: false, rth: false, nyDate: '2026-09-05' };

describe('computeM1 (Index = Referenz × Faktor, Phase aus Kalender + Frische)', () => {
  it('RTH: open, Hebel 5x, Index = Referenzkurs', () => {
    const t = computeM1({ ...base, ref: ref(), calendar: rth });
    expect(t).toMatchObject({ index: 300, phase: 'open', quality: 0, leverageMaxX10: 50, conf: null });
    expect(t?.inputs.ref).toMatchObject({ price: 300, source: 'pyth', stale: false });
  });

  it('Overnight (Mo–Fr außerhalb RTH): open bei 2x', () => {
    expect(computeM1({ ...base, ref: ref(), calendar: overnight })).toMatchObject({
      phase: 'open',
      leverageMaxX10: 20,
    });
  });

  it('Referenz stale während Handelstag ⇒ halted + FAIR_STALE (auch bei eingefrorener publishTime)', () => {
    expect(computeM1({ ...base, ref: ref({ stale: true }), calendar: rth })).toMatchObject({
      phase: 'halted',
      quality: PERP_QUALITY.FAIR_STALE,
    });
    const frozen = ref({ publishTime: '2026-09-08T13:30:00Z' }); // 30 min alt, Flag noch false
    expect(computeM1({ ...base, ref: frozen, calendar: rth })?.phase).toBe('halted');
  });

  it('Wochenende: closed mit eingefrorenem Index, Hebel 2x, Stale-Flag ehrlich gesetzt', () => {
    const t = computeM1({ ...base, ref: ref({ stale: true, price: 298.5 }), calendar: weekend });
    expect(t).toMatchObject({ index: 298.5, phase: 'closed', quality: PERP_QUALITY.FAIR_STALE, leverageMaxX10: 20 });
  });

  it('ohne Referenz kein Tick', () => {
    expect(computeM1({ ...base, ref: null, calendar: rth })).toBeNull();
  });

  it('K7-Hook: adjustmentFactor skaliert den Index', () => {
    expect(computeM1({ ...base, ref: ref(), calendar: rth, adjustmentFactor: 1.02 })?.index).toBeCloseTo(306);
  });
});
