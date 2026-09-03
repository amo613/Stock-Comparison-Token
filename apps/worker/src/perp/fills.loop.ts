// Fill-Nachlese (PERP-CONCEPT A.4, „Chain ist die Wahrheit"): Web und Keeper schreiben
// Fills sofort nach der Bestätigung — schlägt das fehl (RPC-Schluckauf, Neustart), holt
// dieser Loop alle 2 min nach. Quelle: Signaturen des Collateral-Vaults — jede Open/Close/
// Liquidation/Settlement bewegt USDC durch ihn, Publishes und LP-Flüsse nicht. Dadurch
// landen auch Transaktionen in der Historie, die nicht über unsere Oberfläche liefen.
import { Connection } from '@solana/web3.js';
import { knownFillSignatures } from '@ssc/shared/db/queries/perp';
import { solanaDevnetRpcUrl } from '@ssc/shared/env';
import { recordFillsFromChain } from '@ssc/shared/perp/fills';
import { collateralVaultPda } from '@ssc/shared/perp/program';
import { sleep } from '../sleep.ts';
import type { LoopDef } from '../types.ts';

const TICK_MS = 2 * 60_000;
const PAGE = 100;

export const fillsLoop: LoopDef = {
  name: 'perp-fills',
  async run(ctx, signal) {
    const connection = new Connection(solanaDevnetRpcUrl(), 'confirmed');
    const vault = collateralVaultPda();
    // ponytail: Nachlese-Fenster = die letzten 100 Vault-Signaturen je Tick (Devnet: Stunden bis
    // Tage). Upgrade-Pfad: `until` bis zur letzten verbuchten Signatur paginieren.
    while (!signal.aborted) {
      const started = Date.now();
      try {
        const infos = await connection.getSignaturesForAddress(vault, { limit: PAGE }, 'confirmed');
        const sigs = infos.filter((i) => !i.err).map((i) => i.signature);
        const known = await knownFillSignatures(ctx.db, sigs);
        let recorded = 0;
        for (const sig of sigs.filter((s) => !known.has(s)).reverse()) {
          if (signal.aborted) break;
          recorded += await recordFillsFromChain(connection, ctx.db, sig);
        }
        if (recorded > 0) console.log(`[fills] ${recorded} Fills nachgetragen`);
      } catch (err) {
        console.error('[fills] tick failed:', err);
      }
      await sleep(TICK_MS - (Date.now() - started), signal);
    }
  },
};
