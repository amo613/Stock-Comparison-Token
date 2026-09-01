import { z } from 'zod';
import { listCandidates } from '@ssc/shared/db/queries/admin';
import { parseQuery, requireAdmin, withErrors } from '../../../../lib/api-helpers.ts';
import { getDb } from '../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

const querySchema = z.object({ status: z.string().min(1).default('pending_review') });

/** Admin-Sichtung (plan.md §9): nicht zugeordnete Mints — NIE wegwerfen. */
export const GET = withErrors(async (request) => {
  const denied = requireAdmin(request);
  if (denied) return denied;
  const q = parseQuery(request, querySchema);
  if (!q.ok) return q.response;
  const candidates = await listCandidates(getDb(), q.data.status);
  return Response.json({ candidates });
});
