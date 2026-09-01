import { eq } from 'drizzle-orm';
import type { Db } from '../client.ts';
import { swapLog } from '../schema.ts';

export interface SwapLogEntry {
  wallet?: string;
  tokenId?: number;
  side?: 'buy' | 'sell';
  sizeUsd?: number;
  execPrice?: number;
  feeBps?: number;
}

/** Order angelegt → 'submitted'. Ergebnis kommt über markSwapExecuted. */
export const logSwapOrder = async (db: Db, e: SwapLogEntry): Promise<number> => {
  const rows = await db
    .insert(swapLog)
    .values({
      wallet: e.wallet,
      tokenId: e.tokenId,
      side: e.side,
      sizeUsd: e.sizeUsd != null ? String(e.sizeUsd) : undefined,
      execPrice: e.execPrice != null ? String(e.execPrice) : undefined,
      feeBps: e.feeBps,
    })
    .returning({ id: swapLog.id });
  return rows[0]!.id;
};

export const markSwapExecuted = (
  db: Db,
  id: number,
  result: { signature?: string; status: 'confirmed' | 'failed' },
) =>
  db
    .update(swapLog)
    .set({ signature: result.signature, status: result.status })
    .where(eq(swapLog.id, id));
