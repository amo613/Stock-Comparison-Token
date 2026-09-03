import { describe, expect, it } from 'vitest';
import { lpApr, navSeries, type SnapshotLike } from './vault-stats.ts';

const DAY = 86_400_000;
const NOW = Date.parse('2026-09-10T00:00:00Z');
const point = (daysAgo: number, over: Partial<SnapshotLike> = {}): SnapshotLike => ({
  ts: new Date(NOW - daysAgo * DAY),
  navUsd: 100_000,
  sharePrice: 1,
  accFeePerShare: '0',
  cumBorrowFeesUsd: 0,
  ...over,
});

describe('lpApr', () => {
  it('null unter einem Tag Historie oder mit nur einem Punkt', () => {
    expect(lpApr([point(0)], NOW)).toBeNull();
    expect(lpApr([point(0.5), point(0)], NOW)).toBeNull();
  });

  it('7 Tage: 0,001 USDC je Anteil aus dem Fee-Topf + 20 USDC Borrow auf 100k NAV', () => {
    // Fee-Topf: 0,001 $ je Anteil bei Anteilspreis 1 ⇒ 0,1 % in 7 d ⇒ 5,21 % p. a.
    // Borrow: 20 $ auf 100.000 $ ⇒ 0,02 % in 7 d ⇒ 1,04 % p. a.
    const r = lpApr([point(7), point(3.5, { accFeePerShare: '500000000', cumBorrowFeesUsd: 10 }), point(0, { accFeePerShare: '1000000000', cumBorrowFeesUsd: 20 })], NOW)!;
    expect(r.spanDays).toBe(7);
    expect(r.feeYieldPct).toBeCloseTo(5.214, 2);
    expect(r.borrowYieldPct).toBeCloseTo(1.043, 2);
    expect(r.aprPct).toBeCloseTo(6.257, 2);
  });

  it('nutzt nur die letzten 7 Tage und meldet die echte Spanne', () => {
    const r = lpApr([point(20, { accFeePerShare: '0' }), point(2, { accFeePerShare: '0' }), point(0, { accFeePerShare: '1000000000' })], NOW)!;
    expect(r.spanDays).toBe(2);
    expect(r.feeYieldPct).toBeCloseTo((0.001 / 1 / 2) * 365 * 100, 6);
  });
});

describe('navSeries', () => {
  it('Unix-Sekunden wie liveline erwartet', () => {
    expect(navSeries([point(0, { navUsd: 123.5 })])).toEqual([{ time: NOW / 1000, value: 123.5 }]);
  });
});
