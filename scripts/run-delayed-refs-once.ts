// delayed-refs-Job einmalig manuell ausführen (Bootstrap/Ops):
//   npx tsx scripts/run-delayed-refs-once.ts
import { getDb } from '@ssc/shared/db/client';
import { createRedis } from '@ssc/shared/redis';
import { finnhubJob } from '../apps/worker/src/pricing/finnhub.job.ts';

const redis = createRedis();
console.log('delayed-refs: start', new Date().toISOString());
await finnhubJob.run({ db: getDb(), redis, pub: redis });
console.log('delayed-refs: done', new Date().toISOString());
redis.disconnect();
