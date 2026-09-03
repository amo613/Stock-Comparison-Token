// BullMQ-Producer fürs Web: reiht On-Demand-Jobs in die Worker-Queue ('jobs')
// ein — z. B. Faucet. Lazy, damit `next build` keine Redis-Verbindung öffnet.
import { Queue } from 'bullmq';
import { createRedis } from '@ssc/shared/redis';

let _queue: Queue | undefined;
export const getJobQueue = () => (_queue ??= new Queue('jobs', { connection: createRedis() }));
