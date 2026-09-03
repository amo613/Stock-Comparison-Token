// Oracle-Publisher (PERP-CONCEPT Kapitel 2 §2): spiegelt den Off-Chain-Index
// (Redis perpIndexKey, geschrieben vom perp-index-Job) alle 10 s auf Devnet.
// Send/Confirm-Muster §2.4: skipPreflight + maxRetries 0, Signaturen in einer
// Pending-Liste, Bestätigung per getSignatureStatuses-Polling, nie ein Retry
// derselben Tx (der nächste Tick hat frischere Daten). Die Chain ist die
// einzige seq-Wahrheit — jeder Tick liest die Market-Accounts.
import { ComputeBudgetProgram, Connection, LAMPORTS_PER_SOL, Transaction } from '@solana/web3.js';
import { z } from 'zod';
import type { Db } from '@ssc/shared/db/client';
import { listActivePerpMarkets, type PerpMarketRow } from '@ssc/shared/db/queries/perp';
import { env, solanaDevnetRpcUrl } from '@ssc/shared/env';
import { big, bn, configPda, createPerpProgram, lpVaultPda, marketPda, type PerpProgram } from '@ssc/shared/perp/program';
import { perpIndexKey, type PerpIndexMessage } from '@ssc/shared/redis';
import { loadPayer } from '@ssc/shared/solana/payer';
import type { JobCtx, LoopDef } from '../types.ts';
import { chunk, planUpdates, type ChainMarket, type PlannedUpdate } from './plan.ts';

const TICK_MS = 10_000;
const IDLE_MS = 60_000;
const HEARTBEAT_SEC = 30; // < max_index_age_open_sec (60) der M1-Märkte
const MAX_MESSAGE_AGE_SEC = 60;
const MAX_SKEW_SEC = 25; // < MAX_PUBLISH_SKEW_SEC (30) on-chain
const BATCH = 12; // Tx-Größenlimit (1232 B): ~28 B Args + 32 B Meta je Update
const MIN_SOL = 1;
const BALANCE_EVERY_TICKS = 60;
const MARKET_CACHE_MS = 60_000;

const messageSchema = z.object({
  marketId: z.number(),
  symbol: z.string(),
  marketType: z.enum(['index', 'convergence', 'pre_ipo']),
  index: z.number(),
  conf: z.number().nullable(),
  phase: z.enum(['open', 'closed', 'halted']),
  quality: z.number().int(),
  leverageMaxX10: z.number().int(),
  ts: z.string(),
});

interface Pending {
  signature: string;
  lastValidBlockHeight: number;
  marketIds: number[];
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted || ms <= 0) return resolve();
    const done = () => {
      clearTimeout(t);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const t = setTimeout(done, ms);
    signal.addEventListener('abort', done);
  });

let marketCache: { at: number; rows: PerpMarketRow[] } | null = null;
const activeMarkets = async (db: Db) => {
  if (marketCache && Date.now() - marketCache.at < MARKET_CACHE_MS) return marketCache.rows;
  marketCache = { at: Date.now(), rows: await listActivePerpMarkets(db) };
  return marketCache.rows;
};

const readMessages = async (ctx: JobCtx, ids: number[]): Promise<Map<number, PerpIndexMessage>> => {
  if (ids.length === 0) return new Map();
  const raw = await ctx.redis.mget(...ids.map(perpIndexKey));
  const out = new Map<number, PerpIndexMessage>();
  raw.forEach((r, i) => {
    if (!r) return;
    // Ein kaputter Key darf nicht den ganzen Tick (alle Märkte) kosten.
    let json: unknown;
    try {
      json = JSON.parse(r);
    } catch {
      console.warn(`[publisher] ${perpIndexKey(ids[i]!)}: kein gültiges JSON — übersprungen`);
      return;
    }
    const parsed = messageSchema.safeParse(json);
    if (parsed.success) out.set(ids[i]!, parsed.data);
    else console.warn(`[publisher] ${perpIndexKey(ids[i]!)}: unerwartetes Format — übersprungen`);
  });
  return out;
};

const readChain = async (program: PerpProgram, ids: number[]): Promise<ChainMarket[]> => {
  const accounts = await program.account.market.fetchMultiple(ids.map(marketPda));
  const out: ChainMarket[] = [];
  accounts.forEach((m, i) => {
    if (!m) return;
    out.push({
      marketId: ids[i]!,
      indexPrice: big(m.indexPrice),
      indexTs: Number(m.indexTs),
      publishTime: Number(m.publishTime),
      seq: big(m.seq),
      session: m.session,
      quality: m.quality,
      maxIndexChangeBps: m.maxIndexChangeBps,
    });
  });
  return out;
};

const sendBatch = async (
  program: PerpProgram,
  connection: Connection,
  updates: PlannedUpdate[],
): Promise<Pending> => {
  const payer = loadPayer();
  const ix = await program.methods
    .publishIndex(
      updates.map((u) => ({
        marketId: u.marketId,
        price: bn(u.price),
        publishTime: bn(u.publishTime),
        seq: bn(u.seq),
        session: u.session,
        quality: u.quality,
      })),
    )
    .accountsStrict({ oracleAuthority: payer.publicKey, config: configPda(), lpVault: lpVaultPda() })
    .remainingAccounts(updates.map((u) => ({ pubkey: marketPda(u.marketId), isSigner: false, isWritable: true })))
    .instruction();
  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 50_000 + 30_000 * updates.length }),
    ix,
  );
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  tx.recentBlockhash = blockhash;
  tx.feePayer = payer.publicKey;
  tx.sign(payer);
  const signature = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: true, maxRetries: 0 });
  return { signature, lastValidBlockHeight, marketIds: updates.map((u) => u.marketId) };
};

/** Pending-Signaturen prüfen; true ⇒ mindestens eine Batch ist on-chain gescheitert. */
const settlePending = async (connection: Connection, pending: Pending[]): Promise<{ left: Pending[]; failed: boolean }> => {
  if (pending.length === 0) return { left: [], failed: false };
  const { value } = await connection.getSignatureStatuses(pending.map((p) => p.signature));
  const height = await connection.getBlockHeight('confirmed');
  const left: Pending[] = [];
  let failed = false;
  pending.forEach((p, i) => {
    const s = value[i];
    if (s?.err) {
      failed = true;
      console.error(`[publisher] Batch ${p.signature} gescheitert (Märkte ${p.marketIds.join(',')}): ${JSON.stringify(s.err)}`);
      return;
    }
    if (s && (s.confirmationStatus === 'confirmed' || s.confirmationStatus === 'finalized')) return;
    if (height > p.lastValidBlockHeight) {
      console.warn(`[publisher] Batch ${p.signature} nicht gelandet (Blockhash abgelaufen) — kein Retry, nächster Tick`);
      return;
    }
    left.push(p);
  });
  return { left, failed };
};

export const publisherLoop: LoopDef = {
  name: 'oracle-publisher',
  async run(ctx, signal) {
    if (!env.SOLANA_PAYER_SECRET_KEY) {
      console.warn('[publisher] SOLANA_PAYER_SECRET_KEY fehlt — Publisher bleibt aus');
      return;
    }
    const payer = loadPayer();
    const connection = new Connection(solanaDevnetRpcUrl(), 'confirmed');
    const program = createPerpProgram(connection, payer);

    // Warten, bis das Programm gebootstrappt ist und dieser Key die Oracle-Authority hält.
    while (!signal.aborted) {
      const config = await program.account.config.fetchNullable(configPda()).catch(() => null);
      if (config && config.oracleAuthority.equals(payer.publicKey)) break;
      console.warn(
        config
          ? `[publisher] Oracle-Authority ist ${config.oracleAuthority.toBase58()}, nicht ${payer.publicKey.toBase58()} — idle`
          : '[publisher] kein Config-Account on-chain (scripts/perp-bootstrap.ts) — idle',
      );
      await sleep(IDLE_MS, signal);
    }
    console.log(`[publisher] aktiv als ${payer.publicKey.toBase58()} auf ${solanaDevnetRpcUrl().replace(/api-key=.*/, 'api-key=…')}`);

    let pending: Pending[] = [];
    let isolate = false;
    let tick = 0;
    while (!signal.aborted) {
      const started = Date.now();
      try {
        const settled = await settlePending(connection, pending);
        pending = settled.left;
        // Nach einem Fehlschlag einzeln senden, um den Verursacher zu isolieren (§2.3).
        isolate = settled.failed;

        const rows = await activeMarkets(ctx.db);
        const ids = rows.map((r) => r.id);
        const [chain, messages] = await Promise.all([readChain(program, ids), readMessages(ctx, ids)]);
        const updates = planUpdates({
          chain,
          messages,
          openCapX10: new Map(rows.map((r) => [r.id, r.maxLeverageOpenX10])),
          nowSec: Math.floor(Date.now() / 1000),
          heartbeatSec: HEARTBEAT_SEC,
          maxMessageAgeSec: MAX_MESSAGE_AGE_SEC,
          maxSkewSec: MAX_SKEW_SEC,
        });
        const inFlight = new Set(pending.flatMap((p) => p.marketIds));
        const due = updates.filter((u) => !inFlight.has(u.marketId)); // seq noch nicht verbraucht? erst landen lassen
        if (due.length > 0) {
          const batches = chunk(due, isolate ? 1 : BATCH);
          for (const b of batches) pending.push(await sendBatch(program, connection, b));
          const clamped = due.filter((u) => u.clamped).map((u) => u.marketId);
          console.log(
            `[publisher] ${due.length} Updates in ${batches.length} Tx (${due.filter((u) => u.reason === 'change').length} Änderungen, ${due.filter((u) => u.reason === 'heartbeat').length} Heartbeats${clamped.length ? `, Gap-Staging: ${clamped.join(',')}` : ''})`,
          );
        }

        if (tick++ % BALANCE_EVERY_TICKS === 0) {
          const balance = await connection.getBalance(payer.publicKey);
          if (balance < MIN_SOL * LAMPORTS_PER_SOL) {
            console.warn(`[publisher] Publisher-Key hat ${balance / LAMPORTS_PER_SOL} SOL — Devnet-Airdrop`);
            await connection.requestAirdrop(payer.publicKey, LAMPORTS_PER_SOL).catch((err) => console.error('[publisher] Airdrop fehlgeschlagen:', err));
          }
        }
      } catch (err) {
        console.error('[publisher] tick failed:', err);
      }
      await sleep(TICK_MS - (Date.now() - started), signal);
    }
  },
};
