import { describe, expect, it } from 'vitest';
import type { MarketParamsLike } from '@ssc/shared/perp/math';
import { SESSION, SIDE, toE6 } from '@ssc/shared/perp/constants';
import { convergenceExample, convergenceSide, leverageOptions, tradePreview } from './trade-calc.ts';

const USD = 1_000_000n;
const NOW = 1_800_000_000;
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

describe('leverageOptions', () => {
  it('RTH erlaubt bis 5×, außerhalb nur bis 2×', () => {
    expect(leverageOptions(SESSION.RTH, M1, NOW).map((o) => o.disabled)).toEqual([false, false, false, false]);
    expect(leverageOptions(SESSION.OFF_HOURS, M1, NOW).map((o) => o.disabled)).toEqual([false, false, true, true]);
  });

  it('Earnings-Override (3×) deckelt RTH, läuft ab', () => {
    const earnings = { ...M1, overrideInitialMarginBps: 3333, overrideUntilTs: NOW + 3600 };
    expect(leverageOptions(SESSION.RTH, earnings, NOW).map((o) => o.disabled)).toEqual([false, false, false, true]);
    expect(leverageOptions(SESSION.RTH, earnings, NOW + 3600).map((o) => o.disabled)).toEqual([false, false, false, false]);
    expect(tradePreview({ side: SIDE.LONG, collateralUsd: 250n * USD, leverageX10: 50, indexPrice: 320n * USD, session: SESSION.RTH, params: earnings, nowSec: NOW }).reason).toBe('leverage_over_cap');
  });
});

describe('convergence (M2)', () => {
  it('Vorzeichen-Logik: unter fair ⇒ Konvergenz = Long, über fair ⇒ Short', () => {
    expect(convergenceSide(-567)).toBe(SIDE.LONG);
    expect(convergenceSide(120)).toBe(SIDE.SHORT);
  });

  it('„wenn −567 → 0 bp": 200 USDC × 2× Long auf 9433 gewinnt ≈ 567/9433 × 2 ≈ 12 %', () => {
    const m2 = { ...M1, initialMarginRthBps: 5000, maxPositionUsd: 1_000n * USD, impactScalarUsd: 5_000n * USD };
    const p = tradePreview({ side: SIDE.LONG, collateralUsd: 200n * USD, leverageX10: 20, indexPrice: toE6(9_433), session: SESSION.RTH, params: m2, nowSec: NOW });
    expect(p.reason).toBeNull();
    const ex = convergenceExample(SIDE.LONG, p)!;
    expect(ex.pnlUsd).toBeGreaterThan(23n * USD); // 400 $ Notional × 567/9433 ≈ 24,04 $ minus Impact
    expect(ex.pct).toBeGreaterThan(11.5);
    expect(ex.pct).toBeLessThan(12.5);
    // Short auf dieselbe Abweichung verliert bei Konvergenz
    const s = tradePreview({ side: SIDE.SHORT, collateralUsd: 200n * USD, leverageX10: 20, indexPrice: toE6(9_433), session: SESSION.RTH, params: m2, nowSec: NOW });
    expect(convergenceExample(SIDE.SHORT, s)!.pnlUsd).toBeLessThan(0n);
  });
});

describe('tradePreview', () => {
  it('am Hebel-Cap (5× RTH, 2× off-hours) hält die Größe die Margin MIT Fee und Impact', () => {
    for (const [session, x10] of [
      [SESSION.RTH, 50],
      [SESSION.OFF_HOURS, 20],
    ] as const) {
      const p = tradePreview({ side: SIDE.LONG, collateralUsd: 250n * USD, leverageX10: x10, indexPrice: 320n * USD, session, params: M1, nowSec: NOW });
      expect(p.reason).toBeNull();
      // knapp unter dem Cap, nie darüber: 250 × 5 = 1.250 $ naive, tatsächlich ≥ 99,5 % davon
      const naive = (250n * USD * BigInt(x10)) / 10n;
      expect(p.quote!.costDelta).toBeLessThanOrEqual(naive);
      expect(p.quote!.costDelta).toBeGreaterThan((naive * 995n) / 1000n);
    }
  });

  it('250 USDC × 3× Long @ 320: Größe, Quote, Liquidation und Limit', () => {
    const p = tradePreview({ side: SIDE.LONG, collateralUsd: 250n * USD, leverageX10: 30, indexPrice: 320n * USD, session: SESSION.RTH, params: M1, nowSec: NOW });
    expect(p.reason).toBeNull();
    expect(p.sizeUnits).toBe(2_343_750n); // 750 / 320
    expect(p.quote!.execPrice).toBe(320_032_000n); // 1 bp Impact
    expect(p.liquidationPrice).not.toBeNull();
    expect(p.liquidationDistancePct!).toBeLessThan(0);
    // Limit = Exec × 1,005 (Long)
    expect(p.priceLimit).toBe((320_032_000n * 10_050n) / 10_000n);
  });

  it('nennt den Grund vor dem Klick: kein Index, kein Einsatz, Hebel über Cap, Margin', () => {
    expect(tradePreview({ side: SIDE.LONG, collateralUsd: 250n * USD, leverageX10: 30, indexPrice: null, session: SESSION.RTH, params: M1, nowSec: NOW }).reason).toBe('no_index');
    expect(tradePreview({ side: SIDE.LONG, collateralUsd: null, leverageX10: 30, indexPrice: 320n * USD, session: SESSION.RTH, params: M1, nowSec: NOW }).reason).toBe('no_collateral');
    expect(tradePreview({ side: SIDE.LONG, collateralUsd: 250n * USD, leverageX10: 50, indexPrice: 320n * USD, session: SESSION.OFF_HOURS, params: M1, nowSec: NOW }).reason).toBe('leverage_over_cap');
    // 5 USDC × 1× ⇒ Position 5 $ < Minimum 10 $ (Programm prüft Größe vor Collateral)
    expect(tradePreview({ side: SIDE.LONG, collateralUsd: 5n * USD, leverageX10: 10, indexPrice: 320n * USD, session: SESSION.RTH, params: M1, nowSec: NOW }).reason).toBe('position_too_small');
    // 8 USDC × 2× ⇒ Position 16 $ ok, Collateral 8 − Fee < 10 $
    expect(tradePreview({ side: SIDE.LONG, collateralUsd: 8n * USD, leverageX10: 20, indexPrice: 320n * USD, session: SESSION.RTH, params: M1, nowSec: NOW }).reason).toBe('collateral_too_small');
  });

  it('bestehende Position derselben Seite: Guards und Liquidation gelten für die Summe (Devnet-Fall 03.09.)', () => {
    const existing = { sizeUnits: 6_603_081n, costUsd: 2_499_934_692n, collateralUsd: 1_247_999_943n, lockedUsd: 3_743_999_829n };
    const base = { side: SIDE.LONG, collateralUsd: 100n * USD, leverageX10: 10, indexPrice: 380_245_030n, session: SESSION.RTH, params: M1, nowSec: NOW };
    expect(tradePreview(base).reason).toBeNull();
    expect(tradePreview({ ...base, existing }).reason).toBe('position_too_large');
    // kleinere bestehende Position: Summe ok, Liquidation rechnet auf 2× so viel Größe
    const half = { ...existing, sizeUnits: 3_000_000n, costUsd: 1_140_000_000n, collateralUsd: 600n * USD, lockedUsd: 1_800n * USD };
    const p = tradePreview({ ...base, existing: half });
    expect(p.reason).toBeNull();
    expect(p.merged!.costUsd).toBe(half.costUsd + p.quote!.costDelta);
    expect(p.liquidationPrice).not.toEqual(tradePreview(base).liquidationPrice);
  });

  it('Caps vor dem Klick: Skew-Cap im Vorsichtsmodus nennt den Grund, ohne Vault-Stand entscheidet das Programm', () => {
    const caps = { ownedLiquidityUsd: 100_000n * USD, insuranceUsd: 0n, totalLockedUsd: 1_496n * USD, maxUtilizationOpenBps: 7000, longCostUsd: 1_600_160_000n, shortCostUsd: 0n };
    // 800 USDC × 3× = 2.400 $ Long: 1.600 + 2.400 > 3.750 Skew-Cap (halbiert)
    expect(tradePreview({ side: SIDE.LONG, collateralUsd: 800n * USD, leverageX10: 30, indexPrice: 320n * USD, session: SESSION.RTH, params: M1, nowSec: NOW, caps }).reason).toBe('skew_cap');
    expect(tradePreview({ side: SIDE.SHORT, collateralUsd: 800n * USD, leverageX10: 30, indexPrice: 320n * USD, session: SESSION.RTH, params: M1, nowSec: NOW, caps }).reason).toBeNull();
    expect(tradePreview({ side: SIDE.LONG, collateralUsd: 800n * USD, leverageX10: 30, indexPrice: 320n * USD, session: SESSION.RTH, params: M1, nowSec: NOW }).reason).toBeNull();
  });

  it('Short: Limit unter dem Exec-Preis, Liquidation über dem Index', () => {
    const p = tradePreview({ side: SIDE.SHORT, collateralUsd: 250n * USD, leverageX10: 20, indexPrice: 320n * USD, session: SESSION.RTH, params: M1, nowSec: NOW });
    expect(p.reason).toBeNull();
    expect(p.priceLimit).toBeLessThan(p.quote!.execPrice);
    expect(p.liquidationPrice!).toBeGreaterThan(320n * USD);
  });
});
