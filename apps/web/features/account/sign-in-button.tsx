'use client';
// Header „Sign in“ ohne Privy im Bundle: der Klick lädt den Privy-Root nach
// (lib/privy-service.ts), das Modal öffnet über der aktuellen Seite. Nach dem
// Login harter Reload — ab dann rendert der Server den Konto-Link aus dem
// Session-Cookie. Fällt das Nachladen aus, bleibt der Weg über /account.
import Link from 'next/link';
import { useState } from 'react';
import { privyService } from '../../lib/privy-service.ts';
import { signInHref } from './redirect.ts';

type State = 'idle' | 'opening' | 'done' | 'failed';

export function SignInButton() {
  const [state, setState] = useState<State>('idle');

  const onClick = async () => {
    // /account bringt seinen eigenen Provider mit — dort das Seiten-Modal, kein zweiter Root.
    if (window.location.pathname === '/account') {
      window.location.assign(signInHref());
      return;
    }
    setState('opening');
    try {
      const result = await privyService.signIn();
      if (result === 'signed-in') {
        setState('done');
        window.location.reload();
        return;
      }
      setState('idle');
    } catch (err) {
      console.error('[privy] Root konnte nicht geladen werden:', err);
      setState('failed');
    }
  };

  if (state === 'failed') {
    return (
      <Link href={signInHref()} className="btn btn-ghost" title="Sign-in widget unavailable — opens the account page">
        Sign in
      </Link>
    );
  }

  return (
    <button
      type="button"
      className="btn btn-ghost"
      onClick={onClick}
      disabled={state !== 'idle'}
      aria-busy={state === 'opening'}
    >
      {state === 'opening' ? 'Opening …' : state === 'done' ? 'Signed in …' : 'Sign in'}
    </button>
  );
}
