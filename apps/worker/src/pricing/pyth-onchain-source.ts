// On-Chain-Quelle für Referenzkurse (Option A, MEASUREMENTS.md Messung 6):
// Der Pyth-Push-Oracle pflegt für den heißen Kern (~16 Titel, gemessen
// 01.09.2026 auf Shard 1) frische PriceUpdateV2-Konten. Wir lösen je Feed das
// frischeste Konto auf (Shard 1, dann 0), cachen die Auflösung 1 h und pollen
// danach NUR die aufgelösten Konten — ~1 getMultipleAccounts-Call pro Tick,
// bequem im Helius-Free-Budget. Feeds ohne gepflegtes Konto liefern nichts:
// ehrlich "kein Referenzkurs" (plan.md §3.3), nie ersetzen.
import { PublicKey } from '@solana/web3.js';
import { getMultipleAccounts } from '@ssc/shared/clients/rpc';
import type { PythPrice } from '@ssc/shared/clients/pyth';
import {
  PYTH_PUSH_ORACLE_PROGRAM_ID,
  decodePriceUpdateV2,
} from '@ssc/shared/solana/pyth-onchain';

const SHARDS = [1, 0]; // gemessen: der aktive Pusher nutzt Shard 1; 0 = Pyth-Sponsoring
const RESOLVE_TTL_MS = 60 * 60_000;
const FRESH_MAX_AGE_MS = 26 * 60 * 60_000; // "wird gepflegt" = publish < 26 h

/** Deterministische Konto-Adresse: PDA([shard u16 LE, feed_id], push-oracle). */
export const priceFeedAccount = (feedIdHex: string, shard: number): string => {
  const le = Buffer.alloc(2);
  le.writeUInt16LE(shard);
  return PublicKey.findProgramAddressSync(
    [le, Buffer.from(feedIdHex.replace(/^0x/, ''), 'hex')],
    new PublicKey(PYTH_PUSH_ORACLE_PROGRAM_ID),
  )[0].toBase58();
};

// ponytail: ein globaler Cache reicht — es gibt genau einen Aufrufer (pyth-Job
// mit der vollen Feed-Liste); bei Prozessneustart wird neu aufgelöst.
let resolved: { at: number; byFeed: Map<string, string> } | null = null;

const resolveAccounts = async (feedIds: string[]): Promise<Map<string, string>> => {
  if (resolved && Date.now() - resolved.at < RESOLVE_TTL_MS) return resolved.byFeed;
  const byFeed = new Map<string, string>();
  const now = Date.now();
  for (const shard of SHARDS) {
    const open = feedIds.filter((f) => !byFeed.has(f));
    if (open.length === 0) break;
    for (let i = 0; i < open.length; i += 100) {
      const batch = open.slice(i, i + 100);
      const addrs = batch.map((f) => priceFeedAccount(f, shard));
      const accounts = await getMultipleAccounts(addrs);
      accounts.forEach((acc, k) => {
        if (!acc) return;
        try {
          const p = decodePriceUpdateV2(acc.data);
          if (now - p.publishTime.getTime() < FRESH_MAX_AGE_MS) {
            byFeed.set(batch[k]!, addrs[k]!);
          }
        } catch {
          /* fremdes Kontoformat: nicht verwenden */
        }
      });
    }
  }
  resolved = { at: Date.now(), byFeed };
  console.log(`[pyth-onchain] ${byFeed.size}/${feedIds.length} Feeds on-chain frisch verfügbar`);
  return byFeed;
};

/** Gleiche Shape wie der Hermes-Client — der Job merkt keinen Unterschied. */
export const getLatestPricesOnChain = async (feedIds: string[]): Promise<PythPrice[]> => {
  if (feedIds.length === 0) return [];
  const byFeed = await resolveAccounts(feedIds);
  const pairs = feedIds.flatMap((f) => {
    const a = byFeed.get(f);
    return a ? [{ f, a }] : [];
  });
  const out: PythPrice[] = [];
  for (let i = 0; i < pairs.length; i += 100) {
    const batch = pairs.slice(i, i + 100);
    const accounts = await getMultipleAccounts(batch.map((p) => p.a));
    accounts.forEach((acc, k) => {
      if (!acc) return;
      try {
        const p = decodePriceUpdateV2(acc.data);
        out.push({ feedId: batch[k]!.f, price: p.price, conf: p.conf, publishTime: p.publishTime });
      } catch (e) {
        console.warn('[pyth-onchain] decode failed:', (e as Error).message);
      }
    });
  }
  return out;
};

/** Nur für Tests. */
export const clearOnChainResolveCache = () => {
  resolved = null;
};
