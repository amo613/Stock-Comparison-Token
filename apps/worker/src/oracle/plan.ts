// Publisher-Planung (rein, testbar): Off-Chain-Index (Redis) + On-Chain-Zustand
// → Liste der fälligen IndexUpdates. Dieselben Gates wie das Programm
// (Kapitel 2 §2.3): Band je Publish als Gap-Staging (Treppe), seq = chain+1,
// publish_time monoton und ohne Zukunfts-Skew, Heartbeat nur in Handelssessions,
// nie ein alter Index (Engine steht ⇒ Markt wird on-chain ehrlich stale).
import { isTradingSession, sessionFromMessage } from '@ssc/shared/perp/session';
import { toE6 } from '@ssc/shared/perp/program';
import { PERP_QUALITY, type PerpIndexMessage } from '@ssc/shared/redis';

export interface ChainMarket {
  marketId: number;
  indexPrice: bigint;
  /** Write-Zeit des letzten Publish (Liveness) */
  indexTs: number;
  publishTime: number;
  seq: bigint;
  session: number;
  quality: number;
  maxIndexChangeBps: number;
}

export interface PlanInput {
  chain: ChainMarket[];
  messages: Map<number, PerpIndexMessage>;
  /** perp_market.max_leverage_open_x10 je Markt — definiert „RTH" für das Session-Mapping */
  openCapX10: Map<number, number>;
  nowSec: number;
  heartbeatSec: number;
  maxMessageAgeSec: number;
  maxSkewSec: number;
}

export interface PlannedUpdate {
  marketId: number;
  price: bigint;
  publishTime: number;
  seq: bigint;
  session: number;
  quality: number;
  reason: 'change' | 'heartbeat';
  /** Gap-Staging aktiv: Ziel liegt außerhalb des Bands, wir gehen 90 % des Bands */
  clamped: boolean;
}

export const planUpdates = (input: PlanInput): PlannedUpdate[] => {
  const out: PlannedUpdate[] = [];
  for (const m of input.chain) {
    const msg = input.messages.get(m.marketId);
    if (!msg) continue;
    const msgTs = Math.floor(Date.parse(msg.ts) / 1000);
    if (!Number.isFinite(msgTs) || input.nowSec - msgTs > input.maxMessageAgeSec) continue;
    const cap = input.openCapX10.get(m.marketId);
    if (cap == null) continue;
    const target = toE6(msg.index);
    if (target <= 0n) continue;

    let price = target;
    let clamped = false;
    if (m.indexPrice > 0n) {
      const maxStep = (m.indexPrice * BigInt(m.maxIndexChangeBps) * 9n) / 100_000n; // 90 % des Bands
      if (target > m.indexPrice + maxStep) {
        price = m.indexPrice + maxStep;
        clamped = true;
      } else if (target < m.indexPrice - maxStep) {
        price = m.indexPrice - maxStep;
        clamped = true;
      }
    }
    const session = sessionFromMessage(msg, cap);
    const quality = msg.quality | (clamped ? PERP_QUALITY.CLAMPED : 0);
    // Monoton zur Chain (nie darunter — sonst BadPublishTime), Quelle höchstens now+Skew.
    const publishTime = Math.max(m.publishTime, Math.min(msgTs, input.nowSec + input.maxSkewSec));
    const changed = price !== m.indexPrice || session !== m.session || quality !== m.quality;
    const heartbeat = !changed && isTradingSession(session) && input.nowSec - m.indexTs >= input.heartbeatSec;
    if (!changed && !heartbeat) continue;
    out.push({
      marketId: m.marketId,
      price,
      publishTime,
      seq: m.seq + 1n,
      session,
      quality,
      reason: changed ? 'change' : 'heartbeat',
      clamped,
    });
  }
  return out;
};

export const chunk = <T>(items: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};
