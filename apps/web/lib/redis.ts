import { createRedis } from '@ssc/shared/redis';

// Redis-Client pro Prozess genau einmal erzeugen (Quote-Cache). Lazy, damit
// `next build` beim Einsammeln der Route-Module keine Verbindung öffnet.
let _redis: ReturnType<typeof createRedis> | undefined;
export const getRedis = () => (_redis ??= createRedis());
