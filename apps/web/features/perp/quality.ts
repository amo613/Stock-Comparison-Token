// Perp-Index-Metadaten lesbar machen: Quality-Bitflags (Kontrakt PERP_QUALITY),
// Phasen, Markttypen. Serverseitig (API + RSC) — @ssc/shared/redis zieht
// ioredis/env mit und gehört nicht in Client-Bundles.
import { PERP_QUALITY } from '@ssc/shared/redis';

const FLAGS = Object.entries(PERP_QUALITY).map(([name, bit]) => [name.toLowerCase(), bit] as const);
const KNOWN_BITS = FLAGS.reduce((acc, [, bit]) => acc | bit, 0);

/** Bitflags -> Flag-Namen; fremde Bits werden als 'unknown' gemeldet, nie still verschluckt. */
export const qualityFlags = (quality: number): string[] => {
  const flags = FLAGS.filter(([, bit]) => (quality & bit) !== 0).map(([name]) => name);
  if ((quality & ~KNOWN_BITS) !== 0) flags.push('unknown');
  return flags;
};

/** Legende Bitwert -> Name (einmal je API-Antwort statt Liste je Zeile). */
export const QUALITY_LEGEND: Record<number, string> = Object.fromEntries(
  FLAGS.map(([name, bit]) => [bit, name]),
);

export const QUALITY_LABEL: Record<string, string> = {
  fair_stale: 'Referenz eingefroren',
  ampel_degraded: 'Ampel degradiert',
  wide_conf: 'Konfidenz breit',
  clamped: 'Update geclampt',
  unknown: 'Unbekanntes Flag',
};

// Record<string, string> wie AMPEL_LABEL: DB-Strings ohne Cast nachschlagen (?? Rohwert).
export const PHASE_LABEL: Record<string, string> = {
  open: 'offen',
  closed: 'geschlossen',
  halted: 'angehalten',
};

export const MARKET_TYPE_LABEL: Record<string, string> = {
  index: 'M1 · Index',
  convergence: 'M2 · Konvergenz',
  pre_ipo: 'M3 · Pre-IPO',
};
