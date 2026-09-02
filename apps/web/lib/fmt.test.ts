import { describe, expect, it } from 'vitest';
import { bpsClass, fmtAge, fmtBps, fmtDate, fmtPctSigned, fmtSol, fmtUsd } from './fmt.ts';

describe('fmt', () => {
  it('null wird "—", nie 0 (keine erfundenen Werte)', () => {
    expect(fmtUsd(null)).toBe('—');
    expect(fmtBps(null)).toBe('—');
    expect(fmtPctSigned(undefined)).toBe('—');
    expect(fmtSol(null)).toBe('—');
    expect(fmtDate(null)).toBe('—');
    expect(bpsClass(null)).toBe('faint');
  });

  it('bps mit Vorzeichen und Richtung', () => {
    expect(fmtBps(135)).toBe('+135 bp');
    expect(fmtBps(-567)).toBe('-567 bp');
    expect(bpsClass(1)).toBe('pos');
    expect(bpsClass(-1)).toBe('neg');
  });

  it('numeric-Strings aus der DB werden en-US formatiert', () => {
    expect(fmtUsd('317.07')).toBe('$317.07');
    expect(fmtPctSigned('1.5')).toBe('+1.5%');
    expect(fmtSol(0.00123)).toBe('0.0012 SOL');
  });

  it('Alters-Badge relativ', () => {
    const now = new Date('2026-09-01T12:00:00Z');
    expect(fmtAge(new Date('2026-09-01T11:59:57Z'), now)).toBe('3 s ago');
    expect(fmtAge(new Date('2026-09-01T11:55:00Z'), now)).toBe('5 min ago');
    expect(fmtAge(null)).toBe('—');
  });

  it('Datum kurz, kaputte Eingabe ehrlich "—"', () => {
    expect(fmtDate('2026-09-02T12:00:00Z')).toBe('Sep 2, 2026');
    expect(fmtDate('kein datum')).toBe('—');
  });
});
