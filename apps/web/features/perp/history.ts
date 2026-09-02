import type { z } from 'zod';
import { rangeSchema } from '../../lib/chart-range.ts';

/** index-history-Ranges: Rohticks ohne Rollups — deshalb ohne 3mo/all (chart-range.ts). */
export const perpRangeSchema = rangeSchema.exclude(['3mo', 'all']);
export type PerpRange = z.infer<typeof perpRangeSchema>;

// ponytail: harte Zeilendecke je Antwort (1d bei 5-s-Takt ≈ 17k Ticks); längere
// Ranges werden ehrlich als `truncated` markiert. Upgrade-Pfad: time_bucket +
// last() (Apache-2-Timescale) für 1w/1mo ohne inputs.
export const MAX_POINTS = 20_000;
