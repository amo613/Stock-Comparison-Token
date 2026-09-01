import { describe, expect, it } from 'vitest';
import { bpsClass, fmtAge, fmtBps, fmtPctSigned, fmtUsd } from './fmt.ts';

describe('fmt', () => {
  it('null wird "—", nie 0 (keine erfundenen Werte)', () => {
    expect(fmtUsd(null)).toBe('—');
    expect(fmtBps(null)).toBe('—');
    expect(fmtPctSigned(undefined)).toBe('—');
    expect(bpsClass(null)).toBe('faint');
  });

  it('bps mit Vorzeichen und Richtung', () => {
    expect(fmtBps(135)).toBe('+135 bp');
    expect(fmtBps(-567)).toBe('-567 bp');
    expect(bpsClass(1)).toBe('pos');
    expect(bpsClass(-1)).toBe('neg');
  });

  it('numeric-Strings aus der DB werden formatiert', () => {
    expect(fmtUsd('317.07')).toContain('317,07');
  });

  it('Alters-Badge relativ', () => {
    const now = new Date('2026-09-01T12:00:00Z');
    expect(fmtAge(new Date('2026-09-01T11:59:57Z'), now)).toBe('vor 3 s');
    expect(fmtAge(new Date('2026-09-01T11:55:00Z'), now)).toBe('vor 5 min');
    expect(fmtAge(null)).toBe('—');
  });
});
