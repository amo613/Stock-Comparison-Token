// Publisher-Smoke (Wegwerf-Spike): den Oracle-Publisher ~40 s gegen Devnet
// laufen lassen und die Market-Accounts vorher/nachher zeigen. Lokal liegt
// kein Index in Redis (die Engine läuft auf Railway) — deshalb wird je aktivem
// Markt der LETZTE ECHTE Tick aus perp_index_point (Neon) mit frischem
// Zeitstempel nach Redis gespiegelt. Kein erfundener Preis, nur ein alter.
//   npx tsx scripts/run-publisher-once.ts
// NICHT parallel zum Railway-Worker mit gesetztem Publisher laufen lassen (BadSequence).
import { Connection } from '@solana/web3.js';
import { getDb } from '../packages/shared/src/db/client.ts';
import { getLatestPerpIndex, listActivePerpMarkets } from '../packages/shared/src/db/queries/perp.ts';
import { solanaDevnetRpcUrl } from '../packages/shared/src/env.ts';
import { createPerpProgram, fromE6, marketPda } from '../packages/shared/src/perp/program.ts';
import { createRedis, perpIndexKey, type PerpIndexMessage, type PerpPhase } from '../packages/shared/src/redis.ts';
import { publisherLoop } from '../apps/worker/src/oracle/publisher.loop.ts';

const RUN_MS = 40_000;

const main = async () => {
  const db = getDb();
  const redis = createRedis();
  const program = createPerpProgram(new Connection(solanaDevnetRpcUrl(), 'confirmed'));
  const rows = await listActivePerpMarkets(db);

  const show = async (label: string) => {
    const markets = await program.account.market.fetchMultiple(rows.map((r) => marketPda(r.id)));
    console.log(`\n${label}`);
    rows.forEach((r, i) => {
      const m = markets[i];
      console.log(
        m
          ? `  ${String(r.id).padStart(2)} ${r.symbol.padEnd(10)} index ${fromE6(m.indexPrice).toFixed(4).padStart(12)} seq ${String(m.seq).padStart(4)} session ${m.session} status ${m.status} age ${Math.max(0, Math.floor(Date.now() / 1000) - Number(m.indexTs))}s`
          : `  ${String(r.id).padStart(2)} ${r.symbol.padEnd(10)} FEHLT on-chain (scripts/perp-bootstrap.ts)`,
      );
    });
  };
  await show('Vorher');

  let seeded = 0;
  for (const r of rows) {
    const tick = await getLatestPerpIndex(db, r.id);
    if (!tick) {
      console.warn(`  ${r.symbol}: kein Tick in perp_index_point — übersprungen`);
      continue;
    }
    const msg: PerpIndexMessage = {
      marketId: r.id,
      symbol: r.symbol,
      marketType: r.marketType,
      index: tick.index,
      conf: tick.conf,
      phase: tick.phase as PerpPhase,
      quality: tick.quality,
      leverageMaxX10: tick.leverageMaxX10,
      ts: new Date().toISOString(),
    };
    await redis.set(perpIndexKey(r.id), JSON.stringify(msg));
    seeded++;
  }
  console.log(`\n${seeded} Index-Nachrichten aus Neon nach Redis gespiegelt — Publisher läuft ${RUN_MS / 1000} s …`);

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), RUN_MS);
  await publisherLoop.run({ db, redis, pub: redis }, abort.signal);
  clearTimeout(timer);
  await show('Nachher');
  redis.disconnect();
};

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
