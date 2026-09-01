import { PublicKey } from '@solana/web3.js';
import { sql } from 'drizzle-orm';
import { createDb } from '@ssc/shared/db/client';
import { getMultipleAccounts } from '@ssc/shared/clients/rpc';
import { PYTH_PUSH_ORACLE_PROGRAM_ID, decodePriceUpdateV2 } from '@ssc/shared/solana/pyth-onchain';

const SHARDS = [0, 1, 2, 3];
const db = createDb();
const rows = (await db.execute(sql`SELECT ticker, pyth_feed_id FROM underlying WHERE pyth_feed_id IS NOT NULL`)).rows as { ticker: string; pyth_feed_id: string }[];
console.log(`${rows.length} underlyings mit feed id; scanne shards ${SHARDS.join(',')}`);

const push = new PublicKey(PYTH_PUSH_ORACLE_PROGRAM_ID);
const jobs: { ticker: string; shard: number; addr: string }[] = [];
for (const r of rows) for (const shard of SHARDS) {
  const le = Buffer.alloc(2); le.writeUInt16LE(shard);
  jobs.push({ ticker: r.ticker, shard, addr: PublicKey.findProgramAddressSync([le, Buffer.from(r.pyth_feed_id, 'hex')], push)[0].toBase58() });
}
const now = Date.now();
const best = new Map<string, { shard: number; ageMin: number; price: number }>();
for (let i = 0; i < jobs.length; i += 100) {
  const batch = jobs.slice(i, i + 100);
  const accounts = await getMultipleAccounts(batch.map((j) => j.addr));
  accounts.forEach((acc, k) => {
    if (!acc) return;
    try {
      const p = decodePriceUpdateV2(acc.data);
      const ageMin = (now - p.publishTime.getTime()) / 60000;
      const j = batch[k]!;
      const prev = best.get(j.ticker);
      if (!prev || ageMin < prev.ageMin) best.set(j.ticker, { shard: j.shard, ageMin, price: p.price });
    } catch { /* fremdes Format ignorieren */ }
  });
  if (i % 500 === 0) console.log(`  ${i}/${jobs.length}…`);
}
const fresh = [...best.entries()].filter(([, v]) => v.ageMin < 26 * 60);
const stale = [...best.entries()].filter(([, v]) => v.ageMin >= 26 * 60);
console.log(`\nKonten gefunden für ${best.size}/${rows.length} Underlyings`);
console.log(`davon FRISCH (<26h): ${fresh.length} | veraltet: ${stale.length}`);
const byShard = new Map<number, number>();
for (const [, v] of fresh) byShard.set(v.shard, (byShard.get(v.shard) ?? 0) + 1);
console.log('frische nach Shard:', JSON.stringify([...byShard.entries()]));
console.log('\nFrische Beispiele:', fresh.slice(0, 25).map(([t, v]) => `${t}(s${v.shard},${v.ageMin.toFixed(0)}m,$${v.price.toFixed(2)})`).join(' '));
console.log('\nVeraltete:', stale.slice(0, 15).map(([t, v]) => `${t}(${(v.ageMin / 1440).toFixed(1)}d)`).join(' '));
