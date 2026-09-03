'use client';
// Header „Sign in“ ohne Privy im Bundle: der Klick lädt den Privy-Root nach
// (lib/privy-service.ts), das Modal öffnet über der aktuellen Seite. Nach dem
// Login harter Reload — ab dann rendert der Server den Konto-Link aus dem
// Session-Cookie. Fällt das Nachladen aus, bleibt der Weg über /account.
//
// Google ist ein Voll-Redirect zurück auf diese Seite: trägt die URL Privys
// OAuth-Code, schließt der Button den Login beim Laden selbst ab — sonst läge
// der Code liegen, bis jemand ein zweites Mal klickt (Befund 02.09.2026).
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { privyService } from '../../lib/privy-service.ts';
import { isOAuthReturn, signInHref, withoutOAuthParams } from './redirect.ts';

type State = 'idle' | 'opening' | 'completing' | 'done' | 'failed';

const LABEL: Record<State, string> = {
  idle: 'Sign in',
  opening: 'Opening …',
  completing: 'Signing in …',
  done: 'Signed in …',
  failed: 'Sign in',
};

/** OAuth-Parameter aus der URL nehmen — ein Code gilt nur einmal, ein Reload darf ihn nicht erneut einlösen. */
const stripOAuthParams = () => history.replaceState(null, '', withoutOAuthParams(window.location.href));

export function SignInButton() {
  const [state, setState] = useState<State>('idle');

  const finish = () => {
    stripOAuthParams();
    setState('done');
    window.location.reload();
  };

  useEffect(() => {
    // /account bringt seinen eigenen Provider mit — der löst den Code selbst ein.
    if (window.location.pathname === '/account' || !isOAuthReturn(window.location.search)) return;
    let cancelled = false;
    setState('completing');
    privyService
      .completeSignIn()
      .then((result) => {
        if (cancelled) return;
        if (result === 'signed-in') {
          finish();
          return;
        }
        stripOAuthParams();
        setState('idle');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error('[privy] OAuth sign-in could not be completed:', err);
        stripOAuthParams();
        setState('failed');
      });
    return () => {
      cancelled = true;
    };
  }, []);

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
        finish();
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
      aria-busy={state === 'opening' || state === 'completing'}
    >
      {LABEL[state]}
    </button>
  );
}
