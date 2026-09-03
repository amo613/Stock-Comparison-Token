import { describe, expect, it } from 'vitest';
import { SESSION } from '@ssc/shared/perp/program';
import { PERP_QUALITY, type PerpIndexMessage } from '@ssc/shared/redis';
import { chunk, planUpdates, type ChainMarket } from './plan.ts';

const NOW = 1_800_000_000;
const chain = (over: Partial<ChainMarket> = {}): ChainMarket => ({
  marketId: 1,
  indexPrice: 300_000_000n,
  indexTs: NOW - 10,
  publishTime: NOW - 10,
  seq: 5n,
  session: SESSION.RTH,
  quality: 0,
  maxIndexChangeBps: 750,
  ...over,
});
const msg = (over: Partial<PerpIndexMessage> = {}): PerpIndexMessage => ({
  marketId: 1,
  symbol: 'TSLA',
  marketType: 'index',
  index: 301,
  conf: null,
  phase: 'open',
  quality: 0,
  leverageMaxX10: 50,
  ts: new Date(NOW * 1000).toISOString(),
  ...over,
});
const plan = (c: ChainMarket, m: PerpIndexMessage | null, nowSec = NOW) =>
  planUpdates({
    chain: [c],
    messages: new Map(m ? [[1, m]] : []),
    openCapX10: new Map([[1, 50]]),
    nowSec,
    heartbeatSec: 30,
    maxMessageAgeSec: 60,
    maxSkewSec: 25,
  });

describe('planUpdates', () => {
  it('publishes a changed price with seq = chain + 1 and the source publish_time', () => {
    const [u] = plan(chain(), msg());
    expect(u).toMatchObject({ marketId: 1, price: 301_000_000n, seq: 6n, session: SESSION.RTH, reason: 'change', clamped: false });
    expect(u?.publishTime).toBe(NOW);
  });

  it('gap staging: a jump beyond the band moves 90 % of the band and flags CLAMPED', () => {
    const [u] = plan(chain(), msg({ index: 400 }));
    // 300 × 750 bp × 0,9 = +20,25 ⇒ 320,25
    expect(u?.price).toBe(320_250_000n);
    expect(u?.clamped).toBe(true);
    expect(u?.quality).toBe(PERP_QUALITY.CLAMPED);
    const [d] = plan(chain(), msg({ index: 200 }));
    expect(d?.price).toBe(279_750_000n);
  });

  it('unchanged price: heartbeat only in trading sessions and only after heartbeatSec', () => {
    expect(plan(chain({ indexPrice: 301_000_000n, indexTs: NOW - 10 }), msg())).toHaveLength(0);
    const [hb] = plan(chain({ indexPrice: 301_000_000n, indexTs: NOW - 31 }), msg());
    expect(hb?.reason).toBe('heartbeat');
    // zu ⇒ kein Heartbeat (E1: nichts handelbar, Frische egal), aber der Session-Wechsel selbst wird publiziert
    const closedMsg = msg({ phase: 'closed', leverageMaxX10: 20 });
    const [sw] = plan(chain({ indexPrice: 301_000_000n, indexTs: NOW - 100 }), closedMsg);
    expect(sw?.session).toBe(SESSION.CLOSED);
    expect(plan(chain({ indexPrice: 301_000_000n, indexTs: NOW - 100, session: SESSION.CLOSED }), closedMsg)).toHaveLength(0);
  });

  it('never publishes a stale engine message or a missing/invalid index', () => {
    expect(plan(chain(), msg({ ts: new Date((NOW - 61) * 1000).toISOString() }))).toHaveLength(0);
    expect(plan(chain(), null)).toHaveLength(0);
    expect(plan(chain(), msg({ index: 0 }))).toHaveLength(0);
  });

  it('publish_time is monotone and never ahead of the chain clock by more than the skew', () => {
    const [mono] = plan(chain({ publishTime: NOW + 5 }), msg());
    expect(mono?.publishTime).toBe(NOW + 5);
    const [skew] = plan(chain(), msg({ ts: new Date((NOW + 100) * 1000).toISOString() }));
    expect(skew?.publishTime).toBe(NOW + 25);
    // Chain-Wert jenseits des Skews (fremde Uhr): nie darunter gehen, das wäre on-chain BadPublishTime
    const [ahead] = plan(chain({ publishTime: NOW + 40 }), msg());
    expect(ahead?.publishTime).toBe(NOW + 40);
  });

  it('maps the session from phase + leverage cap (off-hours = halved cap)', () => {
    const [off] = plan(chain(), msg({ leverageMaxX10: 20 }));
    expect(off?.session).toBe(SESSION.OFF_HOURS);
  });

  it('chunk splits batches for the tx size limit', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});
