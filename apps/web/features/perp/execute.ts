'use client';
// Der eine Signier-Flow für alle Perp-Aktionen (PERP-CONCEPT B.2): Server baut
// (/api/perp/tx), Privy-Dienst signiert (kein Hook in der Seite), Server
// sendet + bestätigt per Polling (/api/tx/execute). Fehler kommen lesbar zurück.
import { privyService } from '../../lib/privy-service.ts';
import { explainTxError } from './errors.ts';

export type PerpTxBody =
  | { kind: 'open'; address: string; marketId: number; side: 1 | 2; sizeUnits: string; collateralUsd: string; priceLimit: string }
  | { kind: 'close'; address: string; marketId: number; side: 1 | 2; sizeToClose: string; priceLimit: string }
  | { kind: 'add_collateral'; address: string; marketId: number; side: 1 | 2; amountUsd: string }
  | { kind: 'remove_collateral'; address: string; marketId: number; side: 1 | 2; amountUsd: string }
  | { kind: 'lp_deposit'; address: string; amountUsd: string; minSharesOut: string }
  | { kind: 'lp_withdraw'; address: string; shares: string; minAmountOut: string }
  | { kind: 'lp_claim'; address: string };

const readJson = async <T,>(res: Response): Promise<T> => {
  const json = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json;
};

export const apiHeaders = async (): Promise<Record<string, string>> => {
  const token = await privyService.identityToken().catch(() => null);
  return { 'content-type': 'application/json', ...(token ? { 'privy-id-token': token } : {}) };
};

export type ExecuteStep = 'building' | 'signing' | 'sending';

/** Baut, signiert, sendet — liefert die Signatur; wirft mit erklärtem Fehlertext. */
export const runPerpTx = async (body: PerpTxBody, onStep?: (step: ExecuteStep) => void): Promise<string> => {
  try {
    onStep?.('building');
    const headers = await apiHeaders();
    const built = await readJson<{ transaction: string; lastValidBlockHeight: number }>(
      await fetch('/api/perp/tx', { method: 'POST', headers, body: JSON.stringify(body) }),
    );
    onStep?.('signing');
    const signedTransaction = await privyService.signTransaction({ address: body.address, transaction: built.transaction });
    onStep?.('sending');
    const { signature } = await readJson<{ signature: string }>(
      await fetch('/api/tx/execute', {
        method: 'POST',
        headers,
        body: JSON.stringify({ signedTransaction, lastValidBlockHeight: built.lastValidBlockHeight }),
      }),
    );
    return signature;
  } catch (err) {
    throw new Error(explainTxError(err));
  }
};
