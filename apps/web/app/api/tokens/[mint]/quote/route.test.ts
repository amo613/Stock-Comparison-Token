import { beforeEach, describe, expect, it, vi } from 'vitest';
import { USDC_MINT } from '../../../../../lib/quote.ts';

const mocks = vi.hoisted(() => ({
  getTokenByMint: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  ultraOrder: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  getConfig: vi.fn(async () => ({ quote_interval_s: 15 })),
  redis: {
    get: vi.fn(async (): Promise<string | null> => null),
    set: vi.fn(async () => 'OK'),
  },
}));
vi.mock('@ssc/shared/db/client', () => ({ getDb: () => ({}) }));
vi.mock('@ssc/shared/db/queries/tokens', () => ({ getTokenByMint: mocks.getTokenByMint }));
vi.mock('@ssc/shared/db/queries/config', () => ({ getConfig: mocks.getConfig }));
vi.mock('@ssc/shared/clients/jupiter', () => ({ ultraOrder: mocks.ultraOrder }));
vi.mock('@ssc/shared/redis', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ssc/shared/redis')>()),
  createRedis: () => mocks.redis,
}));

import { GET } from './route.ts';

const MINT = 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh';

const get = (qs: string) =>
  GET(new Request(`http://test/api/tokens/${MINT}/quote${qs}`), {
    params: Promise.resolve({ mint: MINT }),
  });

beforeEach(() => {
  vi.resetAllMocks();
});

describe('GET /api/tokens/[mint]/quote', () => {
  it('400 bei Size außerhalb des Enums 1000|10000|100000', async () => {
    expect((await get('?size=5000&side=buy')).status).toBe(400);
    expect((await get('?size=1000&side=hold')).status).toBe(400);
    expect(mocks.ultraOrder).not.toHaveBeenCalled();
  });

  it('404 bei unbekanntem Mint', async () => {
    mocks.getTokenByMint.mockResolvedValue(null);
    expect((await get('?size=1000&side=buy')).status).toBe(404);
  });

  it('Cache-Hit: liefert gecachten Quote ohne Jupiter/DB-Aufruf', async () => {
    mocks.redis.get.mockResolvedValue(JSON.stringify({ execPrice: 250 }));
    const res = await get('?size=1000&side=buy');
    expect(await res.json()).toEqual({ execPrice: 250, cached: true });
    expect(mocks.ultraOrder).not.toHaveBeenCalled();
    expect(mocks.getTokenByMint).not.toHaveBeenCalled();
  });

  it('buy: USDC -> Mint, amount = size * 1e6, Ergebnis gecacht mit TTL', async () => {
    mocks.getTokenByMint.mockResolvedValue({
      token: { id: 1, mint: MINT, decimals: 8 },
      latest: { price: '250' },
    });
    mocks.ultraOrder.mockResolvedValue({
      requestId: 'r1',
      inAmount: '1000000000',
      outAmount: '400000000',
      priceImpactPct: '0.05',
    });
    const res = await get('?size=1000&side=buy');
    expect(res.status).toBe(200);
    expect(mocks.ultraOrder).toHaveBeenCalledWith({
      inputMint: USDC_MINT,
      outputMint: MINT,
      amount: '1000000000',
    });
    const body = await res.json();
    expect(body.execPrice).toBe(250); // roh: 1000 USD / 4 Token
    expect(body.priceImpactPct).toBe('0.05');
    expect(body.cached).toBe(false);
    expect(mocks.redis.set).toHaveBeenCalledWith(
      `quote:${MINT}:buy:1000`,
      expect.any(String),
      'EX',
      15,
    );
  });

  it('sell: Token-Menge aus token_latest-Preis und Decimals', async () => {
    mocks.getTokenByMint.mockResolvedValue({
      token: { id: 1, mint: MINT, decimals: 8 },
      latest: { price: '250' },
    });
    mocks.ultraOrder.mockResolvedValue({
      requestId: 'r1',
      inAmount: '4000000000',
      outAmount: '10000000000',
    });
    const res = await get('?size=10000&side=sell');
    expect(res.status).toBe(200);
    // 10000 USD / 250 = 40 Token bei 8 Decimals
    expect(mocks.ultraOrder).toHaveBeenCalledWith({
      inputMint: MINT,
      outputMint: USDC_MINT,
      amount: '4000000000',
    });
  });

  it('sell ohne rohen Preis => 409 "kein Markt"', async () => {
    mocks.getTokenByMint.mockResolvedValue({
      token: { id: 1, mint: MINT, decimals: 8 },
      latest: null,
    });
    const res = await get('?size=1000&side=sell');
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain('kein Markt');
    expect(mocks.ultraOrder).not.toHaveBeenCalled();
  });
});
