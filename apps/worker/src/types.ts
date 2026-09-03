import type { Redis } from 'ioredis';
import type { Db } from '@ssc/shared/db/client';

export interface JobCtx {
  db: Db;
  redis: Redis;
  /** separater Client für Pub/Sub-Publishes */
  pub: Redis;
}

/**
 * BullMQ-Job. Mit `everyMs` wiederkehrend (Intervall beim Boot aus config
 * aufgelöst); ohne `everyMs` nur auf Abruf (queue.add aus dem Web, z. B. Faucet)
 * — dann kommt der Job-Payload als `data`.
 */
/** Versuchszähler aus BullMQ (attempts/backoff aus queue.add) — für Jobs, die erst beim letzten Versuch endgültig scheitern dürfen. */
export interface JobMeta {
  attempt: number;
  maxAttempts: number;
}

export interface JobDef {
  name: string;
  /** ms, oder aus config abgeleitet (Boot-Zeitpunkt; Werte-Änderungen zur Laufzeit greifen in der Job-Logik) */
  everyMs?: number | ((cfg: Record<string, number>) => number);
  run(ctx: JobCtx, data?: unknown, meta?: JobMeta): Promise<void>;
}

/** Dauerläufer (z.B. Scheduler im RPS-Takt) — läuft bis zum Abort. */
export interface LoopDef {
  name: string;
  run(ctx: JobCtx, signal: AbortSignal): Promise<void>;
}
