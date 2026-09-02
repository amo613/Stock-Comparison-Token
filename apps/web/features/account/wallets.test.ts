import { describe, expect, it } from 'vitest';
import type { LinkedAccountWithMetadata, User } from '@privy-io/react-auth';
import {
  embeddedSolanaWallet,
  loginIdentity,
  primaryViewerWallet,
  shortAddress,
  solanaWallets,
  walletClientLabel,
} from './wallets.ts';

// Minimale Nachbildungen der Privy-Account-Objekte — nur die Felder, die die Helfer lesen.
const wallet = (
  address: string,
  chainType: 'solana' | 'ethereum',
  extra: Record<string, unknown> = {},
): LinkedAccountWithMetadata =>
  ({ type: 'wallet', address, chainType, ...extra }) as unknown as LinkedAccountWithMetadata;

const user = (linkedAccounts: LinkedAccountWithMetadata[], extra: Partial<User> = {}) =>
  ({ linkedAccounts, ...extra }) as unknown as User;

const EMBEDDED = 'Emb1111111111111111111111111111111111111111';
const PHANTOM = 'Pha2222222222222222222222222222222222222222';

describe('solanaWallets', () => {
  it('liefert nur Solana-Wallets, embedded zuerst', () => {
    const u = user([
      wallet(PHANTOM, 'solana', { walletClientType: 'phantom', connectorType: 'injected' }),
      wallet('0xabc', 'ethereum', { walletClientType: 'metamask' }),
      wallet(EMBEDDED, 'solana', { walletClientType: 'privy', connectorType: 'embedded' }),
    ]);
    expect(solanaWallets(u)).toEqual([
      { address: EMBEDDED, embedded: true, client: 'privy' },
      { address: PHANTOM, embedded: false, client: 'phantom' },
    ]);
    expect(embeddedSolanaWallet(solanaWallets(u))?.address).toBe(EMBEDDED);
  });

  it('ohne Nutzer oder ohne Solana-Wallet: leer / null', () => {
    expect(solanaWallets(null)).toEqual([]);
    expect(embeddedSolanaWallet(solanaWallets(user([wallet('0xabc', 'ethereum')])))).toBeNull();
  });

  it('Header-Wallet aus dem Identity-Token: embedded vor extern, nie Ethereum', () => {
    const ext = { address: PHANTOM, chainType: 'solana', embedded: false };
    const emb = { address: EMBEDDED, chainType: 'solana', embedded: true };
    const eth = { address: '0xabc', chainType: 'ethereum', embedded: true };
    expect(primaryViewerWallet([ext, emb])).toBe(emb);
    expect(primaryViewerWallet([eth, ext])).toBe(ext);
    expect(primaryViewerWallet([eth])).toBeNull();
  });
});

describe('Anzeige', () => {
  it('kürzt Adressen auf 4…4 und lässt kurze Strings stehen', () => {
    expect(shortAddress(EMBEDDED)).toBe('Emb1…1111');
    expect(shortAddress('kurz')).toBe('kurz');
  });

  it('Client-Label: bekannte Namen, sonst Rohwert, null ⇒ Wallet', () => {
    expect(walletClientLabel('phantom')).toBe('Phantom');
    expect(walletClientLabel('privy')).toBe('embedded');
    expect(walletClientLabel('unbekannt')).toBe('unbekannt');
    expect(walletClientLabel(null)).toBe('Wallet');
  });

  it('Login-Identität: Google vor E-Mail vor Wallet, sonst null', () => {
    expect(
      loginIdentity(
        user([], {
          google: { subject: 's', email: 'a@b.de', name: null },
          email: { address: 'x@y.de' },
        }),
      ),
    ).toEqual({ who: 'a@b.de', via: 'Google' });
    expect(loginIdentity(user([], { email: { address: 'x@y.de' } }))).toEqual({
      who: 'x@y.de',
      via: 'Email',
    });
    expect(
      loginIdentity(user([wallet(PHANTOM, 'solana', { walletClientType: 'phantom' })])),
    ).toEqual({ who: 'Pha2…2222', via: 'Wallet' });
    expect(loginIdentity(user([]))).toBeNull();
  });
});
