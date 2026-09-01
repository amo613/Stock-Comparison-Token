// Reine Subscription-Verwaltung + defensives Nachrichten-Parsing — kein IO.
// index.ts übersetzt die Rückgabewerte in Redis-/Scheduler-Aktionen.

export interface ClientMessage {
  type: 'subscribe' | 'unsubscribe';
  symbol: string;
}

const MAX_SYMBOL_LEN = 64;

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
  return { type, symbol };
};

/**
 * Symbol -> Set<Client> plus Rückindex Client -> Symbole (plan.md §7:
 * Kanal pro Token, nicht pro Nutzer).
 *
 * Die Rückgabewerte sagen dem Aufrufer, welche IO-Aktion fällig ist:
 * - subscribe true   => erster Subscriber des Symbols (Redis-Sub + Viewer-Signal)
 * - unsubscribe true => letzter Subscriber weg (Redis-Unsub; viewers-TTL läuft aus)
 * - removeClient     => Symbole, deren letzter Subscriber dieser Client war
 */
export class Registry<C> {
  private readonly bySymbol = new Map<string, Set<C>>();
  private readonly byClient = new Map<C, Set<string>>();

  /** true = erster Subscriber des Symbols. Doppel-Subscribe desselben Clients: no-op. */
  subscribe(client: C, symbol: string): boolean {
    let clients = this.bySymbol.get(symbol);
    const first = clients === undefined;
    if (!clients) {
      clients = new Set();
      this.bySymbol.set(symbol, clients);
    }
    clients.add(client);
    let symbols = this.byClient.get(client);
    if (!symbols) {
      symbols = new Set();
      this.byClient.set(client, symbols);
    }
    symbols.add(symbol);
    return first;
  }

  /** true = letzter Subscriber weg. Nicht abonniert: no-op, false. */
  unsubscribe(client: C, symbol: string): boolean {
    const clients = this.bySymbol.get(symbol);
    if (!clients?.delete(client)) return false;
    const symbols = this.byClient.get(client);
    symbols?.delete(symbol);
    if (symbols?.size === 0) this.byClient.delete(client);
    if (clients.size > 0) return false;
    this.bySymbol.delete(symbol);
    return true;
  }

  /** Alle Subscriptions des Clients lösen (Disconnect). */
  removeClient(client: C): string[] {
    const symbols = this.byClient.get(client);
    if (!symbols) return [];
    const emptied = [...symbols].filter((symbol) => this.unsubscribe(client, symbol));
    this.byClient.delete(client);
    return emptied;
  }

  /** Subscriber eines Symbols (fürs Fan-out). */
  clients(symbol: string): ReadonlySet<C> | undefined {
    return this.bySymbol.get(symbol);
  }

  /** Symbole mit mindestens einem Subscriber (für den TTL-Refresh). */
  symbols(): string[] {
    return [...this.bySymbol.keys()];
  }
}
