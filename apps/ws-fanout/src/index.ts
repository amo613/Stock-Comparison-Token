// ws-fanout (plan.md §7): Redis Pub/Sub -> WebSocket-Fan-out, Kanal pro Token
// (price:<symbol>) bzw. pro Perp-Markt (perp:<MARKT>, PERP-CONCEPT Kap. 4 C.5) —
// tausend Besucher derselben Seite kosten exakt einen Poll-Strom.
// Rückkanal: Token-Subscriptions sind das Viewer-Signal für den Scheduler
// (plan.md §6); Markt-Kanäle haben keins — der Index tickt unabhängig von Zuschauern.
import { WebSocket, WebSocketServer } from 'ws';
import { env } from '@ssc/shared/env';
import {
  createRedis,
  perpChannel,
  priceChannel,
  SCHED_TOUCH_CHANNEL,
  viewersKey,
} from '@ssc/shared/redis';
import { getDb } from '@ssc/shared/db/client';
import { getConfig } from '@ssc/shared/db/queries/config';
import { listActiveTokens } from '@ssc/shared/db/queries/tokens';
import { parseClientMessage, Registry } from './registry.ts';

// --- Boot: Config + Symbol->Mint EINMALIG aus der DB — danach DB-frei,
// Neon darf Scale-to-Zero (CLAUDE.md).
const db = getDb();
const cfg = await getConfig(db);
const viewerTtlS = cfg.viewer_decay_s + 30;

// ponytail: einmalig geladen — Token, die nach dem Boot dazukommen (Discovery),
// brauchen einen Neustart; Upgrade-Pfad: Reload bei Cache-Miss mit Cooldown.
const mintBySymbol = new Map<string, string>();
for (const t of await listActiveTokens(db)) {
  if (t.symbol) mintBySymbol.set(t.symbol, t.mint);
}
console.log(`[ws-fanout] ${mintBySymbol.size} Symbole aus der DB geladen`);

const sub = createRedis(); // Subscriber-Modus: nur subscribe/unsubscribe/message
const cmd = createRedis(); // Kommandos: viewers-TTL setzen, sched:touch publishen
sub.on('error', (err) => console.error('[ws-fanout] redis sub:', err.message));
cmd.on('error', (err) => console.error('[ws-fanout] redis cmd:', err.message));

// Registry-Schlüssel = Redis-Kanal (price:<symbol> | perp:<MARKT>).
const registry = new Registry<WebSocket>();
const PRICE_PREFIX = priceChannel('');

// Fan-out: GENAU EINE Redis-Subscription pro Kanal, Payload unverändert weiterreichen.
sub.on('message', (channel: string, message: string) => {
  const clients = registry.clients(channel);
  if (!clients) return;
  for (const ws of clients) {
    if (ws.readyState === WebSocket.OPEN) ws.send(message);
  }
});

const wss = new WebSocketServer({ port: env.WS_PORT, path: '/ws', maxPayload: 1024 });

const handleMessage = async (ws: WebSocket, raw: string): Promise<void> => {
  const msg = parseClientMessage(raw);
  if (!msg) return; // ungültige Nachricht => ignorieren
  let mint: string | undefined; // nur Token-Kanäle: Viewer-Signal für den Scheduler
  if (msg.kind === 'price') {
    mint = mintBySymbol.get(msg.symbol);
    if (!mint) return; // unbekanntes Symbol => Subscription ignorieren
  }
  const channel = msg.kind === 'price' ? priceChannel(msg.symbol) : perpChannel(msg.symbol);
  if (msg.type === 'subscribe') {
    if (!registry.subscribe(ws, channel)) return;
    // Erster Subscriber: Strom öffnen; Token-Kanal zusätzlich Viewer-Signal
    // (stärkste Scheduler-Info). Markt-Kanäle: kein Lookup, kein Touch.
    await sub.subscribe(channel);
    if (mint) {
      await cmd.set(viewersKey(mint), '1', 'EX', viewerTtlS);
      await cmd.publish(SCHED_TOUCH_CHANNEL, mint); // sofort fällig stellen
    }
  } else if (registry.unsubscribe(ws, channel)) {
    // Letzter weg: nur Redis-Sub beenden; viewers-Key NICHT löschen —
    // die TTL ist die Abklingzeit (plan.md: 60 s).
    await sub.unsubscribe(channel);
  }
};

const alive = new WeakSet<WebSocket>();

wss.on('connection', (ws) => {
  alive.add(ws);
  ws.on('pong', () => alive.add(ws));
  ws.on('error', (err) => console.error('[ws-fanout] client:', err.message));
  ws.on('message', (data) => {
    handleMessage(ws, data.toString()).catch((err) => console.error('[ws-fanout] message:', err));
  });
  ws.on('close', () => {
    for (const channel of registry.removeClient(ws)) {
      sub.unsubscribe(channel).catch((err) => console.error('[ws-fanout] unsubscribe:', err));
    }
  });
});
wss.on('error', (err) => console.error('[ws-fanout] server:', err));

// Socket-Hygiene: alle 30 s ping; wer seit dem letzten Ping nicht gepongt hat,
// wird terminiert — das close-Event räumt seine Subscriptions auf.
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!alive.has(ws)) {
      ws.terminate();
      continue;
    }
    alive.delete(ws);
    ws.ping();
  }
}, 30_000);

// Viewer-TTL: EIN Interval refresht alle Token-Kanäle mit Subscribern (30 s < TTL).
const ttlRefresh = setInterval(() => {
  for (const channel of registry.channels()) {
    if (!channel.startsWith(PRICE_PREFIX)) continue; // perp:-Kanäle haben kein Viewer-Signal
    const mint = mintBySymbol.get(channel.slice(PRICE_PREFIX.length));
    if (!mint) continue;
    cmd
      .set(viewersKey(mint), '1', 'EX', viewerTtlS)
      .catch((err) => console.error('[ws-fanout] ttl refresh:', err));
  }
}, 30_000);

const shutdown = async () => {
  console.log('[ws-fanout] shutting down');
  clearInterval(heartbeat);
  clearInterval(ttlRefresh);
  for (const ws of wss.clients) ws.close(1001, 'shutdown');
  wss.close();
  await Promise.allSettled([sub.quit(), cmd.quit()]);
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

console.log(`[ws-fanout] listening on :${env.WS_PORT}/ws`);
