// Token-2022 ScaledUiAmount-Extension aus dem MINT-Konto dekodieren.
// plan.md §3.1 — KRITISCH: der Multiplikator ist IEEE-754 f64, 8 Bytes
// little-endian. Als double lesen, NIEMALS als u64.

export const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

const BASE_MINT_SIZE = 82; // SPL-Mint ohne Extensions
const ACCOUNT_TYPE_OFFSET = 165; // Extensions: Padding bis 165, dann Typ-Byte
const ACCOUNT_TYPE_MINT = 1;
const EXTENSION_SCALED_UI_AMOUNT = 25; // ExtensionType::ScaledUiAmountConfig
const SCALED_UI_CONFIG_LEN = 56; // authority(32) + f64(8) + i64(8) + f64(8)

export interface TlvEntry {
  type: number;
  length: number;
  offset: number; // Offset des Werts im Account-Data-Buffer
}

export interface DecodedMint {
  supply: bigint;
  decimals: number;
  isToken2022: boolean;
  extensions: TlvEntry[];
  scaledUi: {
    multiplier: number;
    newMultiplier: number;
    /** Unix-Sekunden; der neue Multiplikator gilt erst AB diesem Zeitpunkt */
    newMultiplierEffectiveTs: number;
  } | null;
}

export const decodeMint = (data: Uint8Array, owner?: string): DecodedMint => {
  if (data.length < BASE_MINT_SIZE) {
    throw new Error(`mint account too small: ${data.length} bytes`);
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const supply = view.getBigUint64(36, true);
  const decimals = view.getUint8(44);
  const isToken2022 = owner === TOKEN_2022_PROGRAM_ID;

  const extensions: TlvEntry[] = [];
  let scaledUi: DecodedMint['scaledUi'] = null;

  if (data.length > ACCOUNT_TYPE_OFFSET && view.getUint8(ACCOUNT_TYPE_OFFSET) === ACCOUNT_TYPE_MINT) {
    let off = ACCOUNT_TYPE_OFFSET + 1;
    while (off + 4 <= data.length) {
      const type = view.getUint16(off, true);
      const length = view.getUint16(off + 2, true);
      const valueOff = off + 4;
      if (type === 0) break; // Uninitialized-Padding am Ende
      if (valueOff + length > data.length) break;
      extensions.push({ type, length, offset: valueOff });
      if (type === EXTENSION_SCALED_UI_AMOUNT && length === SCALED_UI_CONFIG_LEN) {
        scaledUi = {
          // f64 LE — die klassische Fehlerquelle: NICHT getBigUint64!
          multiplier: view.getFloat64(valueOff + 32, true),
          newMultiplierEffectiveTs: Number(view.getBigInt64(valueOff + 40, true)),
          newMultiplier: view.getFloat64(valueOff + 48, true),
        };
      }
      off = valueOff + length;
    }
  }

  return { supply, decimals, isToken2022, extensions, scaledUi };
};

/**
 * Aktuell gültiger Multiplikator: der geplante Wert gilt erst NACH seinem
 * Wirksamkeitszeitpunkt (darüber laufen Splits). Ohne Extension: 1.
 */
export const currentMultiplier = (mint: DecodedMint, now = new Date()): number => {
  const s = mint.scaledUi;
  if (!s) return 1;
  const nowSec = Math.floor(now.getTime() / 1000);
  if (s.newMultiplierEffectiveTs > 0 && nowSec >= s.newMultiplierEffectiveTs) {
    return s.newMultiplier;
  }
  return s.multiplier;
};

/** Steht eine geplante Änderung noch aus? (Für den Multiplikator-Job.) */
export const pendingMultiplier = (
  mint: DecodedMint,
  now = new Date(),
): { value: number; effectiveAt: Date } | null => {
  const s = mint.scaledUi;
  if (!s || s.newMultiplierEffectiveTs <= 0) return null;
  const effectiveAt = new Date(s.newMultiplierEffectiveTs * 1000);
  if (effectiveAt.getTime() <= now.getTime()) return null;
  return { value: s.newMultiplier, effectiveAt };
};
