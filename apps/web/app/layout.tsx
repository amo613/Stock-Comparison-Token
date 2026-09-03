import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { Instrument_Sans, JetBrains_Mono } from 'next/font/google';
import { SessionRefresher } from '../features/account/session-refresher.tsx';
import { SignInButton } from '../features/account/sign-in-button.tsx';
import { primaryViewerWallet, shortAddress } from '../features/account/wallets.ts';
import { isDevnet } from '../lib/cluster.ts';
import { hasPrivySession, sessionViewer } from '../lib/session.ts';
import './globals.css';

const instrument = Instrument_Sans({
  variable: '--font-instrument',
  subsets: ['latin'],
});

const jetbrains = JetBrains_Mono({
  variable: '--font-jetbrains',
  subsets: ['latin'],
  weight: ['400', '500', '600'],
});

export const metadata: Metadata = {
  title: { default: 'fairwert — tokenized stocks, compared', template: '%s · fairwert' },
  description:
    'Every wrapper of an underlying side by side: scaled price, deviation from fair value, ' +
    'liquidity and tradability — for tokenized stocks on Solana.',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Privy lebt in einem eigenen React-Root (lib/privy-service.ts) und wird nur
  // bei Aktionen geladen. Der Header kommt deshalb vom Server: verifiziertes
  // Identity-Token ⇒ Konto-Link; sonst „Sign in“, das den Root nachlädt.
  const [session, viewer] = await Promise.all([hasPrivySession(), sessionViewer()]);
  const wallet = viewer ? primaryViewerWallet(viewer.wallets) : null;

  return (
    <html lang="en" className={`${instrument.variable} ${jetbrains.variable}`}>
      <body>
        {isDevnet && (
          // PERP-CONCEPT A.6: eine ruhige Zeile, kein Gelb-Alarm — alle Beträge sind Spielgeld.
          <div
            className="hairline-b"
            style={{ background: 'var(--bg2)', fontSize: 12, textAlign: 'center', padding: '6px 24px' }}
          >
            <span style={{ fontWeight: 600 }}>Devnet</span>
            <span className="muted"> — all balances are play money. </span>
            <Link href="/account" style={{ color: 'var(--violet-bright)' }}>
              Get test USDC →
            </Link>
          </div>
        )}
        <header
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 20,
            background: 'rgba(10, 9, 17, 0.82)',
            backdropFilter: 'blur(12px)',
            borderBottom: '1px solid var(--line)',
          }}
        >
          <div
            style={{
              maxWidth: 1280,
              margin: '0 auto',
              padding: '0 24px',
              height: 56,
              display: 'flex',
              alignItems: 'center',
              gap: 28,
            }}
          >
            <Link
              href="/"
              className="mono"
              style={{ fontSize: 15, fontWeight: 600, letterSpacing: '-0.02em' }}
            >
              fairwert<span style={{ color: 'var(--violet)' }}>_</span>
            </Link>
            <nav style={{ display: 'flex', gap: 18, fontSize: 13 }} className="muted">
              <Link href="/">Overview</Link>
              <Link href="/?category=pre_ipo">Pre-IPO</Link>
              <Link href="/?category=leveraged">Leveraged</Link>
              {viewer && <Link href="/positions">Positions</Link>}
              <Link href="/vault">Vault</Link>
              <Link href="/methodology">Methodology</Link>
            </nav>
            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 12 }}>
              {viewer ? (
                <Link href="/account" className="btn btn-ghost mono" title="Account" style={{ fontSize: 12 }}>
                  <span
                    aria-hidden
                    style={{ width: 6, height: 6, borderRadius: 99, background: 'var(--violet)', flex: 'none' }}
                  />
                  {wallet ? shortAddress(wallet.address) : 'Account'}
                </Link>
              ) : (
                <SignInButton />
              )}
            </div>
          </div>
        </header>
        {session && !viewer && <SessionRefresher />}
        {children}
        <footer className="hairline-t" style={{ marginTop: 48 }}>
          <div
            style={{
              maxWidth: 1280,
              margin: '0 auto',
              padding: '18px 24px',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 16,
              justifyContent: 'space-between',
              fontSize: 12,
            }}
            className="faint"
          >
            <span>
              Prices: Jupiter · Reference prices: Pyth (on-chain, live) &amp; Finnhub (delayed) ·
              Non-custodial trading via Jupiter Ultra
            </span>
            <span>Not investment advice. Prices can be stale — every age is shown.</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
