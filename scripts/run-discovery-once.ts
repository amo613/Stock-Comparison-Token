// Discovery-Job einmalig manuell ausführen (Bootstrap/Ops):
//   npx tsx scripts/run-discovery-once.ts
// Erster Lauf auf leerer DB: ~1.200 serielle Inserts + Hermes-Feed-Suchen —
// dauert einige Minuten (bewusst, ponytail-Kommentar im Job).
import { getDb } from '@ssc/shared/db/client';
import { createRedis } from '@ssc/shared/redis';
import { discoveryJobs } from '../apps/worker/src/discovery/index.ts';

const redis = createRedis();
const ctx = { db: getDb(), redis, pub: redis };

const job = discoveryJobs.find((j) => j.name === 'discovery');
if (!job) throw new Error('discovery job not found');

console.log('discovery: start', new Date().toISOString());
await job.run(ctx);
console.log('discovery: done', new Date().toISOString());
redis.disconnect();
