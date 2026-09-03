import { z } from 'zod';
import { recordFillsFromChain } from '@ssc/shared/perp/fills';
import { PERP_PROGRAM_ID } from '@ssc/shared/perp/program';
import { jsonError, parseBody, withErrors } from '../../../../lib/api-helpers.ts';
import { getViewer } from '../../../../lib/auth.ts';
import { getDb } from '../../../../lib/db.ts';
import { confirmByPolling, getDevnetConnection } from '../../../../lib/solana.ts';
import { deserialize } from '../../../../lib/tx.ts';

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
  // PERP-CONCEPT B.2 „confirm, perp_fill schreiben": Historie aus den Events der bestätigten Tx.
  // Bewusst nach der Bestätigung und ohne Einfluss auf die Antwort — die Chain hat bereits gehandelt.
  // Schlägt es fehl, trägt der Worker-Loop `perp-fills` die Signatur binnen 2 min nach (Vault-Signaturen).
  if (deserialize(body.data.signedTransaction).instructions.some((ix) => ix.programId.equals(PERP_PROGRAM_ID))) {
    await recordFillsFromChain(connection, getDb(), signature).catch((err) => console.warn('[tx/execute] Fill nicht gespeichert:', err));
  }
  return Response.json({ signature });
});
