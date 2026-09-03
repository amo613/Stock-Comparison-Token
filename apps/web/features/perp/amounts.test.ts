import { describe, expect, it } from 'vitest';
import { e6ToNumber, fmtE6, parseE6, pctDistance } from './amounts.ts';

describe('parseE6', () => {
  it('liest ganze und gebrochene Beträge ohne Float-Rauschen', () => {
    expect(parseE6('250')).toBe(250_000_000n);
    expect(parseE6('250.5')).toBe(250_500_000n);
    expect(parseE6('1,000.25')).toBe(1_000_250_000n);
    expect(parseE6('0.000001')).toBe(1n);
    expect(parseE6('.5')).toBe(500_000n);
  });

  it('lehnt Leeres, Negatives, Buchstaben und mehr als 6 Nachkommastellen ab', () => {
    expect(parseE6('')).toBeNull();
    expect(parseE6('-5')).toBeNull();
    expect(parseE6('abc')).toBeNull();
    expect(parseE6('1.0000001')).toBeNull();
    expect(parseE6('.')).toBeNull();
  });
});

describe('fmtE6', () => {
  it('schneidet ab statt aufzurunden und setzt Tausendertrenner', () => {
    expect(fmtE6(1_600_160_000n)).toBe('1,600.16');
    expect(fmtE6(1_280_128n, 4)).toBe('1.2801');
    expect(fmtE6(-74_672_500n)).toBe('-74.67');
    expect(fmtE6('320032000', 3)).toBe('320.032');
    expect(fmtE6(null)).toBe('—');
    expect(fmtE6(5_000_000n, 0)).toBe('5');
  });

  it('e6ToNumber und Prozentabstand', () => {
    expect(e6ToNumber(320_032_000n)).toBeCloseTo(320.032);
    expect(pctDistance(320_000_000n, 271_900_000n)).toBeCloseTo(-15.03, 1);
    expect(pctDistance(0n, 1n)).toBeNull();
  });
});
