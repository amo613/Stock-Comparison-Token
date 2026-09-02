// Hebel 3 (Jupiter-Budget messen): auch die Web-Calls (On-Demand-Quotes,
// Swap-Orders) zählen in dieselben Redis-Keys wie der Worker. Wird einmal
// pro Server-Prozess aus instrumentation.ts geladen (Next-Startup-Hook).
import { jupiterHooks } from '@ssc/shared/clients/jupiter';
import { JUPITER_BUDGET_TTL_S, jupiterBudgetKey, minuteBucket } from '@ssc/shared/redis';
import { getRedis } from './redis.ts';

if (!jupiterHooks.onCall) {
  jupiterHooks.onCall = ({ key, status }) => {
    try {
      const b = minuteBucket();
      const p = getRedis().pipeline();
      p.incr(jupiterBudgetKey(key, b)).expire(jupiterBudgetKey(key, b), JUPITER_BUDGET_TTL_S);
      if (status === 429) {
        p.incr(jupiterBudgetKey(key, b, '429')).expire(jupiterBudgetKey(key, b, '429'), JUPITER_BUDGET_TTL_S);
      }
      p.exec().catch(() => {});
    } catch {
      /* Zähler ist Komfort, nie Pflicht */
    }
  };
}
