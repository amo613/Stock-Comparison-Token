import { z } from 'zod';
import { mapCandidate } from '@ssc/shared/db/queries/admin';
import { parseBody, requireAdmin, withErrors } from '../../../../../../lib/api-helpers.ts';
import { getDb } from '../../../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  underlyingId: z.number().int().positive(),
  issuerId: z.number().int().positive(),
  category: z.enum(['spot', 'leveraged', 'pre_ipo']),
  symbol: z.string().min(1).optional(),
  name: z.string().min(1).optional(),
  decimals: z.number().int().min(0).max(18).optional(),
});

/** Kandidat manuell zuordnen (Admin-Sichtung, plan.md §11). */
export const POST = withErrors(async (request, { params }: { params: Promise<{ mint: string }> }) => {
  const denied = requireAdmin(request);
  if (denied) return denied;
  const body = await parseBody(request, bodySchema);
  if (!body.ok) return body.response;

  const { mint } = await params;
  await mapCandidate(getDb(), { mint, ...body.data });
  return Response.json({ ok: true });
});
