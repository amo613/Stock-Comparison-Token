import { describe, expect, it } from 'vitest';
import { shouldInsertTick, type TickKey } from './tick.ts';

const t0 = '2026-09-08T14:00:00.000Z';
const plus = (s: number) => new Date(Date.parse(t0) + s * 1000).toISOString();
const row = (over: Partial<TickKey> = {}): TickKey => ({ index: 100, phase: 'open', quality: 0, ts: t0, ...over });

describe('shouldInsertTick (Dedupe + 60-s-Heartbeat)', () => {
  it('erste Zeile immer', () => {
    expect(shouldInsertTick(null, row())).toBe(true);
  });

  it('unverändert innerhalb des Heartbeats: keine Zeile', () => {
    expect(shouldInsertTick(row(), row({ ts: plus(10) }))).toBe(false);
    expect(shouldInsertTick(row(), row({ ts: plus(59) }))).toBe(false);
  });

  it('Index-, Phasen- oder Quality-Änderung ⇒ Zeile', () => {
    expect(shouldInsertTick(row(), row({ ts: plus(10), index: 100.01 }))).toBe(true);
    expect(shouldInsertTick(row(), row({ ts: plus(10), phase: 'halted' }))).toBe(true);
    expect(shouldInsertTick(row(), row({ ts: plus(10), quality: 1 }))).toBe(true);
  });

  it('Heartbeat nach 60 s trotz Gleichstand', () => {
    expect(shouldInsertTick(row(), row({ ts: plus(60) }))).toBe(true);
  });
});
