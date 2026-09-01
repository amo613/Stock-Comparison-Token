import { z } from 'zod';
import { getChartSeries } from '@ssc/shared/db/queries/chart';
import { getUnderlyingByTicker } from '@ssc/shared/db/queries/underlyings';
import { scaleSeries } from '@ssc/shared/math/multiplier-history';
import { jsonError, parseQuery, withErrors } from '../../../../../lib/api-helpers.ts';
import { intervalForRange, rangeSchema, rangeStart } from '../../../../../lib/chart-range.ts';
import { getDb } from '../../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

const querySchema = z.object({ range: rangeSchema });

export const GET = withErrors(
  async (request, { params }: { params: Promise<{ ticker: string }> }) => {
    const q = parseQuery(request, querySchema);
    if (!q.ok) return q.response;
    const { ticker } = await params;
    const db = getDb();
    const underlying = await getUnderlyingByTicker(db, ticker);
    if (!underlying) return jsonError(404, `Underlying ${ticker} nicht gefunden`);

    const now = new Date();
    const interval = intervalForRange(q.data.range);
    const { tokens, reference } = await getChartSeries(
      db,
      underlying.id,
      interval,
      rangeStart(q.data.range, now),
      now,
    );

    return Response.json({
      range: q.data.range,
      interval,
      // Skalierung (plan.md §3.2): priceScaled = roher Preis / Multiplikator,
      // der zum jeweiligen Zeitpunkt galt (shares_multiplier_history).
      scaling: 'priceScaled = roher Preis / Multiplikator zum Zeitpunkt ts',
      tokens: tokens.map((t) => ({
        tokenId: t.tokenId,
        symbol: t.symbol,
        currentMultiplier: t.currentMultiplier,
        points: scaleSeries(t.points, t.multiplierHistory, t.currentMultiplier),
      })),
      // Referenzlinie mit is_stale je Punkt — das Frontend graut stale aus.
      reference,
    });
  },
);
