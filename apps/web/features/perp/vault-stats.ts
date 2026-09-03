// Vault-Kennzahlen aus Snapshots (PERP-CONCEPT A.5, rein und getestet): 7d-APR NUR aus
// Fees, die tatsächlich bei LPs landen — E8-Fee-Topf (Akkumulator je Anteil) und Borrow-
// Fees (100 % in owned). Liquidations-Penalties (Keeper/Insurance) zählen nicht.
// „Vergangenheitsbasiert, keine Zusage" — und unter einem Tag Historie ehrlich null.
import type { LivelinePoint } from 'liveline';

export interface SnapshotLike {
  ts: Date;
  navUsd: number;
  sharePrice: number;
  accFeePerShare: string; // × 1e12, exakt
  cumBorrowFeesUsd: number;
}

export const APR_WINDOW_DAYS = 7;
export const MIN_SPAN_DAYS = 1;
const FEE_ACC_SCALE = 1e12;
const DAY_MS = 86_400_000;

export interface LpApr {
  /** annualisiert in %, aus dem Fenster hochgerechnet */
  aprPct: number;
  /** tatsächlich beobachtete Spanne in Tagen (≤ APR_WINDOW_DAYS) */
  spanDays: number;
  feeYieldPct: number;
  borrowYieldPct: number;
}

/** null, solange die Historie kürzer als MIN_SPAN_DAYS ist oder der Vault leer war. */
export const lpApr = (points: SnapshotLike[], nowMs: number): LpApr | null => {
  const from = nowMs - APR_WINDOW_DAYS * DAY_MS;
  const inWindow = points.filter((p) => p.ts.getTime() >= from);
  const first = inWindow[0];
  const last = inWindow[inWindow.length - 1];
  if (!first || !last || first === last) return null;
  const spanDays = (last.ts.getTime() - first.ts.getTime()) / DAY_MS;
  if (spanDays < MIN_SPAN_DAYS) return null;
  const avg = (f: (p: SnapshotLike) => number) => inWindow.reduce((s, p) => s + f(p), 0) / inWindow.length;
  const avgSharePrice = avg((p) => p.sharePrice);
  const avgNav = avg((p) => p.navUsd);
  if (!(avgSharePrice > 0) || !(avgNav > 0)) return null;
  // Fee-Topf: Δ Akkumulator = USDC je Anteil (auf den Anteilspreis bezogen), Borrow: Δ kumuliert auf den NAV.
  const feePerShare = Number(BigInt(last.accFeePerShare) - BigInt(first.accFeePerShare)) / FEE_ACC_SCALE;
  const feeYield = feePerShare / avgSharePrice;
  const borrowYield = (last.cumBorrowFeesUsd - first.cumBorrowFeesUsd) / avgNav;
  const annualize = (y: number) => (y / spanDays) * 365 * 100;
  return { aprPct: annualize(feeYield + borrowYield), spanDays, feeYieldPct: annualize(feeYield), borrowYieldPct: annualize(borrowYield) };
};

export const navSeries = (points: SnapshotLike[]): LivelinePoint[] =>
  points.map((p) => ({ time: Math.floor(p.ts.getTime() / 1000), value: p.navUsd }));

export const sharePriceSeries = (points: SnapshotLike[]): LivelinePoint[] =>
  points.map((p) => ({ time: Math.floor(p.ts.getTime() / 1000), value: p.sharePrice }));
