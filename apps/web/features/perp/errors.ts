// Programm-Fehler lesbar machen (rein, getestet): Anchor meldet Custom-Codes
// (6000+) über die IDL; RPC-Preflight und Bestätigung liefern nur Zahlen bzw.
// JSON. Ehrliche Microcopy statt Hex-Codes im Panel.
import { PERP_IDL } from '@ssc/shared/perp/constants';

const BY_CODE = new Map<number, { name: string; msg: string }>(
  (PERP_IDL.errors as { code: number; name: string; msg?: string }[]).map((e) => [e.code, { name: e.name, msg: e.msg ?? e.name }]),
);

/** Nutzerfreundlicher Wortlaut je Programm-Fehler; Rest fällt auf die IDL-Nachricht zurück. */
const HUMAN: Record<string, string> = {
  PriceLimitExceeded: 'Price moved past your limit — refresh and try again.',
  IndexStale: 'Index is stale — opening is blocked until a fresh price is published.',
  SessionClosed: 'Market is closed — no opening, closing or liquidation right now.',
  MarketNotActive: 'Market is not active.',
  InsufficientMargin: 'Not enough margin for this size and leverage.',
  PositionTooSmall: 'Position is below the minimum size.',
  PositionTooLarge: 'Position exceeds the maximum size for this market.',
  CollateralTooSmall: 'Collateral is below the minimum.',
  OiCapExceeded: 'Open-interest cap reached for this side — the limit protects the vault.',
  VaultUtilizationFull: 'Vault utilization cap reached — try a smaller size or later.',
  ImpactTooLarge: 'Size too large for this market — price impact would exceed the cap.',
  LpLocked: 'Your deposit is still locked — withdrawals open after the lock.',
  InsufficientFreeLiquidity: 'Not enough free liquidity in the vault right now — try a smaller amount.',
  NothingToClaim: 'No fees to claim yet.',
  DepositTooSmall: 'Deposit is below the minimum.',
  SharesBelowMinimum: 'Share price moved — refresh and try again.',
  PayoutBelowMinimum: 'Payout moved below your minimum — refresh and try again.',
  UseLiquidation: 'Position is under water — it can only be liquidated.',
  FeeExceedsCollateral: 'Collateral would not cover the opening fee.',
  Paused: 'Trading is paused.',
};

/** Custom-Code aus RPC-/Bestätigungs-Fehlertexten ziehen (hex `custom program error: 0x1770` oder JSON `{"Custom":6000}`). */
export const programErrorCode = (message: string): number | null => {
  const hex = /custom program error: 0x([0-9a-f]+)/i.exec(message);
  if (hex?.[1]) return parseInt(hex[1], 16);
  const json = /"Custom":\s*(\d+)/.exec(message);
  if (json?.[1]) return Number(json[1]);
  return null;
};

/** Fehlertext für die Oberfläche — Programmfehler benannt, alles andere durchgereicht. */
export const explainTxError = (err: unknown): string => {
  const message = err instanceof Error ? err.message : String(err);
  const code = programErrorCode(message);
  const known = code == null ? undefined : BY_CODE.get(code);
  if (known) return HUMAN[known.name] ?? known.msg;
  if (/insufficient funds|insufficient lamports/i.test(message)) return 'Not enough SOL for the transaction fee — use the faucet on your account page.';
  // Abgelaufener Blockhash: die Tx kann nicht mehr landen. Timeout: sie KANN noch landen — nie „nichts passiert" behaupten.
  if (/Blockhash expired/i.test(message)) return 'The transaction expired before it was confirmed — it will not execute. Try again.';
  if (/not confirmed/i.test(message)) return 'Confirmation timed out — the transaction may still land. Check your positions before retrying.';
  return message;
};
