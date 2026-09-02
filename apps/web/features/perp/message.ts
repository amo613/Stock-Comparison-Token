// Perp-Index-Nachricht (Redis-Wert perpIndexKey UND WS-Payload perp:<MARKT>)
// an der Trust-Boundary validieren — EIN Schema für Client-Hook und Server,
// deshalb ohne 'use client' und ohne Server-Imports (nur Typ + zod).
import { z } from 'zod';
import type { PerpIndexMessage } from '@ssc/shared/redis';

// z.ZodType<PerpIndexMessage> hält das Schema compile-sicher deckungsgleich
// mit dem Shared-Kontrakt (packages/shared/src/redis.ts).
export const perpIndexMessageSchema: z.ZodType<PerpIndexMessage> = z.object({
  marketId: z.number(),
  symbol: z.string(),
  marketType: z.enum(['index', 'convergence', 'pre_ipo']),
  index: z.number(),
  conf: z.number().nullable(),
  phase: z.enum(['open', 'closed', 'halted']),
  quality: z.number(),
  leverageMaxX10: z.number(),
  ts: z.string(),
});

/** JSON-String oder Objekt -> Nachricht; kaputt/fremd => null, nie werfen. */
export const parsePerpIndexMessage = (raw: unknown): PerpIndexMessage | null => {
  try {
    const value: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const parsed = perpIndexMessageSchema.safeParse(value);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
};
