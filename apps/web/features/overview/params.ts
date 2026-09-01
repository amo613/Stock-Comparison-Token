// URL-Parameter der Übersicht: parsen (searchParams -> typisierter Filter)
// und bauen (Filter + Änderung -> href). Pure Funktionen, getestet.

export const CATEGORIES = ['spot', 'leveraged', 'pre_ipo'] as const;
export const TRADABILITIES = ['liquid', 'illiquid', 'issuer_only', 'dead'] as const;

export type Category = (typeof CATEGORIES)[number];
export type Tradability = (typeof TRADABILITIES)[number];

export interface OverviewParams {
  q?: string;
  category?: Category;
  tradability?: Tradability;
  comparable?: boolean;
  offset: number;
}

const first = (v: string | string[] | undefined): string | undefined =>
  Array.isArray(v) ? v[0] : v;

/** Unbekannte/kaputte Werte werden still ignoriert (Link teilbar, nie 500). */
export const parseOverviewParams = (
  sp: Record<string, string | string[] | undefined>,
): OverviewParams => {
  const q = first(sp.q)?.trim();
  const category = first(sp.category);
  const tradability = first(sp.tradability);
  const offsetRaw = Number(first(sp.offset));
  return {
    ...(q ? { q } : {}),
    ...(CATEGORIES.includes(category as Category) ? { category: category as Category } : {}),
    ...(TRADABILITIES.includes(tradability as Tradability)
      ? { tradability: tradability as Tradability }
      : {}),
    ...(first(sp.comparable) === '1' ? { comparable: true } : {}),
    offset: Number.isInteger(offsetRaw) && offsetRaw > 0 ? offsetRaw : 0,
  };
};

/**
 * href für einen Filterwechsel. Jede Änderung setzt offset zurück —
 * außer der Patch bringt selbst ein offset mit ("Weitere laden").
 */
export const overviewHref = (current: OverviewParams, patch: Partial<OverviewParams>): string => {
  const next = { ...current, offset: 0, ...patch };
  const search = new URLSearchParams();
  if (next.q) search.set('q', next.q);
  if (next.category) search.set('category', next.category);
  if (next.tradability) search.set('tradability', next.tradability);
  if (next.comparable) search.set('comparable', '1');
  if (next.offset > 0) search.set('offset', String(next.offset));
  const s = search.toString();
  return s ? `/?${s}` : '/';
};
