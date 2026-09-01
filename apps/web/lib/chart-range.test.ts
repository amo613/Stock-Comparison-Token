import { describe, expect, it } from 'vitest';
import { intervalForRange, rangeSchema, rangeStart } from './chart-range.ts';

describe('rangeSchema', () => {
  it('akzeptiert nur die sechs definierten Ranges', () => {
    for (const r of ['1h', '1d', '1w', '1mo', '3mo', 'all']) {
      expect(rangeSchema.safeParse(r).success).toBe(true);
    }
    expect(rangeSchema.safeParse('5m').success).toBe(false);
    expect(rangeSchema.safeParse('').success).toBe(false);
  });
});

describe('intervalForRange', () => {
  it('1h => raw, 1d => 1m, alles Längere => 1h', () => {
    expect(intervalForRange('1h')).toBe('raw');
    expect(intervalForRange('1d')).toBe('1m');
    expect(intervalForRange('1w')).toBe('1h');
    expect(intervalForRange('1mo')).toBe('1h');
    expect(intervalForRange('3mo')).toBe('1h');
    expect(intervalForRange('all')).toBe('1h');
  });
});

describe('rangeStart', () => {
  const now = new Date('2026-08-31T12:00:00Z');

  it('zieht die Range-Dauer ab', () => {
    expect(rangeStart('1h', now).toISOString()).toBe('2026-08-31T11:00:00.000Z');
    expect(rangeStart('1d', now).toISOString()).toBe('2026-08-30T12:00:00.000Z');
    expect(rangeStart('1w', now).toISOString()).toBe('2026-08-24T12:00:00.000Z');
  });

  it('all beginnt bei Epoch', () => {
    expect(rangeStart('all', now).getTime()).toBe(0);
  });
});
