// Account (PERP-CONCEPT Kap. 4 B.3): Identität, Wallets, Private-Key-Export,
// Abmelden. Die einzige Seite, die Privy im eigenen Baum mountet — hier ist
// ein Provider als Vorfahre unproblematisch. Alle anderen Seiten sprechen
// Privy nur über den Dienst-Root an (lib/privy-service.ts).
import type { Metadata } from 'next';
import { AccountPanel } from '../../features/account/account-panel.tsx';
import { safeNextPath } from '../../features/account/redirect.ts';
import { hasPrivySession } from '../../lib/session.ts';
import { PrivyProviders } from '../privy-providers.tsx';

export const metadata: Metadata = {
  title: 'Account',
  description: 'Sign-in, wallets and private-key export — Devnet.',
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [session, sp] = await Promise.all([hasPrivySession(), searchParams]);

  return (
    <main style={{ maxWidth: 820 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <h1>Account</h1>
        <span className="badge">Devnet · all balances are play money</span>
      </div>
      <PrivyProviders>
        <AccountPanel
          session={session}
          autoLogin={first(sp.login) === '1'}
          next={safeNextPath(sp.next)}
        />
      </PrivyProviders>
    </main>
  );
}
