// Historische Skalierung nutzt den Multiplikator, der zum jeweiligen
// Zeitpunkt galt (plan.md §3.2, shares_multiplier_history) — sonst werden
// historische Charts nach einem Split falsch skaliert.

export interface MultiplierChange {
  changedAt: Date;
  multiplier: number;
}

/**
 * Multiplikator zum Zeitpunkt `at`: letzter Eintrag mit changedAt <= at.
 * Vor dem ersten Eintrag (oder ohne Historie): fallback (aktueller Wert).
 * `history` muss aufsteigend nach changedAt sortiert sein.
 */
export const multiplierAt = (
  history: MultiplierChange[],
  at: Date,
  fallback: number,
): number => {
  let result = fallback;
  for (const h of history) {
    if (h.changedAt.getTime() > at.getTime()) break;
    result = h.multiplier;
  }
  return result;
};

/** Serie roher Preise mit dem jeweils gültigen Multiplikator skalieren. */
export const scaleSeries = <T extends { ts: Date; price: number }>(
  points: T[],
  history: MultiplierChange[],
  currentMultiplier: number,
): (T & { priceScaled: number })[] =>
  points.map((p) => {
    const m = multiplierAt(history, p.ts, currentMultiplier);
    return { ...p, priceScaled: m > 0 ? p.price / m : p.price };
  });
