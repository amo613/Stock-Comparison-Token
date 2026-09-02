// perp-index-Job einmalig manuell ausführen (Bootstrap/Ops):
//   npx tsx scripts/run-perp-index-once.ts
// Löst je fälligem M2-Markt zwei Ultra-Quotes aus (Jupiter-Org-Limit teilt
// sich mit dem laufenden Worker) — sparsam einsetzen.
import { getDb } from '@ssc/shared/db/client';
import { listActivePerpMarkets } from '@ssc/shared/db/queries/perp';
import { createRedis, perpIndexKey } from '@ssc/shared/redis';
import { perpIndexJob } from '../apps/worker/src/perp/perp-index.job.ts';

const db = getDb();
const redis = createRedis();
console.log('perp-index: start', new Date().toISOString());
await perpIndexJob.run({ db, redis, pub: redis });
for (const m of await listActivePerpMarkets(db)) {
  console.log(`${m.symbol.padEnd(9)} ${(await redis.get(perpIndexKey(m.id))) ?? '— kein Tick'}`);
}
console.log('perp-index: done', new Date().toISOString());
redis.disconnect();
