import { z } from 'zod';
import { solanaDevnetRpcUrl } from '@ssc/shared/env';
import { jsonError, withErrors } from '../../../../lib/api-helpers.ts';
import { getViewer } from '../../../../lib/auth.ts';
import { getRedis } from '../../../../lib/redis.ts';

export const dynamic = 'force-dynamic';

const LAMPORTS_PER_SOL = 1e9;
const CACHE_TTL_S = 10;
const RPC_TIMEOUT_MS = 8_000;

const rpcResponse = z.object({
  result: z.object({ value: z.number().int().nonnegative() }).optional(),
  error: z.object({ message: z.string() }).optional(),
});

/** SOL-Saldo (Devnet) je Adresse; 10-s-Cache in Redis ist Komfort, nie Pflicht. */
const solBalance = async (address: string): Promise<number> => {
  const key = `balance:devnet:sol:${address}`;
  const redis = getRedis();
  const cached = await redis.get(key).catch(() => null);
  if (cached != null) return Number(cached);

  const res = await fetch(solanaDevnetRpcUrl(), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [address] }),
    // Ein hängender Devnet-RPC darf die Route nicht blockieren.
    signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Devnet RPC responded ${res.status}`);
  const parsed = rpcResponse.parse(await res.json());
  if (parsed.error) throw new Error(`Devnet RPC: ${parsed.error.message}`);
  if (!parsed.result) throw new Error('Devnet RPC: response without result');

  const sol = parsed.result.value / LAMPORTS_PER_SOL;
  await redis.set(key, String(sol), 'EX', CACHE_TTL_S).catch(() => undefined);
  return sol;
};

/**
 * Salden der Solana-Wallets des angemeldeten Nutzers. Die Wallets kommen aus
 * dem verifizierten Identity-Token (Header oder Cookie), nicht aus dem Client.
 * USDC bleibt ehrlich null, bis der Test-USDC-Mint mit dem Faucet existiert.
 */
export const GET = withErrors(async (request) => {
  const viewer = await getViewer(request);
  if (!viewer) return jsonError(401, 'Not signed in');

  const solana = viewer.wallets.filter((w) => w.chainType === 'solana');
  const wallets = await Promise.all(
    solana.map(async (w) => ({ address: w.address, embedded: w.embedded, sol: await solBalance(w.address) })),
  );
  return Response.json({ wallets, usdc: null, ts: new Date().toISOString() });
});
