// Historie aus Programm-Events (PERP-CONCEPT A.4 / B.2 „confirm, perp_fill schreiben"):
// die Chain ist die Wahrheit — Größe, Preis, Fee und PnL kommen aus den Events der
// bestätigten Transaktion, nie aus der Vorschau. Nur Server/Worker (zieht program.ts).
import type { Connection, PublicKey } from '@solana/web3.js';
import type { Db } from '../db/client.ts';
import { insertPerpFills, type PerpFillInsert } from '../db/queries/perp.ts';
import { big, e6ToDecimal } from './constants.ts';
import { parsePerpEvents } from './program.ts';

type N = { toString(): string };
type Ev = Record<string, unknown>;

const n = (d: Ev, k: string) => big(d[k] as N);
const dec = (d: Ev, k: string) => e6ToDecimal(n(d, k));

/** Events → Fill-Zeilen; unbekannte Events (LP, Oracle, Collateral) werden übergangen. */
export const fillsFromLogs = (logs: string[], signature: string): PerpFillInsert[] =>
  parsePerpEvents(logs).flatMap((e, eventIndex): PerpFillInsert[] => {
    const d = e.data;
    const base = (kind: PerpFillInsert['kind']) => ({
      signature,
      eventIndex,
      ts: new Date(Number(d.timestamp as N) * 1000),
      marketId: Number(d.marketId as N),
      owner: (d.trader as PublicKey).toBase58(),
      side: Number(d.side as N),
      kind,
    });
    switch (e.name) {
      case 'positionOpened':
        return [{ ...base('open'), sizeUnits: dec(d, 'sizeDelta'), price: dec(d, 'execPrice'), feeUsd: dec(d, 'fee'), pnlUsd: null, payoutUsd: null }];
      case 'positionClosed':
        return [{ ...base('close'), sizeUnits: dec(d, 'sizeClosed'), price: dec(d, 'execPrice'), feeUsd: dec(d, 'fee'), pnlUsd: dec(d, 'pnl'), payoutUsd: dec(d, 'payout') }];
      case 'positionLiquidated':
        return [{ ...base('liquidate'), sizeUnits: dec(d, 'sizeUnits'), price: dec(d, 'indexPrice'), feeUsd: dec(d, 'penalty'), pnlUsd: dec(d, 'pnl'), payoutUsd: dec(d, 'payoutTrader') }];
      case 'positionSettled':
        return [{ ...base('settle'), sizeUnits: dec(d, 'sizeUnits'), price: dec(d, 'settlementPrice'), feeUsd: '0.000000', pnlUsd: dec(d, 'pnl'), payoutUsd: dec(d, 'payout') }];
      default:
        return [];
    }
  });

/** Bestätigte Tx lesen, Fills dekodieren und speichern (idempotent je Signatur + Event). Liefert die Anzahl. */
export const recordFillsFromChain = async (connection: Connection, db: Db, signature: string): Promise<number> => {
  const tx = await connection.getTransaction(signature, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 });
  const logs = tx?.meta?.logMessages;
  if (!logs) return 0;
  const rows = fillsFromLogs(logs, signature);
  await insertPerpFills(db, rows);
  return rows.length;
};
