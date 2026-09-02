import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { ClerkProvider, Show, SignInButton, UserButton } from '@clerk/nextjs';
import { Instrument_Sans, JetBrains_Mono } from 'next/font/google';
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
  title: { default: 'fairwert — tokenisierte Aktien im Vergleich', template: '%s · fairwert' },
  description:
    'Alle Wrapper eines Underlyings nebeneinander: skalierter Preis, Abweichung vom fairen Wert, ' +
    'Liquidität und Handelbarkeit — für tokenisierte Aktien auf Solana.',
};

const clerkAppearance = {
  variables: {
    colorPrimary: '#8b7bff',
    colorBackground: '#110f1c',
    colorText: '#ecebf5',
    colorTextSecondary: '#a9a5c9',
    colorInputBackground: '#0a0911',
    colorInputText: '#ecebf5',
    borderRadius: '6px',
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <ClerkProvider appearance={clerkAppearance}>
      <html lang="de" className={`${instrument.variable} ${jetbrains.variable}`}>
        <body>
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
                <Link href="/">Übersicht</Link>
                <Link href="/?category=pre_ipo">Pre-IPO</Link>
                <Link href="/?category=leveraged">Gehebelt</Link>
                <Link href="/methodik">Methodik</Link>
              </nav>
              <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 12 }}>
                <Show when="signed-out">
                  <SignInButton mode="modal">
                    <button className="btn-ghost btn">Anmelden</button>
                  </SignInButton>
                </Show>
                <Show when="signed-in">
                  <UserButton />
                </Show>
              </div>
            </div>
          </header>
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
                Preise: Jupiter · Referenzkurse: Pyth (on-chain, live) &amp; Finnhub (verzögert) ·
                Handel nicht-verwahrend über Jupiter Ultra
              </span>
              <span>Kein Anlagerat. Preise können veraltet sein — jedes Alter wird angezeigt.</span>
            </div>
          </footer>
        </body>
      </html>
    </ClerkProvider>
  );
}
