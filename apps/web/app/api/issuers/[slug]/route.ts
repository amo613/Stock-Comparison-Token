import { eq } from 'drizzle-orm';
import { issuer } from '@ssc/shared/db/schema';
import { jsonError, withErrors } from '../../../../lib/api-helpers.ts';
import { getDb } from '../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

// plan.md §10: Registry-Alterswarnung — reviewed_at älter als 90 Tage.
const NEEDS_REVIEW_AFTER_MS = 90 * 86_400_000;

export const GET = withErrors(async (_request, { params }: { params: Promise<{ slug: string }> }) => {
  const { slug } = await params;
  const rows = await getDb().select().from(issuer).where(eq(issuer.slug, slug)).limit(1);
  const row = rows[0];
  if (!row) return jsonError(404, `Emittent ${slug} nicht gefunden`);

  // Nie reviewed zählt ebenfalls als überfällig — fail-honest.
  const needsReview =
    row.reviewedAt == null || Date.now() - row.reviewedAt.getTime() > NEEDS_REVIEW_AFTER_MS;
  return Response.json({ issuer: row, needsReview });
});
