import { describe, expect, it } from 'vitest';
import { bucketStart, parseWatermark, rollupWindow } from './watermark.ts';

const MIN = 60_000;
// Minutengenau ausgerichteter Anker: 1_700_000_040_000 = 28_333_334 * 60_000
const ALIGNED = 1_700_000_040_000;

describe('rollupWindow', () => {
  it('ohne Watermark: von floor(jetzt - lookback) bis zur letzten vollen Minute', () => {
    const now = ALIGNED + 55_500; // mitten in der Minute
    const win = rollupWindow(null, now, MIN, 5 * MIN);
    expect(win?.from.getTime()).toBe(bucketStart(now - 5 * MIN, MIN));
    expect(win?.to.getTime()).toBe(ALIGNED); // angefangene Minute NICHT enthalten
  });

  it('mit Watermark: Fenster beginnt exakt an der Watermark', () => {
    const win = rollupWindow(ALIGNED - 2 * MIN, ALIGNED + 10_000, MIN, 5 * MIN);
    expect(win?.from.getTime()).toBe(ALIGNED - 2 * MIN);
    expect(win?.to.getTime()).toBe(ALIGNED);
  });

  it('Watermark auf/nach der letzten vollen Grenze -> nichts zu tun', () => {
    expect(rollupWindow(ALIGNED, ALIGNED + 59_999, MIN, 5 * MIN)).toBeNull();
    expect(rollupWindow(ALIGNED + MIN, ALIGNED + 30_000, MIN, 5 * MIN)).toBeNull();
  });

  it('genau an der Bucket-Grenze: to = jetzt, ein voller Bucket', () => {
    const win = rollupWindow(ALIGNED - MIN, ALIGNED, MIN, 5 * MIN);
    expect(win?.from.getTime()).toBe(ALIGNED - MIN);
    expect(win?.to.getTime()).toBe(ALIGNED);
  });

  it('funktioniert mit Stunden-Buckets (rollup-1h)', () => {
    const HOUR = 3_600_000;
    const alignedHour = Math.floor((ALIGNED + 123) / HOUR) * HOUR;
    const win = rollupWindow(null, alignedHour + HOUR + 5, HOUR, 2 * HOUR);
    expect(win?.from.getTime()).toBe(alignedHour - HOUR);
    expect(win?.to.getTime()).toBe(alignedHour + HOUR);
  });
});

describe('parseWatermark', () => {
  it('parst nur positive Integer-Strings', () => {
    expect(parseWatermark('1700000040000')).toBe(1_700_000_040_000);
    expect(parseWatermark(null)).toBeNull();
    expect(parseWatermark('')).toBeNull();
    expect(parseWatermark('abc')).toBeNull();
    expect(parseWatermark('12.5')).toBeNull();
    expect(parseWatermark('-5')).toBeNull();
  });
});
