'use client';

// Admin-Sichtung (plan.md §9/§11): pending_review-Kandidaten manuell zuordnen.
// Client-Seite, weil Token-Eingabe + Fetch mit x-admin-token nötig sind.
import { type ChangeEvent, type FormEvent, useEffect, useState } from 'react';
import {
  ADMIN_TOKEN_KEY,
  adminErrorMessage,
  buildMapBody,
  type Candidate,
  shortMint,
} from '../../features/admin/api.ts';
import { fmtAge, fmtNum } from '../../lib/fmt.ts';

const readToken = (): string => {
  try {
    return sessionStorage.getItem(ADMIN_TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
};
const saveToken = (t: string): void => {
  try {
    sessionStorage.setItem(ADMIN_TOKEN_KEY, t);
  } catch {
    /* Storage blockiert — Token lebt dann nur im State. */
  }
};

export default function AdminPage() {
  const [input, setInput] = useState('');
  const [token, setToken] = useState('');
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async (t: string) => {
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/candidates?status=pending_review', {
        headers: { 'x-admin-token': t },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(adminErrorMessage(res.status, body.error));
        setCandidates(null);
        return;
      }
      const body = (await res.json()) as { candidates: Candidate[] };
      setToken(t);
      saveToken(t);
      setCandidates(body.candidates);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Network error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const saved = readToken();
    if (saved) {
      setInput(saved);
      void load(saved);
    }
  }, []); // nur einmal beim Mount

  const onMapped = (mint: string) => {
    setCandidates((cs) => (cs ? cs.filter((c) => c.mint !== mint) : cs));
    setNotice(`${shortMint(mint)} mapped.`);
  };

  return (
    <main>
      <h1>Admin review</h1>
      <p className="muted" style={{ margin: '4px 0 0' }}>
        Unmapped mints from discovery (status pending_review) — never discarded, mapped manually
        here.
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (input.trim()) void load(input.trim());
        }}
        style={{ display: 'flex', gap: 8, maxWidth: 420, marginTop: 18 }}
      >
        <input
          className="input mono"
          type="password"
          placeholder="ADMIN_TOKEN"
          aria-label="Admin token"
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <button className="btn" disabled={loading || input.trim() === ''}>
          {loading ? 'Loading …' : 'Load'}
        </button>
      </form>

      {error && (
        <p className="neg mono" style={{ marginTop: 14, fontSize: 13 }}>
          {error}
        </p>
      )}
      {notice && (
        <p className="muted mono" style={{ marginTop: 14, fontSize: 13 }}>
          {notice}
        </p>
      )}

      {candidates && (
        <>
          <p className="faint" style={{ margin: '18px 0 8px', fontSize: 12 }}>
            {candidates.length === 0
              ? 'No candidates with status pending_review — nothing to review.'
              : `${candidates.length} candidate${candidates.length === 1 ? '' : 's'} waiting for review.`}
          </p>
          {candidates.length > 0 && (
            <table className="data">
              <thead>
                <tr>
                  <th>Mint</th>
                  <th>Ticker (guessed)</th>
                  <th>Issuer (guessed)</th>
                  <th>First seen</th>
                  <th className="num">Checks</th>
                </tr>
              </thead>
              <tbody>
                {candidates.map((c) => (
                  <CandidateRow key={c.mint} c={c} token={token} onMapped={onMapped} />
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </main>
  );
}

const emptyForm = { underlyingId: '', issuerId: '', category: 'spot', symbol: '', name: '', decimals: '' };
const noBorder = { borderBottom: 'none' } as const;

function CandidateRow({
  c,
  token,
  onMapped,
}: {
  c: Candidate;
  token: string;
  onMapped: (mint: string) => void;
}) {
  const [form, setForm] = useState(emptyForm);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set =
    (k: keyof typeof emptyForm) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const built = buildMapBody(form);
    if (!built.ok) {
      setErr(built.error);
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/admin/candidates/${c.mint}/map`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-admin-token': token },
        body: JSON.stringify(built.body),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setErr(adminErrorMessage(res.status, body.error));
        return;
      }
      onMapped(c.mint);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Network error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <tr>
        <td className="mono" style={noBorder} title={c.mint}>
          {shortMint(c.mint)}
        </td>
        <td className="mono" style={noBorder}>
          {c.guessedTicker ?? '—'}
        </td>
        <td style={noBorder}>{c.guessedIssuer ?? '—'}</td>
        <td className="muted" style={noBorder}>
          {fmtAge(c.firstSeenAt)}
        </td>
        <td className="num" style={noBorder}>
          {fmtNum(c.checkCount)}
        </td>
      </tr>
      <tr>
        <td colSpan={5} style={{ paddingTop: 0 }}>
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <details>
              <summary className="faint" style={{ cursor: 'pointer', fontSize: 12 }}>
                Raw JSON
              </summary>
              <pre
                className="mono panel"
                style={{
                  maxHeight: 240,
                  maxWidth: 640,
                  overflow: 'auto',
                  padding: 12,
                  margin: '8px 0 0',
                  fontSize: 11,
                }}
              >
                {JSON.stringify(c.raw, null, 2)}
              </pre>
            </details>
            <details>
              <summary className="faint" style={{ cursor: 'pointer', fontSize: 12 }}>
                Map
              </summary>
              {/* ponytail: Freitext-IDs statt Underlying-/Issuer-Select — es gibt
                  keine Listen-API dafür; Komfort (Autocomplete) nachrüsten, wenn
                  die Sichtung regelmäßig genutzt wird. */}
              <form
                onSubmit={submit}
                style={{
                  display: 'flex',
                  gap: 10,
                  flexWrap: 'wrap',
                  alignItems: 'flex-end',
                  margin: '10px 0 0',
                }}
              >
                <label style={{ display: 'grid', gap: 4 }}>
                  <span className="label">underlyingId</span>
                  <input
                    className="input mono"
                    style={{ width: 110 }}
                    inputMode="numeric"
                    value={form.underlyingId}
                    onChange={set('underlyingId')}
                  />
                </label>
                <label style={{ display: 'grid', gap: 4 }}>
                  <span className="label">issuerId</span>
                  <input
                    className="input mono"
                    style={{ width: 90 }}
                    inputMode="numeric"
                    value={form.issuerId}
                    onChange={set('issuerId')}
                  />
                </label>
                <label style={{ display: 'grid', gap: 4 }}>
                  <span className="label">Category</span>
                  <select
                    className="input"
                    style={{ width: 130 }}
                    value={form.category}
                    onChange={set('category')}
                  >
                    <option value="spot">spot</option>
                    <option value="leveraged">leveraged</option>
                    <option value="pre_ipo">pre_ipo</option>
                  </select>
                </label>
                <label style={{ display: 'grid', gap: 4 }}>
                  <span className="label">Symbol (optional)</span>
                  <input
                    className="input mono"
                    style={{ width: 110 }}
                    value={form.symbol}
                    onChange={set('symbol')}
                  />
                </label>
                <label style={{ display: 'grid', gap: 4 }}>
                  <span className="label">Name (optional)</span>
                  <input
                    className="input"
                    style={{ width: 180 }}
                    value={form.name}
                    onChange={set('name')}
                  />
                </label>
                <label style={{ display: 'grid', gap: 4 }}>
                  <span className="label">Decimals (optional)</span>
                  <input
                    className="input mono"
                    style={{ width: 110 }}
                    inputMode="numeric"
                    value={form.decimals}
                    onChange={set('decimals')}
                  />
                </label>
                <button className="btn" disabled={busy}>
                  {busy ? 'Sending …' : 'Map'}
                </button>
              </form>
              <p className="faint" style={{ margin: '6px 0 0', fontSize: 11 }}>
                IDs from the DB (underlying.id / issuer.id).
              </p>
              {err && (
                <p className="neg mono" style={{ margin: '6px 0 0', fontSize: 12 }}>
                  {err}
                </p>
              )}
            </details>
          </div>
        </td>
      </tr>
    </>
  );
}
