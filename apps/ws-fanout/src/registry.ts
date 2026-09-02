// Reine Subscription-Verwaltung + defensives Nachrichten-Parsing — kein IO.
// index.ts übersetzt die Rückgabewerte in Redis-/Scheduler-Aktionen.

/**
 * Wire-Protokoll: `symbol` ist entweder ein Token-Symbol (AAPLx => Kanal
 * price:<symbol>, Symbol→Mint-Lookup + Viewer-Signal) oder mit Präfix `perp:`
 * ein Perp-Markt (perp:TSLA => Kanal perp:<MARKT>, kein Lookup, kein
 * Viewer-Signal). Jeder andere Präfix wird ignoriert.
 */
export interface ClientMessage {
  type: 'subscribe' | 'unsubscribe';
  kind: 'price' | 'perp';
  /** Token-Symbol bzw. Markt-Symbol OHNE Präfix. */
  symbol: string;
}

const MAX_SYMBOL_LEN = 64;
/** = perpChannel('') aus @ssc/shared/redis — hier literal, damit das Modul IO-frei bleibt. */
const PERP_PREFIX = 'perp:';

/** Client->Server-Nachricht defensiv parsen; alles Ungültige => null (ignorieren). */
export const parseClientMessage = (raw: string): ClientMessage | null => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const { type, symbol } = parsed as Record<string, unknown>;
  if (type !== 'subscribe' && type !== 'unsubscribe') return null;
  if (typeof symbol !== 'string' || symbol.length === 0 || symbol.length > MAX_SYMBOL_LEN) {
    return null;
  }
  if (symbol.startsWith(PERP_PREFIX)) {
    const market = symbol.slice(PERP_PREFIX.length);
    return market ? { type, kind: 'perp', symbol: market } : null;
  }
  if (symbol.includes(':')) return null; // unbekannter Präfix => ignorieren
  return { type, kind: 'price', symbol };
};

/**
 * Kanal -> Set<Client> plus Rückindex Client -> Kanäle (plan.md §7:
 * Kanal pro Token bzw. pro Perp-Markt, nicht pro Nutzer).
 *
 * Die Rückgabewerte sagen dem Aufrufer, welche IO-Aktion fällig ist:
 * - subscribe true   => erster Subscriber des Kanals (Redis-Sub + ggf. Viewer-Signal)
 * - unsubscribe true => letzter Subscriber weg (Redis-Unsub; viewers-TTL läuft aus)
 * - removeClient     => Kanäle, deren letzter Subscriber dieser Client war
 */
export class Registry<C> {
  private readonly byChannel = new Map<string, Set<C>>();
  private readonly byClient = new Map<C, Set<string>>();

  /** true = erster Subscriber des Kanals. Doppel-Subscribe desselben Clients: no-op. */
  subscribe(client: C, channel: string): boolean {
    let clients = this.byChannel.get(channel);
    const first = clients === undefined;
    if (!clients) {
      clients = new Set();
      this.byChannel.set(channel, clients);
    }
    clients.add(client);
    let channels = this.byClient.get(client);
    if (!channels) {
      channels = new Set();
      this.byClient.set(client, channels);
    }
    channels.add(channel);
    return first;
  }

  /** true = letzter Subscriber weg. Nicht abonniert: no-op, false. */
  unsubscribe(client: C, channel: string): boolean {
    const clients = this.byChannel.get(channel);
    if (!clients?.delete(client)) return false;
    const channels = this.byClient.get(client);
    channels?.delete(channel);
    if (channels?.size === 0) this.byClient.delete(client);
    if (clients.size > 0) return false;
    this.byChannel.delete(channel);
    return true;
  }

  /** Alle Subscriptions des Clients lösen (Disconnect). */
  removeClient(client: C): string[] {
    const channels = this.byClient.get(client);
    if (!channels) return [];
    const emptied = [...channels].filter((channel) => this.unsubscribe(client, channel));
    this.byClient.delete(client);
    return emptied;
  }

  /** Subscriber eines Kanals (fürs Fan-out). */
  clients(channel: string): ReadonlySet<C> | undefined {
    return this.byChannel.get(channel);
  }

  /** Kanäle mit mindestens einem Subscriber (für den TTL-Refresh). */
  channels(): string[] {
    return [...this.byChannel.keys()];
  }
}
