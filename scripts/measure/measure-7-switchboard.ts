// Messung 7 — Option B: Liefert Switchboard (das zweite große Solana-Oracle)
// KOSTENLOSE On-Chain-Referenzkurse für US-Aktien — insbesondere den Long
// Tail, den Pyth nicht mehr frei hergibt (PLTR, HOOD, COIN, GLD, LLY, …)?
//
// Methode (nur lesend, Helius via @ssc/shared/env):
//  1. VOLLSCAN Legacy-Pull-Feeds: getProgramAccounts auf das On-Demand-
//     Programm SBondM… (PullFeedAccountData: 3208 Bytes, Discriminator
//     [196,27,108,196,10,215,219,40] = b58 "ZoV7s83c7bd"); per dataSlice nur
//     feed_hash…result (Bytes 2120–2392). Layout aus dem SDK-Quelltext
//     (switchboard-xyz/solana-sdk, src/on_demand/accounts/pull_feed.rs,
//     repr(C): name @2180, last_update_timestamp @2216, result.value i128
//     @2264 mit Skala 1e18, result.slot @2368).
//  2. VOLLSCAN neues Quote-Programm orac1e… (Discriminator ASCII "SBOracle"):
//     Konto = 8 disc + 32 queue + u16-Länge + ed25519-Ix-Blob (Suffix trägt
//     slot; Message = 32 slothash + N×49 PackedFeedInfo[feed_id 32, value
//     i128/1e18, min_samples 1]). Layout aus oracle_quote/*.rs.
//  3. Frische Quote-Feed-IDs (<24 h) über die öffentliche Crossbar-API
//     auflösen: GET https://crossbar.switchboard.xyz/v2/fetch/{feed_id}
//     (Feed-Definition, Name im Protobuf-Kopf). Es gibt KEINEN
//     Listen-/Such-Endpunkt — Discovery geht nur über den Chain-Scan.
//  4. Abdeckung gegen die Top-40-Ticker aus der DB (READ-ONLY).
//
// Lesen kostet 0 (öffentliche Konten); Updates zahlt, wer sie postet
// (Pull-Oracle: Crank-Tx + Oracle-Fee) — genau daran hängt die Frische.
// Ausführen: npx tsx scripts/measure/measure-7-switchboard.ts
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { createDb } from '@ssc/shared/db/client';
import { getMultipleAccounts } from '@ssc/shared/clients/rpc';
import { solanaRpcUrl } from '@ssc/shared/env';
import { CACHE_DIR, sleep } from './lib.ts';

const ON_DEMAND_PROGRAM = 'SBondMDrcV3K4kxZR1HNVT7osZxAHVHgYXL5Ze1oMUv';
const QUOTE_PROGRAM = 'orac1eFjzWL5R3RbbdMV68K9H6TaCVVcL6LjvQQWAbz';
const V2_PROGRAM = 'SW1TCH7qEPTdLsDHRgPuMQjbQxKdH2aBStViMFnt64f'; // Legacy V2
const PULL_FEED_DISC_B58 = 'ZoV7s83c7bd'; // sha256("account:PullFeedAccountData")[0..8]
const QUOTE_DISC_B58 = 'EviaS3pZdZe'; // ASCII "SBOracle"
const V2_AGG_DISC_B58 = 'dSu47BPhVp8'; // sha256("account:AggregatorAccountData")[0..8]
const CROSSBAR = 'https://crossbar.switchboard.xyz';

// ponytail: getProgramAccounts/getSlot nur hier gebraucht — bewusst NICHT in
// shared/clients/rpc.ts gezogen (Decke: Messskript; Upgrade-Pfad: bei
// Integration in den Worker dorthin verschieben).
const rpc = async <T>(method: string, params: unknown[]): Promise<T> => {
  const res = await fetch(solanaRpcUrl(), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`rpc ${method}: HTTP ${res.status}`);
  const body = (await res.json()) as { result?: T; error?: { message: string } };
  if (body.error) throw new Error(`rpc ${method}: ${body.error.message}`);
  return body.result as T;
};

type GpaAccount = { pubkey: string; account: { data: [string, string] } };

const i128At = (b: Buffer, off: number): number => {
  const lo = b.readBigUInt64LE(off);
  const hi = b.readBigInt64LE(off + 8);
  return Number((hi << 64n) | lo) / 1e18;
};

// ---- 1. Ticker-Liste ----
// Basis: Top 30 nach Liquidität (wie Messung 6). Stand 01.09.2026 ist
// token_latest.liquidity_usd allerdings durchgehend NULL (Sweep befüllt sie
// gerade nicht) — dann ist die Reihenfolge zufällig. Deshalb IMMER zusätzlich
// der heiße Kern + der Long Tail aus der Aufgabenstellung, damit die
// Abdeckungstabelle die relevanten Namen zeigt.
const KERN_UND_LONGTAIL = [
  'AAPL', 'NVDA', 'MSFT', 'AMZN', 'META', 'GOOGL', 'TSLA', 'SPY', 'QQQ', 'MSTR',
  'PLTR', 'HOOD', 'COIN', 'GLD', 'LLY', 'XOM', 'KO', 'PEP', 'AVGO', 'CRWD', 'UNH',
];
const db = createDb();
const dbRows = (
  await db.execute(sql`
    SELECT u.ticker, max(l.liquidity_usd) AS liq
    FROM underlying u
    JOIN token t ON t.underlying_id = u.id
    JOIN token_latest l ON l.token_id = t.id
    GROUP BY u.ticker
    ORDER BY max(l.liquidity_usd) DESC NULLS LAST
    LIMIT 30`)
).rows as { ticker: string; liq: string | null }[];
if (dbRows.every((r) => r.liq === null)) {
  console.log('HINWEIS: liquidity_usd ist in token_latest komplett NULL — DB-Reihenfolge ist zufällig.');
}
const tickers = [...new Set([...KERN_UND_LONGTAIL, ...dbRows.map((r) => r.ticker)])];
console.log(`Geprüfte Ticker (${tickers.length}): ${tickers.join(' ')}\n`);

// ---- 2. Vollscan Legacy-Pull-Feeds ----
const nowSec = Math.floor(Date.now() / 1000);
const pullAccs = await rpc<GpaAccount[]>('getProgramAccounts', [
  ON_DEMAND_PROGRAM,
  {
    encoding: 'base64',
    filters: [{ dataSize: 3208 }, { memcmp: { offset: 0, bytes: PULL_FEED_DISC_B58 } }],
    dataSlice: { offset: 2120, length: 272 }, // feed_hash … Ende CurrentResult
  },
]);
interface PullFeed { pubkey: string; name: string; ageDays: number; value: number }
const pullFeeds: PullFeed[] = pullAccs.map((a) => {
  const d = Buffer.from(a.account.data[0], 'base64');
  return {
    pubkey: a.pubkey,
    name: d.subarray(60, 92).toString('utf8').replace(/\0/g, '').trim(),
    ageDays: (nowSec - Number(d.readBigInt64LE(96))) / 86400,
    value: i128At(d, 144),
  };
});
const pullFresh = pullFeeds.filter((f) => f.ageDays < 1);
console.log(`Pull-Feeds (${ON_DEMAND_PROGRAM}): ${pullFeeds.length} Konten, davon <24h aktualisiert: ${pullFresh.length}`);

// ---- 3. Vollscan Quote-Programm ----
const slotNow = await rpc<number>('getSlot', [{ commitment: 'confirmed' }]);
const quoteAccs = await rpc<GpaAccount[]>('getProgramAccounts', [
  QUOTE_PROGRAM,
  { encoding: 'base64', filters: [{ memcmp: { offset: 0, bytes: QUOTE_DISC_B58 } }] },
]);
interface QuoteFeed { feedId: string; value: number; ageMin: number }
const quoteFeeds = new Map<string, QuoteFeed>(); // feedId -> frischester Quote
let quoteParseErrors = 0;
for (const a of quoteAccs) {
  const d = Buffer.from(a.account.data[0], 'base64');
  try {
    const len = d.readUInt16LE(40);
    const ed = d.subarray(42, 42 + len);
    const numSigs = ed[0]!;
    if (numSigs === 0 || numSigs > 8) throw new Error(`sigs=${numSigs}`);
    const suffix = ed.subarray(ed.length - (numSigs + 13));
    if (suffix.subarray(numSigs + 9).toString('ascii') !== 'SBOD') throw new Error('tail');
    const slot = Number(suffix.readBigUInt64LE(numSigs));
    const ageMin = ((slotNow - slot) * 0.4) / 60; // ~0,4 s/Slot
    const msgOff = ed.readUInt16LE(2 + 8); // erste Ed25519SignatureOffsets
    const msgSize = ed.readUInt16LE(2 + 10);
    const msg = ed.subarray(msgOff, msgOff + msgSize);
    for (let o = 32; o + 49 <= msg.length; o += 49) {
      const feedId = msg.subarray(o, o + 32).toString('hex');
      const prev = quoteFeeds.get(feedId);
      if (!prev || ageMin < prev.ageMin) {
        quoteFeeds.set(feedId, { feedId, value: i128At(msg, o + 32), ageMin });
      }
    }
  } catch {
    quoteParseErrors++;
  }
}
const quoteFresh = [...quoteFeeds.values()].filter((q) => q.ageMin < 24 * 60);
console.log(
  `Quote-Konten (${QUOTE_PROGRAM}): ${quoteAccs.length} Konten ` +
    `(${quoteParseErrors} nicht parsebar), ${quoteFeeds.size} Feed-IDs, davon <24h: ${quoteFresh.length}`,
);

// ---- 4. Frische Quote-Feeds über Crossbar benennen ----
// Feed-Definitionen sind unveränderlich (ID = Hash) => Datei-Cache, damit
// Wiederholungsläufe nicht in Crossbars IP-Drossel (429) laufen.
mkdirSync(CACHE_DIR, { recursive: true });
const NAME_CACHE_FILE = join(CACHE_DIR, 'switchboard-feed-names.json');
let nameCache: Record<string, string> = {};
try {
  nameCache = JSON.parse(readFileSync(NAME_CACHE_FILE, 'utf8')) as Record<string, string>;
} catch {
  /* kein Cache — erster Lauf */
}
const quoteNames = new Map<string, string>(Object.entries(nameCache));
for (const q of quoteFresh) {
  if (quoteNames.has(q.feedId)) continue;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`${CROSSBAR}/v2/fetch/${q.feedId}`, {
        signal: AbortSignal.timeout(15000),
      });
      if (res.status === 429) {
        await sleep(3000 * (attempt + 1));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { data } = (await res.json()) as { data: string };
      // Name = erste druckbare Zeichenkette im Protobuf-Kopf der Definition.
      const m = Buffer.from(data, 'base64').subarray(0, 80).toString('latin1').match(/[\x20-\x7e]{4,60}/);
      quoteNames.set(q.feedId, m ? m[0] : '?');
      break;
    } catch (e) {
      quoteNames.set(q.feedId, `(Crossbar-Fehler: ${(e as Error).message})`);
      break;
    }
  }
  quoteNames.set(q.feedId, quoteNames.get(q.feedId) ?? '(Crossbar: wiederholt 429)');
  await sleep(400); // Crossbar drosselt Bursts pro IP
}
writeFileSync(
  NAME_CACHE_FILE,
  JSON.stringify(Object.fromEntries([...quoteNames].filter(([, n]) => !n.startsWith('(')))),
);
console.log('\nFrische Quote-Feeds (<24h) laut Crossbar:');
for (const q of [...quoteFresh].sort((a, b) => a.ageMin - b.ageMin)) {
  console.log(`  ${(quoteNames.get(q.feedId) ?? '?').padEnd(36)} ${String(q.value).slice(0, 12).padStart(13)}  vor ${q.ageMin.toFixed(0)} min`);
}

// ---- 5. Gegencheck Legacy V2 (deprecated, aber der Vollständigkeit halber) ----
const v2Accs = await rpc<GpaAccount[]>('getProgramAccounts', [
  V2_PROGRAM,
  {
    encoding: 'base64',
    filters: [{ memcmp: { offset: 0, bytes: V2_AGG_DISC_B58 } }],
    dataSlice: { offset: 8, length: 32 }, // name: [u8;32] direkt nach dem Discriminator
  },
]);
const v2Names = v2Accs.map((a) => ({
  pubkey: a.pubkey,
  name: Buffer.from(a.account.data[0], 'base64').toString('utf8').replace(/\0/g, '').trim(),
}));
console.log(`\nLegacy-V2-Aggregatoren (${V2_PROGRAM}): ${v2Names.length} Konten`);

// ---- 6. Abdeckung gegen unsere Ticker ----
// "echt" = Feed aufs UNDERLYING (TICKER/USD); "token" = Feed auf den
// tokenisierten Wrapper (TICKERx/…, "-- xStocks Agg") — Letzterer ist ein
// DEX-Preis des Tokens (Birdeye-Job) und KEIN Referenzkurs.
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const direct = (t: string) => new RegExp(`^${esc(t)}\\s*[/-]\\s*USD`, 'i');
const tokenized = (t: string) => new RegExp(`^${esc(t)}x\\b|^${esc(t)}\\s+--\\s`, 'i');

// V2-Matches (lockerer: "TSLA Price" trägt kein /USD) + Frische layoutfrei:
// jüngster i64 im Konto, der wie ein Unix-Timestamp aussieht (das V2-Layout
// ist lang und deprecated — exaktes Dekodieren lohnt hier nicht).
const v2Match = new Map<string, { name: string; pubkey: string; ageDays?: number }>();
for (const t of tickers) {
  const m = v2Names.find((v) => new RegExp(`^${esc(t)}[\\sx/-]`, 'i').test(v.name));
  if (m) v2Match.set(t, { ...m });
}
if (v2Match.size > 0) {
  const entries = [...v2Match.values()];
  const full = await getMultipleAccounts(entries.map((e) => e.pubkey));
  full.forEach((acc, i) => {
    if (!acc) return;
    const d = Buffer.from(acc.data.buffer, acc.data.byteOffset, acc.data.byteLength);
    let newest = 0;
    for (let o = 0; o + 8 <= d.length; o++) {
      const ts = Number(d.readBigInt64LE(o));
      if (ts > 1_500_000_000 && ts <= nowSec && ts > newest) newest = ts;
    }
    entries[i]!.ageDays = newest > 0 ? (nowSec - newest) / 86400 : Infinity;
  });
}

console.log('\nTicker  | Pull-Feed (Underlying)     | Pull-Feed (Token)          | Quote <24h (Name)          | V2-Aggregator');
console.log('--------|----------------------------|----------------------------|----------------------------|--------------');
let anyLiveUnderlying = 0;
for (const t of tickers) {
  const fmt = (f: PullFeed | undefined) =>
    f ? `${f.ageDays < 1 ? 'FRISCH' : `${f.ageDays.toFixed(0)}d alt`} (${f.name})`.slice(0, 26) : '—';
  const best = (rx: RegExp) =>
    pullFeeds.filter((f) => rx.test(f.name)).sort((a, b) => a.ageDays - b.ageDays)[0];
  const u = best(direct(t));
  const tok = best(tokenized(t));
  const qDirect = quoteFresh.find((qf) => direct(t).test(quoteNames.get(qf.feedId) ?? ''));
  const qToken = quoteFresh.find((qf) => tokenized(t).test(quoteNames.get(qf.feedId) ?? ''));
  const q = qDirect ?? qToken;
  const v2 = v2Match.get(t);
  if ((u && u.ageDays < 1) || qDirect) anyLiveUnderlying++;
  console.log(
    `${t.padEnd(7)} | ${fmt(u).padEnd(26)} | ${fmt(tok).padEnd(26)} | ` +
      `${(q ? `${quoteNames.get(q.feedId)} (${q.ageMin.toFixed(0)}min)` : '—').slice(0, 26).padEnd(26)} | ` +
      (v2 ? `${v2.name} (${v2.ageDays === undefined || v2.ageDays === Infinity ? 'nie' : `${v2.ageDays.toFixed(0)}d alt`})` : '—'),
  );
}

// Kontrollgruppe: Crypto-Feeds MÜSSEN frisch sein, sonst wäre die Methode kaputt.
const cryptoFresh = quoteFresh.filter((q) => /BTC|ETH|SOL|USDC/i.test(quoteNames.get(q.feedId) ?? ''));
console.log(`\nKontrolle Crypto (BTC/ETH/SOL/USDC) frisch im Quote-Programm: ${cryptoFresh.length} Feeds → Methode ${cryptoFresh.length > 0 ? 'valide' : 'FRAGLICH'}`);
console.log(
  `\nVERDIKT: ${anyLiveUnderlying}/${tickers.length} Ticker haben einen FRISCHEN ` +
    'Switchboard-Feed aufs Underlying (alle drei Programme geprüft: On-Demand, Quote, V2).',
);
if (anyLiveUnderlying === 0) {
  console.log(
    'Switchboard liefert derzeit KEINE gepflegten On-Chain-Referenzkurse für ' +
      'US-Aktien — vorhandene Equity-Konten sind tot oder preisen nur den ' +
      'tokenisierten Wrapper (Birdeye-DEX-Preis, kein Referenzkurs).',
  );
}
