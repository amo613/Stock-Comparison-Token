import { describe, expect, it } from 'vitest';
import { reopenDecision, type ReopenTick } from './reopen.ts';

const NOW = 1_800_000_000;
const tick = (agoSec: number, index: number, phase = 'open'): ReopenTick => ({ ts: new Date((NOW - agoSec) * 1000), index, phase });

describe('reopenDecision', () => {
  it('öffnet nach 15 min stabilem, frischem Index innerhalb des Drift-Limits', () => {
    const ticks = [tick(1000, 148.0), tick(600, 148.4), tick(300, 147.9), tick(30, 148.2)];
    expect(reopenDecision(ticks, 300, NOW)).toEqual({ ok: true });
  });

  it('nicht bei zu kurzem Fenster, totem Index, geschlossener Engine oder zu großer Spanne', () => {
    expect(reopenDecision([tick(600, 148), tick(30, 148)], 300, NOW).ok).toBe(false); // erst 10 min
    expect(reopenDecision([tick(1000, 148), tick(200, 148)], 300, NOW).ok).toBe(false); // jüngster Tick 200 s alt
    expect(reopenDecision([tick(1000, 148), tick(30, 148, 'halted')], 300, NOW).ok).toBe(false);
    expect(reopenDecision([tick(1000, 140.2), tick(30, 148.4)], 300, NOW)).toMatchObject({ ok: false, reason: expect.stringContaining('bp') }); // +5,8 %
    expect(reopenDecision([], 300, NOW).ok).toBe(false);
  });
});
