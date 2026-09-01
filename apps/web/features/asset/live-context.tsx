'use client';
// EIN WebSocket pro Seite: Provider hält den Hook, Chart/Header/Tabellen
// konsumieren per Context. Serverseitig gerenderte Kinder laufen unverändert
// durch (children-Slot).
import { createContext, useContext, type ReactNode } from 'react';
import { useLivePrices, type LivePricesState } from '../../lib/use-live-prices.ts';

const LiveCtx = createContext<LivePricesState>({ prices: new Map(), connected: false });

export function LivePricesProvider({
  symbols,
  children,
}: {
  symbols: string[];
  children: ReactNode;
}) {
  const state = useLivePrices(symbols);
  return <LiveCtx.Provider value={state}>{children}</LiveCtx.Provider>;
}

export const useLive = (): LivePricesState => useContext(LiveCtx);
