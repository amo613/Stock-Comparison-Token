// Discovery-Job, alle 3 Stunden (plan.md §9): sammeln, vorfiltern, zuordnen,
// messen, einstufen (Hysterese), pflegen. Logik in classify.ts, hier nur IO.
import { eq, inArray, sql } from 'drizzle-orm';
import { getTaggedTokens, type JupiterToken } from '@ssc/shared/clients/jupiter';
import { searchEquityFeeds } from '@ssc/shared/clients/pyth';
import { getMultipleAccounts } from '@ssc/shared/clients/rpc';
import { getProducts, type XstocksProduct } from '@ssc/shared/clients/xstocks';
import { getConfig } from '@ssc/shared/db/queries/config';
import { numStr } from '@ssc/shared/db/queries/writes';
import {
  discoveryCandidate,
  discoveryRun,
  issuer,
  issuerPrice,
  sharesMultiplierHistory,
  token,
  tokenMetrics,
  underlying,
} from '@ssc/shared/db/schema';
import { quoteKey } from '@ssc/shared/redis';
import {
  currentMultiplier,
  decodeMint,
  pendingMultiplier,
  TOKEN_2022_PROGRAM_ID,
  type DecodedMint,
} from '@ssc/shared/solana/multiplier';
import type { JobCtx, JobDef } from '../types.ts';
import {
  applyHysteresis,
  authorityOk,
  classifyToken,
  classifyTradability,
  cleanUnderlyingName,
  depthFromQuoteJson,
  deriveTicker,
  exactFeedId,
  mintAuthorityFromData,
  multiplierUpdate,
  volume24h,
  type Classification,
} from './classify.ts';

type TokenRow = typeof token.$inferSelect;

const chunks = <T>(arr: T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

const safeDecode = (acc: { owner: string; data: Uint8Array }): DecodedMint | null => {
  try {
    return decodeMint(acc.data, acc.owner);
  } catch {
    return null; // kaputtes/fremdes Konto -> nichts erfinden
  }
};

/** xStocks-Produktpreis, falls die API einen liefert (Feldname defensiv). */
const productPrice = (p: XstocksProduct | undefined): number | null => {
  if (!p) return null;
  // ponytail: Feldname der Preis-Property ungemessen (Woche-1-Skript prüft die
  // Shape); bis dahin defensive Kandidatenliste, sonst ehrlich null.
  for (const key of ['price', 'usdPrice', 'nav']) {
    const v = p[key];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  }
  return null;
};

const warn = (msg: string, e: unknown) =>
  console.warn(`[discovery] ${msg}:`, e instanceof Error ? e.message : e);

const run = async (ctx: JobCtx): Promise<void> => {
  const { db, redis } = ctx;
  const startedAt = new Date();
  const counts = { candidatesSeen: 0, newTokens: 0, statusChanges: 0 };
  let error: string | null = null;

  try {
    const cfg = await getConfig(db);

    // ---- 1. SAMMELN --------------------------------------------------------
    const tagged = await getTaggedTokens('stocks');
    counts.candidatesSeen = tagged.length;

    let products: XstocksProduct[] = [];
    try {
      products = await getProducts();
    } catch (e) {
      warn('xstocks getProducts fehlgeschlagen — Lauf ohne ISIN/issuer_price', e);
    }
    const productBySymbol = new Map<string, XstocksProduct>();
    for (const p of products) if (p.symbol) productBySymbol.set(p.symbol.toUpperCase(), p);

    const issuers = await db.select().from(issuer);
    const issuerById = new Map(issuers.map((i) => [i.id, i]));
    const tokens = await db.select().from(token);
    const tokenByMint = new Map(tokens.map((t) => [t.mint, t]));
    const candRows = await db
      .select({
        mint: discoveryCandidate.mint,
        status: discoveryCandidate.status,
        rejectReason: discoveryCandidate.rejectReason,
      })
      .from(discoveryCandidate);
    const candByMint = new Map(candRows.map((c) => [c.mint, c]));

    const now = new Date();

    // ---- 2. VORFILTER + 3. ZUORDNEN ---------------------------------------
    const seen: TokenRow[] = []; // bekannte + frisch angelegte Token dieses Laufs
    const rejectedSeen: string[] = [];
    const newcomers: { jup: JupiterToken; cls: Classification }[] = [];
    const candidateUpserts: {
      mint: string;
      guessedTicker: string | null;
      guessedIssuer: string | null;
      raw: unknown;
    }[] = [];

    for (const jt of tagged) {
      const known = tokenByMint.get(jt.id);
      if (known) {
        seen.push(known);
        continue;
      }
      const cand = candByMint.get(jt.id);
      if (cand?.status === 'rejected' && cand.rejectReason === 'not_equity') {
        rejectedSeen.push(jt.id);
        continue;
      }
      const cls = classifyToken(jt, issuers);
      if (cls) {
        newcomers.push({ jup: jt, cls });
      } else {
        // kein Match -> Sichtung, NIE wegwerfen
        candidateUpserts.push({
          mint: jt.id,
          guessedTicker: deriveTicker(jt.symbol, null),
          guessedIssuer: null,
          raw: jt,
        });
      }
    }

    if (rejectedSeen.length > 0) {
      await db
        .update(discoveryCandidate)
        .set({ checkCount: sql`${discoveryCandidate.checkCount} + 1`, lastCheckedAt: now })
        .where(inArray(discoveryCandidate.mint, rejectedSeen));
    }

    // ---- Mint-Konten lesen: alle aktiven Token + Neuzugänge (100er-Chunks) --
    const activeTokens = tokens.filter((t) => t.isActive);
    const mintsToRead = [
      ...new Set([...activeTokens.map((t) => t.mint), ...newcomers.map((n) => n.jup.id)]),
    ];
    const accounts = new Map<string, { owner: string; data: Uint8Array }>();
    for (const chunk of chunks(mintsToRead, 100)) {
      const res = await getMultipleAccounts(chunk);
      chunk.forEach((mint, i) => {
        const acc = res[i];
        if (acc) accounts.set(mint, acc);
      });
    }

    // ---- Neuzugänge: Authority-Check, Underlying find-or-create, Insert ----
    // ponytail: Bootstrap-Lauf (leere DB) macht ~1.200 serielle Inserts und
    // Hermes-Suchen — einmalig langsam, danach sind Neuzugänge selten.
    const underlyingCache = new Map<string, { id: number; isPreIpo: boolean }>();
    const affectedUnderlyings = new Set<number>();
    const autoMappedCandidates: string[] = [];

    for (const { jup, cls } of newcomers) {
      const acc = accounts.get(jup.id) ?? null;
      const decoded = acc ? safeDecode(acc) : null;
      const authority = acc ? mintAuthorityFromData(acc.data) : null;
      if (!authorityOk(cls.issuer, authority)) {
        candidateUpserts.push({
          mint: jup.id,
          guessedTicker: cls.ticker,
          guessedIssuer: cls.issuer.slug,
          raw: jup,
        });
        continue;
      }

      let u = underlyingCache.get(cls.ticker);
      if (!u) {
        const rows = await db
          .select({ id: underlying.id, isPreIpo: underlying.isPreIpo })
          .from(underlying)
          .where(sql`upper(${underlying.ticker}) = ${cls.ticker}`)
          .limit(1);
        u = rows[0];
      }
      if (!u) {
        let feedId: string | null = null;
        try {
          feedId = exactFeedId(await searchEquityFeeds(cls.ticker), cls.ticker);
        } catch (e) {
          warn(`pyth-Feed-Suche für ${cls.ticker} fehlgeschlagen — Feed bleibt NULL`, e);
        }
        const product = productBySymbol.get(jup.symbol.toUpperCase());
        const created = await db
          .insert(underlying)
          .values({
            ticker: cls.ticker,
            name: cleanUnderlyingName(jup.name),
            // underlyingIsin (US…) — product.isin wäre die Token-ISIN (CH…)
            isin: product?.underlyingIsin ?? null,
            isPreIpo: cls.category === 'pre_ipo',
            pythFeedId: feedId,
          })
          .returning({ id: underlying.id, isPreIpo: underlying.isPreIpo });
        u = created[0];
        if (!u) throw new Error(`underlying insert returned no row for ${cls.ticker}`);
      } else if (cls.category === 'pre_ipo' && !u.isPreIpo) {
        await db.update(underlying).set({ isPreIpo: true }).where(eq(underlying.id, u.id));
        u = { ...u, isPreIpo: true };
      }
      underlyingCache.set(cls.ticker, u);

      const mult = decoded ? currentMultiplier(decoded, now) : null;
      const pend = decoded ? pendingMultiplier(decoded, now) : null;
      const inserted = await db
        .insert(token)
        .values({
          mint: jup.id,
          underlyingId: u.id,
          issuerId: cls.issuer.id,
          symbol: jup.symbol,
          name: jup.name,
          decimals: jup.decimals,
          isToken2022: acc
            ? acc.owner === TOKEN_2022_PROGRAM_ID
            : jup.tokenProgram === TOKEN_2022_PROGRAM_ID,
          jupiterVerified: jup.isVerified ?? false,
          category: cls.category,
          leverageFactor: cls.leverage?.factor ?? null,
          leverageDirection: cls.leverage?.direction ?? null,
          sharesMultiplier: mult != null ? String(mult) : '1',
          sharesMultiplierAt: mult != null ? now : null,
          multiplierSource: mult != null ? 'onchain_scaled_ui' : 'assumed_one',
          pendingMultiplier: pend ? String(pend.value) : null,
          pendingMultiplierAt: pend?.effectiveAt ?? null,
          tradability: 'dead',
          tradabilitySince: now,
          mappingConfirmed: true,
          mappingSource: cls.source,
        })
        .onConflictDoNothing({ target: token.mint })
        .returning();
      const row = inserted[0];
      if (!row) continue; // Rennen (z.B. Admin-Mapping) — Zeile existiert schon
      counts.newTokens += 1;
      affectedUnderlyings.add(u.id);
      seen.push(row); // nimmt sofort an Messen/Einstufen dieses Laufs teil
      if (candByMint.has(jup.id)) autoMappedCandidates.push(jup.id);
    }

    if (candidateUpserts.length > 0) {
      for (const chunk of chunks(candidateUpserts, 100)) {
        await db
          .insert(discoveryCandidate)
          .values(chunk.map((c) => ({ ...c, status: 'pending_review', lastCheckedAt: now })))
          .onConflictDoUpdate({
            target: discoveryCandidate.mint,
            set: {
              lastCheckedAt: now,
              checkCount: sql`${discoveryCandidate.checkCount} + 1`,
              guessedTicker: sql`excluded.guessed_ticker`,
              guessedIssuer: sql`excluded.guessed_issuer`,
              raw: sql`excluded.raw`,
            },
          });
      }
    }
    if (autoMappedCandidates.length > 0) {
      await db
        .update(discoveryCandidate)
        .set({ status: 'mapped', lastCheckedAt: now })
        .where(inArray(discoveryCandidate.mint, autoMappedCandidates));
    }

    // ---- 4a. Multiplikator für alle (vorbestandenen) aktiven Token ---------
    // ("Rest täglich"-Pfad, plan.md §6 — gleiche Regeln wie der multiplier-Job)
    for (const t of activeTokens) {
      const acc = accounts.get(t.mint);
      if (!acc) continue; // Konto nicht lesbar -> Bestand nicht anfassen
      const decoded = safeDecode(acc);
      if (!decoded) continue;
      const upd = multiplierUpdate(t, decoded, now);
      if (!upd) continue;
      await db.update(token).set(upd).where(eq(token.id, t.id));
      if (upd.sharesMultiplier !== undefined) {
        await db
          .insert(sharesMultiplierHistory)
          .values({
            tokenId: t.id,
            changedAt: now,
            sharesMultiplier: upd.sharesMultiplier,
            source: 'onchain_scaled_ui',
          })
          .onConflictDoNothing();
      }
    }

    // ---- 4b. MESSEN + 5./6. EINSTUFEN mit Hysterese ------------------------
    if (seen.length > 0) {
      await db
        .update(token)
        .set({ lastSeenAt: now })
        .where(inArray(token.mint, seen.map((t) => t.mint)));
    }

    const jupByMint = new Map(tagged.map((jt) => [jt.id, jt]));
    const measurable = seen.filter((t) => t.isActive && t.mappingConfirmed);

    // Tiefe aus dem Redis-Quote-Cache (falls der quotes-Job welche hat)
    const sizes = [1000, 10000, 100000] as const;
    const depthKeys = measurable.flatMap((t) => sizes.map((s) => quoteKey(t.mint, 'buy', s)));
    const depthVals: (string | null)[] = [];
    for (const chunk of chunks(depthKeys, 600)) depthVals.push(...(await redis.mget(chunk)));

    const metricsRows: (typeof tokenMetrics.$inferInsert)[] = [];
    for (const [i, t] of measurable.entries()) {
      const jt = jupByMint.get(t.mint);
      if (!jt) continue;
      const [d1k, d10k, d100k] = [0, 1, 2].map((j) =>
        depthFromQuoteJson(depthVals[i * 3 + j] ?? null),
      );
      metricsRows.push({
        ts: now,
        tokenId: t.id,
        liquidityUsd: numStr(jt.liquidity),
        volume24hUsd: numStr(volume24h(jt.stats24h)),
        traders24h: jt.stats24h?.numTraders ?? null,
        holderCount: jt.holderCount ?? null,
        depth1kBps: d1k ?? null,
        depth10kBps: d10k ?? null,
        depth100kBps: d100k ?? null,
      });

      const measured = classifyTradability(
        {
          priceUsd: jt.usdPrice ?? null,
          liquidityUsd: jt.liquidity ?? null,
          traders24h: jt.stats24h?.numTraders ?? null,
          depth10kBps: d10k ?? null,
          issuerRedeemable: issuerById.get(t.issuerId)?.redeemable ?? false,
        },
        {
          minLiquidityUsd: cfg.min_liquidity_usd,
          minTraders24h: cfg.min_traders_24h,
          maxImpact10kBps: cfg.max_impact_10k_bps,
        },
      );
      const next = applyHysteresis(t, measured, cfg.promote_after_runs, cfg.demote_after_runs);
      if (next.changed) {
        counts.statusChanges += 1;
        await db
          .update(token)
          .set({ tradability: next.tradability, tradabilitySince: now, passStreak: 0, failStreak: 0 })
          .where(eq(token.id, t.id));
      } else if (next.passStreak !== t.passStreak || next.failStreak !== t.failStreak) {
        await db
          .update(token)
          .set({ passStreak: next.passStreak, failStreak: next.failStreak })
          .where(eq(token.id, t.id));
      }
    }
    for (const chunk of chunks(metricsRows, 500)) {
      await db.insert(tokenMetrics).values(chunk).onConflictDoNothing();
    }

    // ---- 7. PFLEGEN --------------------------------------------------------
    // issuer_price für backed-Token, falls die xStocks-API Preise liefert
    const backedId = issuers.find((i) => i.slug === 'backed')?.id;
    const issuerPriceRows: (typeof issuerPrice.$inferInsert)[] = [];
    if (backedId != null) {
      for (const t of measurable) {
        if (t.issuerId !== backedId || !t.symbol) continue;
        const product = productBySymbol.get(t.symbol.toUpperCase());
        const price = productPrice(product);
        if (price == null) continue;
        issuerPriceRows.push({
          ts: now,
          tokenId: t.id,
          price: String(price),
          source: 'xstocks_public',
          isHalted: product?.isTradingHalted ?? false,
        });
      }
    }
    for (const chunk of chunks(issuerPriceRows, 500)) {
      await db.insert(issuerPrice).values(chunk).onConflictDoNothing();
    }

    // issuer_count je betroffenem Underlying (DISTINCT aktive bestätigte Token)
    for (const uid of affectedUnderlyings) {
      await db
        .update(underlying)
        .set({
          issuerCount: sql`(SELECT count(DISTINCT ${token.issuerId})::smallint FROM ${token}
            WHERE ${token.underlyingId} = ${underlying.id} AND ${token.isActive} AND ${token.mappingConfirmed})`,
        })
        .where(eq(underlying.id, uid));
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
    throw e;
  } finally {
    try {
      await ctx.db.insert(discoveryRun).values({
        startedAt,
        finishedAt: new Date(),
        source: 'jupiter_tag',
        candidatesSeen: counts.candidatesSeen,
        newTokens: counts.newTokens,
        statusChanges: counts.statusChanges,
        error,
      });
    } catch (e) {
      warn('discovery_run-Protokoll fehlgeschlagen', e);
    }
  }
};

export const discoveryJob: JobDef = {
  name: 'discovery',
  everyMs: 3 * 3_600_000, // fest: alle 3 Stunden (plan.md Entscheidung #9)
  run,
};
