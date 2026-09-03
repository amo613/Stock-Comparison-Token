// Devnet-Faucet-Regeln (PERP-CONCEPT E4/E5) — rein, getestet. IO liegt in
// der Web-Route (Historie lesen, Zeilen anlegen) und im Worker-Job (senden).

export const FAUCET_USDC_PER_CLICK = 10_000;
export const FAUCET_USDC_MAX_PER_DAY_WALLET = 3;
export const FAUCET_MAX_PER_DAY_IP = 10;
/** Einmalig je Wallet — kein Server-Fee-Payer (E4). */
export const FAUCET_SOL_GRANT = 0.25;
export const FAUCET_WINDOW_MS = 24 * 3_600_000;
/**
 * Wartende Zeilen älter als das hat kein Worker abgeholt — sie werden vor der
 * nächsten Entscheidung als failed markiert und blockieren dann weder den
 * SOL-Grant noch das Tageslimit (Lehre 02.09.2026: Faucet ohne Worker).
 */
export const FAUCET_STALE_MS = 10 * 60_000;

export type FaucetKind = 'usdc' | 'sol';

export interface FaucetHistoryRow {
  kind: FaucetKind;
  status: string; // queued | confirmed | failed
  ts: Date;
}

export interface FaucetGrant {
  kind: FaucetKind;
  amount: number;
}

export type FaucetDecision =
  | { ok: true; grants: FaucetGrant[] }
  | { ok: false; reason: string };

/**
 * Entscheidet aus der Historie (nur die letzten 24 h je Wallet sind nötig, plus
 * der SOL-Bestand über alle Zeit) und der IP-Zählung, was diese Anfrage bekommt.
 * Fehlgeschlagene Zeilen zählen nicht gegen das Limit — ein RPC-Ausfall darf
 * niemanden aussperren. Wartende Zeilen zählen, sonst lässt sich das Limit
 * durch Doppelklick umgehen.
 */
export const planFaucetGrants = (input: {
  walletHistory: FaucetHistoryRow[];
  ipRequestsInWindow: number;
  now: Date;
}): FaucetDecision => {
  const since = input.now.getTime() - FAUCET_WINDOW_MS;
  const counts = (kind: FaucetKind, all = false) =>
    input.walletHistory.filter(
      (r) => r.kind === kind && r.status !== 'failed' && (all || r.ts.getTime() >= since),
    ).length;

  if (input.ipRequestsInWindow >= FAUCET_MAX_PER_DAY_IP) {
    return { ok: false, reason: `Faucet limit reached for this network (${FAUCET_MAX_PER_DAY_IP} per day)` };
  }
  if (counts('usdc') >= FAUCET_USDC_MAX_PER_DAY_WALLET) {
    return {
      ok: false,
      reason: `Faucet limit reached for this wallet (${FAUCET_USDC_MAX_PER_DAY_WALLET} × ${FAUCET_USDC_PER_CLICK.toLocaleString('en-US')} USDC per day)`,
    };
  }
  const grants: FaucetGrant[] = [{ kind: 'usdc', amount: FAUCET_USDC_PER_CLICK }];
  if (counts('sol', true) === 0) grants.push({ kind: 'sol', amount: FAUCET_SOL_GRANT });
  return { ok: true, grants };
};
