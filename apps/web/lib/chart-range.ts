import { z } from 'zod';
import type { ChartInterval } from '@ssc/shared/db/queries/chart';

export const rangeSchema = z.enum(['1h', '1d', '1w', '1mo', '3mo', 'all']);
export type ChartRange = z.infer<typeof rangeSchema>;

const DAY_MS = 86_400_000;
const RANGE_MS: Record<Exclude<ChartRange, 'all'>, number> = {
  '1h': 3_600_000,
  '1d': DAY_MS,
  '1w': 7 * DAY_MS,
  '1mo': 30 * DAY_MS,
  '3mo': 90 * DAY_MS,
};

/** Intervall-Mapping: 1h => raw, 1d => 1m-Rollup, alles Längere => 1h-Rollup. */
export const intervalForRange = (range: ChartRange): ChartInterval =>
  range === '1h' ? 'raw' : range === '1d' ? '1m' : '1h';

export const rangeStart = (range: ChartRange, now: Date): Date =>
  range === 'all' ? new Date(0) : new Date(now.getTime() - RANGE_MS[range]);
