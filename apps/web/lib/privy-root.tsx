'use client';
// Der schwere Teil des Privy-Dienstes (lib/privy-service.ts): ein zweiter,
// winziger React-Root mit PrivyProvider + Brücke. Wird nur per dynamischem
// Import geladen. Privys Modal rendert selbst per Portal in <body>; die
// Hauptseite bleibt unberührt (kein Remount, kein Flackern).
import { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { useLogin, useModalStatus, usePrivy } from '@privy-io/react-auth';
import { PrivyProviders } from '../app/privy-providers.tsx';
import type { PrivyRootApi, SignInResult } from './privy-service.ts';

interface Bridge {
  login(): void;
  authenticated: boolean;
}

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
};

let mounted = false;
let bridge: Bridge | null = null;
const readyGate = deferred<void>();
let pendingSignIn: { resolve: (r: SignInResult) => void } | null = null;

// Wird Privy nie „ready“ (Netz blockiert, App-ID falsch), darf kein Aufrufer
// ewig hängen — der Button fällt dann auf den Weg über /account zurück.
const READY_TIMEOUT_MS = 15_000;
const whenReady = (): Promise<void> =>
  Promise.race([
    readyGate.promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Privy did not become ready within 15 s')), READY_TIMEOUT_MS),
    ),
  ]);

const settle = (result: SignInResult) => {
  pendingSignIn?.resolve(result);
  pendingSignIn = null;
};

function BridgeComponent() {
  const { ready, authenticated } = usePrivy();
  const { isOpen } = useModalStatus();
  const { login } = useLogin({
    onComplete: () => settle('signed-in'),
    onError: () => settle('cancelled'),
  });

  useEffect(() => {
    bridge = { login: () => login(), authenticated };
    if (ready) readyGate.resolve();
  }, [login, ready, authenticated]);

  // Modal ohne Login geschlossen (onError feuert nicht bei jedem Schließen).
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !isOpen) settle('cancelled');
    wasOpen.current = isOpen;
  }, [isOpen]);

  return null;
}

/** Root einmal mounten (idempotent) und die Dienst-API darauf zurückgeben. */
export const mountPrivyRoot = (): PrivyRootApi => {
  if (!mounted) {
    mounted = true;
    const container = document.createElement('div');
    container.id = 'privy-root';
    document.body.appendChild(container);
    createRoot(container).render(
      <PrivyProviders>
        <BridgeComponent />
      </PrivyProviders>,
    );
  }
  return {
    signIn: async () => {
      await whenReady();
      if (!bridge) throw new Error('Privy root not ready');
      const wait = deferred<SignInResult>();
      pendingSignIn = wait;
      bridge.login();
      return wait.promise;
    },
    refreshSession: async () => {
      await whenReady();
      return bridge?.authenticated ?? false;
    },
  };
};
