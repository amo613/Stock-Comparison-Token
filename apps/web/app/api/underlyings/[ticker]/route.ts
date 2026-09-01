import {
  accessRoutesForTokens,
  getUnderlyingByTicker,
  tokensForUnderlyings,
} from '@ssc/shared/db/queries/underlyings';
import { jsonError, withErrors } from '../../../../lib/api-helpers.ts';
import { getDb } from '../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

const LEVERAGED_WARNING =
  'Gehebelte Produkte laufen konstruktionsbedingt vom Spot-Preis weg — kein Vergleich mit Spot (plan.md §2).';

export const GET = withErrors(
  async (_request, { params }: { params: Promise<{ ticker: string }> }) => {
    const { ticker } = await params;
    const db = getDb();
    const underlying = await getUnderlyingByTicker(db, ticker);
    if (!underlying) return jsonError(404, `Underlying ${ticker} nicht gefunden`);

    const tokenRows = await tokensForUnderlyings(db, [underlying.id]);
    const routes = await accessRoutesForTokens(
      db,
      tokenRows.map((r) => r.token.id),
    );
    const routesByToken = new Map<number, typeof routes>();
    for (const route of routes) {
      const list = routesByToken.get(route.tokenId) ?? [];
      list.push(route);
      routesByToken.set(route.tokenId, list);
    }

    const detail = (row: (typeof tokenRows)[number]) => ({
      ...row.token,
      issuer: row.issuer,
      latest: row.latest,
      accessRoutes: routesByToken.get(row.token.id) ?? [],
    });
    // Kategorien getrennt ausweisen, NIE vermischen (plan.md §2).
    const byCategory = (c: 'spot' | 'leveraged' | 'pre_ipo') =>
      tokenRows.filter((r) => r.token.category === c).map(detail);
    const leveraged = byCategory('leveraged');

    return Response.json({
      underlying,
      categories: { spot: byCategory('spot'), leveraged, pre_ipo: byCategory('pre_ipo') },
      leveragedWarning: leveraged.length > 0 ? LEVERAGED_WARNING : null,
    });
  },
);
