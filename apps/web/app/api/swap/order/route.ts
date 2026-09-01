import { z } from 'zod';
import { ultraOrder } from '@ssc/shared/clients/jupiter';
import { getConfig } from '@ssc/shared/db/queries/config';
import { logSwapOrder } from '@ssc/shared/db/queries/swap';
import { getTokenByMint } from '@ssc/shared/db/queries/tokens';
import { env } from '@ssc/shared/env';
import { jsonError, parseBody, withErrors } from '../../../../lib/api-helpers.ts';
import { getDb } from '../../../../lib/db.ts';
import { buyAmountRaw, execPriceFromOrder, sellAmountRaw, USDC_MINT } from '../../../../lib/quote.ts';

export const dynamic = 'force-dynamic';

const bodySchema = z
  .object({
    mint: z.string().min(32).max(44),
    side: z.enum(['buy', 'sell']),
    amountUsd: z.number().positive().optional(),
    amountRaw: z.string().regex(/^[1-9]\d*$/).optional(),
    taker: z.string().min(32).max(44),
  })
  .refine((b) => b.amountUsd != null || b.amountRaw != null, {
    message: 'amountUsd oder amountRaw erforderlich',
  });

/** Ultra-Order bauen (plan.md §8) — Nutzer signiert, dann /api/swap/execute. */
export const POST = withErrors(async (request) => {
  const body = await parseBody(request, bodySchema);
  if (!body.ok) return body.response;
  const { mint, side, taker } = body.data;

  const db = getDb();
  const row = await getTokenByMint(db, mint);
  if (!row) return jsonError(404, `Token ${mint} nicht gefunden`);

  let amount = body.data.amountRaw ?? null;
  if (amount == null) {
    const usd = body.data.amountUsd;
    if (usd == null) return jsonError(400, 'amountUsd oder amountRaw erforderlich');
    if (side === 'buy') {
      amount = buyAmountRaw(usd);
    } else {
      const rawPrice = row.latest?.price != null ? Number(row.latest.price) : null;
      amount = rawPrice != null ? sellAmountRaw(usd, rawPrice, row.token.decimals) : null;
      if (amount == null) return jsonError(409, 'kein Markt: kein roher Preis — amountRaw angeben');
    }
  }

  // Gebühr BLEIBT 0 bis zur Messung in Woche 6 (plan.md §8, Entscheidung #11):
  // Referral-Parameter gehen nur mit, wenn config.jupiter_fee_bps > 0 UND
  // JUPITER_REFERRAL_ACCOUNT gesetzt ist.
  const cfg = await getConfig(db);
  const feeBps = cfg.jupiter_fee_bps;
  const referral =
    feeBps > 0 && env.JUPITER_REFERRAL_ACCOUNT
      ? { referralAccount: env.JUPITER_REFERRAL_ACCOUNT, referralFee: feeBps }
      : {};

  const order = await ultraOrder({
    inputMint: side === 'buy' ? USDC_MINT : mint,
    outputMint: side === 'buy' ? mint : USDC_MINT,
    amount,
    taker,
    ...referral,
  });

  const execPrice = execPriceFromOrder(side, order, row.token.decimals);
  const usdFromOrder = Number(side === 'buy' ? order.inAmount : order.outAmount) / 1e6;
  const swapLogId = await logSwapOrder(db, {
    wallet: taker,
    tokenId: row.token.id,
    side,
    sizeUsd: body.data.amountUsd ?? (Number.isFinite(usdFromOrder) ? usdFromOrder : undefined),
    execPrice: execPrice ?? undefined,
    feeBps,
  });

  // order.transaction (base64) signiert der Nutzer in seiner Wallet.
  return Response.json({ swapLogId, order });
});
