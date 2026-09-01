import { env } from '../env.ts';

// Jupiter-APIs (plan.md §4). Rate-Limits gelten pro ORGANISATION — ein Key.
// Endpunkt-Pfade werden in Woche-1-Messungen live verifiziert (scripts/measure).

const BASE = 'https://api.jup.ag';

const jupFetch = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      'x-api-key': env.JUPITER_API_KEY,
      'content-type': 'application/json',
      ...init?.headers,
    },
  });
  if (!res.ok) {
    throw new Error(`jupiter ${path.split('?')[0]}: HTTP ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as T;
};

/** Token aus der Tokens-API v2 (Tag-Endpunkt) — Felder, die wir nutzen. */
export interface JupiterToken {
  id: string; // mint
  name: string;
  symbol: string;
  decimals: number;
  tokenProgram?: string;
  tags?: string[];
  usdPrice?: number;
  liquidity?: number;
  holderCount?: number;
  mcap?: number;
  isVerified?: boolean;
  updatedAt?: string;
  priceBlockId?: number;
  stats1h?: { numTraders?: number; buyVolume?: number; sellVolume?: number };
  stats24h?: { numTraders?: number; buyVolume?: number; sellVolume?: number };
  [key: string]: unknown;
}

/**
 * Basis-Sweep: EIN Call liefert alle tokenisierten Aktien.
 * Messung 4 (MEASUREMENTS.md): query=stocks steht NICHT auf der Tag-Whitelist —
 * die API antwortet dann HTTP 200 mit {"status":400,"message":"Invalid tag
 * provided."}. Funktionierender Ein-Call-Weg: query=verified (~3.165 Token,
 * ~4,5 MB) + Client-Filter auf tags — ergibt exakt die ~1.190 stocks-Token.
 */
export const getTaggedTokens = async (tag = 'stocks'): Promise<JupiterToken[]> => {
  const body = await jupFetch<unknown>('/tokens/v2/tag?query=verified');
  if (!Array.isArray(body)) {
    // Fehler-Body trotz HTTP 200 (Jupiter-Eigenheit) — nie still weiterreichen.
    throw new Error(`jupiter tag endpoint: unexpected body ${JSON.stringify(body).slice(0, 200)}`);
  }
  return (body as JupiterToken[]).filter((t) => t.tags?.includes(tag));
};

export interface JupiterPrice {
  usdPrice: number;
  blockId?: number;
  decimals?: number;
  priceChange24h?: number;
}

/** /price/v3 — bis zu 50 Mints pro Call (Scheduler-Batch). */
export const getPrices = async (mints: string[]): Promise<Record<string, JupiterPrice>> => {
  if (mints.length === 0) return {};
  if (mints.length > 50) throw new Error('price/v3: max 50 mints per call');
  return jupFetch<Record<string, JupiterPrice>>(`/price/v3?ids=${mints.join(',')}`);
};

// ---------------------------------------------------------------------------
// Jupiter Ultra (Handel, plan.md §8): Quote → /order → Nutzer signiert →
// /execute (0 Credits). Gebühr über Referral; JUPITER_FEE_BPS bleibt 0 bis
// zur Messung in Woche 6 (config-Key jupiter_fee_bps).
// ---------------------------------------------------------------------------

export interface UltraOrderParams {
  inputMint: string;
  outputMint: string;
  /** Roh-Betrag in Basis-Einheiten des Input-Mints */
  amount: string;
  /** Wallet des Nutzers; ohne taker liefert Ultra nur einen Quote */
  taker?: string;
  referralAccount?: string;
  referralFee?: number; // bps
}

export interface UltraOrder {
  requestId: string;
  transaction: string | null; // base64, vom Nutzer zu signieren
  inAmount: string;
  outAmount: string;
  priceImpactPct?: string;
  routePlan?: unknown;
  [key: string]: unknown;
}

export const ultraOrder = (p: UltraOrderParams): Promise<UltraOrder> => {
  const params = new URLSearchParams({
    inputMint: p.inputMint,
    outputMint: p.outputMint,
    amount: p.amount,
  });
  if (p.taker) params.set('taker', p.taker);
  // Referral erst aktiv, wenn Gebühr > 0 gemessen und freigegeben ist.
  if (p.referralAccount && p.referralFee && p.referralFee > 0) {
    params.set('referralAccount', p.referralAccount);
    params.set('referralFee', String(p.referralFee));
  }
  return jupFetch<UltraOrder>(`/ultra/v1/order?${params}`);
};

export interface UltraExecuteResult {
  status: string; // 'Success' | 'Failed'
  signature?: string;
  error?: string;
  [key: string]: unknown;
}

export const ultraExecute = (signedTransaction: string, requestId: string) =>
  jupFetch<UltraExecuteResult>('/ultra/v1/execute', {
    method: 'POST',
    body: JSON.stringify({ signedTransaction, requestId }),
  });
