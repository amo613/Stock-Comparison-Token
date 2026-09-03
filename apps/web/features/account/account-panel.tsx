'use client';
// /account: Identität, Wallets, Private-Key-Export, Abmelden — minimal, nur
// DESIGN.md-Bausteine. Der Private Key läuft ausschließlich über Privys
// Export-Modal (fremde Origin): er erreicht weder DOM noch Netz dieser App.
// Session-Gate: Nach einem echten Login lädt die Seite hart neu, damit der
// Server das Session-Cookie sieht und Privy im Root-Layout mountet.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useIdentityToken, useLogin, usePrivy } from '@privy-io/react-auth';
import { useExportWallet } from '@privy-io/react-auth/solana';
import { isDevnet } from '../../lib/cluster.ts';
import { fmtDate, fmtNum, fmtSol } from '../../lib/fmt.ts';
import { DevnetTools } from './devnet-tools.tsx';
import {
  embeddedSolanaWallet,
  loginIdentity,
  shortAddress,
  solanaWallets,
  walletClientLabel,
} from './wallets.ts';

interface Balances {
  wallets: { address: string; sol: number; usdc: number | null }[];
  usdcMint: string | null;
}

const small = { padding: '4px 10px', fontSize: 12 } as const;
const note = { fontSize: 11.5, lineHeight: 1.45, marginTop: 6 } as const;

const solscan = (address: string) => `https://solscan.io/account/${address}?cluster=devnet`;

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div
    className="hairline-b"
    style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 24px', padding: '14px 20px' }}
  >
    <div className="label" style={{ flex: '0 0 150px', paddingTop: 4 }}>
      {label}
    </div>
    <div style={{ flex: '1 1 320px', minWidth: 0 }}>{children}</div>
  </div>
);

const Stat = ({ label, value, hint }: { label: string; value: string; hint?: string }) => (
  <div>
    <div className="label">{label}</div>
    <div className="value">{value}</div>
    {hint && (
      <div className="faint" style={{ fontSize: 10.5 }}>
        {hint}
      </div>
    )}
  </div>
);

const errorText = (err: unknown, fallback: string) =>
  err instanceof Error && err.message ? err.message : fallback;

export function AccountPanel({
  session,
  autoLogin,
  next,
}: {
  /** Server hat ein Privy-Session-Cookie gesehen (Privy ist im Root-Layout gemountet). */
  session: boolean;
  /** ?login=1 — Modal sofort öffnen. */
  autoLogin: boolean;
  /** Rücksprung nach dem Login (nur relative Pfade, geprüft in redirect.ts). */
  next: string | null;
}) {
  const { ready, authenticated, user, logout, linkWallet, unlinkWallet } = usePrivy();
  const [redirecting, setRedirecting] = useState(false);
  const { login } = useLogin({
    onComplete: ({ wasAlreadyAuthenticated }) => {
      if (wasAlreadyAuthenticated) return;
      // Harter Reload: erst der nächste Request trägt das Session-Cookie.
      setRedirecting(true);
      window.location.assign(next ?? '/account');
    },
  });
  const { exportWallet } = useExportWallet();
  const { identityToken } = useIdentityToken();

  const [balances, setBalances] = useState<Balances | null>(null);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const wallets = solanaWallets(user);
  const embedded = embeddedSolanaWallet(wallets);
  const external = wallets.filter((w) => !w.embedded);
  const walletKey = wallets.map((w) => w.address).join(',');

  const opened = useRef(false);
  useEffect(() => {
    if (autoLogin && ready && !authenticated && !opened.current) {
      opened.current = true;
      login();
    }
  }, [autoLogin, ready, authenticated, login]);

  const loadBalances = useCallback(async () => {
    if (!identityToken || walletKey === '') return;
    try {
      const res = await fetch('/api/account/balances', { headers: { 'privy-id-token': identityToken } });
      const json = (await res.json()) as Balances & { error?: string };
      if (!res.ok) throw new Error(json.error ?? `Balances unavailable (${res.status})`);
      setBalances(json);
      setBalanceError(null);
    } catch (err) {
      setBalances(null);
      setBalanceError(errorText(err, 'Balances unreachable'));
    }
  }, [identityToken, walletKey]);

  useEffect(() => {
    void loadBalances();
  }, [loadBalances]);

  useEffect(() => {
    if (copied == null) return;
    const t = setTimeout(() => setCopied(null), 1500);
    return () => clearTimeout(t);
  }, [copied]);

  if (!ready || redirecting) {
    return (
      <p className="faint" style={{ marginTop: 24 }}>
        {redirecting ? 'Signed in — loading your account …' : 'Loading account …'}
      </p>
    );
  }

  if (!authenticated || !user) {
    return (
      <div className="panel" style={{ marginTop: 24, padding: '18px 20px' }}>
        <p className="muted" style={{ margin: '0 0 12px' }}>
          Not signed in. Email, Google or a Solana wallet — if you have no wallet, one is created
          for you.
        </p>
        <button type="button" className="btn" onClick={() => login()}>
          Sign in
        </button>
      </div>
    );
  }

  const identity = loginIdentity(user);
  const primary = embedded ?? wallets[0] ?? null;
  const primaryBalance = primary ? (balances?.wallets.find((b) => b.address === primary.address) ?? null) : null;
  const primarySol = primaryBalance?.sol ?? null;
  // null, solange kein Test-USDC-Mint konfiguriert ist — ehrlich „—" statt 0.
  const usdc = primaryBalance?.usdc ?? null;

  const copy = async (address: string) => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(address);
    } catch {
      setError('Clipboard unavailable — select the address and copy it manually.');
    }
  };

  const run = async (fn: () => Promise<unknown>, fallback: string) => {
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(errorText(err, fallback));
    }
  };

  const signOut = async () => {
    await logout();
    // Reader-Modus: ohne Session-Cookie liefert der Server kein Privy-JS mehr.
    window.location.assign('/');
  };

  return (
    <>
      {!session && (
        <p className="faint" style={{ marginTop: 16, fontSize: 12 }}>
          No session cookie reached the server — the header will reflect your sign-in only once
          cookies are enabled for the Privy client (Privy dashboard → Clients).
        </p>
      )}

      <div className="statstrip" style={{ marginTop: 24 }}>
        <Stat
          label="SOL · Devnet"
          value={balanceError ? '—' : fmtSol(primarySol)}
          hint={balanceError ?? (primary ? shortAddress(primary.address) : undefined)}
        />
        <Stat
          label="USDC · Devnet"
          value={balanceError || usdc == null ? '—' : `${fmtNum(usdc)} USDC`}
          hint={balanceError ? undefined : usdc == null ? 'Test USDC mint not configured yet' : undefined}
        />
        <Stat label="Wallets" value={String(wallets.length)} />
      </div>

      {isDevnet && primary && (
        <DevnetTools address={primary.address} identityToken={identityToken} onChanged={() => void loadBalances()} />
      )}

      <div className="panel" style={{ marginTop: 16, overflow: 'hidden' }}>
        <Row label="Signed in as">
          {identity ? (
            <>
              <span>{identity.who}</span>
              <span className="faint"> · {identity.via}</span>
            </>
          ) : (
            <span className="faint">—</span>
          )}
        </Row>

        <Row label="Wallet">
          {embedded ? (
            <>
              <div className="mono" style={{ fontSize: 13, wordBreak: 'break-all' }}>
                {embedded.address}
                <span className="faint" style={{ fontFamily: 'var(--font-sans)' }}>
                  {' '}
                  · embedded
                </span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={small}
                  onClick={() => copy(embedded.address)}
                >
                  {copied === embedded.address ? 'copied' : 'Copy address'}
                </button>
                <a
                  className="btn btn-ghost"
                  style={small}
                  href={solscan(embedded.address)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Solscan ↗
                </a>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={small}
                  onClick={() =>
                    run(() => exportWallet({ address: embedded.address }), 'Export not possible')
                  }
                >
                  Show private key
                </button>
              </div>
              <div className="faint" style={note}>
                Opens a Privy window on a separate origin. fairwert never sees the key — it appears
                neither on this page nor in any request. Whoever holds it owns the wallet: import it
                only into Phantom, Backpack or Solflare, never share it.
              </div>
            </>
          ) : (
            <span className="muted">No embedded wallet — you signed in with your own wallet.</span>
          )}
        </Row>

        <Row label="External wallets">
          {external.length === 0 ? (
            <span className="faint">None linked.</span>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {external.map((w) => (
                <div key={w.address} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="badge">{walletClientLabel(w.client)}</span>
                  <span className="mono" style={{ fontSize: 13 }} title={w.address}>
                    {shortAddress(w.address)}
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={small}
                    onClick={() => run(() => unlinkWallet(w.address), 'Unlink not possible')}
                  >
                    unlink
                  </button>
                </div>
              ))}
            </div>
          )}
          <button
            type="button"
            className="btn btn-ghost"
            style={{ ...small, marginTop: 8 }}
            onClick={() => linkWallet()}
          >
            Link a wallet
          </button>
        </Row>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '14px 20px',
          }}
        >
          <span className="faint" style={{ fontSize: 12 }}>
            Account since {fmtDate(user.createdAt)}
          </span>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => run(signOut, 'Sign-out failed')}
          >
            Sign out
          </button>
        </div>
      </div>

      {error && (
        <p className="neg" style={{ marginTop: 12, fontSize: 13 }}>
          {error}
        </p>
      )}
    </>
  );
}
