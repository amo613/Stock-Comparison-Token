import { describe, expect, it } from 'vitest';
import { normalizeFeedId, shouldInsertRefRow } from './pyth.job.ts';

describe('normalizeFeedId', () => {
  it('strips 0x and lowercases so DB-ids match Hermes-ids', () => {
    expect(normalizeFeedId('0xE62DF6C8B4A85FE1A67DB44DC12DE5DB330F7AC66B72DC658AFEDF0F4A415B43'))
      .toBe('e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43');
    expect(normalizeFeedId('abc')).toBe('abc');
  });
});

describe('shouldInsertRefRow (Zeilenflut-Dedupe, plan.md §3.3)', () => {
  const t1 = '2026-08-31T15:00:00.000Z';
  const t2 = '2026-08-31T15:00:05.000Z';

  it('first sighting always inserts', () => {
    expect(shouldInsertRefRow(null, { publishTime: t1, stale: false })).toBe(true);
  });

  it('frozen publishTime (market closed): no new row', () => {
    expect(
      shouldInsertRefRow({ publishTime: t1, stale: true }, { publishTime: t1, stale: true }),
    ).toBe(false);
  });

  it('moving publishTime inserts', () => {
    expect(
      shouldInsertRefRow({ publishTime: t1, stale: false }, { publishTime: t2, stale: false }),
    ).toBe(true);
  });

  it('stale transition inserts exactly once despite frozen publishTime', () => {
    // Übergang frisch -> stale: eine Zeile ...
    expect(
      shouldInsertRefRow({ publishTime: t1, stale: false }, { publishTime: t1, stale: true }),
    ).toBe(true);
    // ... der Folge-Poll (Redis hält jetzt stale:true) schreibt nicht erneut
    expect(
      shouldInsertRefRow({ publishTime: t1, stale: true }, { publishTime: t1, stale: true }),
    ).toBe(false);
  });
});
