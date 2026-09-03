import { describe, expect, it } from 'vitest';
import {
  borrowRateBpsPerHour,
  cautionMode,
  checkCaps,
  checkOpen,
  closeQuote,
  initialMarginBps,
  initialMarginRequired,
  liquidationPrice,
  maxLeverageX10,
  openQuote,
  overrideActive,
  pendingLpFees,
  sharePriceE6,
  sharesForDeposit,
  sizeForCollateral,
  utilizationBps,
  withdrawQuote,
  type CapsLike,
  type MarketParamsLike,
  type VaultLike,
} from './math.ts';
import { SESSION, SIDE } from './constants.ts';

const USD = 1_000_000n;
// M1-Parameter wie params.ts / LiteSVM-Suite
const M1: MarketParamsLike = {
  initialMarginRthBps: 2000,
  initialMarginOffhoursBps: 5000,
  maintenanceMarginBps: 500,
  openFeeBps: 8,
  closeFeeBps: 8,
  liqFeeBps: 100,
  reserveBps: 30000,
  maxImpactBps: 50,
  impactScalarUsd: 20_000n * USD,
  minPositionUsd: 10n * USD,
  maxPositionUsd: 2_500n * USD,
  minCollateralUsd: 10n * USD,
  borrowRateHrCbps: 200,
  overrideInitialMarginBps: 0,
  overrideUntilTs: 0,
  maxOiShareBps: 1500,
  maxSkewBps: 750,
};
const NOW = 1_800_000_000;

describe('openQuote — identische Zahlen wie die LiteSVM-Suite', () => {
  it('Long 5 Einheiten @ 320 mit 500 USDC: 1 bp Impact, px 320,032, cost 1.600,16, fee 1,280128', () => {
    const q = openQuote(SIDE.LONG, 5n * USD, 500n * USD, 320n * USD, M1);
    expect(q).not.toBeNull();
    expect(q!.impactBps).toBe(1);
    expect(q!.execPrice).toBe(320_032_000n);
    expect(q!.costDelta).toBe(1_600_160_000n);
    expect(q!.openFee).toBe(1_280_128n);
    expect(q!.collateralAfterFee).toBe(500_000_000n - 1_280_128n);
    expect(q!.lockedUsd).toBe((500_000_000n - 1_280_128n) * 3n);
  });

  it('Open-Fee-Floor 0,10 USDC greift bei Kleinstpositionen (Kapitel 3)', () => {
    // 0,05 Einheiten @ 320 = 16 $ ⇒ 8 bp wären 0,0128 $ ⇒ Floor 0,10 $
    const q = openQuote(SIDE.LONG, 50_000n, 12n * USD, 320n * USD, M1);
    expect(q!.openFee).toBe(100_000n);
    expect(q!.collateralAfterFee).toBe(12n * USD - 100_000n);
  });

  it('Short: Preis nach unten, Kostenbasis abgerundet (Guthaben des Traders)', () => {
    const q = openQuote(SIDE.SHORT, 5n * USD, 500n * USD, 335n * USD, M1);
    expect(q!.execPrice).toBe(334_966_500n);
    expect(q!.costDelta).toBe(5n * 334_966_500n);
  });

  it('checkOpen spiegelt die Programm-Guards (Margin, Größe, Impact)', () => {
    expect(checkOpen(SIDE.LONG, 5n * USD, 500n * USD, 320n * USD, SESSION.RTH, M1, NOW).ok).toBe(true);
    expect(checkOpen(SIDE.LONG, 5n * USD, 250n * USD, 320n * USD, SESSION.RTH, M1, NOW)).toEqual({ ok: false, reason: 'insufficient_margin' });
    expect(checkOpen(SIDE.LONG, 5n * USD, 500n * USD, 320n * USD, SESSION.OFF_HOURS, M1, NOW)).toEqual({ ok: false, reason: 'insufficient_margin' });
    expect(checkOpen(SIDE.LONG, 10n * USD, 1_000n * USD, 320n * USD, SESSION.RTH, M1, NOW)).toEqual({ ok: false, reason: 'position_too_large' });
    // 4.000 Einheiten × 320 = 1,28 Mio ⇒ ⌈1,28 Mio / 20k⌉ = 64 bp > Deckel 50 bp
    expect(checkOpen(SIDE.LONG, 4_000n * USD, 1_000_000n * USD, 320n * USD, SESSION.RTH, M1, NOW)).toEqual({ ok: false, reason: 'impact_too_large' });
  });

  it('Open verschmilzt mit der Position derselben Seite: Größen- und Margin-Guards gelten für die Summe', () => {
    // Devnet 03.09.: Long 6,603081 Einheiten, Kosten 2.499,934692 (Max 2.500) — 100 $ mehr ⇒ PositionTooLarge
    const existing = { sizeUnits: 6_603_081n, costUsd: 2_499_934_692n, collateralUsd: 1_247_999_943n, lockedUsd: 3_743_999_829n };
    const index = 380_245_030n;
    const size = sizeForCollateral(100n * USD, 10, index);
    expect(checkOpen(SIDE.LONG, size, 100n * USD, index, SESSION.RTH, M1, NOW)).toMatchObject({ ok: true }); // allein wäre es ok
    expect(checkOpen(SIDE.LONG, size, 100n * USD, index, SESSION.RTH, M1, NOW, existing)).toEqual({ ok: false, reason: 'position_too_large' });
    // Aufstocken mit wenig Collateral zieht die Margin der GESAMTEN Position heran (wie open_position)
    const small = { sizeUnits: 1n * USD, costUsd: 320_032_000n, collateralUsd: 119_743_974n, lockedUsd: 359_231_922n };
    const r = checkOpen(SIDE.LONG, 1n * USD, 16n * USD, 320n * USD, SESSION.RTH, M1, NOW, small);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.merged.costUsd).toBe(640_064_000n);
      expect(r.merged.collateralUsd).toBe(119_743_974n + 16n * USD - 256_026n);
      expect(r.merged.lockedDelta).toBe(r.merged.lockedUsd - small.lockedUsd);
    }
    // dieselbe Aufstockung im Earnings-Fenster (3×): 213,33 > Equity ⇒ abgelehnt — die LiteSVM-Szene
    expect(checkOpen(SIDE.LONG, 1n * USD, 16n * USD, 320n * USD, SESSION.RTH, { ...M1, overrideInitialMarginBps: 3333, overrideUntilTs: NOW + 3600 }, NOW, small)).toEqual({ ok: false, reason: 'insufficient_margin' });
  });

  it('Hebel je Session und Größe aus Einsatz × Hebel', () => {
    expect(maxLeverageX10(SESSION.RTH, M1, NOW)).toBe(50);
    expect(maxLeverageX10(SESSION.OFF_HOURS, M1, NOW)).toBe(20);
    // 250 USDC × 3x / 320 $ = 2,34375 Einheiten
    expect(sizeForCollateral(250n * USD, 30, 320n * USD)).toBe(2_343_750n);
  });

  it('checkCaps wie vault.rs: Vorsichtsmodus halbiert OI- und Skew-Cap (Suite: Long 1.600 + 2.400 ⇒ SkewCapExceeded)', () => {
    // owned 100.000, Insurance 0 ⇒ Vorsichtsmodus: OI-Cap 7.500, Skew 3.750 (wie die LiteSVM-Szene)
    const thin: CapsLike = { ownedLiquidityUsd: 100_000n * USD, insuranceUsd: 0n, totalLockedUsd: 1_496n * USD, maxUtilizationOpenBps: 7000, longCostUsd: 1_600_160_000n, shortCostUsd: 0n };
    expect(cautionMode(thin)).toBe(true);
    expect(checkCaps(SIDE.LONG, 2_400n * USD, 2_400n * USD, thin, M1)).toBe('skew_cap');
    expect(checkCaps(SIDE.SHORT, 2_400n * USD, 2_400n * USD, thin, M1)).toBeNull(); // Gegenseite gleicht den Skew aus
    expect(checkCaps(SIDE.LONG, 6_000n * USD, 6_000n * USD, { ...thin, shortCostUsd: 7_000n * USD }, M1)).toBe('oi_cap'); // 7.600 > 7.500
    // 2 % Insurance ⇒ voller Cap 7.500 Skew: 4.000 hält
    const healthy = { ...thin, insuranceUsd: 2_000n * USD };
    expect(cautionMode(healthy)).toBe(false);
    expect(checkCaps(SIDE.LONG, 2_400n * USD, 2_400n * USD, healthy, M1)).toBeNull();
    // Skew-Cap aus (Alt-Konten): nur OI- und Vault-Cap
    expect(checkCaps(SIDE.LONG, 2_400n * USD, 2_400n * USD, thin, { ...M1, maxSkewBps: 0 })).toBeNull();
    // Vault-Auslastung: 70 % von 100.000 = 70.000 Reserve; 69.000 + 1.500 ⇒ voll
    expect(checkCaps(SIDE.SHORT, 500n * USD, 1_500n * USD, { ...healthy, totalLockedUsd: 69_000n * USD }, M1)).toBe('vault_utilization');
  });

  it('Earnings-Override (Kapitel 3 Regel 9) wie margin.rs: nur senkend, befristet (until exklusiv)', () => {
    const earnings = { ...M1, overrideInitialMarginBps: 3333, overrideUntilTs: NOW + 3600 };
    expect(initialMarginBps(SESSION.RTH, earnings, NOW)).toBe(3333);
    expect(initialMarginBps(SESSION.RTH, earnings, NOW + 3600)).toBe(2000);
    expect(initialMarginBps(SESSION.OFF_HOURS, earnings, NOW)).toBe(5000); // 2× bleibt strenger
    expect(overrideActive(SESSION.RTH, earnings, NOW)).toBe(true);
    expect(overrideActive(SESSION.OFF_HOURS, earnings, NOW)).toBe(false);
    expect(maxLeverageX10(SESSION.RTH, earnings, NOW)).toBe(30);
    // dieselbe Zahl wie der Rust-Test: 33,33 % von 1.600,16 = 533,333328
    expect(initialMarginRequired(1_600_160_000n, SESSION.RTH, earnings, NOW)).toBe(533_333_328n);
    // 5 Einheiten @ 320 mit 500 USDC: RTH ok (Margin 320,03), im Earnings-Fenster nicht (533,33 > 498,72)
    expect(checkOpen(SIDE.LONG, 5n * USD, 500n * USD, 320n * USD, SESSION.RTH, earnings, NOW)).toEqual({ ok: false, reason: 'insufficient_margin' });
    expect(checkOpen(SIDE.LONG, 5n * USD, 600n * USD, 320n * USD, SESSION.RTH, earnings, NOW).ok).toBe(true);
  });
});

describe('closeQuote — Handzahlen aus der Suite', () => {
  it('Long 6 Einheiten (cost 1.920,192) @ 335 voll schließen: px 334,9665, Gewinn, Fee 8 bp', () => {
    // 5 Einheiten @320,032 + 1 Einheit @320,032 (Increase) ⇒ cost = 6 × 320,032
    const position = { side: SIDE.LONG, sizeUnits: 6n * USD, costUsd: 6n * 320_032_000n, collateralUsd: 598_719_744n, lockedUsd: 598_719_744n * 3n };
    const q = closeQuote(position, 0n, 335n * USD, M1);
    expect(q!.execPrice).toBe(334_966_500n);
    expect(q!.pnl).toBe(6n * 334_966_500n - position.costUsd);
    expect(q!.closeFee).toBe((6n * 334_966_500n * 8n + 9_999n) / 10_000n);
    expect(q!.payout).toBe(position.collateralUsd - q!.closeFee + q!.pnl);
    expect(q!.full).toBe(true);
  });

  it('Teil-Close anteilig (AB), Verlust und Fee aus dem anteiligen Collateral', () => {
    const position = { side: SIDE.SHORT, sizeUnits: 5n * USD, costUsd: 5n * 334_966_500n, collateralUsd: 498_657_327n, lockedUsd: 1_495_971_981n };
    const q = closeQuote(position, 2n * USD, 345n * USD, M1);
    expect(q!.execPrice).toBe(345_034_500n);
    expect(q!.costClosed).toBe((position.costUsd * 2n) / 5n);
    expect(q!.collateralClosed).toBe((position.collateralUsd * 2n) / 5n);
    expect(q!.pnl).toBe(q!.costClosed - 2n * 345_034_500n);
    expect(q!.payout).toBe(q!.collateralClosed + q!.pnl - q!.closeFee);
    expect(q!.full).toBe(false);
  });
});

describe('liquidationPrice', () => {
  it('Long 5 @ 320,032 mit 498,72 USDC: Equity = 5 % Maintenance bei ≈ 232 $', () => {
    const p = liquidationPrice(SIDE.LONG, 5n * USD, 1_600_160_000n, 498_719_744n, 500);
    // (1.600,16 − 498,72) / (5 × 0,95) = 231,88
    expect(Number(p) / 1e6).toBeCloseTo(231.88, 1);
  });

  it('Short 3 @ 334,9665 mit 349 USDC: ≈ 430 $ (Suite: liquidierbar ab ~430)', () => {
    const p = liquidationPrice(SIDE.SHORT, 3n * USD, 1_004_899_500n, 349_194_397n, 500);
    expect(Number(p) / 1e6).toBeCloseTo(429.87, 1);
  });

  it('Long ohne Verlust-Szenario (Collateral ≥ Kosten) hat keinen Liquidationspreis', () => {
    expect(liquidationPrice(SIDE.LONG, 1n * USD, 100n * USD, 100n * USD, 500)).toBeNull();
  });
});

describe('Vault / LP', () => {
  const vault: VaultLike = {
    ownedLiquidityUsd: 15_000n * USD,
    totalLockedUsd: 1_500n * USD,
    tradersPnlCache: -160_000n,
    totalShares: 15_000n * USD,
    feePoolUsd: 1_280_129n,
    accFeePerShare: (1_280_129n * 1_000_000_000_000n) / (15_000n * USD),
    maxUtilizationOpenBps: 7000,
    maxUtilizationWithdrawBps: 8500,
  };

  it('Auslastung, NAV/Anteil, Anteile je Einzahlung', () => {
    expect(utilizationBps(vault)).toBe(1000);
    expect(sharePriceE6(vault)).toBe(((15_000n * USD + 160_000n) * USD) / (15_000n * USD));
    expect(sharesForDeposit(1_000n * USD, vault)).toBe((1_000n * USD * vault.totalShares) / (15_000n * USD + 160_000n));
    // NAV ≤ 0 bei bestehenden Anteilen: Programm lehnt ab (VaultInsolvent) ⇒ null, nie Division durch 0
    expect(sharesForDeposit(1_000n * USD, { ...vault, tradersPnlCache: vault.ownedLiquidityUsd })).toBeNull();
    expect(sharesForDeposit(1_000n * USD, { ...vault, totalShares: 0n, tradersPnlCache: vault.ownedLiquidityUsd })).toBe(1_000n * USD);
  });

  it('Withdraw: 10 bp bleiben im Vault, Gate hält bei kleiner Auslastung', () => {
    const q = withdrawQuote(10_000n * USD, vault)!;
    expect(q.gross).toBe((10_000n * USD * (15_000n * USD + 160_000n)) / (15_000n * USD));
    expect(q.fee).toBe((q.gross * 10n + 9_999n) / 10_000n);
    expect(q.payout).toBe(q.gross - q.fee);
    expect(q.withinGate).toBe(true);
    expect(withdrawQuote(0n, vault)).toBeNull();
  });

  it('abholbare Fees aus dem Akkumulator', () => {
    expect(pendingLpFees(vault, 10_000n * USD, 0n)).toBe((10_000n * USD * vault.accFeePerShare) / 1_000_000_000_000n);
    expect(pendingLpFees(vault, 10_000n * USD, vault.accFeePerShare)).toBe(0n);
  });

  it('Borrow-Rate linear in der Auslastung: 200 cbps/h bei 100 % = 2 bp/h', () => {
    expect(borrowRateBpsPerHour(200, 10_000)).toBe(2);
    expect(borrowRateBpsPerHour(200, 1_000)).toBeCloseTo(0.2);
  });
});
