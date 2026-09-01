// Pyth-Referenzkurse ON-CHAIN lesen (Option A aus MEASUREMENTS.md):
// Der Pyth-Push-Oracle pflegt je (Shard, Feed-ID) ein deterministisches
// Konto mit einem PriceUpdateV2. Lesen per getAccountInfo über Helius —
// kostenlos, kein Hermes-Key/Equity-Entitlement nötig (plan.md §3.3 nennt
// den nativen Weg selbst: "Feed-Konten programmatisch aus Feed-ID ableitbar").

// Verifiziert 01.09.2026: PDA([shard u16 LE, feed_id], program) für SOL/USD
// Shard 0 ergibt exakt die dokumentierte Adresse 7UVimf…jLiE.
export const PYTH_PUSH_ORACLE_PROGRAM_ID = 'pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT';
export const PYTH_RECEIVER_PROGRAM_ID = 'rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ';
/** Standard-Shard der gesponserten Feeds. */
export const PYTH_DEFAULT_SHARD = 0;

export interface OnChainPrice {
  feedId: string; // hex, ohne 0x
  price: number; // bereits mit Exponent verrechnet
  conf: number;
  exponent: number;
  publishTime: Date;
  prevPublishTime: Date;
  postedSlot: bigint;
  verificationLevel: 'full' | 'partial';
}

const hex = (b: Uint8Array): string =>
  Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

/**
 * PriceUpdateV2-Konto dekodieren (pyth-solana-receiver-sdk-Layout):
 * 8 Anchor-Discriminator · 32 write_authority · verification_level als
 * Borsh-Enum (Partial{num_signatures:u8}=0 → 2 Bytes, Full=1 → 1 Byte!) ·
 * PriceFeedMessage (feed_id 32, price i64, conf u64, exponent i32,
 * publish_time i64, prev_publish_time i64, ema_price i64, ema_conf u64) ·
 * posted_slot u64. Alles little-endian.
 */
export const decodePriceUpdateV2 = (data: Uint8Array): OnChainPrice => {
  if (data.length < 8 + 32 + 1 + 76 + 8) {
    throw new Error(`price update account too small: ${data.length} bytes`);
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let off = 8 + 32;
  const tag = view.getUint8(off);
  let verificationLevel: OnChainPrice['verificationLevel'];
  if (tag === 0) {
    verificationLevel = 'partial';
    off += 2; // tag + num_signatures
  } else if (tag === 1) {
    verificationLevel = 'full';
    off += 1;
  } else {
    throw new Error(`unexpected verification level tag ${tag}`);
  }
  const feedId = hex(data.subarray(off, off + 32));
  off += 32;
  const price = view.getBigInt64(off, true);
  const conf = view.getBigUint64(off + 8, true);
  const exponent = view.getInt32(off + 16, true);
  const publishTime = Number(view.getBigInt64(off + 20, true));
  const prevPublishTime = Number(view.getBigInt64(off + 28, true));
  // ema_price(8) + ema_conf(8) überspringen
  const postedSlot = view.getBigUint64(off + 52, true);

  return {
    feedId,
    price: Number(price) * 10 ** exponent,
    conf: Number(conf) * 10 ** exponent,
    exponent,
    publishTime: new Date(publishTime * 1000),
    prevPublishTime: new Date(prevPublishTime * 1000),
    postedSlot,
    verificationLevel,
  };
};
