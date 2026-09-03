import { PublicKey } from '@solana/web3.js';
import { z } from 'zod';
import {
  buildCloseTx,
  buildCollateralTx,
  buildLpClaimTx,
  buildLpDepositTx,
  buildLpWithdrawTx,
  buildOpenTx,
  readConfig,
} from '../../../../features/perp/chain.ts';
import { jsonError, parseBody, withErrors } from '../../../../lib/api-helpers.ts';
import { getViewer } from '../../../../lib/auth.ts';
import { serializeUnsigned } from '../../../../lib/tx.ts';

export const dynamic = 'force-dynamic';

// Beträge kommen als ganze e6-Einheiten (String) — keine Floats über die Leitung.
const e6 = z.string().regex(/^\d{1,20}$/).transform((s) => BigInt(s));
const address = z.string().min(32).max(44);
const marketId = z.number().int().min(1).max(65535);
const side = z.union([z.literal(1), z.literal(2)]);

const bodySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('open'), address, marketId, side, sizeUnits: e6, collateralUsd: e6, priceLimit: e6 }),
  z.object({ kind: z.literal('close'), address, marketId, side, sizeToClose: e6, priceLimit: e6 }),
  z.object({ kind: z.literal('add_collateral'), address, marketId, side, amountUsd: e6 }),
  z.object({ kind: z.literal('remove_collateral'), address, marketId, side, amountUsd: e6 }),
  z.object({ kind: z.literal('lp_deposit'), address, amountUsd: e6, minSharesOut: e6 }),
  z.object({ kind: z.literal('lp_withdraw'), address, shares: e6, minAmountOut: e6 }),
  z.object({ kind: z.literal('lp_claim'), address }),
]);

/**
 * Unsignierte Perp-Transaktion für ein Wallet des angemeldeten Nutzers bauen
 * (PERP-CONCEPT B.2). Der Client signiert bei Privy, /api/tx/execute sendet.
 */
export const POST = withErrors(async (request) => {
  const viewer = await getViewer(request);
  if (!viewer) return jsonError(401, 'Not signed in');
  const body = await parseBody(request, bodySchema);
  if (!body.ok) return body.response;
  const a = body.data;
  if (!viewer.wallets.some((w) => w.address === a.address && w.chainType === 'solana')) {
    return jsonError(403, 'Wallet does not belong to the signed-in user');
  }
  const cfg = await readConfig();
  if (!cfg) return jsonError(503, 'Perp program not bootstrapped on this cluster');
  if (cfg.paused) return jsonError(503, 'Trading is paused');
  const user = new PublicKey(a.address);

  const built = await (() => {
    switch (a.kind) {
      case 'open':
        return buildOpenTx(cfg, { user, marketId: a.marketId, side: a.side, sizeUnits: a.sizeUnits, collateralUsd: a.collateralUsd, priceLimit: a.priceLimit });
      case 'close':
        return buildCloseTx(cfg, { user, marketId: a.marketId, side: a.side, sizeToClose: a.sizeToClose, priceLimit: a.priceLimit });
      case 'add_collateral':
        return buildCollateralTx(cfg, { user, marketId: a.marketId, side: a.side, amountUsd: a.amountUsd }, 'add');
      case 'remove_collateral':
        return buildCollateralTx(cfg, { user, marketId: a.marketId, side: a.side, amountUsd: a.amountUsd }, 'remove');
      case 'lp_deposit':
        return buildLpDepositTx(cfg, user, a.amountUsd, a.minSharesOut);
      case 'lp_withdraw':
        return buildLpWithdrawTx(cfg, user, a.shares, a.minAmountOut);
      case 'lp_claim':
        return buildLpClaimTx(cfg, user);
    }
  })();
  return Response.json({ transaction: serializeUnsigned(built.tx), lastValidBlockHeight: built.lastValidBlockHeight });
});
