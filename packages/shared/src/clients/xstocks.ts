// xStocks öffentliche API — neue Heimat seit dem Backed→xStocks-Umzug:
// https://api.xstocks.fi/api/v2/public (api.backed.fi ist KOMPLETT 404,
// verifiziert 31.08.2026; Docs: https://docs.xstocks.fi/apis/openapi).
// Liefert Metadaten inkl. beider ISINs, isTradingHalted und Solana-Mint.
// KEINEN öffentlichen Preis mehr — issuer_price bleibt leer (ehrlich, statt
// einen Wert zu erfinden); Oracle-Feeds (hermesId) hängen am Pyth-Entitlement.

const BASE = 'https://api.xstocks.fi/api/v2/public';

export interface XstocksProduct {
  symbol?: string;
  name?: string;
  isin?: string; // Token-ISIN (CH…)
  underlyingSymbol?: string;
  underlyingIsin?: string; // ISIN des Underlyings (US…)
  isTradingHalted?: boolean;
  solanaMint?: string;
  logo?: string;
  [key: string]: unknown;
}

interface AssetNode {
  symbol?: string;
  name?: string;
  isin?: string;
  underlyingSymbol?: string;
  underlyingIsin?: string;
  isTradingHalted?: boolean;
  logo?: string;
  deployments?: { network?: string; address?: string }[];
}

export const xstocksFetch = async <T>(path: string): Promise<T> => {
  const res = await fetch(`${BASE}${path}`, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`xstocks ${path}: HTTP ${res.status}`);
  return (await res.json()) as T;
};

const normalize = (n: AssetNode): XstocksProduct => ({
  symbol: n.symbol,
  name: n.name,
  isin: n.isin,
  underlyingSymbol: n.underlyingSymbol,
  underlyingIsin: n.underlyingIsin,
  isTradingHalted: n.isTradingHalted,
  solanaMint: n.deployments?.find((d) => d.network === 'Solana')?.address,
  logo: n.logo,
});

/** Alle Assets über die page-Pagination einsammeln (100/Seite, 0-basiert). */
export const getProducts = async (): Promise<XstocksProduct[]> => {
  const out: XstocksProduct[] = [];
  for (let page = 0; page < 50; page++) {
    const body = await xstocksFetch<{ nodes?: AssetNode[]; page?: { hasNextPage?: boolean } }>(
      `/assets?page=${page}`,
    );
    for (const n of body.nodes ?? []) out.push(normalize(n));
    if (!body.page?.hasNextPage) break;
  }
  return out;
};
