import { afterEach, describe, expect, it, vi } from 'vitest';
import { getProducts } from './xstocks.ts';

afterEach(() => vi.unstubAllGlobals());

describe('xstocks client (api.xstocks.fi v2)', () => {
  it('folgt der page-Pagination und extrahiert den Solana-Mint', async () => {
    const pages = [
      {
        nodes: [
          {
            symbol: 'AAPLx',
            isin: 'CH000TOKEN',
            underlyingSymbol: 'AAPL',
            underlyingIsin: 'US0378331005',
            isTradingHalted: false,
            deployments: [
              { network: 'Ton', address: 'EQxx' },
              { network: 'Solana', address: 'XsMint111' },
            ],
          },
        ],
        page: { currentPage: 0, hasNextPage: true },
      },
      { nodes: [{ symbol: 'TSLAx' }], page: { currentPage: 1, hasNextPage: false } },
    ];
    let call = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        expect(String(url)).toContain(`/api/v2/public/assets?page=${call}`);
        return Promise.resolve(new Response(JSON.stringify(pages[call++]), { status: 200 }));
      }),
    );
    const products = await getProducts();
    expect(products).toHaveLength(2);
    expect(products[0]).toMatchObject({
      symbol: 'AAPLx',
      underlyingIsin: 'US0378331005',
      solanaMint: 'XsMint111',
    });
    expect(products[1]?.solanaMint).toBeUndefined();
  });

  it('wirft bei HTTP-Fehlern mit Status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 404 })));
    await expect(getProducts()).rejects.toThrow(/HTTP 404/);
  });
});
