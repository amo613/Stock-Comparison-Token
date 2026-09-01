import { z } from 'zod';
import { ultraExecute } from '@ssc/shared/clients/jupiter';
import { markSwapExecuted } from '@ssc/shared/db/queries/swap';
import { parseBody, withErrors } from '../../../../lib/api-helpers.ts';
import { getDb } from '../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  signedTransaction: z.string().min(1),
  requestId: z.string().min(1),
  swapLogId: z.number().int().positive(),
});

/** Signierte Transaktion an Jupiter Ultra geben, Ergebnis ins swap_log. */
export const POST = withErrors(async (request) => {
  const body = await parseBody(request, bodySchema);
  if (!body.ok) return body.response;

  const result = await ultraExecute(body.data.signedTransaction, body.data.requestId);
  const status = result.status === 'Success' ? 'confirmed' : 'failed';
  await markSwapExecuted(getDb(), body.data.swapLogId, { signature: result.signature, status });

  return Response.json({
    status,
    signature: result.signature ?? null,
    error: result.error ?? null,
  });
});
