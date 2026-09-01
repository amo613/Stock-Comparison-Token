// Reine Chart-Daten-Logik (getestet): DB-/API-Serien -> LivelinePoints
// (UNIX-SEKUNDEN!), Spread-Serie in bp, Zeitfenster-Mapping.
import type { LivelinePoint, WindowOption } from 'liveline';
import type { ChartRange } from '../../lib/chart-range.ts';

export interface RefPoint {
  time: number; // UNIX-Sekunden
  value: number; // Aktienkurs (= skalierter fairer Wert)
  stale: boolean;
}

export interface ChartTokenDto {
  tokenId: number;
  symbol: string | null;
  issuerSlug: string; // Serienfarbe via ISSUER_COLOR
  points: LivelinePoint[]; // value = skalierter Preis
}

export interface ChartDto {
  tokens: ChartTokenDto[];
  reference: RefPoint[];
  /** Quelle der jüngsten Referenzzeile ('pyth' | 'finnhub'), null ohne Referenz */
  refSource: string | null;
}

export const toUnixSeconds = (ts: string | Date): number =>
  Math.floor(new Date(ts).getTime() / 1000);

export const toPoints = (points: { ts: string | Date; priceScaled: number }[]): LivelinePoint[] =>
  points.map((p) => ({ time: toUnixSeconds(p.ts), value: p.priceScaled }));

export const toRefPoints = (
  reference: { ts: string | Date; price: number; isStale: boolean }[],
): RefPoint[] =>
  reference.map((r) => ({ time: toUnixSeconds(r.ts), value: r.price, stale: r.isStale }));

/**
 * Spread in bp je Tokenpunkt gegen den letzten Referenzpunkt <= t (Step-
 * Interpolation). Stale oder fehlende Referenz => Punkt entfällt (plan.md:
 * kein Spread bei stale — NULL, nie 0). Beide Serien aufsteigend nach time.
 */
export const spreadPoints = (points: LivelinePoint[], reference: RefPoint[]): LivelinePoint[] => {
  const out: LivelinePoint[] = [];
  let i = 0;
  let current: RefPoint | undefined;
  for (const p of points) {
    while (i < reference.length) {
      const r = reference[i];
      if (!r || r.time > p.time) break;
      current = r;
      i++;
    }
    if (!current || current.stale || current.value <= 0) continue;
    out.push({ time: p.time, value: (p.value / current.value - 1) * 10_000 });
  }
  return out;
};

/**
 * Option 1+3 (Armin, 01.09.2026): Serien OHNE Punkte im sichtbaren Fenster
 * bekommen den letzten bekannten Stand als gedimmte Flatline (zwei
 * synthetische Punkte an den Fensterrändern) plus Hinweistext — statt
 * stiller Leere. Liefert null, wenn echte Punkte im Fenster liegen oder
 * kein letzter Stand existiert (dann ehrlich nichts zeichnen).
 */
export const flatlineForWindow = (
  points: LivelinePoint[],
  windowSecs: number,
  nowSecs: number,
  lastKnownValue: number | null,
): LivelinePoint[] | null => {
  const from = nowSecs - windowSecs;
  if (points.some((p) => p.time >= from)) return null;
  if (lastKnownValue == null || !(lastKnownValue > 0)) return null;
  // DICHT (~60 Punkte): livelines Renderer zeichnet eine Serie nur, wenn pro
  // Frame >= 2 Punkte im wandernden Fenster liegen — zwei Randpunkte fallen
  // binnen Sekunden raus (Leer-Zustand trotz Daten, gesehen 01.09.2026).
  const step = Math.max(1, Math.floor(windowSecs / 60));
  const out: LivelinePoint[] = [];
  for (let t = from; t <= nowSecs; t += step) out.push({ time: t, value: lastKnownValue });
  return out;
};

// Zeitfenster-Buttons (liveline windows-Prop). secs steuert das sichtbare
// Fenster; rangeForWindow mappt auf den API-range-Parameter.
const DAY_S = 86_400;
export const ALL_SECS = 10 * 365 * DAY_S;

export const CHART_WINDOWS: WindowOption[] = [
  { label: '1h', secs: 3_600 },
  { label: '1T', secs: DAY_S },
  { label: '1W', secs: 7 * DAY_S },
  { label: '1M', secs: 30 * DAY_S },
  { label: 'Alle', secs: ALL_SECS },
];

export const rangeForWindow = (secs: number): ChartRange => {
  if (secs <= 3_600) return '1h';
  if (secs <= DAY_S) return '1d';
  if (secs <= 7 * DAY_S) return '1w';
  if (secs <= 30 * DAY_S) return '1mo';
  return 'all';
};

/**
 * Ref-Stale-Zustand aus Live-Nachrichten: die jüngste Nachricht (ISO-ts,
 * lexikographisch vergleichbar) gewinnt; ohne Nachrichten gilt der
 * Server-Zustand (token_latest.ref_is_stale).
 */
export const latestRefStale = (
  messages: Iterable<{ ts: string; refIsStale: boolean }>,
  fallback: boolean,
): boolean => {
  let stale = fallback;
  let newest = '';
  for (const m of messages) {
    if (m.ts > newest) {
      newest = m.ts;
      stale = m.refIsStale;
    }
  }
  return stale;
};

// Payload von GET /api/underlyings/[ticker]/chart (bzw. serverseitig direkt
// aus getChartSeries + scaleSeries) — eine Mapping-Funktion für beide Seiten.
export interface ChartApiPayload {
  tokens: {
    tokenId: number;
    symbol: string | null;
    points: { ts: string | Date; priceScaled: number }[];
  }[];
  reference: { ts: string | Date; price: number; isStale: boolean; source?: string }[];
}

/**
 * API-Payload -> ChartDto. `slugByTokenId` enthält NUR Chart-Tokens
 * (kein Gehebelt — Kategorien nie mischen); unbekannte Tokens fallen raus.
 */
export const mapChartPayload = (
  payload: ChartApiPayload,
  slugByTokenId: Record<number, string>,
): ChartDto => ({
  tokens: payload.tokens.flatMap((t) => {
    const issuerSlug = slugByTokenId[t.tokenId];
    if (issuerSlug == null) return [];
    return [{ tokenId: t.tokenId, symbol: t.symbol, issuerSlug, points: toPoints(t.points) }];
  }),
  reference: toRefPoints(payload.reference),
  refSource: payload.reference[payload.reference.length - 1]?.source ?? null,
});

/** Aktuelle Referenzquelle: jüngste Live-Nachricht gewinnt, sonst Fetch-Stand. */
export const latestRefSource = (
  messages: Iterable<{ ts: string; refSource?: string | null }>,
  fallback: string | null,
): string | null => {
  let source = fallback;
  let newest = '';
  for (const m of messages) {
    if (m.refSource !== undefined && m.ts > newest) {
      newest = m.ts;
      source = m.refSource;
    }
  }
  return source;
};
