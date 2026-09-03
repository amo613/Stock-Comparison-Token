// Trade-Panel-Rechnung (rein, getestet): Einsatz × Hebel → Größe, Quote nach
// Programm-Formeln (shared/perp/math), Liquidationspreis, Guards VOR dem Klick.
// Alle Beträge e6-bigint; Prozentwerte nur für die Anzeige.
import {
  checkCaps,
  checkOpen,
  liquidationPrice,
  maxLeverageX10,
  openMargin,
  pnl,
  sizeForCollateral,
  type CapRejection,
  type CapsLike,
  type ExistingPosition,
  type MarketParamsLike,
  type MergedPosition,
  type OpenQuote,
  type OpenRejection,
} from '@ssc/shared/perp/math';
import { BPS, M2_OFFSET_E6, SESSION, SIDE } from '@ssc/shared/perp/constants';
import { pctDistance } from './amounts.ts';

export const LEVERAGE_STEPS_X10 = [10, 20, 30, 50] as const;

/** Default-Slippage für das Preislimit: ±50 bp um den erwarteten Exec-Preis. */
export const SLIPPAGE_BPS = 50;

export interface LeverageOption {
  x10: number;
  label: string;
  /** über dem Session-Cap (Börse zu ⇒ 2×) */
  disabled: boolean;
}

export const leverageOptions = (session: number, p: MarketParamsLike, nowSec: number): LeverageOption[] => {
  const cap = maxLeverageX10(session, p, nowSec);
  return LEVERAGE_STEPS_X10.map((x10) => ({ x10, label: `${x10 / 10}×`, disabled: x10 > cap }));
};

export interface TradePreview {
  sizeUnits: bigint;
  quote: OpenQuote | null;
  /** Position nach dem Open (bei bestehender Position derselben Seite: die Summe) */
  merged: MergedPosition | null;
  reason: OpenRejection | CapRejection | 'no_index' | 'no_collateral' | 'leverage_over_cap' | null;
  liquidationPrice: bigint | null;
  /** Abstand Index → Liquidation in % (negativ bei Long) */
  liquidationDistancePct: number | null;
  /** Preislimit für die Ix (Exec ± Slippage) */
  priceLimit: bigint;
}

/**
 * Größe für Einsatz × Hebel, die die Margin-Prüfung des Programms MIT Fee und Impact besteht:
 * am Cap (5× bei 20 % Margin) würde die naive Größe immer scheitern, weil die Fee vom
 * Collateral abgeht und der Impact die Kostenbasis anhebt. Skaliert die Größe auf das
 * Verhältnis Equity/Anforderung der VERSCHMOLZENEN Position (konvergiert in 1–2 Schritten);
 * bleibt es unerfüllbar, liefert die Vorschau ehrlich „insufficient_margin".
 */
export const sizeForLeverage = (input: {
  side: number;
  collateralUsd: bigint;
  leverageX10: number;
  indexPrice: bigint;
  session: number;
  params: MarketParamsLike;
  nowSec: number;
  existing?: ExistingPosition | null;
}): bigint => {
  let size = sizeForCollateral(input.collateralUsd, input.leverageX10, input.indexPrice);
  for (let i = 0; i < 4 && size > 0n; i++) {
    const check = checkOpen(input.side, size, input.collateralUsd, input.indexPrice, input.session, input.params, input.nowSec, input.existing);
    if (check.ok || check.reason !== 'insufficient_margin') return size;
    const m = openMargin(input.side, size, input.collateralUsd, input.indexPrice, input.session, input.params, input.nowSec, input.existing);
    if (!m || m.equity <= 0n || m.required <= 0n) return size;
    // 0,05 % Sicherheitsabschlag gegen Rundung (Fee/Impact runden pro Vault auf)
    size = (size * m.equity * 9_995n) / (m.required * 10_000n);
  }
  return size;
};

export const tradePreview = (input: {
  side: number;
  collateralUsd: bigint | null;
  leverageX10: number;
  indexPrice: bigint | null;
  session: number;
  params: MarketParamsLike;
  nowSec: number;
  /** Markt-Aggregate + Vault für OI-/Skew-/Auslastungs-Cap; ohne Stand entfällt der Vorab-Check (Programm entscheidet) */
  caps?: CapsLike | null;
  /** bestehende Position derselben Seite — das Open verschmilzt damit (Guards auf der Summe) */
  existing?: ExistingPosition | null;
}): TradePreview => {
  const empty: TradePreview = { sizeUnits: 0n, quote: null, merged: null, reason: null, liquidationPrice: null, liquidationDistancePct: null, priceLimit: 0n };
  if (input.indexPrice == null || input.indexPrice <= 0n) return { ...empty, reason: 'no_index' };
  if (input.collateralUsd == null || input.collateralUsd <= 0n) return { ...empty, reason: 'no_collateral' };
  if (input.leverageX10 > maxLeverageX10(input.session, input.params, input.nowSec)) return { ...empty, reason: 'leverage_over_cap' };

  const sizeUnits = sizeForLeverage({ ...input, collateralUsd: input.collateralUsd, indexPrice: input.indexPrice });
  const check = checkOpen(input.side, sizeUnits, input.collateralUsd, input.indexPrice, input.session, input.params, input.nowSec, input.existing);
  if (!check.ok) return { ...empty, sizeUnits, reason: check.reason };
  const q = check.quote;
  const cap = input.caps ? checkCaps(input.side, q.costDelta, check.merged.lockedDelta, input.caps, input.params) : null;
  if (cap) return { ...empty, sizeUnits, quote: q, merged: check.merged, reason: cap };
  // Liquidation der GESAMTEN Position nach dem Open
  const liq = liquidationPrice(input.side, check.merged.sizeUnits, check.merged.costUsd, check.merged.collateralUsd, input.params.maintenanceMarginBps);
  const long = input.side === SIDE.LONG;
  const priceLimit = long
    ? (q.execPrice * (BPS + BigInt(SLIPPAGE_BPS))) / BPS
    : (q.execPrice * (BPS - BigInt(SLIPPAGE_BPS))) / BPS;
  return {
    sizeUnits,
    quote: q,
    merged: check.merged,
    reason: null,
    liquidationPrice: liq,
    liquidationDistancePct: liq == null ? null : pctDistance(input.indexPrice, liq),
    priceLimit,
  };
};

/**
 * M2 (PERP-CONCEPT A.2): Pflichtzeile „wenn −567 → 0 bp": PnL der geplanten Position,
 * falls der Offset-Index auf 10000 (Abweichung 0) läuft — dieselbe pnl-Formel wie on-chain.
 */
export const convergenceExample = (side: number, preview: TradePreview): { pnlUsd: bigint; pct: number } | null => {
  if (!preview.quote || preview.sizeUnits <= 0n || preview.quote.collateralAfterFee <= 0n) return null;
  const pnlUsd = pnl(side, preview.sizeUnits, preview.quote.costDelta, M2_OFFSET_E6);
  return { pnlUsd, pct: (Number(pnlUsd) / Number(preview.quote.collateralAfterFee)) * 100 };
};

/** M2: Wrapper unter fair (negative bp) ⇒ Konvergenz = Long Abweichung, darüber ⇒ Short (A.2 Vorzeichen-Logik). */
export const convergenceSide = (deviationBp: number): number => (deviationBp < 0 ? SIDE.LONG : SIDE.SHORT);

export const REASON_TEXT: Record<NonNullable<TradePreview['reason']>, string> = {
  no_index: 'No index price yet.',
  no_collateral: 'Enter a stake in USDC.',
  leverage_over_cap: 'Leverage above the cap for this session.',
  impact_too_large: 'Too large for this market — price impact would exceed the cap.',
  fee_exceeds_collateral: 'Stake would not cover the opening fee.',
  insufficient_margin: 'Not enough margin for this leverage.',
  position_too_small: 'Below the minimum position size.',
  position_too_large: 'Above the maximum position size for this market.',
  collateral_too_small: 'Stake is below the minimum collateral.',
  oi_cap: 'Open-interest cap for this side reached — the limit protects the vault.',
  skew_cap: 'Net skew cap reached — the other side is open, or wait for the book to balance.',
  vault_utilization: 'Vault utilization cap reached — try a smaller size or later.',
};

export const SESSION_TEXT: Record<number, string> = {
  [SESSION.RTH]: 'Market open · regular hours',
  [SESSION.OFF_HOURS]: 'Extended hours · leverage capped at 2×',
  [SESSION.CLOSED]: 'Market closed — index frozen, no opening or closing, positions keep running',
  [SESSION.HALTED]: 'Trading halted — index frozen',
};

export const SIDE_LABEL: Record<number, string> = { [SIDE.LONG]: 'Long', [SIDE.SHORT]: 'Short' };
