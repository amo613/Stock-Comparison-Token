import { z } from 'zod';
import { ultraOrder } from '@ssc/shared/clients/jupiter';
import { getConfig } from '@ssc/shared/db/queries/config';
import { getTokenByMint } from '@ssc/shared/db/queries/tokens';
import { quoteKey } from '@ssc/shared/redis';
import { jsonError, parseQuery, withErrors } from '../../../../../lib/api-helpers.ts';
import { getDb } from '../../../../../lib/db.ts';
import { buyAmountRaw, execPriceFromOrder, sellAmountRaw, USDC_MINT } from '../../../../../lib/quote.ts';
import { getRedis } from '../../../../../lib/redis.ts';

export const dynamic = 'force-dynamic';

const querySchema = z.object({
  size: z.enum(['1000', '10000', '100000']).transform(Number),
  side: z.enum(['buy', 'sell']),
});

/** On-demand-Quote (plan.md §6): Redis-gecacht mit TTL quote_interval_s. */
export const GET = withErrors(async (request, { params }: { params: Promise<{ mint: string }> }) => {
  const q = parseQuery(request, querySchema);
  if (!q.ok) return q.response;
  const { mint } = await params;
  const { size, side } = q.data;

  const redis = getRedis();
  const key = quoteKey(mint, side, size);
  const cached = await redis.get(key);
  if (cached) return Response.json({ ...JSON.parse(cached), cached: true });

  const db = getDb();
  const row = await getTokenByMint(db, mint);
  if (!row) return jsonError(404, `Token ${mint} nicht gefunden`);

  let amount: string;
  if (side === 'buy') {
    amount = buyAmountRaw(size);
  } else {
    // Token-Menge = size / roher Preis (token_latest), in Basiseinheiten.
    const rawPrice = row.latest?.price != null ? Number(row.latest.price) : null;
    const sellAmount = rawPrice != null ? sellAmountRaw(size, rawPrice, row.token.decimals) : null;
    if (sellAmount == null) return jsonError(409, 'kein Markt: kein roher Preis für Sell-Quote');
    amount = sellAmount;
  }

  // Ohne taker liefert Ultra nur den Quote — genau was wir hier wollen.
  const order = await ultraOrder(
    side === 'buy'
      ? { inputMint: USDC_MINT, outputMint: mint, amount }
      : { inputMint: mint, outputMint: USDC_MINT, amount },
  );

  const payload = {
    mint,
    side,
    sizeUsd: size,
    execPrice: execPriceFromOrder(side, order, row.token.decimals), // roh
    priceImpactPct: order.priceImpactPct ?? null,
    // gleicher Cache-Key-Raum wie der quotes-Job — Feld für Discovery-Tiefe
    priceImpactBps:
      order.priceImpactPct != null ? Math.round(Number(order.priceImpactPct) * 100) : null,
    ts: new Date().toISOString(),
  };
  const cfg = await getConfig(db);
  await redis.set(key, JSON.stringify(payload), 'EX', cfg.quote_interval_s);
  return Response.json({ ...payload, cached: false });
});
