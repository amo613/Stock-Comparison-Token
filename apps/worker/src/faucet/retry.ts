// Retry-Entscheidung je Faucet-Zeile (rein, getestet): Eine Zeile mit Signatur
// wurde schon einmal gesendet — erst den Chain-Status prüfen, nie blind erneut
// zahlen. Erst wenn eine unbekannte Signatur sicher nicht mehr landen kann
// (Blockhash-Gültigkeit ≈ 60–90 s), wird neu gesendet.

export type ChainStatus = 'confirmed' | 'failed' | 'unknown';

export type RetryDecision =
  | { action: 'confirm' }
  | { action: 'fail'; reason: string }
  | { action: 'wait' }
  | { action: 'send' };

/** Nach dieser Zeit kann eine nie bestätigte Signatur nicht mehr landen (Blockhash abgelaufen + Reserve). */
export const RESEND_AFTER_MS = 120_000;

export const decideRetry = (
  row: { signature: string | null; sentAt: Date | null },
  chain: ChainStatus | null,
  now: Date,
): RetryDecision => {
  if (!row.signature || !row.sentAt) return { action: 'send' };
  if (chain === 'confirmed') return { action: 'confirm' };
  if (chain === 'failed') return { action: 'fail', reason: `transaction ${row.signature} failed on-chain` };
  return now.getTime() - row.sentAt.getTime() >= RESEND_AFTER_MS ? { action: 'send' } : { action: 'wait' };
};
