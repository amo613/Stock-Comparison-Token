// Tick-Kern je Markt (Ergebnis von m1/m2/m3) + Persistenz-Entscheidung. Pur.
import type { PerpIndexMessage, PerpPhase } from '@ssc/shared/redis';

export interface TickCore {
  index: number;
  conf: number | null;
  phase: PerpPhase;
  quality: number; // Bitflags PERP_QUALITY
  leverageMaxX10: number;
  /** Eingangsdaten des Ticks — jsonb in perp_index_point (P6: öffentlich herleitbar) */
  inputs: Record<string, unknown>;
}

export const HEARTBEAT_MS = 60_000;

export type TickKey = Pick<PerpIndexMessage, 'index' | 'phase' | 'quality' | 'ts'>;

/**
 * Zeilenflut vermeiden: der Job tickt alle 10 s, geschrieben wird nur bei
 * Änderung von Index/Phase/Quality — plus ein Heartbeat alle 60 s, damit
 * "eingefroren" (Wochenende, Halt) von "Engine tot" unterscheidbar bleibt.
 */
export const shouldInsertTick = (
  lastRow: TickKey | null,
  next: TickKey,
  heartbeatMs = HEARTBEAT_MS,
): boolean =>
  lastRow == null ||
  lastRow.index !== next.index ||
  lastRow.phase !== next.phase ||
  lastRow.quality !== next.quality ||
  Date.parse(next.ts) - Date.parse(lastRow.ts) >= heartbeatMs;
