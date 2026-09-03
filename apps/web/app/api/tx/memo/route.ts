import { PublicKey } from '@solana/web3.js';
import { z } from 'zod';
import { jsonError, parseBody, withErrors } from '../../../../lib/api-helpers.ts';
import { getViewer } from '../../../../lib/auth.ts';
import { getDevnetConnection } from '../../../../lib/solana.ts';
import { buildMemoTransaction, serializeUnsigned } from '../../../../lib/tx.ts';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({ address: z.string().min(32).max(44) });

/**
 * Signier-Beweis (Durchgang 1): unsignierte Memo-Transaktion für ein Wallet des
 * angemeldeten Nutzers. Der Client signiert bei Privy, /api/tx/execute sendet.
 */
export const POST = withErrors(async (request) => {
  const viewer = await getViewer(request);
  if (!viewer) return jsonError(401, 'Not signed in');
  const body = await parseBody(request, bodySchema);
  if (!body.ok) return body.response;
  if (!viewer.wallets.some((w) => w.address === body.data.address && w.chainType === 'solana')) {
    return jsonError(403, 'Wallet does not belong to the signed-in user');
  }

  const connection = getDevnetConnection();
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const memo = `fairwert devnet signing test ${new Date().toISOString()}`;
  const tx = buildMemoTransaction(new PublicKey(body.data.address), blockhash, memo);
  return Response.json({ transaction: serializeUnsigned(tx), blockhash, lastValidBlockHeight, memo });
});
