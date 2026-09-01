import { z } from 'zod';
import { listUnderlyings, tokensForUnderlyings } from '@ssc/shared/db/queries/underlyings';
import { parseQuery, withErrors } from '../../../lib/api-helpers.ts';
import { getDb } from '../../../lib/db.ts';

export const dynamic = 'force-dynamic';

const querySchema = z.object({
  q: z.string().min(1).optional(),
  category: z.enum(['spot', 'leveraged', 'pre_ipo']).optional(),
  tradability: z.enum(['liquid', 'illiquid', 'issuer_only', 'dead']).optional(),
  comparable: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export const GET = withErrors(async (request) => {
  const q = parseQuery(request, querySchema);
  if (!q.ok) return q.response;

  const db = getDb();
  const underlyings = await listUnderlyings(db, q.data);
  const tokenRows = await tokensForUnderlyings(
    db,
    underlyings.map((u) => u.id),
  );

  // Token-Zusammenfassung je Underlying (Übersichtsliste, plan.md §11):
  // skalierter Preis, Spread, Ampel, Emittent, src_updated_at fürs Alters-Badge.
  const summarize = (row: (typeof tokenRows)[number]) => ({
    mint: row.token.mint,
    symbol: row.token.symbol,
    category: row.token.category,
    tradability: row.token.tradability,
    issuer: { slug: row.issuer.slug, name: row.issuer.name },
    latest: row.latest
      ? {
          priceScaled: row.latest.priceScaled,
          spreadVsFairBps: row.latest.spreadVsFairBps,
          srcUpdatedAt: row.latest.srcUpdatedAt,
        }
      : null,
  });

  const byUnderlying = new Map<number, ReturnType<typeof summarize>[]>();
  for (const row of tokenRows) {
    const id = row.token.underlyingId;
    if (id == null) continue;
    const list = byUnderlying.get(id) ?? [];
    list.push(summarize(row));
    byUnderlying.set(id, list);
  }

  return Response.json({
    underlyings: underlyings.map((u) => ({ ...u, tokens: byUnderlying.get(u.id) ?? [] })),
  });
});
