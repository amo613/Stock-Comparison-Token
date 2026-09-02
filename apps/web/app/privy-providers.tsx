'use client';
// Privy = Login + Wallet (PERP-CONCEPT E3 / Kap. 4 B.1): E-Mail, Google oder
// externes Solana-Wallet über das gebrandete Privy-Modal; wer kein Wallet hat,
// bekommt ein embedded Solana-Wallet. Wird über das Session-Gate
// (app/providers.tsx) nur mit Session-Cookie geladen bzw. auf /account.
import type { ReactNode } from 'react';
import { PrivyProvider } from '@privy-io/react-auth';
import { toSolanaWalletConnectors } from '@privy-io/react-auth/solana';
import { createSolanaRpc, createSolanaRpcSubscriptions } from '@solana/kit';
import { privyConfig } from '../lib/privy.ts';

const solanaConnectors = toSolanaWalletConnectors();
// Nur für Privys Wallet-UIs (Saldo, Signier-Fenster); Verbindung entsteht lazy.
const devnetRpc = createSolanaRpc(privyConfig.devnetRpcUrl);
const devnetRpcSubscriptions = createSolanaRpcSubscriptions(
  privyConfig.devnetRpcUrl.replace(/^http/, 'ws'),
);

export function PrivyProviders({ children }: { children: ReactNode }) {
  return (
    <PrivyProvider
      appId={privyConfig.appId}
      clientId={privyConfig.clientId}
      config={{
        loginMethods: ['email', 'google', 'wallet'],
        appearance: {
          theme: '#110f1c', // --bg1
          accentColor: '#8b7bff', // --violet
          walletChainType: 'solana-only',
          walletList: ['phantom', 'backpack', 'solflare', 'detected_solana_wallets'],
          showWalletLoginFirst: false,
          landingHeader: 'Sign in',
          loginMessage: 'Email, Google or a Solana wallet. If you have no wallet, one is created for you.',
        },
        embeddedWallets: {
          solana: { createOnLogin: 'users-without-wallets' },
          ethereum: { createOnLogin: 'off' },
        },
        externalWallets: { solana: { connectors: solanaConnectors } },
        solana: {
          rpcs: {
            'solana:devnet': {
              rpc: devnetRpc,
              rpcSubscriptions: devnetRpcSubscriptions,
              blockExplorerUrl: 'https://solscan.io/?cluster=devnet',
            },
          },
        },
      }}
    >
      {children}
    </PrivyProvider>
  );
}
