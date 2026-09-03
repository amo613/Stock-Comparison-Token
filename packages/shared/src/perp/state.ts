// On-Chain-Konten als serialisierbare DTOs (bigint → string für JSON/RSC).
// Web (Trade-Panel, Positionen, Vault) und Worker (Keeper) lesen dieselbe Form.
import type { PublicKey } from '@solana/web3.js';
import type { CapsLike, MarketParamsLike, VaultLike } from './math.ts';
import { big } from './constants.ts';

type N = { toString(): string };

export interface MarketState {
  marketId: number;
  symbol: string;
  marketType: number;
  status: number;
  session: number;
  quality: number;
  indexPrice: string;
  indexTs: number;
  publishTime: number;
  seq: string;
  longUnits: string;
  longCostUsd: string;
  shortUnits: string;
  shortCostUsd: string;
  lockedUsd: string;
  markedPnl: string;
  cumBorrowIndex: string;
  /** > 0 nur im Settlement (status 3) */
  settlementPrice: string;
  settlementTs: number;
  params: {
    initialMarginRthBps: number;
    initialMarginOffhoursBps: number;
    maintenanceMarginBps: number;
    openFeeBps: number;
    closeFeeBps: number;
    liqFeeBps: number;
    liqKeeperShareBps: number;
    reserveBps: number;
    maxOiShareBps: number;
    maxImpactBps: number;
    maxIndexAgeOpenSec: number;
    maxIndexAgeCloseSec: number;
    maxIndexChangeBps: number;
    driftLimitBps: number;
    driftWindowSec: number;
    borrowRateHrCbps: number;
    impactScalarUsd: string;
    minPositionUsd: string;
    maxPositionUsd: string;
    minCollateralUsd: string;
    maxSkewBps: number;
    /** Kapitel 3 Regel 9: Earnings-Override (0 = keins), Ablauf in Unix-Sekunden */
    overrideInitialMarginBps: number;
    overrideUntilTs: number;
  };
}

export interface VaultState {
  ownedLiquidityUsd: string;
  totalLockedUsd: string;
  tradersPnlCache: string;
  totalShares: string;
  feePoolUsd: string;
  accFeePerShare: string;
  insuranceUsd: string;
  lockSeconds: number;
  maxUtilizationOpenBps: number;
  maxUtilizationWithdrawBps: number;
  minDepositUsd: string;
  cumFeesUsd: string;
  cumBorrowFeesUsd: string;
}

export interface PositionState {
  address: string;
  owner: string;
  market: string;
  side: number;
  sizeUnits: string;
  costUsd: string;
  collateralUsd: string;
  lockedUsd: string;
  borrowSnapshot: string;
  openedTs: number;
  lastTs: number;
}

export interface LpPositionState {
  owner: string;
  shares: string;
  principalUsd: string;
  feeCheckpoint: string;
  feesClaimedUsd: string;
  unlockTs: number;
}

/** Anchor-dekodiertes Market-Konto (camelCase, BN-Felder) → DTO. */
export const toMarketState = (acc: Record<string, unknown>): MarketState => {
  const a = acc as Record<string, N | number | number[]>;
  const s = (k: string) => big(a[k] as N).toString();
  const n = (k: string) => Number(a[k] as N);
  const symbolBytes = Uint8Array.from(a.symbol as number[]);
  const end = symbolBytes.indexOf(0);
  return {
    marketId: n('marketId'),
    symbol: Buffer.from(end === -1 ? symbolBytes : symbolBytes.subarray(0, end)).toString('utf8'),
    marketType: n('marketType'),
    status: n('status'),
    session: n('session'),
    quality: n('quality'),
    indexPrice: s('indexPrice'),
    indexTs: n('indexTs'),
    publishTime: n('publishTime'),
    seq: s('seq'),
    longUnits: s('longUnits'),
    longCostUsd: s('longCostUsd'),
    shortUnits: s('shortUnits'),
    shortCostUsd: s('shortCostUsd'),
    lockedUsd: s('lockedUsd'),
    markedPnl: s('markedPnl'),
    cumBorrowIndex: s('cumBorrowIndex'),
    settlementPrice: s('settlementPrice'),
    settlementTs: n('settlementTs'),
    params: {
      initialMarginRthBps: n('initialMarginRthBps'),
      initialMarginOffhoursBps: n('initialMarginOffhoursBps'),
      maintenanceMarginBps: n('maintenanceMarginBps'),
      openFeeBps: n('openFeeBps'),
      closeFeeBps: n('closeFeeBps'),
      liqFeeBps: n('liqFeeBps'),
      liqKeeperShareBps: n('liqKeeperShareBps'),
      reserveBps: n('reserveBps'),
      maxOiShareBps: n('maxOiShareBps'),
      maxImpactBps: n('maxImpactBps'),
      maxIndexAgeOpenSec: n('maxIndexAgeOpenSec'),
      maxIndexAgeCloseSec: n('maxIndexAgeCloseSec'),
      maxIndexChangeBps: n('maxIndexChangeBps'),
      driftLimitBps: n('driftLimitBps'),
      driftWindowSec: n('driftWindowSec'),
      borrowRateHrCbps: n('borrowRateHrCbps'),
      impactScalarUsd: s('impactScalarUsd'),
      minPositionUsd: s('minPositionUsd'),
      maxPositionUsd: s('maxPositionUsd'),
      minCollateralUsd: s('minCollateralUsd'),
      maxSkewBps: n('maxSkewBps'),
      overrideInitialMarginBps: n('overrideInitialMarginBps'),
      overrideUntilTs: n('overrideUntilTs'),
    },
  };
};

export const toVaultState = (acc: Record<string, unknown>): VaultState => {
  const a = acc as Record<string, N | number>;
  const s = (k: string) => big(a[k] as N).toString();
  const n = (k: string) => Number(a[k] as N);
  return {
    ownedLiquidityUsd: s('ownedLiquidityUsd'),
    totalLockedUsd: s('totalLockedUsd'),
    tradersPnlCache: s('tradersPnlCache'),
    totalShares: s('totalShares'),
    feePoolUsd: s('feePoolUsd'),
    accFeePerShare: s('accFeePerShare'),
    insuranceUsd: s('insuranceUsd'),
    lockSeconds: n('lockSeconds'),
    maxUtilizationOpenBps: n('maxUtilizationOpenBps'),
    maxUtilizationWithdrawBps: n('maxUtilizationWithdrawBps'),
    minDepositUsd: s('minDepositUsd'),
    cumFeesUsd: s('cumFeesUsd'),
    cumBorrowFeesUsd: s('cumBorrowFeesUsd'),
  };
};

export const toPositionState = (address: PublicKey, acc: Record<string, unknown>): PositionState => {
  const a = acc as Record<string, N | number | PublicKey>;
  const s = (k: string) => big(a[k] as N).toString();
  const n = (k: string) => Number(a[k] as N);
  return {
    address: address.toBase58(),
    owner: (a.owner as PublicKey).toBase58(),
    market: (a.market as PublicKey).toBase58(),
    side: n('side'),
    sizeUnits: s('sizeUnits'),
    costUsd: s('costUsd'),
    collateralUsd: s('collateralUsd'),
    lockedUsd: s('lockedUsd'),
    borrowSnapshot: s('borrowSnapshot'),
    openedTs: n('openedTs'),
    lastTs: n('lastTs'),
  };
};

export const toLpPositionState = (acc: Record<string, unknown>): LpPositionState => {
  const a = acc as Record<string, N | number | PublicKey>;
  const s = (k: string) => big(a[k] as N).toString();
  return {
    owner: (a.owner as PublicKey).toBase58(),
    shares: s('shares'),
    principalUsd: s('principalUsd'),
    feeCheckpoint: s('feeCheckpoint'),
    feesClaimedUsd: s('feesClaimedUsd'),
    unlockTs: Number(a.unlockTs as N),
  };
};

// ---- DTO → bigint-Sichten für math.ts ---------------------------------------

export const marketParams = (m: MarketState): MarketParamsLike => ({
  initialMarginRthBps: m.params.initialMarginRthBps,
  initialMarginOffhoursBps: m.params.initialMarginOffhoursBps,
  maintenanceMarginBps: m.params.maintenanceMarginBps,
  openFeeBps: m.params.openFeeBps,
  closeFeeBps: m.params.closeFeeBps,
  liqFeeBps: m.params.liqFeeBps,
  reserveBps: m.params.reserveBps,
  maxImpactBps: m.params.maxImpactBps,
  impactScalarUsd: BigInt(m.params.impactScalarUsd),
  minPositionUsd: BigInt(m.params.minPositionUsd),
  maxPositionUsd: BigInt(m.params.maxPositionUsd),
  minCollateralUsd: BigInt(m.params.minCollateralUsd),
  borrowRateHrCbps: m.params.borrowRateHrCbps,
  overrideInitialMarginBps: m.params.overrideInitialMarginBps,
  overrideUntilTs: m.params.overrideUntilTs,
  maxOiShareBps: m.params.maxOiShareBps,
  maxSkewBps: m.params.maxSkewBps,
});

/** Markt-Aggregate + Vault-Stand für den Cap-Vorab-Check (math.checkCaps). */
export const capsLike = (m: Pick<MarketState, 'longCostUsd' | 'shortCostUsd'>, v: VaultState): CapsLike => ({
  ownedLiquidityUsd: BigInt(v.ownedLiquidityUsd),
  insuranceUsd: BigInt(v.insuranceUsd),
  totalLockedUsd: BigInt(v.totalLockedUsd),
  maxUtilizationOpenBps: v.maxUtilizationOpenBps,
  longCostUsd: BigInt(m.longCostUsd),
  shortCostUsd: BigInt(m.shortCostUsd),
});

export const vaultLike = (v: VaultState): VaultLike => ({
  ownedLiquidityUsd: BigInt(v.ownedLiquidityUsd),
  totalLockedUsd: BigInt(v.totalLockedUsd),
  tradersPnlCache: BigInt(v.tradersPnlCache),
  totalShares: BigInt(v.totalShares),
  feePoolUsd: BigInt(v.feePoolUsd),
  accFeePerShare: BigInt(v.accFeePerShare),
  maxUtilizationOpenBps: v.maxUtilizationOpenBps,
  maxUtilizationWithdrawBps: v.maxUtilizationWithdrawBps,
});

export const positionLike = (p: PositionState) => ({
  side: p.side,
  sizeUnits: BigInt(p.sizeUnits),
  costUsd: BigInt(p.costUsd),
  collateralUsd: BigInt(p.collateralUsd),
  lockedUsd: BigInt(p.lockedUsd),
});
