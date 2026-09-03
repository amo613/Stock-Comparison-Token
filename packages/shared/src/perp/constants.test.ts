import { describe, expect, it } from 'vitest';
import { deviationBp, e6ToDecimal, toE6 } from './constants.ts';

describe('e6ToDecimal', () => {
  it('schreibt e6-Beträge exakt mit sechs Nachkommastellen, Vorzeichen erhalten', () => {
    expect(e6ToDecimal(1_600_160_000n)).toBe('1600.160000');
    expect(e6ToDecimal(1_280_128n)).toBe('1.280128');
    expect(e6ToDecimal(-160_000n)).toBe('-0.160000');
    expect(e6ToDecimal(0n)).toBe('0.000000');
  });
});

describe('deviationBp', () => {
  it('liest den M2-Offset-Index als Abweichung in bp', () => {
    expect(deviationBp(toE6(9_433))).toBe(-567);
    expect(deviationBp(toE6(10_000))).toBe(0);
    expect(deviationBp(toE6(10_012.5))).toBe(12.5);
  });
});
