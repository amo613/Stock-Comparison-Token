import { describe, expect, it } from 'vitest';
import { SESSION, SIDE } from '@ssc/shared/perp/program';
import type { MarketState, PositionState } from '@ssc/shared/perp/state';
import { isLiquidatable } from './keeper.loop.ts';

const NOW = 1_800_000_000;
const USD = 1_000_000n;

const market = (over: Partial<MarketState> = {}): MarketState => ({
  marketId: 1,
  symbol: 'TSLA',
  marketType: 1,
  status: 0,
  session: SESSION.RTH,
  quality: 0,
  indexPrice: (440n * USD).toString(),
  indexTs: NOW - 10,
  publishTime: NOW - 10,
  seq: '1',
  longUnits: '0',
  longCostUsd: '0',
  shortUnits: '0',
  shortCostUsd: '0',
  lockedUsd: '0',
  markedPnl: '0',
  cumBorrowIndex: '0',
  settlementPrice: '0',
  settlementTs: 0,
  params: {
    initialMarginRthBps: 2000,
    initialMarginOffhoursBps: 5000,
    maintenanceMarginBps: 500,
    openFeeBps: 8,
    closeFeeBps: 8,
    liqFeeBps: 100,
    liqKeeperShareBps: 3000,
    reserveBps: 30000,
    maxOiShareBps: 1500,
    maxImpactBps: 50,
    maxIndexAgeOpenSec: 60,
    maxIndexAgeCloseSec: 300,
    maxIndexChangeBps: 750,
    driftLimitBps: 500,
    driftWindowSec: 300,
    borrowRateHrCbps: 200,
    impactScalarUsd: (20_000n * USD).toString(),
    minPositionUsd: (10n * USD).toString(),
    maxPositionUsd: (2_500n * USD).toString(),
    minCollateralUsd: (10n * USD).toString(),
    maxSkewBps: 750,
    overrideInitialMarginBps: 0,
    overrideUntilTs: 0,
  },
  ...over,
});

// Short 3 Einheiten, cost 1.004,8995, Collateral 349,19 — Suite: liquidierbar ab ~430
const short: PositionState = {
  address: 'Pos',
  owner: 'Owner',
  market: 'Mkt',
  side: SIDE.SHORT,
  sizeUnits: (3n * USD).toString(),
  costUsd: '1004899500',
  collateralUsd: '349194397',
  lockedUsd: '1047583191',
  borrowSnapshot: '0',
  openedTs: NOW - 1000,
  lastTs: NOW - 1000,
};

describe('isLiquidatable', () => {
  it('unter Maintenance auf dem aktuellen Index ⇒ liquidierbar, darüber nicht', () => {
    expect(isLiquidatable(short, market({ indexPrice: (440n * USD).toString() }), NOW)).toBe(true);
    expect(isLiquidatable(short, market({ indexPrice: (425n * USD).toString() }), NOW)).toBe(false);
  });

  it('nie bei geschlossener Börse oder totem Index (E1 / SK-Hynix-Falle)', () => {
    expect(isLiquidatable(short, market({ session: SESSION.CLOSED }), NOW)).toBe(false);
    expect(isLiquidatable(short, market({ indexTs: NOW - 301 }), NOW)).toBe(false);
    expect(isLiquidatable(short, market({ indexPrice: '0' }), NOW)).toBe(false);
  });
});
