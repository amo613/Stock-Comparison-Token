import { describe, expect, it } from 'vitest';
import { overviewHref, parseOverviewParams } from './params.ts';

describe('parseOverviewParams', () => {
  it('liest gültige Werte', () => {
    expect(
      parseOverviewParams({ q: ' apple ', category: 'pre_ipo', tradability: 'liquid', comparable: '1', offset: '100' }),
    ).toEqual({ q: 'apple', category: 'pre_ipo', tradability: 'liquid', comparable: true, offset: 100 });
  });

  it('ignoriert kaputte Werte still (teilbare Links, nie 500)', () => {
    expect(
      parseOverviewParams({ category: 'bogus', tradability: 'x', comparable: 'true', offset: '-5', q: '  ' }),
    ).toEqual({ offset: 0 });
    expect(parseOverviewParams({ offset: 'NaN' })).toEqual({ offset: 0 });
  });

  it('nimmt bei Arrays den ersten Wert', () => {
    expect(parseOverviewParams({ q: ['tsla', 'aapl'] })).toEqual({ q: 'tsla', offset: 0 });
  });
});

describe('overviewHref', () => {
  const base = { q: 'ap', category: 'spot' as const, offset: 200 };

  it('Filterwechsel setzt offset zurück und erhält den Rest', () => {
    expect(overviewHref(base, { tradability: 'liquid' })).toBe('/?q=ap&category=spot&tradability=liquid');
  });

  it('undefined entfernt einen Filter ("Alle"-Chip)', () => {
    expect(overviewHref(base, { category: undefined })).toBe('/?q=ap');
  });

  it('"Weitere laden" behält Filter und setzt offset', () => {
    expect(overviewHref(base, { offset: 300 })).toBe('/?q=ap&category=spot&offset=300');
  });

  it('leerer Filter ergibt /', () => {
    expect(overviewHref({ offset: 0 }, {})).toBe('/');
    expect(overviewHref({ offset: 0, comparable: true }, { comparable: undefined })).toBe('/');
  });

  it('comparable wird als 1 kodiert', () => {
    expect(overviewHref({ offset: 0 }, { comparable: true })).toBe('/?comparable=1');
  });
});
