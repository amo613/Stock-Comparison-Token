// Auto-Reopen nach Drift-Halt (Armin, 03.09.2026): jede Minute prüfen, welche laut DB
// aktiven Märkte on-chain PAUSED sind, und sie wieder öffnen, sobald der Index 15 min
// stabil war (reopen.ts). Devnet: der Payer ist Admin und sendet set_market_status.
// Mainnet (Admin = Multisig): der Loop meldet nur, dass die Bedingung erfüllt ist.
import { Connection, Transaction } from '@solana/web3.js';
import { getPerpIndexHistory, listActivePerpMarkets } from '@ssc/shared/db/queries/perp';
import { env, solanaDevnetRpcUrl } from '@ssc/shared/env';
import { MARKET_STATUS, configPda, createPerpProgram, marketPda, type PerpProgram } from '@ssc/shared/perp/program';
import { sendAndConfirmByPolling } from '@ssc/shared/solana/confirm';
import { loadPayer } from '@ssc/shared/solana/payer';
import { sleep } from '../sleep.ts';
import type { LoopDef } from '../types.ts';
import { REOPEN_STABLE_SEC, reopenDecision } from './reopen.ts';

const TICK_MS = 60_000;

const reopen = async (program: PerpProgram, connection: Connection, marketId: number) => {
  const payer = loadPayer();
  const ix = await program.methods
    .setMarketStatus(MARKET_STATUS.ACTIVE)
    .accountsStrict({ admin: payer.publicKey, config: configPda(), market: marketPda(marketId) })
    .instruction();
  return sendAndConfirmByPolling(connection, new Transaction().add(ix), [payer]);
};

export const reopenLoop: LoopDef = {
  name: 'perp-reopen',
  async run(ctx, signal) {
    if (!env.SOLANA_PAYER_SECRET_KEY) {
      console.warn('[reopen] SOLANA_PAYER_SECRET_KEY fehlt — Auto-Reopen bleibt aus');
      return;
    }
    const payer = loadPayer();
    const connection = new Connection(solanaDevnetRpcUrl(), 'confirmed');
    const program = createPerpProgram(connection, payer);
    // Meldungen nicht jede Minute wiederholen: je Markt merken, was zuletzt gesagt wurde.
    const lastReason = new Map<number, string>();

    while (!signal.aborted) {
      const started = Date.now();
      try {
        const config = await program.account.config.fetchNullable(configPda());
        const markets = await listActivePerpMarkets(ctx.db); // DB-aktiv = Operator will handeln
        const chain = await program.account.market.fetchMultiple(markets.map((m) => marketPda(m.id)));
        const now = new Date();
        for (const [i, m] of markets.entries()) {
          const acc = chain[i];
          if (!acc || acc.status !== MARKET_STATUS.PAUSED || Number(acc.indexTs) === 0) continue;
          const ticks = await getPerpIndexHistory(ctx.db, m.id, new Date(now.getTime() - (REOPEN_STABLE_SEC + 60) * 1000), now);
          const decision = reopenDecision(ticks, acc.driftLimitBps, Math.floor(now.getTime() / 1000));
          const reason = decision.ok ? 'stable' : decision.reason;
          if (lastReason.get(m.id) !== reason) {
            lastReason.set(m.id, reason);
            console.log(`[reopen] ${m.symbol} pausiert — ${decision.ok ? 'Index 15 min stabil' : `wartet: ${reason}`}`);
          }
          if (!decision.ok) continue;
          if (!config || !config.admin.equals(payer.publicKey)) {
            console.warn(`[reopen] ${m.symbol}: Bedingung erfüllt, aber Admin ist nicht der Worker-Key — bitte manuell aktivieren`);
            continue;
          }
          const signature = await reopen(program, connection, m.id);
          lastReason.delete(m.id);
          console.log(`[reopen] ${m.symbol} wieder aktiv (${signature})`);
        }
      } catch (err) {
        console.error('[reopen] tick failed:', err);
      }
      await sleep(TICK_MS - (Date.now() - started), signal);
    }
  },
};
