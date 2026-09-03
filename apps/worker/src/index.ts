// Worker-Bootstrap: registriert alle Feature-Jobs (BullMQ) und startet die
// Dauerläufer (Scheduler). Ein Prozess, eine Queue, Dispatch nach Job-Name.
import { Queue, Worker } from 'bullmq';
import { createRedis, JUPITER_BUDGET_TTL_S, jupiterBudgetKey, minuteBucket } from '@ssc/shared/redis';
import { jupiterHooks } from '@ssc/shared/clients/jupiter';
import { getDb } from '@ssc/shared/db/client';
import { getConfig } from '@ssc/shared/db/queries/config';
import { pricingJobs, pricingLoops } from './pricing/index.ts';
import { multiplierJobs } from './multiplier/index.ts';
import { discoveryJobs } from './discovery/index.ts';
import { maintenanceJobs } from './maintenance/index.ts';
import { perpJobs, perpLoops } from './perp/index.ts';
import { faucetJobs } from './faucet/index.ts';
import { oracleLoops } from './oracle/index.ts';
import type { JobCtx, JobDef, LoopDef } from './types.ts';

const QUEUE = 'jobs';

const jobs: JobDef[] = [
  ...pricingJobs,
  ...multiplierJobs,
  ...discoveryJobs,
  ...maintenanceJobs,
  ...perpJobs,
  ...faucetJobs,
];
const loops: LoopDef[] = [...pricingLoops, ...oracleLoops, ...perpLoops];

const ctx: JobCtx = { db: getDb(), redis: createRedis(), pub: createRedis() };

// Hebel 3: jeden Jupiter-Call zählen (je Key, je Minute) — Budget messen
// statt schätzen. Feuer-und-vergessen, ein Zählerfehler stoppt keinen Job.
jupiterHooks.onCall = ({ key, status }) => {
  const b = minuteBucket();
  const p = ctx.redis.pipeline();
  p.incr(jupiterBudgetKey(key, b)).expire(jupiterBudgetKey(key, b), JUPITER_BUDGET_TTL_S);
  if (status === 429) {
    p.incr(jupiterBudgetKey(key, b, '429')).expire(jupiterBudgetKey(key, b, '429'), JUPITER_BUDGET_TTL_S);
  }
  p.exec().catch(() => {});
};
setInterval(async () => {
  const b = minuteBucket(new Date(Date.now() - 60_000)); // abgeschlossene Minute
  const [a, bb, a429, b429] = await ctx.redis.mget(
    jupiterBudgetKey('A', b),
    jupiterBudgetKey('B', b),
    jupiterBudgetKey('A', b, '429'),
    jupiterBudgetKey('B', b, '429'),
  );
  console.log(
    `[jupiter] Minute ${b}: Key A ${a ?? 0}/min (429: ${a429 ?? 0}) · Key B ${bb ?? 0}/min (429: ${b429 ?? 0})`,
  );
}, 60_000).unref();
const cfg = await getConfig(ctx.db);

const queue = new Queue(QUEUE, { connection: createRedis() });

// Alte Repeat-Definitionen aufräumen (Intervalle können sich geändert haben)
for (const old of await queue.getJobSchedulers()) {
  await queue.removeJobScheduler(old.key);
}
for (const job of jobs) {
  if (job.everyMs === undefined) {
    console.log(`[worker] on-demand job ${job.name}`);
    continue;
  }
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
    await def.run(ctx, bullJob.data, { attempt: bullJob.attemptsMade + 1, maxAttempts: bullJob.opts.attempts ?? 1 });
  },
  // name ⇒ Redis-Client-Name, damit das Web per queue.getWorkersCount() sieht, ob ein Worker hängt (Faucet-Gate)
  { connection: createRedis(), concurrency: 4, name: 'ssc-worker' },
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
