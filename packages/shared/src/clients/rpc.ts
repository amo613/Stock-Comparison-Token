import { solanaRpcUrl } from '../env.ts';

// Minimaler JSON-RPC-Client: wir brauchen genau zwei Methoden (Mint-Konten
// lesen für den Multiplikator). Kein @solana/web3.js — ponytail.

interface AccountInfo {
  owner: string;
  data: Uint8Array;
}

const rpcCall = async <T>(method: string, params: unknown[], rpcUrl: string): Promise<T> => {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`rpc ${method}: HTTP ${res.status}`);
  const body = (await res.json()) as { result?: T; error?: { message: string } };
  if (body.error) throw new Error(`rpc ${method}: ${body.error.message}`);
  return body.result as T;
};

const parseAccount = (
  value: { owner: string; data: [string, string] } | null,
): AccountInfo | null =>
  value ? { owner: value.owner, data: Uint8Array.from(Buffer.from(value.data[0], 'base64')) } : null;

export const getAccountInfo = async (
  pubkey: string,
  rpcUrl = solanaRpcUrl(),
): Promise<AccountInfo | null> => {
  const result = await rpcCall<{ value: { owner: string; data: [string, string] } | null }>(
    'getAccountInfo',
    [pubkey, { encoding: 'base64' }],
    rpcUrl,
  );
  return parseAccount(result.value);
};

/** Bis zu 100 Konten pro Call — für den Multiplikator-Job in Batches. */
export const getMultipleAccounts = async (
  pubkeys: string[],
  rpcUrl = solanaRpcUrl(),
): Promise<(AccountInfo | null)[]> => {
  if (pubkeys.length === 0) return [];
  if (pubkeys.length > 100) throw new Error('getMultipleAccounts: max 100 pubkeys');
  const result = await rpcCall<{ value: ({ owner: string; data: [string, string] } | null)[] }>(
    'getMultipleAccounts',
    [pubkeys, { encoding: 'base64' }],
    rpcUrl,
  );
  return result.value.map(parseAccount);
};
