import { describe, expect, it } from 'vitest';
import { snapshotRow } from './snapshot.ts';

describe('snapshotRow', () => {
  it('NAV = owned − Trader-PnL, Anteilspreis und Auslastung wie das Programm, exakte Dezimalstrings', () => {
    const row = snapshotRow(
      {
        ownedLiquidityUsd: '100000000000',
        totalLockedUsd: '1500000000',
        tradersPnlCache: '-160000',
        totalShares: '100000000000',
        feePoolUsd: '640065',
        accFeePerShare: '6400650000',
        insuranceUsd: '384038',
        lockSeconds: 300,
        maxUtilizationOpenBps: 7000,
        maxUtilizationWithdrawBps: 8500,
        minDepositUsd: '10000000',
        cumFeesUsd: '1280128',
        cumBorrowFeesUsd: '0',
      },
      new Date('2026-09-03T12:00:00Z'),
    );
    expect(row.navUsd).toBe('100000.160000');
    expect(row.sharePrice).toBe('1.000001'); // 100000,16 / 100000 abgerundet auf e6
    expect(row.utilizationBps).toBe(150); // 1.500 / 100.000 = 1,5 %
    expect(row.cumFeesUsd).toBe('1.280128');
    expect(row.tradersPnlUsd).toBe('-0.160000');
    expect(row.accFeePerShare).toBe('6400650000');
  });
});
