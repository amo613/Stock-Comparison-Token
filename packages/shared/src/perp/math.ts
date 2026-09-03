// Perp-Mathematik für Web (Trade-Panel, Positionen, Vault) und Worker (Keeper) —
// EXAKT die Formeln und Rundungen des Programms (programs/perp/src/utils/*.rs),
// in bigint mit derselben e6-Skala. Rundung immer pro Vault (Kapitel 1 §5.1):
// Trader zahlt AUF, Trader erhält AB. Getestet gegen die Handzahlen der
// LiteSVM-Suite (tests/perp/perp.test.ts) — Panel und Chain dürfen nie auseinanderlaufen.
import { BPS, E6, SESSION, SIDE } from './constants.ts';

export const RATE_SCALE = 1_000_000_000_000n;
export const BORROW_DENOM = 3_600n * 100n * 10_000n * 10_000n;
export const FEE_ACC_SCALE = 1_000_000_000_000n;
/** Kapitel 3: Open-Fee-Floor 0,10 USDC (constants.rs OPEN_FEE_FLOOR_USD). */
export const OPEN_FEE_FLOOR_USD = 100_000n;

export const mulDivFloor = (a: bigint, b: bigint, c: bigint): bigint => (a * b) / c;
export const mulDivCeil = (a: bigint, b: bigint, c: bigint): bigint => {
  const p = a * b;
  return p / c + (p % c === 0n ? 0n : 1n);
};
export const notionalFloor = (sizeUnits: bigint, price: bigint): bigint => mulDivFloor(sizeUnits, price, E6);
export const notionalCeil = (sizeUnits: bigint, price: bigint): bigint => mulDivCeil(sizeUnits, price, E6);
export const bpsCeil = (amount: bigint, bps: number): bigint => mulDivCeil(amount, BigInt(bps), BPS);
export const bpsFloor = (amount: bigint, bps: number): bigint => mulDivFloor(amount, BigInt(bps), BPS);

/** Parameter eines Markts, wie sie on-chain liegen (Untermenge von state.rs Market). */
export interface MarketParamsLike {
  initialMarginRthBps: number;
  initialMarginOffhoursBps: number;
  maintenanceMarginBps: number;
  openFeeBps: number;
  closeFeeBps: number;
  liqFeeBps: number;
  reserveBps: number;
  maxImpactBps: number;
  impactScalarUsd: bigint;
  minPositionUsd: bigint;
  maxPositionUsd: bigint;
  minCollateralUsd: bigint;
  borrowRateHrCbps: number;
  /** Kapitel 3 Regel 9: Earnings-Override (0 = keins) mit Ablauf (Unix-Sekunden, exklusiv) */
  overrideInitialMarginBps: number;
  overrideUntilTs: number;
  /** OI-Cap je Seite und Netto-Skew-Cap (0 = aus) relativ zum LP-Kapital (§4.8, Kapitel 3) */
  maxOiShareBps: number;
  maxSkewBps: number;
}

// ---- Caps (Spiegel von utils/vault.rs check_caps) ------------------------------

export interface CapsLike {
  ownedLiquidityUsd: bigint;
  insuranceUsd: bigint;
  totalLockedUsd: bigint;
  maxUtilizationOpenBps: number;
  longCostUsd: bigint;
  shortCostUsd: bigint;
}

export type CapRejection = 'oi_cap' | 'skew_cap' | 'vault_utilization';

/** Kapitel 3 Vorsichtsmodus: Insurance < 1 % des LP-Kapitals ⇒ OI- und Skew-Cap halbiert. */
export const cautionMode = (c: Pick<CapsLike, 'ownedLiquidityUsd' | 'insuranceUsd'>): boolean => c.insuranceUsd * BPS < c.ownedLiquidityUsd * 100n;

/**
 * Caps NACH dem geplanten Open (Programm prüft nach Aggregat-Update und sync_locked):
 * OI je Seite, Netto-Skew (0 = aus), Vault-Auslastung. null = alles hält.
 */
export const checkCaps = (
  side: number,
  costDelta: bigint,
  lockedDelta: bigint,
  c: CapsLike,
  p: Pick<MarketParamsLike, 'maxOiShareBps' | 'maxSkewBps'>,
): CapRejection | null => {
  const divisor = cautionMode(c) ? 2n : 1n;
  const long = c.longCostUsd + (side === SIDE.LONG ? costDelta : 0n);
  const short = c.shortCostUsd + (side === SIDE.SHORT ? costDelta : 0n);
  if ((side === SIDE.LONG ? long : short) > bpsFloor(c.ownedLiquidityUsd, p.maxOiShareBps) / divisor) return 'oi_cap';
  const skew = long > short ? long - short : short - long;
  if (p.maxSkewBps > 0 && skew > bpsFloor(c.ownedLiquidityUsd, p.maxSkewBps) / divisor) return 'skew_cap';
  if (c.totalLockedUsd + lockedDelta > bpsFloor(c.ownedLiquidityUsd, c.maxUtilizationOpenBps)) return 'vault_utilization';
  return null;
};

/** impact_bps = ⌈notional / impact_scalar⌉; null, wenn über dem Deckel (Programm: ImpactTooLarge). */
export const impactBps = (notionalUsd: bigint, p: Pick<MarketParamsLike, 'impactScalarUsd' | 'maxImpactBps'>): number | null => {
  if (p.impactScalarUsd <= 0n) return null;
  const bps = Number((notionalUsd + p.impactScalarUsd - 1n) / p.impactScalarUsd);
  return bps <= p.maxImpactBps ? bps : null;
};

/** Exec-Preis gegen den Trader: worseUp ⇒ nach oben (Long-Open, Short-Close), sonst nach unten. */
export const execPrice = (indexPrice: bigint, impact: number, worseUp: boolean): bigint =>
  worseUp ? mulDivCeil(indexPrice, BPS + BigInt(impact), BPS) : mulDivFloor(indexPrice, BPS - BigInt(impact), BPS);

/** Long: ⌊S×P⌋ − cost · Short: cost − ⌈S×P⌉ */
export const pnl = (side: number, sizeUnits: bigint, costUsd: bigint, price: bigint): bigint =>
  side === SIDE.LONG ? notionalFloor(sizeUnits, price) - costUsd : costUsd - notionalCeil(sizeUnits, price);

export const equity = (collateralUsd: bigint, pnlUsd: bigint): bigint => collateralUsd + pnlUsd;

type MarginParams = Pick<MarketParamsLike, 'initialMarginRthBps' | 'initialMarginOffhoursBps' | 'overrideInitialMarginBps' | 'overrideUntilTs'>;

/** Initial-Margin-Satz wie margin.rs: Regime nach Session, angehoben durch ein laufendes Earnings-Override. */
export const initialMarginBps = (session: number, p: MarginParams, nowSec: number): number => {
  const sessionBps = session === SESSION.RTH ? p.initialMarginRthBps : p.initialMarginOffhoursBps;
  return p.overrideInitialMarginBps > 0 && nowSec < p.overrideUntilTs ? Math.max(sessionBps, p.overrideInitialMarginBps) : sessionBps;
};

/** Läuft gerade ein Earnings-Override, das den Hebel dieser Session tatsächlich senkt? */
export const overrideActive = (session: number, p: MarginParams, nowSec: number): boolean =>
  p.overrideInitialMarginBps > 0 &&
  nowSec < p.overrideUntilTs &&
  p.overrideInitialMarginBps > (session === SESSION.RTH ? p.initialMarginRthBps : p.initialMarginOffhoursBps);

/** Initial Margin auf die Kostenbasis. */
export const initialMarginRequired = (costUsd: bigint, session: number, p: MarginParams, nowSec: number): bigint =>
  bpsCeil(costUsd, initialMarginBps(session, p, nowSec));

export const maintenanceRequired = (sizeUnits: bigint, price: bigint, p: Pick<MarketParamsLike, 'maintenanceMarginBps'>): bigint =>
  bpsCeil(notionalCeil(sizeUnits, price), p.maintenanceMarginBps);

/** Maximaler Eröffnungs-Hebel in Zehntel-x (5x RTH bei 2000 bp, 2x bei 5000 bp, 3x im Earnings-Fenster). */
export const maxLeverageX10 = (session: number, p: MarginParams, nowSec: number): number =>
  Math.floor(100_000 / initialMarginBps(session, p, nowSec));

/** Positionsgröße (Einheiten e6) für Einsatz × Hebel zum Index — abgerundet. */
export const sizeForCollateral = (collateralUsd: bigint, leverageX10: number, indexPrice: bigint): bigint =>
  indexPrice <= 0n ? 0n : (collateralUsd * BigInt(leverageX10) * E6) / (10n * indexPrice);

export interface OpenQuote {
  impactBps: number;
  execPrice: bigint;
  costDelta: bigint;
  openFee: bigint;
  /** Collateral nach Fee (die Margin, die im Konto landet) */
  collateralAfterFee: bigint;
  /** Reserve (K4) = ⌈collateral × reserve_bps⌉ */
  lockedUsd: bigint;
}

/** Spiegel von open_position: Impact, Exec-Preis, Kostenbasis (Long AUF, Short AB), Open-Fee. */
export const openQuote = (
  side: number,
  sizeUnits: bigint,
  collateralIn: bigint,
  indexPrice: bigint,
  p: MarketParamsLike,
): OpenQuote | null => {
  const impact = impactBps(notionalCeil(sizeUnits, indexPrice), p);
  if (impact == null) return null;
  const long = side === SIDE.LONG;
  const px = execPrice(indexPrice, impact, long);
  const costDelta = long ? notionalCeil(sizeUnits, px) : notionalFloor(sizeUnits, px);
  const feeByBps = bpsCeil(costDelta, p.openFeeBps);
  const openFee = feeByBps > OPEN_FEE_FLOOR_USD ? feeByBps : OPEN_FEE_FLOOR_USD;
  const collateralAfterFee = collateralIn - openFee;
  return {
    impactBps: impact,
    execPrice: px,
    costDelta,
    openFee,
    collateralAfterFee,
    lockedUsd: collateralAfterFee > 0n ? bpsCeil(collateralAfterFee, p.reserveBps) : 0n,
  };
};

export type OpenRejection =
  | 'impact_too_large'
  | 'fee_exceeds_collateral'
  | 'insufficient_margin'
  | 'position_too_small'
  | 'position_too_large'
  | 'collateral_too_small';

/** Bestehende Position derselben Seite: ein Open verschmilzt on-chain mit ihr (eine PDA je Markt, Wallet, Seite). */
export interface ExistingPosition {
  sizeUnits: bigint;
  costUsd: bigint;
  collateralUsd: bigint;
  lockedUsd: bigint;
}

/** Position NACH dem Open (Programm prüft Margin/Größen auf der Summe, nicht auf der Order). */
export interface MergedPosition {
  sizeUnits: bigint;
  costUsd: bigint;
  collateralUsd: bigint;
  lockedUsd: bigint;
  /** Zuwachs der Reserve (K4) — geht in den Vault-Auslastungs-Cap */
  lockedDelta: bigint;
}

export interface OpenMargin {
  quote: OpenQuote;
  merged: MergedPosition;
  equity: bigint;
  required: bigint;
}

/** Quote + verschmolzene Position + Margin-Lage — Grundlage für checkOpen und die Größenwahl. */
export const openMargin = (
  side: number,
  sizeUnits: bigint,
  collateralIn: bigint,
  indexPrice: bigint,
  session: number,
  p: MarketParamsLike,
  nowSec: number,
  existing?: ExistingPosition | null,
): OpenMargin | null => {
  const quote = openQuote(side, sizeUnits, collateralIn, indexPrice, p);
  if (!quote) return null;
  const size = (existing?.sizeUnits ?? 0n) + sizeUnits;
  const costUsd = (existing?.costUsd ?? 0n) + quote.costDelta;
  const collateralUsd = (existing?.collateralUsd ?? 0n) + quote.collateralAfterFee;
  const lockedUsd = collateralUsd > 0n ? bpsCeil(collateralUsd, p.reserveBps) : 0n;
  const merged: MergedPosition = { sizeUnits: size, costUsd, collateralUsd, lockedUsd, lockedDelta: lockedUsd - (existing?.lockedUsd ?? 0n) };
  return {
    quote,
    merged,
    equity: equity(collateralUsd, pnl(side, size, costUsd, indexPrice)),
    required: initialMarginRequired(costUsd, session, p, nowSec),
  };
};

/** Dieselben Guards wie das Programm (auf der verschmolzenen Position) — die UI sagt VOR dem Klick, woran es scheitern würde. */
export const checkOpen = (
  side: number,
  sizeUnits: bigint,
  collateralIn: bigint,
  indexPrice: bigint,
  session: number,
  p: MarketParamsLike,
  nowSec: number,
  existing?: ExistingPosition | null,
): { ok: true; quote: OpenQuote; merged: MergedPosition } | { ok: false; reason: OpenRejection } => {
  const m = openMargin(side, sizeUnits, collateralIn, indexPrice, session, p, nowSec, existing);
  if (!m) return { ok: false, reason: 'impact_too_large' };
  if (m.merged.collateralUsd < 0n) return { ok: false, reason: 'fee_exceeds_collateral' };
  if (m.equity < m.required) return { ok: false, reason: 'insufficient_margin' };
  if (m.merged.costUsd < p.minPositionUsd) return { ok: false, reason: 'position_too_small' };
  if (m.merged.costUsd > p.maxPositionUsd) return { ok: false, reason: 'position_too_large' };
  if (m.merged.collateralUsd < p.minCollateralUsd) return { ok: false, reason: 'collateral_too_small' };
  return { ok: true, quote: m.quote, merged: m.merged };
};

/**
 * Liquidationspreis (ohne künftige Borrow-Fees): Equity = Maintenance.
 * Long:  coll + S·P − cost = mm·S·P  ⇒ P = (cost − coll) / (S·(1 − mm))
 * Short: coll + cost − S·P = mm·S·P  ⇒ P = (coll + cost) / (S·(1 + mm))
 * null, wenn keine Größe oder (Long) kein Verlust-Szenario existiert.
 */
export const liquidationPrice = (
  side: number,
  sizeUnits: bigint,
  costUsd: bigint,
  collateralUsd: bigint,
  maintenanceMarginBps: number,
): bigint | null => {
  if (sizeUnits <= 0n) return null;
  const mm = BigInt(maintenanceMarginBps);
  if (side === SIDE.LONG) {
    const num = costUsd - collateralUsd;
    if (num <= 0n) return null;
    // P·S/E6 = num / (1 − mm/BPS)  ⇒  P = num·E6·BPS / (S·(BPS − mm))
    return mulDivCeil(num * E6, BPS, sizeUnits * (BPS - mm));
  }
  return mulDivFloor((collateralUsd + costUsd) * E6, BPS, sizeUnits * (BPS + mm));
};

export interface CloseQuote {
  execPrice: bigint;
  costClosed: bigint;
  collateralClosed: bigint;
  pnl: bigint;
  /** auf die anteilige Reserve (K4) gedeckelt */
  pnlCapped: bigint;
  closeFee: bigint;
  /** was der Trader erhält: anteiliges Collateral − Verlust − Fee (+ Gewinn) */
  payout: bigint;
  full: boolean;
}

/** Spiegel von close_position (Impact gegen den Trader, anteilige Basis, Cap auf Reserve). */
export const closeQuote = (
  position: { side: number; sizeUnits: bigint; costUsd: bigint; collateralUsd: bigint; lockedUsd: bigint },
  sizeToClose: bigint,
  indexPrice: bigint,
  p: MarketParamsLike,
): CloseQuote | null => {
  const size = sizeToClose === 0n ? position.sizeUnits : sizeToClose;
  if (size <= 0n || size > position.sizeUnits) return null;
  const full = size === position.sizeUnits;
  const long = position.side === SIDE.LONG;
  const impact = impactBps(notionalCeil(size, indexPrice), p);
  if (impact == null) return null;
  const px = execPrice(indexPrice, impact, !long);
  const costClosed = full ? position.costUsd : mulDivFloor(position.costUsd, size, position.sizeUnits);
  const collateralClosed = full ? position.collateralUsd : mulDivFloor(position.collateralUsd, size, position.sizeUnits);
  const lockedClosed = full ? position.lockedUsd : mulDivFloor(position.lockedUsd, size, position.sizeUnits);
  const raw = pnl(position.side, size, costClosed, px);
  const capped = raw < lockedClosed ? raw : lockedClosed;
  const execNotional = long ? notionalFloor(size, px) : notionalCeil(size, px);
  const closeFee = bpsCeil(execNotional, p.closeFeeBps);
  const loss = capped < 0n ? -capped : 0n;
  const gain = capped > 0n ? capped : 0n;
  const payout = collateralClosed - loss - closeFee + gain;
  return { execPrice: px, costClosed, collateralClosed, pnl: raw, pnlCapped: capped, closeFee, payout, full };
};

/** Borrow-Rate in bp je Stunde bei gegebener Auslastung (linear, wie borrow.rs). */
export const borrowRateBpsPerHour = (rateHrCbps: number, utilizationBps: number): number =>
  (rateHrCbps * utilizationBps) / 10_000 / 100;

// ---- Vault / LP (Spiegel von utils/vault.rs) --------------------------------

export interface VaultLike {
  ownedLiquidityUsd: bigint;
  totalLockedUsd: bigint;
  tradersPnlCache: bigint;
  totalShares: bigint;
  feePoolUsd: bigint;
  accFeePerShare: bigint;
  maxUtilizationOpenBps: number;
  maxUtilizationWithdrawBps: number;
}

export const utilizationBps = (v: Pick<VaultLike, 'ownedLiquidityUsd' | 'totalLockedUsd'>): number =>
  v.ownedLiquidityUsd === 0n ? 0 : Number((v.totalLockedUsd * BPS) / v.ownedLiquidityUsd);

export const navUsd = (v: Pick<VaultLike, 'ownedLiquidityUsd' | 'tradersPnlCache'>): bigint =>
  v.ownedLiquidityUsd - v.tradersPnlCache;

/** Anteilspreis × 1e6 (1e6 ohne Anteile). */
export const sharePriceE6 = (v: VaultLike): bigint => {
  if (v.totalShares === 0n) return E6;
  const nav = navUsd(v);
  return nav <= 0n ? 0n : (nav * E6) / v.totalShares;
};

/** Spiegel von deposit_lp: Anteile zum NAV; null = Vault insolvent (nav ≤ 0 bei bestehenden Anteilen ⇒ Programm lehnt ab). */
export const sharesForDeposit = (amountUsd: bigint, v: VaultLike): bigint | null => {
  if (v.totalShares === 0n) return amountUsd;
  const nav = navUsd(v);
  return nav > 0n ? mulDivFloor(amountUsd, v.totalShares, nav) : null;
};

export const WITHDRAW_FEE_BPS = 10;

export interface WithdrawQuote {
  gross: bigint;
  fee: bigint;
  payout: bigint;
  /** freies Kapital (owned − locked) */
  free: bigint;
  /** ob das Withdraw-Gate (Auslastung danach ≤ max_utilization_withdraw) hält */
  withinGate: boolean;
}

/** Spiegel von withdraw_lp: Brutto zum NAV, 10 bp bleiben im Vault, Free-Liquidity-Guard + Gate. */
export const withdrawQuote = (shares: bigint, v: VaultLike): WithdrawQuote | null => {
  if (shares <= 0n || v.totalShares === 0n || shares > v.totalShares) return null;
  const nav = navUsd(v);
  if (nav <= 0n) return null;
  const gross = mulDivFloor(shares, nav, v.totalShares);
  const fee = bpsCeil(gross, WITHDRAW_FEE_BPS);
  const payout = gross - fee;
  const free = v.ownedLiquidityUsd > v.totalLockedUsd ? v.ownedLiquidityUsd - v.totalLockedUsd : 0n;
  const ownedAfter = v.ownedLiquidityUsd - payout;
  const withinGate =
    payout <= free && v.totalLockedUsd * BPS <= ownedAfter * BigInt(v.maxUtilizationWithdrawBps);
  return { gross, fee, payout, free, withinGate };
};

/** Abholbare LP-Fees (E8), abgerundet. */
export const pendingLpFees = (v: Pick<VaultLike, 'accFeePerShare'>, shares: bigint, checkpoint: bigint): bigint =>
  v.accFeePerShare <= checkpoint || shares === 0n ? 0n : (shares * (v.accFeePerShare - checkpoint)) / FEE_ACC_SCALE;

/** Wert einer LP-Position zum aktuellen Anteilspreis. */
export const lpPositionValue = (shares: bigint, v: VaultLike): bigint => (shares * sharePriceE6(v)) / E6;
