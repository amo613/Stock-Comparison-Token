import { describe, expect, it } from 'vitest';
import {
  applyHysteresis,
  authorityOk,
  classifyToken,
  classifyTradability,
  cleanUnderlyingName,
  depthFromQuoteJson,
  deriveTicker,
  exactFeedId,
  matchIssuer,
  multiplierUpdate,
  parseLeverage,
  volume24h,
  type HysteresisState,
  type IssuerLike,
  type Tradability,
  type TradabilityInputs,
} from './classify.ts';
import type { DecodedMint } from '@ssc/shared/solana/multiplier';

const iss = (o: Partial<IssuerLike> & Pick<IssuerLike, 'id' | 'slug' | 'name'>): IssuerLike => ({
  symbolSuffix: null,
  mintAuthorities: null,
  redeemable: null,
  ...o,
});

// Spiegelt scripts/seed.ts
const ISSUERS: IssuerLike[] = [
  iss({ id: 1, slug: 'backed', name: 'xStocks (Backed)', symbolSuffix: 'x', redeemable: true }),
  iss({ id: 2, slug: 'ondo', name: 'Ondo Global Markets', symbolSuffix: 'on', redeemable: true }),
  iss({ id: 3, slug: 'backpack', name: 'Backpack' }),
  iss({ id: 4, slug: 'prestocks', name: 'PreStocks' }),
  iss({ id: 5, slug: 'tessera', name: 'Tessera' }),
  iss({ id: 6, slug: 'shift', name: 'Shift (Hebelprodukte)' }),
];

describe('matchIssuer (Tag -> Suffix -> Name)', () => {
  it('findet den Emittenten über den Tag (Slug enthalten)', () => {
    const m = matchIssuer({ symbol: 'AAPL', name: 'Apple', tags: ['stocks', 'ondo-global'] }, ISSUERS);
    expect(m?.issuer.slug).toBe('ondo');
    expect(m?.source).toBe('jupiter_tag');
  });

  it('findet den Emittenten über den Tag (Namens-Wort, z.B. xstocks)', () => {
    const m = matchIssuer({ symbol: 'AAPLx', name: 'Apple xStock', tags: ['stocks', 'xstocks'] }, ISSUERS);
    expect(m?.issuer.slug).toBe('backed');
    expect(m?.source).toBe('jupiter_tag');
  });

  it('der generische Tag "stocks" matcht KEINEN Emittenten', () => {
    const m = matchIssuer({ symbol: 'FOO', name: 'Foo', tags: ['stocks'] }, ISSUERS);
    expect(m).toBeNull();
  });

  it('Fallback Suffix: AAPLx -> backed, TSLAon -> ondo', () => {
    expect(matchIssuer({ symbol: 'AAPLx', name: 'Apple', tags: [] }, ISSUERS)).toMatchObject({
      issuer: { slug: 'backed' },
      source: 'suffix',
    });
    expect(matchIssuer({ symbol: 'TSLAon', name: 'Tesla', tags: [] }, ISSUERS)).toMatchObject({
      issuer: { slug: 'ondo' },
      source: 'suffix',
    });
  });

  it('Suffix ist case-sensitiv: SPCX (großes X am Ende fehlt) matcht nicht', () => {
    const m = matchIssuer({ symbol: 'SPCX', name: 'SpaceX', tags: [] }, ISSUERS);
    expect(m).toBeNull();
  });

  it('Fallback Name: Backpack-Token ohne Tag/Suffix', () => {
    const m = matchIssuer({ symbol: 'SPCX', name: 'SpaceX (Backpack)', tags: [] }, ISSUERS);
    expect(m?.issuer.slug).toBe('backpack');
    expect(m?.source).toBe('name');
  });

  it('kein Match -> null (Kandidat für die Sichtung)', () => {
    expect(matchIssuer({ symbol: 'WAT', name: 'Mystery Token', tags: ['stocks'] }, ISSUERS)).toBeNull();
  });
});

describe('parseLeverage (Shift: Basis+Faktor+L/S)', () => {
  it('TSL2L -> 2x long, SPX3S -> 3x short', () => {
    expect(parseLeverage('TSL2L')).toEqual({ base: 'TSL', factor: 2, direction: 'long' });
    expect(parseLeverage('SPX3S')).toEqual({ base: 'SPX', factor: 3, direction: 'short' });
  });

  it('Spot-Symbole matchen nicht', () => {
    for (const s of ['AAPLx', 'TSLAon', 'SPCX', 'NVDA', 'TSL2X', '2L']) {
      expect(parseLeverage(s)).toBeNull();
    }
  });
});

describe('deriveTicker', () => {
  it('entfernt den Emittenten-Suffix und uppercased', () => {
    expect(deriveTicker('AAPLx', 'x')).toBe('AAPL');
    expect(deriveTicker('TSLAon', 'on')).toBe('TSLA');
    expect(deriveTicker('SPCX', null)).toBe('SPCX');
  });

  it('lässt Symbole ohne den Suffix unangetastet (außer Uppercase)', () => {
    expect(deriveTicker('SPCX', 'x')).toBe('SPCX'); // endet nicht auf kleines x
    expect(deriveTicker('x', 'x')).toBe('X'); // Suffix allein ist kein Ticker
  });
});

describe('cleanUnderlyingName', () => {
  it('entfernt Emittenten-Beiwerk', () => {
    expect(cleanUnderlyingName('Apple xStock')).toBe('Apple');
    expect(cleanUnderlyingName('Tesla (Ondo)')).toBe('Tesla');
  });

  it('fällt auf den Originalnamen zurück, wenn nichts übrig bleibt', () => {
    expect(cleanUnderlyingName('Ondo')).toBe('Ondo');
  });
});

describe('classifyToken (Kategorie)', () => {
  it('Hebel-Symbol -> leveraged, Emittent shift, Ticker = Basis', () => {
    const c = classifyToken({ symbol: 'TSL2L', name: 'Tesla 2x Long', tags: [] }, ISSUERS);
    expect(c).toMatchObject({
      issuer: { slug: 'shift' },
      category: 'leveraged',
      leverage: { base: 'TSL', factor: 2, direction: 'long' },
      ticker: 'TSL',
    });
  });

  it('prestocks/tessera -> pre_ipo', () => {
    const c = classifyToken({ symbol: 'SPACEX', name: 'SpaceX', tags: ['prestocks'] }, ISSUERS);
    expect(c).toMatchObject({ issuer: { slug: 'prestocks' }, category: 'pre_ipo' });
  });

  it('Backpack-Token -> spot, auch SPCX (SpaceX seit 12.06.2026 börsennotiert)', () => {
    const spcx = classifyToken({ symbol: 'SPCX', name: 'SpaceX by Backpack', tags: [] }, ISSUERS);
    expect(spcx).toMatchObject({ issuer: { slug: 'backpack' }, category: 'spot', ticker: 'SPCX' });
    const hood = classifyToken({ symbol: 'HOOD', name: 'Robinhood (Backpack)', tags: [] }, ISSUERS);
    expect(hood).toMatchObject({ issuer: { slug: 'backpack' }, category: 'spot' });
  });

  it('xStocks-Spot-Token -> spot mit abgeleitetem Ticker', () => {
    const c = classifyToken({ symbol: 'NVDAx', name: 'NVIDIA xStock', tags: ['xstocks'] }, ISSUERS);
    expect(c).toMatchObject({ issuer: { slug: 'backed' }, category: 'spot', ticker: 'NVDA' });
  });
});

describe('authorityOk', () => {
  const withAuth = iss({ id: 9, slug: 'backed', name: 'x', mintAuthorities: ['AUTH1', 'AUTH2'] });
  it('ohne gepflegte Liste immer ok', () => {
    expect(authorityOk(iss({ id: 1, slug: 'backed', name: 'x' }), 'IRGENDWAS')).toBe(true);
  });
  it('gepflegte Liste: Match ok, Mismatch nicht', () => {
    expect(authorityOk(withAuth, 'AUTH2')).toBe(true);
    expect(authorityOk(withAuth, 'EVIL')).toBe(false);
  });
  it('nicht lesbare Authority blockiert nicht', () => {
    expect(authorityOk(withAuth, null)).toBe(true);
  });
});

describe('classifyTradability (Grenzwerte)', () => {
  const cfg = { minLiquidityUsd: 25000, minTraders24h: 10, maxImpact10kBps: 150 };
  const base: TradabilityInputs = {
    priceUsd: 5,
    liquidityUsd: 25000,
    traders24h: 10,
    depth10kBps: 150,
    issuerRedeemable: false,
  };

  it('liquid genau AN den Schwellen (>= / <=)', () => {
    expect(classifyTradability(base, cfg)).toBe('liquid');
  });

  it('eine verfehlte Schwelle -> illiquid (Preis > 0)', () => {
    expect(classifyTradability({ ...base, liquidityUsd: 24999.99 }, cfg)).toBe('illiquid');
    expect(classifyTradability({ ...base, traders24h: 9 }, cfg)).toBe('illiquid');
    expect(classifyTradability({ ...base, depth10kBps: 151 }, cfg)).toBe('illiquid');
  });

  it('unbekannte Tiefe blockiert liquid NICHT', () => {
    expect(classifyTradability({ ...base, depth10kBps: null }, cfg)).toBe('liquid');
  });

  it('unbekannte Liquidität/Trader blockieren liquid', () => {
    expect(classifyTradability({ ...base, liquidityUsd: null }, cfg)).toBe('illiquid');
    expect(classifyTradability({ ...base, traders24h: null }, cfg)).toBe('illiquid');
  });

  it('kein Preis + einlösbarer Emittent -> issuer_only (Beispiel NBISx)', () => {
    expect(
      classifyTradability(
        { priceUsd: 0, liquidityUsd: null, traders24h: null, depth10kBps: null, issuerRedeemable: true },
        cfg,
      ),
    ).toBe('issuer_only');
  });

  it('kein Preis, nicht einlösbar -> dead', () => {
    expect(
      classifyTradability(
        { priceUsd: null, liquidityUsd: null, traders24h: null, depth10kBps: null, issuerRedeemable: false },
        cfg,
      ),
    ).toBe('dead');
  });
});

describe('applyHysteresis (3 rauf, 8 runter, kein Flackern)', () => {
  const PROMOTE = 3;
  const DEMOTE = 8;
  const step = (s: HysteresisState, measured: Tradability) =>
    applyHysteresis(s, measured, PROMOTE, DEMOTE);

  it('Aufstieg erst nach genau 3 Läufen', () => {
    let s: HysteresisState & { changed?: boolean } = {
      tradability: 'dead',
      passStreak: 0,
      failStreak: 0,
    };
    s = step(s, 'liquid');
    expect(s).toMatchObject({ tradability: 'dead', passStreak: 1, changed: false });
    s = step(s, 'liquid');
    expect(s).toMatchObject({ tradability: 'dead', passStreak: 2, changed: false });
    s = step(s, 'liquid');
    expect(s).toMatchObject({ tradability: 'liquid', passStreak: 0, failStreak: 0, changed: true });
  });

  it('Abstieg erst nach genau 8 Läufen', () => {
    let s: HysteresisState & { changed?: boolean } = {
      tradability: 'liquid',
      passStreak: 0,
      failStreak: 0,
    };
    for (let i = 1; i <= 7; i++) {
      s = step(s, 'illiquid');
      expect(s).toMatchObject({ tradability: 'liquid', failStreak: i, changed: false });
    }
    s = step(s, 'illiquid');
    expect(s).toMatchObject({ tradability: 'illiquid', failStreak: 0, changed: true });
  });

  it('Flackern der Messung ändert den Status nie', () => {
    let s: HysteresisState = { tradability: 'illiquid', passStreak: 0, failStreak: 0 };
    for (let i = 0; i < 20; i++) {
      const r = step(s, i % 2 === 0 ? 'liquid' : 'dead');
      expect(r.changed).toBe(false);
      expect(r.tradability).toBe('illiquid');
      s = r;
    }
  });

  it('gleiche Messung resettet beide Streaks', () => {
    const r = step({ tradability: 'liquid', passStreak: 2, failStreak: 5 }, 'liquid');
    expect(r).toMatchObject({ passStreak: 0, failStreak: 0, changed: false });
  });
});

describe('Mess-Helfer', () => {
  it('volume24h: beide unbekannt -> null, sonst Summe', () => {
    expect(volume24h(undefined)).toBeNull();
    expect(volume24h({})).toBeNull();
    expect(volume24h({ buyVolume: 100 })).toBe(100);
    expect(volume24h({ buyVolume: 100, sellVolume: 50 })).toBe(150);
  });

  it('depthFromQuoteJson: nur valide priceImpactBps, sonst null', () => {
    expect(depthFromQuoteJson(null)).toBeNull();
    expect(depthFromQuoteJson('kein json')).toBeNull();
    expect(depthFromQuoteJson('{"foo":1}')).toBeNull();
    expect(depthFromQuoteJson('{"priceImpactBps":42.4}')).toBe(42);
  });

  it('exactFeedId: nur exakter base-Match, nie raten', () => {
    const feeds = [
      { feedId: 'f-aapl', baseSymbol: 'AAPL' },
      { feedId: 'f-aap', baseSymbol: 'AAP' },
    ];
    expect(exactFeedId(feeds, 'aapl')).toBe('f-aapl');
    expect(exactFeedId(feeds, 'AAPL2')).toBeNull();
    expect(exactFeedId([], 'AAPL')).toBeNull();
  });
});

describe('multiplierUpdate', () => {
  const now = new Date('2026-08-31T12:00:00Z');
  const decoded = (multiplier: number, pendAt = 0, pendVal = 0): DecodedMint => ({
    supply: 0n,
    decimals: 8,
    isToken2022: true,
    extensions: [],
    scaledUi: { multiplier, newMultiplier: pendVal, newMultiplierEffectiveTs: pendAt },
  });

  it('nichts geändert -> null', () => {
    const stored = {
      sharesMultiplier: '1.050000000000000000',
      pendingMultiplier: null,
      pendingMultiplierAt: null,
      multiplierSource: 'onchain_scaled_ui',
    };
    expect(multiplierUpdate(stored, decoded(1.05), now)).toBeNull();
  });

  it('Wert-Änderung setzt Multiplikator + Zeitpunkt (=> history)', () => {
    const stored = {
      sharesMultiplier: '1',
      pendingMultiplier: null,
      pendingMultiplierAt: null,
      multiplierSource: 'onchain_scaled_ui',
    };
    const upd = multiplierUpdate(stored, decoded(1.05), now);
    expect(upd).toMatchObject({ sharesMultiplier: '1.05', sharesMultiplierAt: now });
  });

  it('geplanter Multiplikator wird gesetzt und wieder geräumt', () => {
    const future = Math.floor(now.getTime() / 1000) + 3600;
    const stored = {
      sharesMultiplier: '1.05',
      pendingMultiplier: null,
      pendingMultiplierAt: null,
      multiplierSource: 'onchain_scaled_ui',
    };
    const upd = multiplierUpdate(stored, decoded(1.05, future, 2.1), now);
    expect(upd).toMatchObject({
      pendingMultiplier: '2.1',
      pendingMultiplierAt: new Date(future * 1000),
    });
    // pending vorbei (jetzt wirksam): Wert wandert in sharesMultiplier, pending -> null
    const later = new Date((future + 60) * 1000);
    const upd2 = multiplierUpdate(
      { ...stored, pendingMultiplier: '2.1', pendingMultiplierAt: new Date(future * 1000) },
      decoded(1.05, future, 2.1),
      later,
    );
    expect(upd2).toMatchObject({
      sharesMultiplier: '2.1',
      pendingMultiplier: null,
      pendingMultiplierAt: null,
    });
  });

  it('assumed_one wird nach erster On-Chain-Lesung zu onchain_scaled_ui', () => {
    const stored = {
      sharesMultiplier: '1',
      pendingMultiplier: null,
      pendingMultiplierAt: null,
      multiplierSource: 'assumed_one',
    };
    expect(multiplierUpdate(stored, decoded(1), now)).toEqual({
      multiplierSource: 'onchain_scaled_ui',
    });
  });
});
