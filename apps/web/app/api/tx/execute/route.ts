import { z } from 'zod';
import { jsonError, parseBody, withErrors } from '../../../../lib/api-helpers.ts';
import { getViewer } from '../../../../lib/auth.ts';
import { confirmByPolling, getDevnetConnection } from '../../../../lib/solana.ts';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  signedTransaction: z.string().min(1),
  lastValidBlockHeight: z.number().int().positive(),
});

/** Signierte Transaktion senden + per Polling bestätigen — der zweite Schritt jedes order/execute-Flows. */
export const POST = withErrors(async (request) => {
  const viewer = await getViewer(request);
  if (!viewer) return jsonError(401, 'Not signed in');
  const body = await parseBody(request, bodySchema);
  if (!body.ok) return body.response;

  const connection = getDevnetConnection();
  const raw = Buffer.from(body.data.signedTransaction, 'base64');
  const signature = await connection.sendRawTransaction(raw, { skipPreflight: false, maxRetries: 3 });
  await confirmByPolling(connection, signature, body.data.lastValidBlockHeight);
  return Response.json({ signature });
});
