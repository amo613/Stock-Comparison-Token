'use client';
// Live-Index je Perp-Markt vom ws-fanout: derselbe WebSocket-Endpunkt wie
// use-live-prices, Subscribe mit Präfix `perp:` (Markt-Kanal, kein Viewer-
// Signal). Reconnect/Backoff wie dort; reine Teile exportiert und getestet
// (lib/use-perp-index.test.ts). Hook liefert Map<Markt-Symbol, letzte Nachricht>.
import { useEffect, useState } from 'react';
import type { PerpIndexMessage } from '@ssc/shared/redis';
import { parsePerpIndexMessage } from '../features/perp/message.ts';
import { backoffMs } from './use-live-prices.ts';

/** Subscribe-Symbol im ws-fanout-Protokoll: `perp:<MARKT>` (= perpChannel-Kontrakt). */
export const perpWireSymbol = (marketSymbol: string): string => `perp:${marketSymbol}`;

/** Reducer: Nachricht -> neue Map (neue Referenz für React-State), Schlüssel = Markt-Symbol. */
export const upsertPerpIndex = (
  prev: ReadonlyMap<string, PerpIndexMessage>,
  msg: PerpIndexMessage,
): Map<string, PerpIndexMessage> => new Map(prev).set(msg.symbol, msg);

export interface PerpIndexState {
  indices: Map<string, PerpIndexMessage>;
  connected: boolean;
}

export const usePerpIndex = (marketSymbols: string[]): PerpIndexState => {
  const [indices, setIndices] = useState<Map<string, PerpIndexMessage>>(() => new Map());
  const [connected, setConnected] = useState(false);
  // Stabile Abhängigkeit statt Array-Identität (Props kommen frisch vom RSC).
  const key = marketSymbols.filter(Boolean).join(',');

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
        for (const symbol of subscribe) {
          ws?.send(JSON.stringify({ type: 'subscribe', symbol: perpWireSymbol(symbol) }));
        }
      };
      ws.onmessage = (event) => {
        const msg = parsePerpIndexMessage(event.data);
        if (msg) setIndices((prev) => upsertPerpIndex(prev, msg));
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

  return { indices, connected };
};
