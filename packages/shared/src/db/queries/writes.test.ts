import { describe, expect, it } from 'vitest';
import { bounded, boundedInt, numStr } from './writes.ts';

describe('bounded (Giftwert-Schutz, USARon-Fall)', () => {
  it('normale Werte passieren als String', () => {
    expect(bounded(1173316.21, 1e17)).toBe('1173316.21');
    expect(bounded(-4.57, 999_999)).toBe('-4.57');
  });

  it('Ausreißer über der Spalten-Decke werden ehrlich null (nie gekappt)', () => {
    // gemessen: USARon priceChange +1.000.251% sprengte numeric(10,4) und
    // ließ den GESAMTEN Batch platzen
    expect(bounded(1_000_251.74, 999_999)).toBeNull();
    expect(bounded(-2e18, 1e17)).toBeNull();
  });

  it('null/NaN bleiben null', () => {
    expect(bounded(null, 1)).toBeNull();
    expect(bounded(Number.NaN, 1)).toBeNull();
    expect(numStr(undefined)).toBeNull();
  });

  it('boundedInt rundet und deckelt', () => {
    expect(boundedInt(135.6, 10_000_000)).toBe(136);
    expect(boundedInt(2_147_483_648 * 10, 10_000_000)).toBeNull();
  });
});
