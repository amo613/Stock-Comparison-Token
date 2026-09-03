import { z } from 'zod';
import { readMarkets, readVault } from '../../../../features/perp/chain.ts';
import { parseQuery, withErrors } from '../../../../lib/api-helpers.ts';

export const dynamic = 'force-dynamic';

const querySchema = z.object({
  markets: z
    .string()
    .optional()
    .transform((s) => (s ? s.split(',').map(Number) : []))
    .pipe(z.array(z.number().int().min(1).max(65535)).max(32)),
});

/** On-Chain-Zustand: Vault + gewünschte Märkte (Trade-Panel, Vault-Seite, Positionen). Öffentlich, keine Nutzerdaten. */
export const GET = withErrors(async (request) => {
  const q = parseQuery(request, querySchema);
  if (!q.ok) return q.response;
  const [vault, markets] = await Promise.all([readVault(), readMarkets(q.data.markets)]);
  return Response.json({ vault, markets: Object.fromEntries(markets), ts: new Date().toISOString() });
});
