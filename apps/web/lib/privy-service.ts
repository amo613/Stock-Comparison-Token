// Privy als Dienst in einem eigenen React-Root (PERP-CONCEPT Kap. 4 B.1/B.3,
// 02.09.2026): Die Hauptseite importiert Privy nirgends. Erst ein Klick auf
// „Sign in“ (oder eine Session-Auffrischung) lädt den Root nach — ~660 kB gzip,
// einmal gecacht. Weil der Root kein Vorfahre der Seite ist, remountet nichts;
// das Modal öffnet über der aktuellen Seite. Ein erfolgreicher Login endet mit
// hartem Reload, damit der Server das Session-Cookie sieht.
export type SignInResult = 'signed-in' | 'cancelled';

export interface PrivyRootApi {
  /** Öffnet das Login-Modal; löst auf, wenn der Nutzer angemeldet ist oder abbricht. */
  signIn(): Promise<SignInResult>;
  /** Lässt Privy eine bestehende Session still wiederherstellen (Tokens/Cookies). */
  refreshSession(): Promise<boolean>;
}

export type RootLoader = () => Promise<PrivyRootApi>;

/** Ein Root pro Seite: parallele Aufrufe teilen sich den Ladevorgang; ein Fehlschlag darf erneut versucht werden. */
export const createPrivyService = (load: RootLoader) => {
  let root: Promise<PrivyRootApi> | null = null;
  const api = (): Promise<PrivyRootApi> =>
    (root ??= load().catch((err: unknown) => {
      root = null;
      throw err;
    }));
  return {
    signIn: async (): Promise<SignInResult> => (await api()).signIn(),
    refreshSession: async (): Promise<boolean> => (await api()).refreshSession(),
  };
};

export const privyService = createPrivyService(() =>
  import('./privy-root.tsx').then((m) => m.mountPrivyRoot()),
);
