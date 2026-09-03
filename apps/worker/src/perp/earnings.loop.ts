// Earnings-Override-Loop (PERP-CONCEPT Kapitel 3 Regel 9): alle 10 min den Finnhub-
// Earnings-Kalender der M1-Märkte prüfen und im Fenster T−1 15:00 ET bis T+1 10:00 ET
// per set_leverage_override (Oracle-Key) auf 3× deckeln. ETFs (SPY, QQQ) haben
// keine Termine ⇒ nichts. Bestandspositionen bleiben unangetastet (E2).
import { Connection, Transaction } from '@solana/web3.js';
import { getEarningsDates, hasFinnhubKey } from '@ssc/shared/clients/finnhub';
import { listActivePerpMarkets } from '@ssc/shared/db/queries/perp';
import { env, solanaDevnetRpcUrl } from '@ssc/shared/env';
import { bn, configPda, createPerpProgram, marketPda, type PerpProgram } from '@ssc/shared/perp/program';
import { sendAndConfirmByPolling } from '@ssc/shared/solana/confirm';
import { loadPayer } from '@ssc/shared/solana/payer';
import { sleep } from '../sleep.ts';
import type { LoopDef } from '../types.ts';
import { activeEarningsWindow, decideOverride, OVERRIDE_MARGIN_BPS } from './earnings.ts';

const TICK_MS = 10 * 60_000;
const IDLE_MS = 60_000;
const CALENDAR_TTL_MS = 6 * 3_600_000;
const LOOKAROUND_DAYS = 3;

const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

// Kalender je Ticker 6 h cachen: 6 Märkte × 4 Calls/Tag — weit unter dem Free-Tier.
const calendarCache = new Map<string, { at: number; dates: string[] }>();
const earningsDates = async (ticker: string): Promise<string[]> => {
  const hit = calendarCache.get(ticker);
  if (hit && Date.now() - hit.at < CALENDAR_TTL_MS) return hit.dates;
  const day = 86_400_000;
  const dates = await getEarningsDates(ticker, isoDate(Date.now() - LOOKAROUND_DAYS * day), isoDate(Date.now() + LOOKAROUND_DAYS * day));
  calendarCache.set(ticker, { at: Date.now(), dates });
  return dates;
};

const setOverride = async (program: PerpProgram, connection: Connection, marketId: number, bps: number, untilTs: number) => {
  const payer = loadPayer();
  const ix = await program.methods
    .setLeverageOverride(bps, bn(untilTs))
    .accountsStrict({ oracleAuthority: payer.publicKey, config: configPda(), market: marketPda(marketId) })
    .instruction();
  return sendAndConfirmByPolling(connection, new Transaction().add(ix), [payer]);
};

export const earningsLoop: LoopDef = {
  name: 'perp-earnings',
  async run(ctx, signal) {
    if (!env.SOLANA_PAYER_SECRET_KEY || !hasFinnhubKey()) {
      console.warn('[earnings] SOLANA_PAYER_SECRET_KEY oder FINNHUB_API_KEY fehlt — Earnings-Override bleibt aus');
      return;
    }
    const payer = loadPayer();
    const connection = new Connection(solanaDevnetRpcUrl(), 'confirmed');
    const program = createPerpProgram(connection, payer);

    while (!signal.aborted) {
      const config = await program.account.config.fetchNullable(configPda()).catch(() => null);
      if (config && config.oracleAuthority.equals(payer.publicKey)) break;
      console.warn('[earnings] kein Config-Account oder fremde Oracle-Authority — idle');
      await sleep(IDLE_MS, signal);
    }
    console.log(`[earnings] aktiv als ${payer.publicKey.toBase58()}`);

    while (!signal.aborted) {
      const started = Date.now();
      try {
        const markets = (await listActivePerpMarkets(ctx.db)).filter((m) => m.marketType === 'index');
        const chain = await program.account.market.fetchMultiple(markets.map((m) => marketPda(m.id)));
        const nowSec = Math.floor(Date.now() / 1000);
        for (const [i, m] of markets.entries()) {
          const acc = chain[i];
          if (!acc) continue;
          // Ein Markt (Kalender-Fehler, abgelehnte Tx) darf die übrigen in diesem Tick nicht kosten.
          try {
            const window = activeEarningsWindow(nowSec, await earningsDates(m.ticker));
            const decision = decideOverride(nowSec, { overrideInitialMarginBps: acc.overrideInitialMarginBps, overrideUntilTs: Number(acc.overrideUntilTs) }, window);
            if (decision.action === 'none') continue;
            const [bps, until] = decision.action === 'set' ? [OVERRIDE_MARGIN_BPS, decision.untilTs] : [0, 0];
            const signature = await setOverride(program, connection, m.id, bps, until);
            console.log(
              decision.action === 'set'
                ? `[earnings] ${m.symbol}: Earnings ${window?.date} — Eröffnung max 3× bis ${new Date(until * 1000).toISOString()} (${signature})`
                : `[earnings] ${m.symbol}: Override aufgehoben — kein Termin mehr im Fenster (${signature})`,
            );
          } catch (err) {
            console.error(`[earnings] ${m.symbol} failed:`, err);
          }
        }
      } catch (err) {
        console.error('[earnings] tick failed:', err);
      }
      await sleep(TICK_MS - (Date.now() - started), signal);
    }
  },
};
