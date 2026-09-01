// Datenmapping der Übersicht: listUnderlyings + tokensForUnderlyings -> eine
// Tabellenzeile je Underlying. Pure Funktion, getestet. numeric-Spalten aus
// der DB sind Strings; null bleibt null (nie 0 erfinden).

import type { Tradability } from './params.ts';

// Strukturelle Teilmengen der Query-Ergebnisse (Drizzle-Rows sind Supersets).
export interface OverviewUnderlying {
  id: number;
  ticker: string;
  name: string;
  issuerCount: number;
}

export interface OverviewTokenRow {
  token: { underlyingId: number | null; tradability: Tradability };
  issuer: { slug: string; name: string };
  latest: {
    priceScaled: string | null;
    srcUpdatedAt: Date | null;
    spreadVsFairBps: number | null;
    liquidityUsd: string | null;
    volume24hUsd: string | null;
  } | null;
}

export interface OverviewRow {
  ticker: string;
  name: string;
  issuerCount: number;
  issuers: { slug: string; name: string }[]; // distinct, in Token-Reihenfolge
  priceScaled: string | null; // frischester Wrapper-Preis (max srcUpdatedAt)
  priceAge: Date | null; // dessen srcUpdatedAt (Alters-Badge)
  spreadBps: number | null; // kleinster |spread| der Wrapper, Vorzeichen erhalten
  spreadMinBps: number | null; // Spannweite über alle Wrapper mit Spread
  spreadMaxBps: number | null;
  spreadCount: number;
  liquidityUsd: number | null; // max über Wrapper
  volume24hUsd: number | null; // Summe über Wrapper
  tradability: Tradability | null; // beste Ampel des Underlyings
}

const AMPEL_ORDER: Tradability[] = ['liquid', 'illiquid', 'issuer_only', 'dead'];

const num = (v: string | null | undefined): number | null => {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export const buildOverviewRows = (
  underlyings: OverviewUnderlying[],
  tokenRows: OverviewTokenRow[],
): OverviewRow[] => {
  const byUnderlying = new Map<number, OverviewTokenRow[]>();
  for (const row of tokenRows) {
    const id = row.token.underlyingId;
    if (id == null) continue;
    const list = byUnderlying.get(id) ?? [];
    list.push(row);
    byUnderlying.set(id, list);
  }

  return underlyings.map((u) => {
    const rows = byUnderlying.get(u.id) ?? [];

    const issuers: { slug: string; name: string }[] = [];
    for (const r of rows) {
      if (!issuers.some((i) => i.slug === r.issuer.slug)) issuers.push(r.issuer);
    }

    // Frischester Wrapper-Preis (Preis ohne srcUpdatedAt zählt als ältester).
    let priceScaled: string | null = null;
    let priceAge: Date | null = null;
    let bestTs = -Infinity;
    for (const r of rows) {
      if (r.latest?.priceScaled == null) continue;
      const ts = r.latest.srcUpdatedAt?.getTime() ?? -Infinity;
      if (priceScaled === null || ts > bestTs) {
        priceScaled = r.latest.priceScaled;
        priceAge = r.latest.srcUpdatedAt;
        bestTs = ts;
      }
    }

    let spreadBps: number | null = null;
    let spreadMinBps: number | null = null;
    let spreadMaxBps: number | null = null;
    let spreadCount = 0;
    for (const r of rows) {
      const s = r.latest?.spreadVsFairBps;
      if (s == null) continue;
      spreadCount += 1;
      if (spreadBps === null || Math.abs(s) < Math.abs(spreadBps)) spreadBps = s;
      if (spreadMinBps === null || s < spreadMinBps) spreadMinBps = s;
      if (spreadMaxBps === null || s > spreadMaxBps) spreadMaxBps = s;
    }

    let liquidityUsd: number | null = null;
    let volume24hUsd: number | null = null;
    for (const r of rows) {
      const liq = num(r.latest?.liquidityUsd);
      if (liq != null && (liquidityUsd === null || liq > liquidityUsd)) liquidityUsd = liq;
      const vol = num(r.latest?.volume24hUsd);
      if (vol != null) volume24hUsd = (volume24hUsd ?? 0) + vol;
    }

    let tradability: Tradability | null = null;
    for (const r of rows) {
      if (tradability === null || AMPEL_ORDER.indexOf(r.token.tradability) < AMPEL_ORDER.indexOf(tradability)) {
        tradability = r.token.tradability;
      }
    }

    return {
      ticker: u.ticker,
      name: u.name,
      issuerCount: u.issuerCount,
      issuers,
      priceScaled,
      priceAge,
      spreadBps,
      spreadMinBps,
      spreadMaxBps,
      spreadCount,
      liquidityUsd,
      volume24hUsd,
      tradability,
    };
  });
};
