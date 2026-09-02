// Admin-Sichtung: reine Logik (Fehlertexte, Param-Bau) — getrennt von der
// Client-Komponente, damit sie testbar bleibt.

export const ADMIN_TOKEN_KEY = 'admin_token';

/** Zeile aus GET /api/admin/candidates (Dates als ISO-Strings serialisiert). */
export interface Candidate {
  mint: string;
  firstSeenAt: string;
  lastCheckedAt: string;
  checkCount: number;
  status: string;
  rejectReason: string | null;
  guessedTicker: string | null;
  guessedIssuer: string | null;
  raw: unknown;
}

/** Konkrete Fehlermeldung je Status der Admin-API. */
export const adminErrorMessage = (status: number, bodyError?: string): string => {
  if (status === 503) return 'ADMIN_TOKEN is not set on the server — admin API disabled.';
  if (status === 401 || status === 403) return 'Wrong token.';
  return bodyError ?? `HTTP ${status}`;
};

export interface MapFormInput {
  underlyingId: string;
  issuerId: string;
  category: string;
  symbol: string;
  name: string;
  decimals: string;
}

export type MapBodyResult =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; error: string };

const toId = (s: string): number | null => {
  if (s.trim() === '') return null;
  const n = Number(s.trim());
  return Number.isInteger(n) && n > 0 ? n : null;
};

/**
 * Formularwerte → Body für POST /api/admin/candidates/[mint]/map.
 * Leere optionale Felder werden weggelassen (Zod-Schema: optional, min 1).
 */
export const buildMapBody = (f: MapFormInput): MapBodyResult => {
  const underlyingId = toId(f.underlyingId);
  if (underlyingId == null)
    return { ok: false, error: 'underlyingId must be a positive integer.' };
  const issuerId = toId(f.issuerId);
  if (issuerId == null) return { ok: false, error: 'issuerId must be a positive integer.' };
  if (f.category.trim() === '') return { ok: false, error: 'Category missing.' };
  if (!['spot', 'leveraged', 'pre_ipo'].includes(f.category))
    return { ok: false, error: 'Category must be spot, leveraged or pre_ipo.' };
  const body: Record<string, unknown> = { underlyingId, issuerId, category: f.category };
  if (f.symbol.trim() !== '') body.symbol = f.symbol.trim();
  if (f.name.trim() !== '') body.name = f.name.trim();
  if (f.decimals.trim() !== '') {
    const d = Number(f.decimals.trim());
    if (!Number.isInteger(d) || d < 0 || d > 18)
      return { ok: false, error: 'decimals: integer 0–18.' };
    body.decimals = d;
  }
  return { ok: true, body };
};

/** Mint gekürzt fürs Auge — der volle Wert bleibt im title-Attribut. */
export const shortMint = (mint: string): string =>
  mint.length <= 12 ? mint : `${mint.slice(0, 4)}…${mint.slice(-4)}`;
