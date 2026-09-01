'use client';
// Live-Preise vom ws-fanout (plan.md §7): ein WebSocket pro Seite, subscribe
// je Wrapper-Symbol, Reconnect mit Backoff. Hook liefert Map<symbol, letzte
// Nachricht> + connected-Flag; reine Teile (Parse/Reducer/Backoff) exportiert
// und getestet (features/asset/live-prices.test.ts).
import { useEffect, useState } from 'react';
import { z } from 'zod';
import type { PriceMessage } from '@ssc/shared/redis';

// Trust-Boundary: WS-Nachrichten validieren. z.ZodType<PriceMessage> hält
// das Schema compile-sicher deckungsgleich mit dem Shared-Typ.
const priceMessageSchema: z.ZodType<PriceMessage> = z.object({
  mint: z.string(),
  symbol: z.string(),
  price: z.number(),
  priceScaled: z.number().nullable(),
  fairValue: z.number().nullable(),
  spreadBps: z.number().nullable(),
  refIsStale: z.boolean(),
  priceBlockId: z.number().nullable(),
  srcUpdatedAt: z.string().nullable(),
  ts: z.string(),
});

export const parsePriceMessage = (raw: unknown): PriceMessage | null => {
  try {
    const value: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const parsed = priceMessageSchema.safeParse(value);
    return parsed.success ? parsed.data : null;
  } catch {
    return null; // kaputtes JSON => ignorieren, nie werfen
  }
};

/** Reducer: Nachricht -> neue Map (neue Referenz für React-State). */
export const upsertPrice = (
  prev: ReadonlyMap<string, PriceMessage>,
  msg: PriceMessage,
): Map<string, PriceMessage> => new Map(prev).set(msg.symbol, msg);

/** Reconnect-Backoff: 1 s, 2 s, 4 s, 8 s, dann Decke 10 s. */
export const backoffMs = (attempt: number): number => Math.min(10_000, 1000 * 2 ** attempt);

export interface LivePricesState {
  prices: Map<string, PriceMessage>;
  connected: boolean;
}

export const useLivePrices = (symbols: string[]): LivePricesState => {
  const [prices, setPrices] = useState<Map<string, PriceMessage>>(() => new Map());
  const [connected, setConnected] = useState(false);
  // Stabile Abhängigkeit statt Array-Identität (Props kommen frisch vom RSC).
  const key = symbols.filter(Boolean).join(',');

  useEffect(() => {
    if (!key) return;
    const subscribe = key.split(',');
    const url = process.env.NEXT_PUBLIC_WS_URL ?? 'ws://localhost:8081/ws';
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let disposed = false;

    const connect = () => {
      ws = new WebSocket(url);
      ws.onopen = () => {
        attempt = 0;
        setConnected(true);
        for (const symbol of subscribe) ws?.send(JSON.stringify({ type: 'subscribe', symbol }));
      };
      ws.onmessage = (event) => {
        const msg = parsePriceMessage(event.data);
        if (msg) setPrices((prev) => upsertPrice(prev, msg));
      };
      // onerror führt immer auch zu onclose — Reconnect hängt nur dort.
      ws.onclose = () => {
        setConnected(false);
        if (!disposed) timer = setTimeout(connect, backoffMs(attempt++));
      };
    };
    connect();

    return () => {
      disposed = true;
      clearTimeout(timer);
      ws?.close();
    };
  }, [key]);

  return { prices, connected };
};
