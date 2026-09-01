import { describe, expect, it } from 'vitest';
import {
  CHART_WINDOWS,
  flatlineForWindow,
  latestRefStale,
  mapChartPayload,
  rangeForWindow,
  spreadPoints,
  toPoints,
  toUnixSeconds,
} from './chart-data.ts';

describe('toUnixSeconds / toPoints', () => {
  it('wandelt ISO-Strings und Dates in UNIX-Sekunden (floor)', () => {
    expect(toUnixSeconds('2026-08-31T12:00:00.900Z')).toBe(1_788_177_600);
    expect(toUnixSeconds(new Date('2026-08-31T12:00:00.000Z'))).toBe(1_788_177_600);
  });

  it('mappt priceScaled auf value', () => {
    expect(toPoints([{ ts: '2026-08-31T12:00:00Z', priceScaled: 231.5 }])).toEqual([
      { time: 1_788_177_600, value: 231.5 },
    ]);
  });
});

describe('spreadPoints', () => {
  const ref = [
    { time: 100, value: 200, stale: false },
    { time: 200, value: 100, stale: false },
    { time: 300, value: 100, stale: true },
  ];

  it('rechnet (scaled/fair − 1) × 10000 gegen den letzten Referenzpunkt <= t', () => {
    const out = spreadPoints(
      [
        { time: 150, value: 202 }, // ref 200 => +100 bp
        { time: 250, value: 99 }, // ref 100 => −100 bp
      ],
      ref,
    );
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual({ time: 150, value: expect.closeTo(100, 6) });
    expect(out[1]).toEqual({ time: 250, value: expect.closeTo(-100, 6) });
  });

  it('lässt Punkte vor der ersten Referenz weg (kein Spread, nie 0)', () => {
    expect(spreadPoints([{ time: 50, value: 100 }], ref)).toEqual([]);
  });

  it('lässt Punkte mit stale Referenz weg', () => {
    expect(spreadPoints([{ time: 350, value: 105 }], ref)).toEqual([]);
  });

  it('leere Referenz => leere Serie', () => {
    expect(spreadPoints([{ time: 150, value: 100 }], [])).toEqual([]);
  });
});

describe('rangeForWindow', () => {
  it('mappt die fünf Buttons auf die API-Ranges', () => {
    const byLabel = Object.fromEntries(
      CHART_WINDOWS.map((w) => [w.label, rangeForWindow(w.secs)]),
    );
    expect(byLabel).toEqual({ '1h': '1h', '1T': '1d', '1W': '1w', '1M': '1mo', Alle: 'all' });
  });
});

describe('mapChartPayload', () => {
  it('mappt Punkte + Referenz und filtert Tokens ohne Slug (Gehebelt) raus', () => {
    const dto = mapChartPayload(
      {
        tokens: [
          {
            tokenId: 1,
            symbol: 'AAPLx',
            points: [{ ts: '2026-08-31T12:00:00Z', priceScaled: 230 }],
          },
          { tokenId: 99, symbol: 'TSL2L', points: [] }, // nicht im Mapping => raus
        ],
        reference: [{ ts: '2026-08-31T12:00:00Z', price: 229, isStale: false }],
      },
      { 1: 'backed' },
    );
    expect(dto.tokens).toEqual([
      {
        tokenId: 1,
        symbol: 'AAPLx',
        issuerSlug: 'backed',
        points: [{ time: 1_788_177_600, value: 230 }],
      },
    ]);
    expect(dto.reference).toEqual([{ time: 1_788_177_600, value: 229, stale: false }]);
  });
});

describe('flatlineForWindow (Option 1+3: letzter Stand als Flatline)', () => {
  const now = 1_788_300_000;

  it('echte Punkte im Fenster => keine Flatline', () => {
    const points = [{ time: now - 100, value: 42 }];
    expect(flatlineForWindow(points, 3600, now, 40)).toBeNull();
  });

  it('leere Serie mit letztem Stand => DICHTE Flatline über das ganze Fenster', () => {
    const flat = flatlineForWindow([], 3600, now, 406.66);
    expect(flat).not.toBeNull();
    // ~60 Punkte, damit livelines Sichtbarkeits-Filter (>=2 im wandernden
    // Fenster) nie unterschritten wird
    expect(flat!.length).toBeGreaterThanOrEqual(60);
    expect(flat![0]).toEqual({ time: now - 3600, value: 406.66 });
    expect(flat![flat!.length - 1]!.time).toBeLessThanOrEqual(now);
    expect(new Set(flat!.map((p) => p.value)).size).toBe(1);
  });

  it('Punkte existieren, liegen aber VOR dem Fenster => Flatline', () => {
    const old = [{ time: now - 7200, value: 405 }];
    expect(flatlineForWindow(old, 3600, now, 406.66)?.[0]?.value).toBe(406.66);
  });

  it('ohne letzten Stand (null/0) => ehrlich nichts zeichnen', () => {
    expect(flatlineForWindow([], 3600, now, null)).toBeNull();
    expect(flatlineForWindow([], 3600, now, 0)).toBeNull();
  });
});

describe('latestRefStale', () => {
  it('die jüngste Nachricht gewinnt, sonst Fallback', () => {
    expect(latestRefStale([], true)).toBe(true);
    expect(
      latestRefStale(
        [
          { ts: '2026-08-31T12:00:00Z', refIsStale: true },
          { ts: '2026-08-31T12:00:05Z', refIsStale: false },
        ],
        true,
      ),
    ).toBe(false);
  });
});
