// Messung 6 — Option A: Werden Pyth-Preis-Konten on-chain gepflegt, sodass
// wir Referenzkurse OHNE Hermes-Key über den RPC lesen können?
// Kontrollgruppe: BTC/USD (sicher gesponsert). Testgruppe: Equity-Feeds aus
// der DB. Ausführen: npx tsx scripts/measure/measure-6-onchain-pyth.ts
import { PublicKey } from '@solana/web3.js';
import { sql } from 'drizzle-orm';
import { createDb } from '@ssc/shared/db/client';
import { getMultipleAccounts } from '@ssc/shared/clients/rpc';
import {
  PYTH_PUSH_ORACLE_PROGRAM_ID,
  decodePriceUpdateV2,
} from '@ssc/shared/solana/pyth-onchain';

const BTC = 'e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43';

const pda = (feedIdHex: string, shard: number): string => {
  const shardLe = Buffer.alloc(2);
  shardLe.writeUInt16LE(shard);
  const [addr] = PublicKey.findProgramAddressSync(
    [shardLe, Buffer.from(feedIdHex, 'hex')],
    new PublicKey(PYTH_PUSH_ORACLE_PROGRAM_ID),
  );
  return addr.toBase58();
};

const db = createDb();
const rows = (
  await db.execute(sql`
    SELECT u.ticker, u.pyth_feed_id
    FROM underlying u
    JOIN token t ON t.underlying_id = u.id
    JOIN token_latest l ON l.token_id = t.id
    WHERE u.pyth_feed_id IS NOT NULL
    GROUP BY u.ticker, u.pyth_feed_id
    ORDER BY max(l.liquidity_usd) DESC NULLS LAST
    LIMIT 12`)
).rows as { ticker: string; pyth_feed_id: string }[];

const feeds = [{ ticker: 'BTC (Kontrolle)', pyth_feed_id: BTC }, ...rows];
const now = Date.now();

for (const shard of [0, 1]) {
  console.log(`\n=== Shard ${shard} ===`);
  const addrs = feeds.map((f) => pda(f.pyth_feed_id, shard));
  const accounts = await getMultipleAccounts(addrs);
  let found = 0;
  accounts.forEach((acc, i) => {
    const f = feeds[i]!;
    if (!acc) {
      console.log(`  ${f.ticker.padEnd(16)} — KEIN Konto (${addrs[i]})`);
      return;
    }
    found++;
    try {
      const p = decodePriceUpdateV2(acc.data);
      const ageMin = ((now - p.publishTime.getTime()) / 60000).toFixed(1);
      const feedOk = p.feedId === f.pyth_feed_id.toLowerCase().replace(/^0x/, '');
      console.log(
        `  ${f.ticker.padEnd(16)} price=${p.price.toFixed(4).padStart(12)} conf=${p.conf.toFixed(4)} ` +
          `publish=${p.publishTime.toISOString()} age=${ageMin}min ${p.verificationLevel} ` +
          `feedIdMatch=${feedOk} owner=${acc.owner}`,
      );
    } catch (e) {
      console.log(`  ${f.ticker.padEnd(16)} — Decode-Fehler: ${(e as Error).message}`);
    }
  });
  console.log(`  → ${found}/${feeds.length} Konten existieren auf Shard ${shard}`);
  if (found === feeds.length) break;
}
