// Perp-Pilotmärkte (PERP-CONCEPT.md Kapitel 4 D, V1) idempotent anlegen —
// Upsert per id, status bleibt unangetastet (Admin). Fehlende Stammdaten
// werden übersprungen und geloggt, nie geraten:
//   npx tsx scripts/seed-perp-markets.ts
import { and, eq } from 'drizzle-orm';
import { createDb } from '@ssc/shared/db/client';
import { perpMarket, token, underlying } from '@ssc/shared/db/schema';

// M1: Index-Perps auf Underlyings (Hebel 5x RTH / 2x sonst)
const M1: [id: number, ticker: string][] = [
  [1, 'TSLA'],
  [2, 'NVDA'],
  [3, 'SPY'],
  [4, 'QQQ'],
  [5, 'AAPL'],
  [6, 'MSTR'],
  [7, 'SPCX'], // SpaceX, NASDAQ seit 12.06.2026 — vorher Composite-Markt 21 (pausiert, bleibt als Historie)
];
// M2: Konvergenz auf den Wrapper (2x), Underlying = das des Wrappers
const M2: [id: number, symbol: string, tokenSymbol: string][] = [
  [11, 'CV-SPYX', 'SPYx'],
  [12, 'CV-NVDAX', 'NVDAx'],
  [13, 'CV-TSLAX', 'TSLAx'],
  [14, 'CV-SPCXX', 'SPCXx'],
];
// M3: Pre-IPO-Composite (2x), kein Wrapper-Token — derzeit leer (Kandidat: ANTHROPIC).
// Markt 21 war der SPCX-Composite vor dem IPO; er wird hier nicht mehr angefasst.
const M3: [id: number, ticker: string][] = [];

const db = createDb();
type Row = typeof perpMarket.$inferInsert;
const rows: Row[] = [];

const underlyingId = async (ticker: string): Promise<number | null> => {
  const hits = await db
    .select({ id: underlying.id })
    .from(underlying)
    .where(and(eq(underlying.ticker, ticker), eq(underlying.isActive, true)));
  if (hits.length !== 1) {
    console.warn(`skip ${ticker}: ${hits.length} aktive Underlyings (erwartet genau 1)`);
    return null;
  }
  return hits[0]!.id;
};

for (const [id, ticker] of M1) {
  const u = await underlyingId(ticker);
  if (u == null) continue;
  rows.push({ id, symbol: ticker, marketType: 'index', underlyingId: u, tokenId: null, maxLeverageOpenX10: 50, maxLeverageClosedX10: 20 });
}
for (const [id, symbol, tokenSymbol] of M2) {
  const hits = await db
    .select({ id: token.id, underlyingId: token.underlyingId })
    .from(token)
    .where(and(eq(token.symbol, tokenSymbol), eq(token.isActive, true), eq(token.mappingConfirmed, true)));
  const t = hits[0];
  if (hits.length !== 1 || t?.underlyingId == null) {
    console.warn(`skip ${symbol}: ${hits.length} aktive, bestätigte Token '${tokenSymbol}' (erwartet genau 1 mit Underlying)`);
    continue;
  }
  rows.push({ id, symbol, marketType: 'convergence', underlyingId: t.underlyingId, tokenId: t.id, maxLeverageOpenX10: 20, maxLeverageClosedX10: 20 });
}
for (const [id, ticker] of M3) {
  const u = await underlyingId(ticker);
  if (u == null) continue;
  rows.push({ id, symbol: ticker, marketType: 'pre_ipo', underlyingId: u, tokenId: null, maxLeverageOpenX10: 20, maxLeverageClosedX10: 20 });
}

for (const row of rows) {
  await db
    .insert(perpMarket)
    .values(row)
    .onConflictDoUpdate({
      target: perpMarket.id,
      set: {
        symbol: row.symbol,
        marketType: row.marketType,
        underlyingId: row.underlyingId,
        tokenId: row.tokenId ?? null,
        maxLeverageOpenX10: row.maxLeverageOpenX10,
        maxLeverageClosedX10: row.maxLeverageClosedX10,
      },
    });
}
console.log(`seeded ${rows.length} perp markets: ${rows.map((r) => `${r.id}=${r.symbol}`).join(', ')}`);
