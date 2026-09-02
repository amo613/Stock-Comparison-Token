import { describe, expect, it } from 'vitest';
import { PERP_QUALITY } from '@ssc/shared/redis';
import { QUALITY_LEGEND, qualityFlags } from './quality.ts';

describe('qualityFlags', () => {
  it('0 => keine Flags', () => {
    expect(qualityFlags(0)).toEqual([]);
  });

  it('dekodiert einzelne Bits nach dem Shared-Kontrakt', () => {
    expect(qualityFlags(PERP_QUALITY.FAIR_STALE)).toEqual(['fair_stale']);
    expect(qualityFlags(PERP_QUALITY.AMPEL_DEGRADED)).toEqual(['ampel_degraded']);
    expect(qualityFlags(PERP_QUALITY.WIDE_CONF)).toEqual(['wide_conf']);
    expect(qualityFlags(PERP_QUALITY.CLAMPED)).toEqual(['clamped']);
  });

  it('kombiniert Bits in Bitwert-Reihenfolge', () => {
    expect(qualityFlags(1 | 4)).toEqual(['fair_stale', 'wide_conf']);
    expect(qualityFlags(15)).toEqual(['fair_stale', 'ampel_degraded', 'wide_conf', 'clamped']);
  });

  it('meldet fremde Bits als unknown statt sie zu verschlucken', () => {
    expect(qualityFlags(16)).toEqual(['unknown']);
    expect(qualityFlags(8 | 32)).toEqual(['clamped', 'unknown']);
  });
});

describe('QUALITY_LEGEND', () => {
  it('bildet jeden Kontrakt-Bitwert auf seinen Namen ab', () => {
    expect(QUALITY_LEGEND).toEqual({ 1: 'fair_stale', 2: 'ampel_degraded', 4: 'wide_conf', 8: 'clamped' });
  });
});
