import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_POINTS, perpRangeSchema } from '../../../../../../features/perp/history.ts';

// Route fragt perp_market und perp_index_point direkt per Drizzle ab — Chain-Mock,
// der die vorbereiteten Ergebnisse in Aufrufreihenfolge liefert (Markt, dann Ticks).
const state = vi.hoisted(() => ({ results: [] as unknown[][], selects: [] as unknown[] }));
vi.mock('@ssc/shared/db/client', () => ({
  getDb: () => ({
    select: (fields: unknown) => {
      state.selects.push(fields);
      const rows = state.results.shift() ?? [];
      const q: Record<string, unknown> = {};
      for (const m of ['from', 'where', 'orderBy', 'limit']) q[m] = () => q;
      q.then = (resolve: (rows: unknown[]) => unknown) => resolve(rows);
      return q;
    },
  }),
}));

import { GET } from './route.ts';

const get = (symbol: string, qs: string) =>
  GET(new Request(`http://test/api/perp/markets/${symbol}/index-history${qs}`), {
    params: Promise.resolve({ symbol }),
  });

const MARKET = { id: 7, symbol: 'TSLA', marketType: 'index' };
const point = (iso: string, extra: Record<string, unknown> = {}) => ({
  ts: new Date(iso),
  index: '245.500000',
  conf: '0.040000',
  phase: 'open',
  quality: 0,
  inputs: { source: 'pyth_onchain', raw: 245.5 },
  ...extra,
});

beforeEach(() => {
  state.results = [];
  state.selects = [];
});

describe('perpRangeSchema', () => {
  it('erlaubt nur 1h|1d|1w|1mo — keine Rollup-Ranges', () => {
    for (const r of ['1h', '1d', '1w', '1mo']) expect(perpRangeSchema.safeParse(r).success).toBe(true);
    for (const r of ['3mo', 'all', '5m', '']) expect(perpRangeSchema.safeParse(r).success).toBe(false);
  });
});

describe('GET /api/perp/markets/[symbol]/index-history', () => {
  it('400 bei ungültiger Range oder ungültigem inputs-Flag', async () => {
    expect((await get('TSLA', '?range=3mo')).status).toBe(400);
    expect((await get('TSLA', '')).status).toBe(400);
    expect((await get('TSLA', '?range=1h&inputs=yes')).status).toBe(400);
    expect(state.selects).toHaveLength(0);
  });

  it('404 bei unbekanntem Markt-Symbol', async () => {
    state.results = [[]];
    const res = await get('NOPE', '?range=1h');
    expect(res.status).toBe(404);
    expect((await res.json()).error).toContain('NOPE');
  });

  it('liefert Ticks aufsteigend als Zahlen, ohne inputs per Default', async () => {
    state.results = [[MARKET], [point('2026-09-01T12:00:10Z'), point('2026-09-01T12:00:00Z', { conf: null, quality: 9 })]];
    const res = await get('tsla', '?range=1h');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.market).toEqual(MARKET);
    expect(body.indexUnit).toBe('USD je Einheit');
    expect(body.range).toBe('1h');
    expect(body.truncated).toBe(false);
    expect(body.qualityLegend).toEqual({ 1: 'fair_stale', 2: 'ampel_degraded', 4: 'wide_conf', 8: 'clamped' });
    expect(body.points.map((p: { ts: string }) => p.ts)).toEqual([
      '2026-09-01T12:00:00.000Z',
      '2026-09-01T12:00:10.000Z',
    ]);
    expect(body.points[0]).toEqual({
      ts: '2026-09-01T12:00:00.000Z',
      index: 245.5,
      conf: null,
      phase: 'open',
      quality: 9,
    });
    expect(body.points[1].conf).toBe(0.04);
    // Ohne inputs=1 wird die jsonb-Spalte gar nicht erst selektiert.
    expect(state.selects[1]).not.toHaveProperty('inputs');
  });

  it('inputs=1 liefert die Eingangsdaten jedes Ticks (P6: öffentlich herleitbar)', async () => {
    state.results = [[MARKET], [point('2026-09-01T12:00:00Z')]];
    const body = await (await get('TSLA', '?range=1d&inputs=1')).json();
    expect(state.selects[1]).toHaveProperty('inputs');
    expect(body.points[0].inputs).toEqual({ source: 'pyth_onchain', raw: 245.5 });
  });

  it('M2: indexUnit erklärt den Offset-Index', async () => {
    state.results = [[{ id: 20, symbol: 'CV-TSLAX', marketType: 'convergence' }], []];
    const body = await (await get('CV-TSLAX', '?range=1w')).json();
    expect(body.indexUnit).toContain('10000 + spread_bp');
    expect(body.points).toEqual([]);
  });

  it('kappt auf MAX_POINTS (neueste bleiben) und markiert truncated', async () => {
    const rows = Array.from({ length: MAX_POINTS + 1 }, (_, i) =>
      point(new Date(Date.UTC(2026, 8, 1, 0, 0, 0) - i * 1000).toISOString()),
    );
    state.results = [[MARKET], rows];
    const body = await (await get('TSLA', '?range=1mo')).json();
    expect(body.truncated).toBe(true);
    expect(body.points).toHaveLength(MAX_POINTS);
    // aufsteigend: der letzte Punkt ist der neueste Tick
    expect(body.points[MAX_POINTS - 1].ts).toBe('2026-09-01T00:00:00.000Z');
  });
});
