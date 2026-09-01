import type { Redis } from 'ioredis';
import type { Db } from '@ssc/shared/db/client';

export interface JobCtx {
  db: Db;
  redis: Redis;
  /** separater Client für Pub/Sub-Publishes */
  pub: Redis;
}

/** Wiederkehrender BullMQ-Job. Intervall wird beim Boot aus config aufgelöst. */
export interface JobDef {
  name: string;
  /** ms, oder aus config abgeleitet (Boot-Zeitpunkt; Werte-Änderungen zur Laufzeit greifen in der Job-Logik) */
  everyMs: number | ((cfg: Record<string, number>) => number);
  run(ctx: JobCtx): Promise<void>;
}

/** Dauerläufer (z.B. Scheduler im RPS-Takt) — läuft bis zum Abort. */
export interface LoopDef {
  name: string;
  run(ctx: JobCtx, signal: AbortSignal): Promise<void>;
}
