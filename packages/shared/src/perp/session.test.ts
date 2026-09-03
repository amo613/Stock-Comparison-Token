import { describe, expect, it } from 'vitest';
import { SESSION } from './constants.ts';
import { isTradingSession, sessionFromMessage } from './session.ts';

describe('sessionFromMessage', () => {
  it('M1: open + full leverage = RTH, open + reduced leverage = off-hours', () => {
    expect(sessionFromMessage({ phase: 'open', leverageMaxX10: 50 }, 50)).toBe(SESSION.RTH);
    expect(sessionFromMessage({ phase: 'open', leverageMaxX10: 20 }, 50)).toBe(SESSION.OFF_HOURS);
  });

  it('M2/M3 (24/7, cap 2x) are always RTH while open', () => {
    expect(sessionFromMessage({ phase: 'open', leverageMaxX10: 20 }, 20)).toBe(SESSION.RTH);
  });

  it('closed and halted map 1:1 (E1: no trade, no close, no liquidation)', () => {
    expect(sessionFromMessage({ phase: 'closed', leverageMaxX10: 20 }, 50)).toBe(SESSION.CLOSED);
    expect(sessionFromMessage({ phase: 'halted', leverageMaxX10: 50 }, 50)).toBe(SESSION.HALTED);
    expect(isTradingSession(SESSION.CLOSED)).toBe(false);
    expect(isTradingSession(SESSION.OFF_HOURS)).toBe(true);
  });
});
