// Worker-Bootstrap: registriert alle Feature-Jobs (BullMQ) und startet die
// Dauerläufer (Scheduler). Ein Prozess, eine Queue, Dispatch nach Job-Name.
import { Queue, Worker } from 'bullmq';
import { createRedis } from '@ssc/shared/redis';
import { getDb } from '@ssc/shared/db/client';
import { getConfig } from '@ssc/shared/db/queries/config';
import { pricingJobs, pricingLoops } from './pricing/index.ts';
import { multiplierJobs } from './multiplier/index.ts';
import { discoveryJobs } from './discovery/index.ts';
import { maintenanceJobs } from './maintenance/index.ts';
import { perpJobs } from './perp/index.ts';
import type { JobCtx, JobDef, LoopDef } from './types.ts';

const QUEUE = 'jobs';

const jobs: JobDef[] = [...pricingJobs, ...multiplierJobs, ...discoveryJobs, ...maintenanceJobs, ...perpJobs];
const loops: LoopDef[] = [...pricingLoops];

const ctx: JobCtx = { db: getDb(), redis: createRedis(), pub: createRedis() };
const cfg = await getConfig(ctx.db);

const queue = new Queue(QUEUE, { connection: createRedis() });

// Alte Repeat-Definitionen aufräumen (Intervalle können sich geändert haben)
for (const old of await queue.getJobSchedulers()) {
  await queue.removeJobScheduler(old.key);
}
for (const job of jobs) {
  const every = typeof job.everyMs === 'function' ? job.everyMs(cfg) : job.everyMs;
  await queue.upsertJobScheduler(job.name, { every }, { name: job.name });
  console.log(`[worker] scheduled ${job.name} every ${every}ms`);
}

const byName = new Map(jobs.map((j) => [j.name, j]));
const bullWorker = new Worker(
  QUEUE,
  async (bullJob) => {
    const def = byName.get(bullJob.name);
    if (!def) throw new Error(`unknown job: ${bullJob.name}`);
    await def.run(ctx);
  },
  { connection: createRedis(), concurrency: 4 },
);
bullWorker.on('failed', (job, err) => {
  console.error(`[worker] ${job?.name} failed:`, err.message);
});

const abort = new AbortController();
for (const loop of loops) {
  console.log(`[worker] starting loop ${loop.name}`);
  loop.run(ctx, abort.signal).catch((err) => {
    console.error(`[worker] loop ${loop.name} crashed:`, err);
    process.exitCode = 1;
    abort.abort();
  });
}

const shutdown = async () => {
  console.log('[worker] shutting down');
  abort.abort();
  await bullWorker.close();
  await queue.close();
  ctx.redis.disconnect();
  ctx.pub.disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

console.log(`[worker] up — ${jobs.length} jobs, ${loops.length} loops`);
