import { afterEach, describe, expect, it, vi } from 'vitest';
import { getPrices, getTaggedTokens, jupiterHooks, ultraOrder } from './jupiter.ts';

const mockFetch = (body: unknown) => {
  // Pro Aufruf eine frische Response — ein Body ist nur einmal lesbar.
  const fn = vi.fn().mockImplementation(() =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    ),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
};

afterEach(() => vi.unstubAllGlobals());

describe('jupiter client', () => {
  it('tag endpoint: one verified-call + client filter (stocks ist nicht whitelisted)', async () => {
    const fn = mockFetch([
      { id: 'mint1', symbol: 'AAPLx', tags: ['stocks', 'verified'] },
      { id: 'mint2', symbol: 'JUP', tags: ['verified'] },
    ]);
    const tokens = await getTaggedTokens();
    expect(tokens.map((t) => t.symbol)).toEqual(['AAPLx']);
    const [url, init] = fn.mock.calls[0]!;
    expect(url).toBe('https://api.jup.ag/tokens/v2/tag?query=verified');
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('test-api-key');
  });

  it('tag endpoint: HTTP-200-Fehler-Body wird NICHT still durchgereicht (Messung 4)', async () => {
    mockFetch({ status: 400, message: 'Invalid tag provided.' });
    await expect(getTaggedTokens()).rejects.toThrow(/unexpected body/);
  });

  it('price/v3 enforces the 50-mint batch limit (plan.md §4)', async () => {
    mockFetch({});
    const many = Array.from({ length: 51 }, (_, i) => `mint${i}`);
    await expect(getPrices(many)).rejects.toThrow(/max 50/);
    await expect(getPrices([])).resolves.toEqual({});
  });

  it('ultra order: referral params ONLY when fee > 0 (fee=0 until week 6)', async () => {
    const fn = mockFetch({ requestId: 'r1', transaction: null, inAmount: '1', outAmount: '2' });
    await ultraOrder({
      inputMint: 'in',
      outputMint: 'out',
      amount: '1000',
      referralAccount: 'RefAcc',
      referralFee: 0,
    });
    expect(String(fn.mock.calls[0]![0])).not.toContain('referral');

    await ultraOrder({
      inputMint: 'in',
      outputMint: 'out',
      amount: '1000',
      taker: 'wallet1',
      referralAccount: 'RefAcc',
      referralFee: 20,
    });
    const url = String(fn.mock.calls[1]![0]);
    expect(url).toContain('referralAccount=RefAcc');
    expect(url).toContain('referralFee=20');
    expect(url).toContain('taker=wallet1');
  });

  it('Key-Pool: Preise über Key A, Ultra über Key B (zwei Profile, zwei Töpfe)', async () => {
    const fn = mockFetch({ requestId: 'r', transaction: null, inAmount: '1', outAmount: '1' });
    await ultraOrder({ inputMint: 'in', outputMint: 'out', amount: '1' });
    expect((fn.mock.calls[0]![1].headers as Record<string, string>)['x-api-key']).toBe('test-api-key-2');
    await getPrices(['m1']);
    expect((fn.mock.calls[1]![1].headers as Record<string, string>)['x-api-key']).toBe('test-api-key');
  });

  it('429 auf dem Rollen-Key ⇒ einmaliger Failover auf den anderen Key, Hook sieht beide', async () => {
    const fn = vi
      .fn()
      .mockImplementationOnce(() => Promise.resolve(new Response('rate limited', { status: 429 })))
      .mockImplementationOnce(() => Promise.resolve(new Response(JSON.stringify({ m1: { usdPrice: 1 } }), { status: 200 })));
    vi.stubGlobal('fetch', fn);
    const seen: { key: string; status: number; failover: boolean }[] = [];
    jupiterHooks.onCall = (i) => seen.push({ key: i.key, status: i.status, failover: i.failover });
    const prices = await getPrices(['m1']);
    expect(prices.m1?.usdPrice).toBe(1);
    expect((fn.mock.calls[1]![1].headers as Record<string, string>)['x-api-key']).toBe('test-api-key-2');
    expect(seen).toEqual([
      { key: 'A', status: 429, failover: false },
      { key: 'B', status: 200, failover: true },
    ]);
    jupiterHooks.onCall = undefined;
  });

  it('throws with status on HTTP errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('rate limited', { status: 429 })));
    await expect(getTaggedTokens()).rejects.toThrow(/HTTP 429/);
  });
});
