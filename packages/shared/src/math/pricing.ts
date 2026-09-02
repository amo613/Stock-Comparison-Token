// Rechenregeln aus plan.md §3.2 — intern IMMER roh, skaliert nur zur Anzeige.

/** fairer_tokenpreis = pyth_aktienkurs × multiplikator */
export const fairTokenPrice = (pythPrice: number, multiplier: number): number =>
  pythPrice * multiplier;

/** skalierter_preis = roher_tokenpreis / multiplikator (Anzeige) */
export const scaledPrice = (rawPrice: number, multiplier: number): number | null =>
  multiplier > 0 ? rawPrice / multiplier : null;

/**
 * spread_bps = (roh − fair) / fair × 10000.
 * null wenn fair unbrauchbar (stale Referenz, fehlender Feed, 0) —
 * plan.md: bei stale KEIN Spread, NULL, nie 0.
 */
export const spreadBps = (rawPrice: number, fair: number | null): number | null => {
  if (fair == null || !(fair > 0) || !(rawPrice > 0)) return null;
  return ((rawPrice - fair) / fair) * 10000;
};

/**
 * Jupiters usdPrice-Semantik (roh vs. Scaled-UI-skaliert) wird in Woche 1
 * GEMESSEN (plan.md §13, Messung 2). Bis dahin läuft alles durch diese eine
 * Stelle; das Ergebnis steuert der config-Key `usdprice_is_scaled`.
 */
export const normalizeUsdPrice = (
  usdPrice: number,
  multiplier: number,
  usdPriceIsScaled: boolean,
): number => (usdPriceIsScaled ? usdPrice * multiplier : usdPrice);

/** Exponentiell geglätteter Mittelwert (Aktivitäts-Signal aus dem Sweep). */
export const ema = (prev: number | null, x: number, alpha = 0.3): number =>
  prev == null ? x : alpha * x + (1 - alpha) * prev;

// ---------------------------------------------------------------------------
// Scheduler-Intervall (plan.md §6):
// intervall = basis / (aktivität × viewer × volatilität × marktzeit)
// ---------------------------------------------------------------------------

export interface IntervalInputs {
  baseMs: number;
  minMs: number;
  /** geglättete Trader-Zahl (EMA aus stats1h.numTraders) */
  tradersEma: number;
  viewerActive: boolean;
  viewerFactor: number; // config: viewer_factor (10)
  volatilityActive: boolean;
  /** Pyth stale (Börse zu) => Referenz steht, Faktor runter */
  marketOpen: boolean;
  /** Handelbarkeits-Ampel des Tokens (Hebel 1, 02.09.2026): tote Token selten pollen */
  tradability?: 'liquid' | 'illiquid' | 'issuer_only' | 'dead';
}

/** Aktivität monoton in Tradern, 1..10. ponytail: einfache Heuristik, Regler in config. */
export const activityFactor = (tradersEma: number): number =>
  Math.min(10, 1 + Math.max(0, tradersEma) / 10);

/**
 * Hebel 1 (Rate-Budget): 662 issuer_only + 494 illiquid Token bewegen sich
 * stunden- bis tagelang nicht — sie mit 60 s zu pollen verbrannte ~0,5 RPS.
 * Viewer-Signal stellt jeden Token trotzdem sofort fällig.
 */
export const tradabilityFactor = (t: IntervalInputs['tradability']): number => {
  switch (t) {
    case 'illiquid':
      return 0.2; // 5× länger
    case 'issuer_only':
    case 'dead':
      return 0.05; // 20× länger
    default:
      return 1;
  }
};

/** Obergrenze, damit „tot" nie „nie" heißt (30 min). */
const MAX_INTERVAL_MS = 30 * 60_000;

export const computeIntervalMs = (i: IntervalInputs): number => {
  const factor =
    activityFactor(i.tradersEma) *
    (i.viewerActive ? i.viewerFactor : 1) *
    (i.volatilityActive ? 4 : 1) *
    (i.marketOpen ? 1 : 0.25) *
    (i.viewerActive ? 1 : tradabilityFactor(i.tradability));
  return Math.min(MAX_INTERVAL_MS, Math.max(i.minMs, Math.round(i.baseMs / factor)));
};
