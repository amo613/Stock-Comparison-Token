// Wieder-Öffnen nach Drift-Halt (PERP-CONCEPT Kapitel 3 Regel 2/3, Armins Entscheidung
// 03.09.2026): Ein vom Breaker pausierter Markt öffnet automatisch, sobald der Off-Chain-
// Index 15 Minuten lang stabil war. Rein und getestet; die Entscheidung liest nur Ticks.
//
// Operator-Pausen sind davon getrennt: Sie werden in perp_market (status ≠ active)
// geführt — der Loop betrachtet nur Märkte, die laut DB aktiv sein sollen.

export const REOPEN_STABLE_SEC = 15 * 60;
/** Der jüngste Tick darf höchstens so alt sein — ein toter Index ist nicht „stabil". */
export const REOPEN_MAX_TICK_AGE_SEC = 120;

export interface ReopenTick {
  ts: Date;
  index: number;
  phase: string;
}

export type ReopenDecision = { ok: true } | { ok: false; reason: string };

/**
 * Stabil = Ticks decken die letzten 15 Minuten ab, alle Phasen 'open', jüngster Tick frisch,
 * und die Spanne (max − min) bleibt innerhalb des Drift-Limits des Markts.
 */
export const reopenDecision = (ticks: ReopenTick[], driftLimitBps: number, nowSec: number): ReopenDecision => {
  const first = ticks[0];
  const last = ticks[ticks.length - 1];
  if (!first || !last || first === last) return { ok: false, reason: 'not enough ticks' };
  if (first.ts.getTime() / 1000 > nowSec - REOPEN_STABLE_SEC) return { ok: false, reason: 'window shorter than 15 min' };
  if (last.ts.getTime() / 1000 < nowSec - REOPEN_MAX_TICK_AGE_SEC) return { ok: false, reason: 'index not fresh' };
  if (ticks.some((t) => t.phase !== 'open')) return { ok: false, reason: 'engine not open' };
  let min = Infinity;
  let max = -Infinity;
  for (const t of ticks) {
    if (!(t.index > 0)) return { ok: false, reason: 'invalid index' };
    min = Math.min(min, t.index);
    max = Math.max(max, t.index);
  }
  const spanBps = ((max - min) / min) * 10_000;
  return spanBps <= driftLimitBps ? { ok: true } : { ok: false, reason: `span ${spanBps.toFixed(0)} bp > ${driftLimitBps} bp` };
};
