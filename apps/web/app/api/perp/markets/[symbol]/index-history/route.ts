import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { perpIndexPoint, perpMarket } from '@ssc/shared/db/schema';
import { MAX_POINTS, perpRangeSchema } from '../../../../../../features/perp/history.ts';
import { QUALITY_LEGEND } from '../../../../../../features/perp/quality.ts';
import { jsonError, parseQuery, withErrors } from '../../../../../../lib/api-helpers.ts';
import { rangeStart } from '../../../../../../lib/chart-range.ts';
import { getDb } from '../../../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

const querySchema = z.object({
  range: perpRangeSchema,
  // P6: Eingangsdaten jedes Ticks sind öffentlich — aber nur auf Anfrage (Payload).
  inputs: z.enum(['0', '1']).default('0'),
});

const INDEX_UNIT = {
  index: 'USD je Einheit',
  convergence: '10000 + spread_bp (Wrapper vs. fair)',
  pre_ipo: 'USD je Einheit',
} as const;

/** Öffentliche Index-Herleitung je Markt: Rohticks (+ Eingangsdaten) über eine Range. */
export const GET = withErrors(
  async (request, { params }: { params: Promise<{ symbol: string }> }) => {
    const q = parseQuery(request, querySchema);
    if (!q.ok) return q.response;
    const { symbol } = await params;
    const db = getDb();
    const markets = await db
      .select({ id: perpMarket.id, symbol: perpMarket.symbol, marketType: perpMarket.marketType })
      .from(perpMarket)
      .where(sql`upper(${perpMarket.symbol}) = upper(${symbol})`)
      .limit(1);
    const market = markets[0];
    if (!market) return jsonError(404, `Perp-Markt ${symbol} nicht gefunden`);

    const now = new Date();
    const from = rangeStart(q.data.range, now);
    const withInputs = q.data.inputs === '1';
    const columns = {
      ts: perpIndexPoint.ts,
      index: perpIndexPoint.index,
      conf: perpIndexPoint.conf,
      phase: perpIndexPoint.phase,
      quality: perpIndexPoint.quality,
    };
    // Neueste zuerst + eine Zeile Überhang: bei Überlauf fehlen die ältesten
    // Ticks, nie die neuesten — und `truncated` sagt es.
    const rows = await db
      .select(withInputs ? { ...columns, inputs: perpIndexPoint.inputs } : columns)
      .from(perpIndexPoint)
      .where(and(eq(perpIndexPoint.marketId, market.id), gte(perpIndexPoint.ts, from)))
      .orderBy(desc(perpIndexPoint.ts))
      .limit(MAX_POINTS + 1);
    const truncated = rows.length > MAX_POINTS;

    return Response.json({
      market,
      indexUnit: INDEX_UNIT[market.marketType],
      range: q.data.range,
      from: from.toISOString(),
      to: now.toISOString(),
      truncated,
      qualityLegend: QUALITY_LEGEND,
      points: rows
        .slice(0, MAX_POINTS)
        .reverse()
        .map((p) => ({
          ts: p.ts,
          index: Number(p.index),
          conf: p.conf == null ? null : Number(p.conf),
          phase: p.phase,
          quality: p.quality,
          // Anfrage-Flag entscheidet, nicht die Zeilenform — `in` nur zur Typ-Verengung.
          ...(withInputs && { inputs: ('inputs' in p ? p.inputs : null) ?? null }),
        })),
    });
  },
);
