import { env } from '../env.ts';

// Jupiter-APIs (plan.md §4). Rate-Limits gelten pro ORGANISATION — ein Key.
// Endpunkt-Pfade werden in Woche-1-Messungen live verifiziert (scripts/measure).

const BASE = 'https://api.jup.ag';

// ---------------------------------------------------------------------------
// Key-Pool (02.09.2026): zwei Profile = zwei getrennte 1-RPS-Töpfe (gemessen:
// Key A im 429 ⇒ Key B sofort 200). Statische Rollen statt Rate-Roulette —
// A = Preise/Tag (Scheduler, Sweep), B = Ultra (Quotes, M2, Web-Orders);
// bei 429 einmaliger Failover auf den anderen Key. Jeder Call meldet sich
// über `jupiterHooks.onCall` (Hebel 3: Budget messen statt schätzen).
// ---------------------------------------------------------------------------

export type JupiterRole = 'prices' | 'ultra';
export type JupiterKeyLabel = 'A' | 'B';

export interface JupiterCallInfo {
  role: JupiterRole;
  key: JupiterKeyLabel;
  path: string; // ohne Query
  status: number; // HTTP-Status (0 = Netzfehler)
  failover: boolean; // zweiter Versuch mit dem anderen Key
}

/** Prozessweiter Hook — worker/web registrieren hier ihren Redis-Zähler. */
export const jupiterHooks: { onCall?: (info: JupiterCallInfo) => void } = {};

const keys = (): Record<JupiterKeyLabel, string> => ({
  A: env.JUPITER_API_KEY,
  B: env.JUPITER_API_KEY_2 ?? env.JUPITER_API_KEY,
});

/** Rolle → bevorzugter Key. Ohne zweites Profil ist B = A. */
export const keyForRole = (role: JupiterRole): JupiterKeyLabel =>
  role === 'ultra' && env.JUPITER_API_KEY_2 ? 'B' : 'A';

const other = (k: JupiterKeyLabel): JupiterKeyLabel => (k === 'A' ? 'B' : 'A');

const attempt = async (path: string, key: JupiterKeyLabel, init?: RequestInit) =>
  fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'x-api-key': keys()[key], 'content-type': 'application/json', ...init?.headers },
  });

const jupFetch = async <T>(path: string, role: JupiterRole, init?: RequestInit): Promise<T> => {
  const shortPath = path.split('?')[0] ?? path;
  let key = keyForRole(role);
  let res = await attempt(path, key, init);
  jupiterHooks.onCall?.({ role, key, path: shortPath, status: res.status, failover: false });
  if (res.status === 429 && keys()[other(key)] !== keys()[key]) {
    key = other(key);
    res = await attempt(path, key, init);
    jupiterHooks.onCall?.({ role, key, path: shortPath, status: res.status, failover: true });
  }
  if (!res.ok) {
    throw new Error(`jupiter ${shortPath}: HTTP ${res.status} ${await res.text()}`);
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
  const body = await jupFetch<unknown>('/tokens/v2/tag?query=verified', 'prices');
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
  return jupFetch<Record<string, JupiterPrice>>(`/price/v3?ids=${mints.join(',')}`, 'prices');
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
  return jupFetch<UltraOrder>(`/ultra/v1/order?${params}`, 'ultra');
};

export interface UltraExecuteResult {
  status: string; // 'Success' | 'Failed'
  signature?: string;
  error?: string;
  [key: string]: unknown;
}

export const ultraExecute = (signedTransaction: string, requestId: string) =>
  jupFetch<UltraExecuteResult>('/ultra/v1/execute', 'ultra', {
    method: 'POST',
    body: JSON.stringify({ signedTransaction, requestId }),
  });
