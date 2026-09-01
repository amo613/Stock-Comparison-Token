// Pure Auswertungslogik der Woche-1-Messungen (plan.md §13) — getestet in
// logic.test.ts. Kein IO, keine Env: nur Typ-Imports aus shared.
import type { JupiterToken } from '@ssc/shared/clients/jupiter';
import type { PythFeedMeta } from '@ssc/shared/clients/pyth';

export type IssuerSuffix = 'xstocks' | 'ondo';

/**
 * AAPLx -> AAPL (xstocks), AAPLon -> AAPL (ondo), sonst null.
 * ponytail: reine Suffix-Regel wie plan.md §4-Fallback, case-sensitiv
 * (Ticker sind uppercase, Suffixe lowercase — "MOON"/"NFLX" matchen NICHT).
 * Lowercase-Endungen fremder Herkunft würden falsch geparst — für die
 * Messungen sichtbar im Output; die Registry (Woche 2) nutzt primär Tags.
 */
export const parseSuffix = (symbol: string): { ticker: string; issuer: IssuerSuffix } | null => {
  if (symbol.length > 2 && symbol.endsWith('on'))
    return { ticker: symbol.slice(0, -2), issuer: 'ondo' };
  if (symbol.length > 1 && symbol.endsWith('x'))
    return { ticker: symbol.slice(0, -1), issuer: 'xstocks' };
  return null;
};

/** Median; null bei leerer Liste (nie 0 erfinden). */
export const median = (xs: number[]): number | null => {
  const s = [...xs].sort((a, b) => a - b);
  const hi = s[s.length >> 1];
  const lo = s[(s.length - 1) >> 1];
  return hi === undefined || lo === undefined ? null : (hi + lo) / 2;
};

export interface AgeStats {
  count: number;
  missing: number;
  minS: number | null;
  medianS: number | null;
  maxS: number | null;
}

/** Alter der updatedAt-Zeitstempel in Sekunden relativ zu `now` (Messung 4). */
export const ageStats = (updatedAts: (string | undefined)[], now: Date): AgeStats => {
  const ages: number[] = [];
  let missing = 0;
  for (const u of updatedAts) {
    const t = u === undefined ? NaN : Date.parse(u);
    if (Number.isNaN(t)) {
      missing++;
      continue;
    }
    ages.push((now.getTime() - t) / 1000);
  }
  return {
    count: ages.length,
    missing,
    minS: ages.length ? Math.min(...ages) : null,
    medianS: median(ages),
    maxS: ages.length ? Math.max(...ages) : null,
  };
};

/** (a − b) / b × 100 — signierte prozentuale Abweichung. */
export const pctDiff = (a: number, b: number): number => ((a - b) / b) * 100;

export type UsdPriceSemantics = 'scaled' | 'raw' | 'inconclusive';

export interface VerdictDetail {
  verdict: UsdPriceSemantics;
  /** usdPrice / pyth — ~1, wenn usdPrice SKALIERT ist */
  ratioScaled: number | null;
  /** usdPrice / (pyth × mult) — ~1, wenn usdPrice ROH ist */
  ratioRaw: number | null;
  reason: string;
}

/**
 * Messung 2 (plan.md §13.2): Ist Jupiters usdPrice roh oder Scaled-UI-skaliert?
 * Vergleich in Log-Distanz; entscheidbar nur, wenn der Multiplikator die
 * Hypothesen trennt und ein klarer Sieger existiert. Sonst 'inconclusive' —
 * NIE stilles Raten (plan.md §1.1).
 */
export const usdPriceVerdict = (usdPrice: number, pyth: number, mult: number): VerdictDetail => {
  if (!(usdPrice > 0) || !(pyth > 0) || !(mult > 0)) {
    return { verdict: 'inconclusive', ratioScaled: null, ratioRaw: null, reason: 'nicht-positive Eingabe' };
  }
  const ratioScaled = usdPrice / pyth;
  const ratioRaw = usdPrice / (pyth * mult);
  const dScaled = Math.abs(Math.log(ratioScaled));
  const dRaw = Math.abs(Math.log(ratioRaw));
  const gap = Math.abs(Math.log(mult)); // Log-Abstand der beiden Hypothesen
  const base = { ratioScaled, ratioRaw };
  if (gap < 0.02) return { verdict: 'inconclusive', ...base, reason: 'Multiplikator ~1, Hypothesen ununterscheidbar' };
  if (Math.min(dScaled, dRaw) > gap)
    return { verdict: 'inconclusive', ...base, reason: 'beide Hypothesen weit daneben (Abweichung > Einheiteneffekt)' };
  if (Math.abs(dScaled - dRaw) < gap / 3)
    return { verdict: 'inconclusive', ...base, reason: 'kein klarer Sieger' };
  return { verdict: dScaled < dRaw ? 'scaled' : 'raw', ...base, reason: '' };
};

/** Underlyings nach max. Liquidität ihrer Token (Messung 5, Top ~40). */
export const topUnderlyings = (
  tokens: JupiterToken[],
  n: number,
): { ticker: string; liquidity: number; symbols: string[] }[] => {
  const agg = new Map<string, { liquidity: number; symbols: string[] }>();
  for (const t of tokens) {
    const p = parseSuffix(t.symbol);
    if (!p) continue;
    const e = agg.get(p.ticker) ?? { liquidity: 0, symbols: [] };
    e.liquidity = Math.max(e.liquidity, t.liquidity ?? 0);
    e.symbols.push(t.symbol);
    agg.set(p.ticker, e);
  }
  return [...agg.entries()]
    .map(([ticker, e]) => ({ ticker, ...e }))
    .sort((a, b) => b.liquidity - a.liquidity)
    .slice(0, n);
};

/**
 * Basis-Ticker aus dem Pyth-Symbol ("Equity.US.NFLX/USD" -> "NFLX").
 * GEMESSENER BEFUND (31.08.2026): Hermes /v2/price_feeds liefert KEIN
 * attributes.base — shared clients/pyth.ts mappt ein nicht existentes Feld,
 * baseSymbol ist deshalb immer ''. Bis zum Fix wird hier aus attributes.symbol
 * abgeleitet (das Feld existiert).
 */
export const baseFromPythSymbol = (symbol: string): string | null =>
  /^Equity\.[A-Z]+\.(.+)\/USD$/.exec(symbol)?.[1] ?? null;

/**
 * Exakter base-Match aus der Hermes-Feed-Suche; null wenn keiner passt.
 * Klassen-Aktien-Notation wird normalisiert: Jupiter "BRK.B" = Pyth "BRK-B"
 * (gemessen 31.08.2026) — nur Separatoren, keine Fuzzy-Suche.
 */
export const exactBaseMatch = (feeds: PythFeedMeta[], ticker: string): PythFeedMeta | null => {
  const norm = (s: string) => s.toUpperCase().replace(/[.-]/g, '');
  return (
    feeds.find((f) => {
      const base = f.baseSymbol || baseFromPythSymbol(f.symbol);
      return base != null && norm(base) === norm(ticker);
    }) ?? null
  );
};
