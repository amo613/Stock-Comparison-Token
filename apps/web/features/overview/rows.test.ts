import { describe, expect, it } from 'vitest';
import { buildOverviewRows, type OverviewTokenRow, type OverviewUnderlying } from './rows.ts';

const u = (id: number, ticker: string): OverviewUnderlying => ({
  id,
  ticker,
  name: `${ticker} Inc.`,
  issuerCount: 2,
});

const t = (
  underlyingId: number,
  slug: string,
  latest: Partial<NonNullable<OverviewTokenRow['latest']>> | null,
  tradability: OverviewTokenRow['token']['tradability'] = 'dead',
): OverviewTokenRow => ({
  token: { underlyingId, tradability },
  issuer: { slug, name: slug },
  latest:
    latest === null
      ? null
      : {
          priceScaled: null,
          srcUpdatedAt: null,
          spreadVsFairBps: null,
          liquidityUsd: null,
          volume24hUsd: null,
          ...latest,
        },
});

describe('buildOverviewRows', () => {
  it('aggregiert Preis (frischester), Spread (kleinster |bp| + Spannweite), Liquidität (max), Volumen (Summe), Ampel (beste)', () => {
    const rows = buildOverviewRows(
      [u(1, 'AAPL')],
      [
        t(
          1,
          'backed',
          {
            priceScaled: '230.10',
            srcUpdatedAt: new Date('2026-09-01T10:00:00Z'),
            spreadVsFairBps: -40,
            liquidityUsd: '500000.00',
            volume24hUsd: '1000.00',
          },
          'liquid',
        ),
        t(
          1,
          'ondo',
          {
            priceScaled: '229.90',
            srcUpdatedAt: new Date('2026-09-01T10:05:00Z'),
            spreadVsFairBps: 12,
            liquidityUsd: '80000.00',
            volume24hUsd: '250.50',
          },
          'illiquid',
        ),
      ],
    );
    expect(rows).toHaveLength(1);
    const r = rows[0]!;
    expect(r.priceScaled).toBe('229.90'); // frischer
    expect(r.priceAge).toEqual(new Date('2026-09-01T10:05:00Z'));
    expect(r.spreadBps).toBe(12); // kleinster Betrag, Vorzeichen erhalten
    expect(r.spreadMinBps).toBe(-40);
    expect(r.spreadMaxBps).toBe(12);
    expect(r.spreadCount).toBe(2);
    expect(r.liquidityUsd).toBe(500000);
    expect(r.volume24hUsd).toBe(1250.5);
    expect(r.tradability).toBe('liquid');
    expect(r.issuers.map((i) => i.slug)).toEqual(['backed', 'ondo']);
  });

  it('ohne Daten bleibt alles null — nie 0 erfinden', () => {
    const rows = buildOverviewRows([u(1, 'XYZ')], [t(1, 'backed', null)]);
    const r = rows[0]!;
    expect(r.priceScaled).toBeNull();
    expect(r.priceAge).toBeNull();
    expect(r.spreadBps).toBeNull();
    expect(r.spreadCount).toBe(0);
    expect(r.liquidityUsd).toBeNull();
    expect(r.volume24hUsd).toBeNull();
    expect(r.tradability).toBe('dead'); // Token existiert, Ampel ist echt
  });

  it('Underlying ohne Token: leere Emittenten, Ampel null', () => {
    const r = buildOverviewRows([u(7, 'EMPTY')], [])[0]!;
    expect(r.issuers).toEqual([]);
    expect(r.tradability).toBeNull();
  });

  it('Preis ohne srcUpdatedAt verliert gegen datierten Preis, zählt aber wenn er der einzige ist', () => {
    const dated = t(1, 'backed', {
      priceScaled: '10.00',
      srcUpdatedAt: new Date('2026-09-01T00:00:00Z'),
    });
    const undated = t(1, 'ondo', { priceScaled: '11.00' });
    expect(buildOverviewRows([u(1, 'A')], [undated, dated])[0]!.priceScaled).toBe('10.00');
    expect(buildOverviewRows([u(1, 'A')], [undated])[0]!.priceScaled).toBe('11.00');
  });

  it('doppelte Emittenten werden dedupliziert, Token ohne underlyingId ignoriert', () => {
    const rows = buildOverviewRows(
      [u(1, 'A')],
      [t(1, 'backed', null), t(1, 'backed', null), t(null as unknown as number, 'ondo', null)],
    );
    expect(rows[0]!.issuers.map((i) => i.slug)).toEqual(['backed']);
  });
});
