// Messung 4 (plan.md §13.4, §6-Vorbehalt): Tag-Endpunkt — Payload-Größe,
// Token-Anzahl, updatedAt-Alter; dann EIN /price/v3-Call mit 10 der aktivsten
// Mints und Vergleich usdPrice/blockId: ist der Tag-Endpunkt frisch genug?
import { getPrices } from '@ssc/shared/clients/jupiter';
import { ageStats } from './logic.ts';
import { fmt, JUPITER_MIN_GAP_MS, loadTagCache, sleep } from './lib.ts';

const SLOT_MS = 400; // Solana ~400 ms/Slot — für die blockId-Delta-Interpretation

const cache = await loadTagCache();
const fetchedAt = new Date(cache.fetchedAt);

console.log(`Endpunkt (funktionierend): ${cache.endpoint}  [query=stocks -> "Invalid tag provided.", s. lib.ts]`);
console.log(
  `Payload verified-Liste: ${cache.verifiedBytes} Bytes (${(cache.verifiedBytes / 1024 / 1024).toFixed(2)} MB dekomprimiert), ` +
    `Content-Length (Draht): ${cache.wireBytes ?? 'Header fehlt'}`,
);
console.log(`Token: ${cache.verifiedCount} verified gesamt, davon ${cache.tokens.length} mit tags∋stocks`);
console.log(`Nur-stocks-Anteil (re-serialisiert): ${cache.stocksBytes} Bytes (${(cache.stocksBytes / 1024 / 1024).toFixed(2)} MB)`);

const stats = ageStats(cache.tokens.map((t) => t.updatedAt), fetchedAt);
console.log(
  `updatedAt-Alter zum Fetch-Zeitpunkt: min=${fmt(stats.minS, 1)}s median=${fmt(stats.medianS, 1)}s ` +
    `max=${fmt(stats.maxS, 1)}s (n=${stats.count}, ohne updatedAt: ${stats.missing})`,
);
const buckets: [string, (a: number) => boolean][] = [
  ['<= 10s', (a) => a <= 10],
  ['<= 30s', (a) => a <= 30],
  ['<= 60s', (a) => a <= 60],
  ['<= 5min', (a) => a <= 300],
  ['> 5min', () => true],
];
const ages = cache.tokens
  .map((t) => (t.updatedAt === undefined ? NaN : (fetchedAt.getTime() - Date.parse(t.updatedAt)) / 1000))
  .filter((a) => !Number.isNaN(a));
let remaining = [...ages];
for (const [label, pred] of buckets) {
  const inBucket = remaining.filter(pred);
  remaining = remaining.filter((a) => !pred(a));
  console.log(`  ${label}: ${inBucket.length}`);
}

// --- Frische-Gegenprobe: EIN /price/v3-Call mit 10 der aktivsten Mints --------
const top10 = cache.tokens
  .filter((t) => (t.usdPrice ?? 0) > 0)
  .sort((a, b) => (b.stats1h?.numTraders ?? 0) - (a.stats1h?.numTraders ?? 0))
  .slice(0, 10);
console.log(`\nAktivste 10 (stats1h.numTraders): ${top10.map((t) => t.symbol).join(', ')}`);

await sleep(JUPITER_MIN_GAP_MS); // 1 RPS org-weit
const t0 = Date.now();
const prices = await getPrices(top10.map((t) => t.id));
const elapsedS = (t0 - fetchedAt.getTime()) / 1000;
console.log(`Zeit zwischen Tag-Fetch und /price/v3: ${elapsedS.toFixed(1)}s (Cache-Wiederverwendung — Δ unten einrechnen!)`);

const rows: Record<string, string>[] = [];
for (const t of top10) {
  const v3 = prices[t.id];
  if (!v3) {
    rows.push({ symbol: t.symbol, befund: '/price/v3 lieferte diesen Mint NICHT' });
    continue;
  }
  const tagBlock = t.priceBlockId ?? null;
  const v3Block = v3.blockId ?? null;
  const blockDelta = tagBlock != null && v3Block != null ? v3Block - tagBlock : null;
  // Implizite Serverlatenz des Tag-Endpunkts: blockDelta×SlotZeit minus der
  // Zeit, die zwischen den beiden Calls verging.
  const impliedLagS = blockDelta != null ? (blockDelta * SLOT_MS) / 1000 - elapsedS : null;
  rows.push({
    symbol: t.symbol,
    'tag usd': fmt(t.usdPrice),
    'v3 usd': fmt(v3.usdPrice),
    'Δ %': fmt(t.usdPrice != null ? ((v3.usdPrice - t.usdPrice) / t.usdPrice) * 100 : null, 3),
    'tag blockId': tagBlock == null ? '—' : String(tagBlock),
    'v3 blockId': v3Block == null ? '—' : String(v3Block),
    'Δ blocks': blockDelta == null ? '—' : String(blockDelta),
    'implizite Tag-Latenz s (≈Δblocks×0.4−Δt)': fmt(impliedLagS, 1),
  });
}
console.table(rows);

console.log(
  stats.medianS != null && stats.medianS <= 60
    ? `VERDIKT-INDIZ: Median-Alter ${fmt(stats.medianS, 1)}s <= 60s — Tag-Endpunkt als 30s-Basis-Sweep plausibel (Details MEASUREMENTS.md).`
    : `VERDIKT-INDIZ: Median-Alter ${fmt(stats.medianS, 1)}s > 60s — Fallback /price/v3 in 24 Batches erwägen (plan.md §6).`,
);
