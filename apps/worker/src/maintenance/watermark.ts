// Pure Fensterrechnung der Rollup-Jobs (plan.md §5): von der Redis-Watermark
// (oder initial jetzt-Lookback) bis zur letzten VOLLEN Bucket-Grenze.

export const bucketStart = (ms: number, bucketMs: number): number =>
  Math.floor(ms / bucketMs) * bucketMs;

export interface RollupWindow {
  from: Date; // inklusiv
  to: Date; // exklusiv — Beginn des aktuellen (unvollständigen) Buckets
}

export const rollupWindow = (
  watermarkMs: number | null,
  nowMs: number,
  bucketMs: number,
  initLookbackMs: number,
): RollupWindow | null => {
  const to = bucketStart(nowMs, bucketMs);
  const from = watermarkMs ?? bucketStart(nowMs - initLookbackMs, bucketMs);
  if (from >= to) return null; // kein voller Bucket seit der Watermark
  return { from: new Date(from), to: new Date(to) };
};

/** Redis-Wert (ms-Epoch als String) -> Zahl; alles Unlesbare ist null. */
export const parseWatermark = (s: string | null): number | null => {
  if (s == null || s.trim() === '') return null;
  const n = Number(s);
  return Number.isInteger(n) && n > 0 ? n : null;
};
