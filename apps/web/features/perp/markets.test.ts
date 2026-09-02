import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '@ssc/shared/db/client';
import { listPerpMarkets } from './markets.ts';

// Drizzle-Queries sind Thenables: jede Builder-Methode gibt sich selbst zurück,
// `await` liefert die vorbereiteten Zeilen. select => Märkte, selectDistinctOn => Ticks.
const query = (rows: unknown[]) => {
  const q: Record<string, unknown> = {};
  for (const m of ['from', 'innerJoin', 'leftJoin', 'where', 'orderBy']) q[m] = () => q;
  q.then = (resolve: (rows: unknown[]) => unknown) => resolve(rows);
  return q;
};

const state = { markets: [] as unknown[], points: [] as unknown[], redis: [] as (string | null)[] };
const selectDistinctOn = vi.fn(() => query(state.points));
const db = { select: () => query(state.markets), selectDistinctOn } as unknown as Db;
const mget = vi.fn(async () => state.redis);
const redis = { mget } as unknown as Parameters<typeof listPerpMarkets>[1];

const market = (id: number, symbol: string) => ({
  market: {
    id,
    symbol,
    marketType: 'index',
    status: 'active',
    maxLeverageOpenX10: 50,
    maxLeverageClosedX10: 20,
  },
  underlying: { ticker: symbol, name: `${symbol} Inc.` },
  tokenSymbol: null,
});

const liveMsg = {
  marketId: 1,
  symbol: 'TSLA',
  marketType: 'index',
  index: 245.5,
  conf: 0.04,
  phase: 'open',
  quality: 4,
  leverageMaxX10: 50,
  ts: '2026-09-01T12:00:00.000Z',
};

beforeEach(() => {
  vi.clearAllMocks();
  state.markets = [];
  state.points = [];
  state.redis = [];
});

describe('listPerpMarkets', () => {
  it('ohne Märkte: leere Liste, Redis wird nicht befragt', async () => {
    expect(await listPerpMarkets(db, redis)).toEqual([]);
    expect(mget).not.toHaveBeenCalled();
  });

  it('Redis-Treffer gewinnt: Flags dekodiert, DB-Fallback nicht abgefragt', async () => {
    state.markets = [market(1, 'TSLA')];
    state.redis = [JSON.stringify(liveMsg)];
    const [row] = await listPerpMarkets(db, redis);
    expect(mget).toHaveBeenCalledWith('perp:index:1');
    expect(row).toMatchObject({
      id: 1,
      symbol: 'TSLA',
      index: 245.5,
      conf: 0.04,
      phase: 'open',
      quality: 4,
      qualityFlags: ['wide_conf'],
      leverageMaxX10: 50,
      ts: liveMsg.ts,
      indexSource: 'redis',
    });
    expect(selectDistinctOn).not.toHaveBeenCalled();
  });

  it('Redis leer => letzte DB-Zeile, numeric-Strings als Zahlen, ts ISO', async () => {
    state.markets = [market(1, 'TSLA')];
    state.redis = [null];
    state.points = [
      {
        marketId: 1,
        ts: new Date('2026-09-01T11:59:00Z'),
        index: '245.100000',
        conf: null,
        phase: 'closed',
        quality: 1,
        leverageMaxX10: 20,
      },
    ];
    const [row] = await listPerpMarkets(db, redis);
    expect(row).toMatchObject({
      index: 245.1,
      conf: null,
      phase: 'closed',
      qualityFlags: ['fair_stale'],
      leverageMaxX10: 20,
      ts: '2026-09-01T11:59:00.000Z',
      indexSource: 'db',
    });
  });

  it('kaputter Redis-Wert => DB-Fallback statt Fehler', async () => {
    state.markets = [market(1, 'TSLA')];
    state.redis = ['{nope'];
    state.points = [
      {
        marketId: 1,
        ts: new Date('2026-09-01T11:59:00Z'),
        index: '1',
        conf: '0.5',
        phase: 'open',
        quality: 0,
        leverageMaxX10: 50,
      },
    ];
    const [row] = await listPerpMarkets(db, redis);
    expect(row?.indexSource).toBe('db');
    expect(row?.conf).toBe(0.5);
  });

  it('weder Redis noch DB => ehrlich null, keine Flags', async () => {
    state.markets = [market(1, 'TSLA'), market(2, 'AAPL')];
    state.redis = [JSON.stringify(liveMsg), null];
    const rows = await listPerpMarkets(db, redis);
    expect(rows[0]?.indexSource).toBe('redis');
    expect(rows[1]).toMatchObject({
      id: 2,
      index: null,
      conf: null,
      phase: null,
      quality: null,
      qualityFlags: [],
      leverageMaxX10: null,
      ts: null,
      indexSource: null,
    });
  });
});
