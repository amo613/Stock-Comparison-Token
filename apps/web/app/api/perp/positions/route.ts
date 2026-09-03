import { PublicKey } from '@solana/web3.js';
import { readLpPosition, readPositions } from '../../../../features/perp/chain.ts';
import { jsonError, withErrors } from '../../../../lib/api-helpers.ts';
import { getViewer } from '../../../../lib/auth.ts';

export const dynamic = 'force-dynamic';

/** Offene Positionen + LP-Position aller Solana-Wallets des angemeldeten Nutzers (Chain ist die Wahrheit). */
export const GET = withErrors(async (request) => {
  const viewer = await getViewer(request);
  if (!viewer) return jsonError(401, 'Not signed in');
  const wallets = viewer.wallets.filter((w) => w.chainType === 'solana').map((w) => new PublicKey(w.address));
  const [positions, lp] = await Promise.all([
    Promise.all(wallets.map(readPositions)),
    Promise.all(wallets.map(readLpPosition)),
  ]);
  return Response.json({
    positions: positions.flat(),
    lpPositions: lp.filter((p) => p != null),
    ts: new Date().toISOString(),
  });
});
