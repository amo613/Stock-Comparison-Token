import { getMultiplierHistory, getTokenByMint } from '@ssc/shared/db/queries/tokens';
import { jsonError, withErrors } from '../../../../lib/api-helpers.ts';
import { getDb } from '../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export const GET = withErrors(async (_request, { params }: { params: Promise<{ mint: string }> }) => {
  const { mint } = await params;
  const db = getDb();
  const row = await getTokenByMint(db, mint);
  if (!row) return jsonError(404, `Token ${mint} nicht gefunden`);

  const history = await getMultiplierHistory(db, row.token.id);
  const lastChange = history.at(-1) ?? null;

  return Response.json({
    token: row.token,
    issuer: row.issuer,
    underlying: row.underlying,
    latest: row.latest,
    // Multiplikator-Hinweis (plan.md §11): wie viele Aktien hinter einem
    // Token stehen, letzte Änderung — erklärt, warum ein Token nicht zum
    // Aktienkurs notiert.
    multiplier: {
      sharesPerToken: row.token.sharesMultiplier,
      asOf: row.token.sharesMultiplierAt,
      pending: row.token.pendingMultiplier,
      pendingAt: row.token.pendingMultiplierAt,
      lastChangedAt: lastChange?.changedAt ?? null,
      history,
    },
  });
});
