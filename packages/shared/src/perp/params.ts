// Markt- und Vault-Parameter v1 (PERP-CONCEPT Kapitel 3 (b), geändert durch
// E7–E9/K3/K4) in Programm-Fixed-Point — EINE Quelle für Bootstrap und Tests.
// Devnet = Mainnet-Beta-Parameter mit Test-USDC (absolute Beta-Decken gelten).
import { bn } from './program.ts';

type BN = ReturnType<typeof bn>;

const usd = (n: number) => bn(BigInt(n) * 1_000_000n);

export interface MarketParamsArg {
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
  impactScalarUsd: BN;
  minPositionUsd: BN;
  maxPositionUsd: BN;
  minCollateralUsd: BN;
  /** Netto-Skew-Cap relativ zu owned (Kapitel 3: halbe OI-Cap), 0 = aus */
  maxSkewBps: number;
}

// ponytail: Borrow-Rate on-chain linear in der Auslastung (Kapitel 1 §4.3),
// nicht das Kink-Modell aus Kapitel 3 — 200 cbps/h bei 100 % = 0,02 %/h wie
// der Kink-Endpunkt. Upgrade: zweiter Parameter (kink_bps) + zweite Steigung.
const COMMON = {
  liqFeeBps: 100,
  liqKeeperShareBps: 3000,
  borrowRateHrCbps: 200,
  minPositionUsd: usd(10),
  minCollateralUsd: usd(10),
};

export const MARKET_PARAMS: Record<'index' | 'convergence' | 'pre_ipo', MarketParamsArg> = {
  // M1: 5x RTH / 2x sonst, MM 5 %, Reserve 3× Margin, OI 15 %, Band 7,5 %, Drift 500 bp/5 min
  index: {
    ...COMMON,
    initialMarginRthBps: 2000,
    initialMarginOffhoursBps: 5000,
    maintenanceMarginBps: 500,
    openFeeBps: 8,
    closeFeeBps: 8,
    reserveBps: 30000,
    maxOiShareBps: 1500,
    maxImpactBps: 50,
    maxIndexAgeOpenSec: 60,
    maxIndexAgeCloseSec: 300,
    maxIndexChangeBps: 750,
    driftLimitBps: 500,
    driftWindowSec: 300,
    impactScalarUsd: usd(20_000),
    maxPositionUsd: usd(2_500),
    maxSkewBps: 750,
  },
  // M2: 2x, MM 10 %, Reserve 2× Margin, OI 2 %, Band 250 bp, Drift 200 bp/15 min
  convergence: {
    ...COMMON,
    initialMarginRthBps: 5000,
    initialMarginOffhoursBps: 5000,
    maintenanceMarginBps: 1000,
    openFeeBps: 5,
    closeFeeBps: 5,
    reserveBps: 20000,
    maxOiShareBps: 200,
    maxImpactBps: 50,
    maxIndexAgeOpenSec: 180,
    maxIndexAgeCloseSec: 600,
    maxIndexChangeBps: 250,
    driftLimitBps: 200,
    driftWindowSec: 900,
    impactScalarUsd: usd(5_000),
    maxPositionUsd: usd(1_000),
    maxSkewBps: 100,
  },
  // M3: 2x, MM 10 %, Reserve 3× Margin, OI 5 %, Band 10 %, Drift 300 bp/60 min
  pre_ipo: {
    ...COMMON,
    initialMarginRthBps: 5000,
    initialMarginOffhoursBps: 5000,
    maintenanceMarginBps: 1000,
    openFeeBps: 20,
    closeFeeBps: 20,
    reserveBps: 30000,
    maxOiShareBps: 500,
    maxImpactBps: 100,
    maxIndexAgeOpenSec: 300,
    maxIndexAgeCloseSec: 1800,
    maxIndexChangeBps: 1000,
    driftLimitBps: 300,
    driftWindowSec: 3600,
    impactScalarUsd: usd(10_000),
    maxPositionUsd: usd(1_500),
    maxSkewBps: 250,
  },
};

/** K3: 20 % Treasury, 30 % Insurance, Rest (50 %) LP-Fee-Topf. */
export const FEE_SPLIT = { protocolBps: 2000, insuranceBps: 3000 } as const;

/** E9: Devnet-Sperre 5 min (Mainnet 7 Tage); Opens bis 70 %, Withdraw-Gate 85 % (Kapitel 3). */
export const VAULT_PARAMS = {
  devnet: { lockSeconds: 300, maxUtilizationOpenBps: 7000, maxUtilizationWithdrawBps: 8500, minDepositUsd: usd(10) },
  mainnet: { lockSeconds: 7 * 24 * 3600, maxUtilizationOpenBps: 7000, maxUtilizationWithdrawBps: 8500, minDepositUsd: usd(10) },
} as const;
