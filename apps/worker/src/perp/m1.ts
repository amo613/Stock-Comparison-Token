// M1 Index-Perp: Index = Referenzrate × Bereinigungsfaktor (K7). Pur.
import { PERP_QUALITY, type PerpPhase } from '@ssc/shared/redis';
import { refIsEffectivelyStale, type RefValue } from '../pricing/signals.ts';
import type { CalendarPhase } from './phase.ts';
import type { TickCore } from './tick.ts';

export interface M1Input {
  ref: RefValue | null;
  staleMaxAgeMin: number;
  calendar: CalendarPhase;
  /** K7: Total-Return-Bereinigung (Splits + Dividenden). V1 = 1.0, Hook liegt vor. */
  adjustmentFactor: number;
  maxLeverageOpenX10: number;
  maxLeverageClosedX10: number;
  now: Date;
}

/** null = keine Referenz ⇒ kein Tick (nichts erfinden). */
export const computeM1 = (i: M1Input): TickCore | null => {
  if (!i.ref) return null;
  const stale = refIsEffectivelyStale(i.ref, i.staleMaxAgeMin, i.now);
  // Kalender sagt zu ⇒ closed (Index eingefroren, Heartbeat läuft weiter);
  // Kalender sagt offen, Quelle steht ⇒ halted (wir KENNEN den Preis nicht).
  const phase: PerpPhase = !i.calendar.tradingDay ? 'closed' : stale ? 'halted' : 'open';
  return {
    index: i.ref.price * i.adjustmentFactor,
    conf: null, // Pyth-conf liegt nicht im ref-Cache — ehrlich unbekannt
    phase,
    quality: stale ? PERP_QUALITY.FAIR_STALE : 0,
    leverageMaxX10: i.calendar.rth ? i.maxLeverageOpenX10 : i.maxLeverageClosedX10,
    inputs: {
      ref: {
        price: i.ref.price,
        publishTime: i.ref.publishTime,
        source: i.ref.source ?? 'pyth',
        stale,
      },
      adjustmentFactor: i.adjustmentFactor,
      calendar: i.calendar,
    },
  };
};
