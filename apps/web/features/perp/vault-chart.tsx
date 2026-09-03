'use client';
// NAV-Chart des Vaults (PERP-CONCEPT A.5): eine liveline-Instanz aus perp_vault_snapshot.
// Kein Live-Kanal — der Worker schreibt alle 5 min; die Seite lädt den Stand beim Öffnen.
import dynamic from 'next/dynamic';
import { useState } from 'react';
import type { LivelinePoint, WindowOption } from 'liveline';
import { fmtUsd } from '../../lib/fmt.ts';

const Liveline = dynamic(() => import('liveline').then((m) => m.Liveline), { ssr: false });

const DAY_S = 86_400;
const WINDOWS: WindowOption[] = [
  { label: '1D', secs: DAY_S },
  { label: '1W', secs: 7 * DAY_S },
  { label: '1M', secs: 30 * DAY_S },
];

export function VaultChart({ nav, sharePrice }: { nav: LivelinePoint[]; sharePrice: LivelinePoint[] }) {
  const [windowSecs, setWindowSecs] = useState(7 * DAY_S);
  const [metric, setMetric] = useState<'nav' | 'share'>('nav');
  const data = metric === 'nav' ? nav : sharePrice;
  const last = data[data.length - 1];
  const fmtTime = (t: number): string => {
    const d = new Date(t * 1000);
    return windowSecs > DAY_S
      ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      : d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  };
  const fmtValue = (v: number) => (metric === 'nav' ? fmtUsd(v) : `$${v.toFixed(4)}`);

  return (
    <section className="panel" style={{ padding: 16, marginTop: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 8 }}>
        <span className="label">Vault history · snapshots every 5 min</span>
        <div style={{ display: 'flex', gap: 6 }}>
          {(['nav', 'share'] as const).map((m) => (
            <button key={m} type="button" className="chip" data-active={String(metric === m)} onClick={() => setMetric(m)}>
              {m === 'nav' ? 'NAV' : 'Share price'}
            </button>
          ))}
        </div>
      </div>
      {last ? (
        <div style={{ height: 220 }}>
          <Liveline
            data={data}
            value={last.value}
            theme="dark"
            window={windowSecs}
            windows={WINDOWS}
            onWindowChange={setWindowSecs}
            windowStyle="text"
            formatValue={fmtValue}
            formatTime={fmtTime}
            lineWidth={1.5}
            emptyText="no snapshots in this window"
          />
        </div>
      ) : (
        <p className="faint" style={{ margin: 0, fontSize: 12 }}>
          No snapshots yet — the worker writes the first point within 5 minutes of starting.
        </p>
      )}
    </section>
  );
}
