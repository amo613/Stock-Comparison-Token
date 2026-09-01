// Verzögerte Long-Tail-Referenz über Finnhub (Option A, entschieden von
// Armin am 01.09.2026): alle 15 min Quotes für Underlyings OHNE frische
// Live-Referenz. LIVE GEWINNT IMMER: der pyth-Job schreibt seine Keys alle
// 10 s — wacht ein Feed wieder auf (PLTR & Co.), fasst dieser Job das
// Underlying beim nächsten Lauf gar nicht mehr an, die Quelle flippt von
// selbst zurück auf live. Ohne FINNHUB_API_KEY wartet der Job laut.
import { and, desc, eq, sql } from 'drizzle-orm';
import { getQuote, hasFinnhubKey } from '@ssc/shared/clients/finnhub';
import { isStale } from '@ssc/shared/clients/pyth';
import type { Db } from '@ssc/shared/db/client';
import { CONFIG_DEFAULTS, getConfig } from '@ssc/shared/db/queries/config';
import {
  insertReferencePrices,
  type ReferencePriceInsert,
} from '@ssc/shared/db/queries/writes';
import { token, tokenLatest, underlying } from '@ssc/shared/db/schema';
import type { JobDef } from '../types.ts';
import { shouldInsertRefRow } from './pyth.job.ts';
import { parseRef, refKey, type RefValue } from './signals.ts';

const CURSOR_KEY = 'finnhub:cursor';
/** Live-Quelle gilt als eingeschlafen, wenn älter als 26 h (wie Resolver). */
const LIVE_MAX_AGE_MS = 26 * 3600_000;
const CALL_SPACING_MS = 1_100; // Free-Tier: 60 Calls/min — wir bleiben drunter

let warnedNoKey = false;

/** Braucht dieses Underlying die verzögerte Referenz? (pur, getestet) */
export const needsDelayedRef = (existing: RefValue | null, nowMs: number): boolean => {
  if (!existing) return true;
  if (existing.source === 'finnhub') return true; // eigener Wert: refreshen
  const t = new Date(existing.publishTime).getTime();
  // Live-Quelle (pyth) eingeschlafen => Delayed übernimmt ehrlich gelabelt
  return Number.isNaN(t) || nowMs - t > LIVE_MAX_AGE_MS;
};

/** Budget-Rotation: Viewer zuerst, Rest ab Cursor round-robin. (pur, getestet) */
export const pickTargets = <T>(
  eligible: T[],
  isViewer: (t: T) => boolean,
  cursor: number,
  budget: number,
): { picked: T[]; nextCursor: number } => {
  const viewers = eligible.filter(isViewer);
  const rest = eligible.filter((t) => !isViewer(t));
  const start = rest.length > 0 ? cursor % rest.length : 0;
  const rotated = [...rest.slice(start), ...rest.slice(0, start)];
  const picked = [...viewers, ...rotated].slice(0, Math.max(0, budget));
  const restTaken = Math.max(0, picked.length - viewers.length);
  return { picked, nextCursor: rest.length > 0 ? (start + restTaken) % rest.length : 0 };
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const listTargets = (db: Db) =>
  db
    .select({
      id: underlying.id,
      ticker: underlying.ticker,
      liquidity: sql<string | null>`max(${tokenLatest.liquidityUsd})`,
    })
    .from(underlying)
    .innerJoin(
      token,
      and(
        eq(token.underlyingId, underlying.id),
        eq(token.isActive, true),
        eq(token.mappingConfirmed, true),
      ),
    )
    .leftJoin(tokenLatest, eq(tokenLatest.tokenId, token.id))
    .where(eq(underlying.isActive, true))
    .groupBy(underlying.id, underlying.ticker)
    .orderBy(desc(sql`max(${tokenLatest.liquidityUsd})`));

export const finnhubJob: JobDef = {
  name: 'delayed-refs',
  everyMs: 15 * 60_000,
  async run({ db, redis }) {
    if (!hasFinnhubKey()) {
      if (!warnedNoKey) {
        console.warn(
          '[delayed-refs] FINNHUB_API_KEY fehlt — Long-Tail-Referenz pausiert. ' +
            'Kostenloser Key: https://finnhub.io, dann in .env.local eintragen.',
        );
        warnedNoKey = true;
      }
      return;
    }
    const cfg = await getConfig(db);
    const rows = await listTargets(db);
    if (rows.length === 0) return;

    const now = Date.now();
    const refsRaw = await redis.mget(...rows.map((r) => refKey(r.id)));
    const eligible = rows.filter((_, i) => needsDelayedRef(parseRef(refsRaw[i] ?? null), now));
    if (eligible.length === 0) return;

    // ponytail: Viewer-Signal hängt an Token-Mints, nicht an Underlyings —
    // Viewer-Priorität hier braucht erst eine Mint->Underlying-Zuordnung.
    // Bis das messbar fehlt: Liquiditäts-Sortierung + Cursor-Rotation.
    const cursor = Number((await redis.get(CURSOR_KEY)) ?? 0) || 0;
    const budget =
      cfg.finnhub_budget_per_run > 0
        ? cfg.finnhub_budget_per_run
        : CONFIG_DEFAULTS.finnhub_budget_per_run;
    const { picked, nextCursor } = pickTargets(eligible, () => false, cursor, budget);
    await redis.set(CURSOR_KEY, String(nextCursor));

    const inserts: ReferencePriceInsert[] = [];
    let ok = 0;
    let unknown = 0;
    for (const t of picked) {
      try {
        const q = await getQuote(t.ticker);
        if (!q) {
          unknown++;
        } else {
          const stale = isStale(q.publishTime, cfg.delayed_ref_max_age_min);
          const next: RefValue = {
            price: q.price,
            publishTime: q.publishTime.toISOString(),
            stale,
            source: 'finnhub',
            maxAgeMin: cfg.delayed_ref_max_age_min,
          };
          const idx = rows.findIndex((r) => r.id === t.id);
          const prev = parseRef(refsRaw[idx] ?? null);
          if (shouldInsertRefRow(prev, next)) {
            inserts.push({
              underlyingId: t.id,
              ts: new Date(),
              price: q.price,
              publishTime: q.publishTime,
              isStale: stale,
              source: 'finnhub',
            });
          }
          await redis.set(refKey(t.id), JSON.stringify(next));
          ok++;
        }
      } catch (err) {
        if (/rate limited/.test(String(err))) {
          console.warn('[delayed-refs] Finnhub-Rate-Limit — Lauf bricht ab, Rest im nächsten');
          break;
        }
        console.warn(`[delayed-refs] ${t.ticker}:`, err instanceof Error ? err.message : err);
      }
      await sleep(CALL_SPACING_MS);
    }
    await insertReferencePrices(db, inserts);
    console.log(
      `[delayed-refs] ${ok} Referenzen gesetzt, ${unknown} Symbole unbekannt, ` +
        `${eligible.length - picked.length} warten auf nächsten Lauf`,
    );
  },
};
