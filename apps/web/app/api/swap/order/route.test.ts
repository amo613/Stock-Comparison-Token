import { beforeEach, describe, expect, it, vi } from 'vitest';
import { USDC_MINT } from '../../../../lib/quote.ts';

const mocks = vi.hoisted(() => ({
  getTokenByMint: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  ultraOrder: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  logSwapOrder: vi.fn<(...a: unknown[]) => Promise<number>>(),
  getConfig: vi.fn(async () => ({ jupiter_fee_bps: 0 })),
}));
vi.mock('@ssc/shared/db/client', () => ({ getDb: () => ({}) }));
vi.mock('@ssc/shared/db/queries/tokens', () => ({ getTokenByMint: mocks.getTokenByMint }));
vi.mock('@ssc/shared/db/queries/swap', () => ({ logSwapOrder: mocks.logSwapOrder }));
vi.mock('@ssc/shared/db/queries/config', () => ({ getConfig: mocks.getConfig }));
vi.mock('@ssc/shared/clients/jupiter', () => ({ ultraOrder: mocks.ultraOrder }));

import { POST } from './route.ts';

const MINT = 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh';
const TAKER = 'JD1dHSqYkrXvqUVL8s6gzu1zLRDdCyzzeLijHA2mDGSb';

const post = (body: unknown) =>
  POST(new Request('http://test/api/swap/order', { method: 'POST', body: JSON.stringify(body) }));

beforeEach(() => {
  vi.resetAllMocks();
});

describe('POST /api/swap/order', () => {
  it('400 ohne taker (Pflichtfeld)', async () => {
    const res = await post({ mint: MINT, side: 'buy', amountUsd: 1000 });
    expect(res.status).toBe(400);
    expect(mocks.ultraOrder).not.toHaveBeenCalled();
  });

  it('400 ohne amountUsd UND ohne amountRaw', async () => {
    expect((await post({ mint: MINT, side: 'buy', taker: TAKER })).status).toBe(400);
  });

  it('404 bei unbekanntem Token', async () => {
    mocks.getTokenByMint.mockResolvedValue(null);
    expect((await post({ mint: MINT, side: 'buy', amountUsd: 1000, taker: TAKER })).status).toBe(404);
  });

  it('buy: Order mit taker, Gebühr 0 => KEINE Referral-Parameter, Log angelegt', async () => {
    mocks.getTokenByMint.mockResolvedValue({
      token: { id: 5, mint: MINT, decimals: 8 },
      latest: { price: '250' },
    });
    mocks.ultraOrder.mockResolvedValue({
      requestId: 'r1',
      transaction: 'base64tx',
      inAmount: '1000000000',
      outAmount: '400000000',
    });
    mocks.logSwapOrder.mockResolvedValue(42);

    const res = await post({ mint: MINT, side: 'buy', amountUsd: 1000, taker: TAKER });
    expect(res.status).toBe(200);
    // Gebühr bleibt 0 bis Woche 6: keine referralAccount/referralFee-Felder
    expect(mocks.ultraOrder).toHaveBeenCalledWith({
      inputMint: USDC_MINT,
      outputMint: MINT,
      amount: '1000000000',
      taker: TAKER,
    });
    expect(mocks.logSwapOrder).toHaveBeenCalledWith(expect.anything(), {
      wallet: TAKER,
      tokenId: 5,
      side: 'buy',
      sizeUsd: 1000,
      execPrice: 250,
      feeBps: 0,
    });
    const body = await res.json();
    expect(body.swapLogId).toBe(42);
    expect(body.order.transaction).toBe('base64tx');
  });

  it('sell per amountUsd ohne rohen Preis => 409', async () => {
    mocks.getTokenByMint.mockResolvedValue({
      token: { id: 5, mint: MINT, decimals: 8 },
      latest: null,
    });
    const res = await post({ mint: MINT, side: 'sell', amountUsd: 1000, taker: TAKER });
    expect(res.status).toBe(409);
    expect(mocks.ultraOrder).not.toHaveBeenCalled();
  });

  it('amountRaw geht unverändert an die Order', async () => {
    mocks.getTokenByMint.mockResolvedValue({
      token: { id: 5, mint: MINT, decimals: 8 },
      latest: null,
    });
    mocks.ultraOrder.mockResolvedValue({
      requestId: 'r1',
      transaction: 'tx',
      inAmount: '123',
      outAmount: '456',
    });
    mocks.logSwapOrder.mockResolvedValue(43);
    const res = await post({ mint: MINT, side: 'sell', amountRaw: '123', taker: TAKER });
    expect(res.status).toBe(200);
    expect(mocks.ultraOrder).toHaveBeenCalledWith({
      inputMint: MINT,
      outputMint: USDC_MINT,
      amount: '123',
      taker: TAKER,
    });
  });
});
