'use client';
// Devnet-Werkzeuge auf /account (Durchgang 1): Faucet (10.000 Test-USDC je
// Klick, einmalig 0,25 SOL) und der Signier-Beweis (Memo-Transaktion: Server
// baut, Privy signiert, Server sendet — exakt der spätere Trade-Flow).
// Nutzt die Privy-Hooks des Seiten-Providers (nur /account hat einen).
import { useEffect, useRef, useState } from 'react';
import { useConnectWallet } from '@privy-io/react-auth';
import { useSignTransaction, useWallets } from '@privy-io/react-auth/solana';
import { solscanTx } from '../../lib/cluster.ts';
import { fmtNum } from '../../lib/fmt.ts';

interface FaucetRow {
  id: number;
  kind: string;
  amount: number;
  status: string;
  signature: string | null;
  error: string | null;
}

type FaucetState =
  | { step: 'idle' }
  | { step: 'requesting' }
  | { step: 'waiting'; rows: FaucetRow[] }
  | { step: 'done'; rows: FaucetRow[] }
  | { step: 'error'; message: string; rows: FaucetRow[] };

type SignState =
  | { step: 'idle' }
  | { step: 'building' }
  | { step: 'signing' }
  | { step: 'sending' }
  | { step: 'done'; signature: string }
  | { step: 'error'; message: string };

const small = { padding: '4px 10px', fontSize: 12 } as const;
const POLL_MS = 2_000;
const POLL_MAX = 25;

const toBytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const toBase64 = (bytes: Uint8Array) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};

const errorText = (err: unknown, fallback: string) =>
  err instanceof Error && err.message ? err.message : fallback;

const KIND_LABEL: Record<string, string> = { usdc: 'USDC', sol: 'SOL' };

export function DevnetTools({
  address,
  identityToken,
  onChanged,
}: {
  address: string;
  identityToken: string | null;
  /** Salden neu laden, sobald das Faucet oder eine Transaktion durch ist. */
  onChanged: () => void;
}) {
  const { wallets } = useWallets();
  const { signTransaction } = useSignTransaction();
  // Externe Wallets werden nicht still auto-verbunden (privy-providers.tsx):
  // fehlt das Wallet in dieser Sitzung, öffnet Privy den Verbinden-Dialog.
  const { connectWallet } = useConnectWallet();
  const [faucet, setFaucet] = useState<FaucetState>({ step: 'idle' });
  const [sign, setSign] = useState<SignState>({ step: 'idle' });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const headers = (): Record<string, string> => ({
    'content-type': 'application/json',
    ...(identityToken ? { 'privy-id-token': identityToken } : {}),
  });

  const readJson = async <T,>(res: Response): Promise<T> => {
    const json = (await res.json()) as T & { error?: string };
    if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
    return json;
  };

  const pollFaucet = async (ids: number[], attempt: number) => {
    try {
      const { requests } = await readJson<{ requests: FaucetRow[] }>(
        await fetch(`/api/faucet?ids=${ids.join(',')}`, { headers: headers() }),
      );
      const pending = requests.some((r) => r.status === 'queued');
      if (!pending) {
        setFaucet({ step: 'done', rows: requests });
        onChanged();
        return;
      }
      if (attempt >= POLL_MAX) {
        setFaucet({
          step: 'error',
          message: 'Still pending — the faucet worker may be offline. Unfinished requests expire after 10 minutes, then you can try again.',
          rows: requests,
        });
        return;
      }
      setFaucet({ step: 'waiting', rows: requests });
      timer.current = setTimeout(() => void pollFaucet(ids, attempt + 1), POLL_MS);
    } catch (err) {
      setFaucet({ step: 'error', message: errorText(err, 'Faucet status unavailable'), rows: [] });
    }
  };

  const requestFaucet = async () => {
    setFaucet({ step: 'requesting' });
    try {
      const { ids } = await readJson<{ ids: number[] }>(
        await fetch('/api/faucet', { method: 'POST', headers: headers(), body: JSON.stringify({ address }) }),
      );
      await pollFaucet(ids, 0);
    } catch (err) {
      setFaucet({ step: 'error', message: errorText(err, 'Faucet request failed'), rows: [] });
    }
  };

  const signTest = async () => {
    setSign({ step: 'building' });
    try {
      const built = await readJson<{ transaction: string; lastValidBlockHeight: number }>(
        await fetch('/api/tx/memo', { method: 'POST', headers: headers(), body: JSON.stringify({ address }) }),
      );
      const wallet = wallets.find((w) => w.address === address);
      if (!wallet) {
        connectWallet({ suggestedAddress: address });
        throw new Error('Connect this wallet in the dialog, then try again');
      }
      setSign({ step: 'signing' });
      const { signedTransaction } = await signTransaction({
        transaction: toBytes(built.transaction),
        wallet,
        chain: 'solana:devnet',
      });
      setSign({ step: 'sending' });
      const { signature } = await readJson<{ signature: string }>(
        await fetch('/api/tx/execute', {
          method: 'POST',
          headers: headers(),
          body: JSON.stringify({
            signedTransaction: toBase64(signedTransaction),
            lastValidBlockHeight: built.lastValidBlockHeight,
          }),
        }),
      );
      setSign({ step: 'done', signature });
      onChanged();
    } catch (err) {
      setSign({ step: 'error', message: errorText(err, 'Signing failed') });
    }
  };

  const faucetBusy = faucet.step === 'requesting' || faucet.step === 'waiting';
  const signBusy = sign.step === 'building' || sign.step === 'signing' || sign.step === 'sending';
  const faucetRows = 'rows' in faucet ? faucet.rows : [];

  return (
    <div className="panel" style={{ marginTop: 16 }}>
      <div className="hairline-b" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 24px', padding: '14px 20px' }}>
        <div className="label" style={{ flex: '0 0 150px', paddingTop: 4 }}>
          Test USDC
        </div>
        <div style={{ flex: '1 1 320px', minWidth: 0 }}>
          <button type="button" className="btn" style={small} disabled={faucetBusy} onClick={() => void requestFaucet()}>
            {faucet.step === 'requesting' ? 'Requesting …' : faucet.step === 'waiting' ? 'Minting …' : 'Get 10,000 test USDC'}
          </button>
          <span className="faint" style={{ marginLeft: 10, fontSize: 12 }}>
            Up to 3 per day · first request also sends 0.25 SOL for fees
          </span>
          {faucetRows.length > 0 && (
            <ul style={{ margin: '8px 0 0', padding: 0, listStyle: 'none', fontSize: 12 }}>
              {faucetRows.map((r) => (
                <li key={r.id} className="mono" style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}>
                  <span>
                    {fmtNum(r.amount)} {KIND_LABEL[r.kind] ?? r.kind}
                  </span>
                  {r.status === 'queued' && <span className="faint">pending …</span>}
                  {r.status === 'confirmed' && r.signature && (
                    <a href={solscanTx(r.signature)} target="_blank" rel="noreferrer" style={{ color: 'var(--violet)' }}>
                      confirmed ↗
                    </a>
                  )}
                  {r.status === 'failed' && <span className="neg">failed{r.error ? ` — ${r.error}` : ''}</span>}
                </li>
              ))}
            </ul>
          )}
          {faucet.step === 'error' && (
            <p className="neg" style={{ margin: '8px 0 0', fontSize: 12 }}>
              {faucet.message}
            </p>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 24px', padding: '14px 20px' }}>
        <div className="label" style={{ flex: '0 0 150px', paddingTop: 4 }}>
          Signing test
        </div>
        <div style={{ flex: '1 1 320px', minWidth: 0 }}>
          <button type="button" className="btn btn-ghost" style={small} disabled={signBusy} onClick={() => void signTest()}>
            {sign.step === 'building'
              ? 'Building …'
              : sign.step === 'signing'
                ? 'Waiting for signature …'
                : sign.step === 'sending'
                  ? 'Sending …'
                  : 'Sign a test transaction'}
          </button>
          <span className="faint" style={{ marginLeft: 10, fontSize: 12 }}>
            Memo on Devnet — the server builds, you sign, the server sends. Costs a few lamports.
          </span>
          {sign.step === 'done' && (
            <p className="mono" style={{ margin: '8px 0 0', fontSize: 12 }}>
              <a href={solscanTx(sign.signature)} target="_blank" rel="noreferrer" style={{ color: 'var(--violet)' }}>
                confirmed · {sign.signature.slice(0, 8)}… ↗
              </a>
            </p>
          )}
          {sign.step === 'error' && (
            <p className="neg" style={{ margin: '8px 0 0', fontSize: 12 }}>
              {sign.message}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
