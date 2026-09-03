// Session-Mapping Index-Engine → Programm (E1 / Kapitel 2 §4.2): die Engine
// liefert phase + Eröffnungs-Hebel, das Programm kennt 0 RTH / 1 off-hours /
// 2 closed / 3 halted. RTH = voller Eröffnungs-Hebel des Markts.
import type { PerpIndexMessage } from '../redis.ts';
import { SESSION } from './constants.ts';

export type Session = (typeof SESSION)[keyof typeof SESSION];

export const sessionFromMessage = (msg: Pick<PerpIndexMessage, 'phase' | 'leverageMaxX10'>, maxLeverageOpenX10: number): Session => {
  if (msg.phase === 'halted') return SESSION.HALTED;
  if (msg.phase === 'closed') return SESSION.CLOSED;
  return msg.leverageMaxX10 >= maxLeverageOpenX10 ? SESSION.RTH : SESSION.OFF_HOURS;
};

export const isTradingSession = (session: number): boolean => session === SESSION.RTH || session === SESSION.OFF_HOURS;

export const SESSION_LABEL: Record<Session, string> = {
  [SESSION.RTH]: 'Regular hours',
  [SESSION.OFF_HOURS]: 'Extended hours',
  [SESSION.CLOSED]: 'Market closed',
  [SESSION.HALTED]: 'Halted',
};
