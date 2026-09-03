import { describe, expect, it } from 'vitest';
import {
  FAUCET_MAX_PER_DAY_IP,
  FAUCET_SOL_GRANT,
  FAUCET_USDC_PER_CLICK,
  planFaucetGrants,
  type FaucetHistoryRow,
} from './policy.ts';

const now = new Date('2026-09-03T12:00:00Z');
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
const row = (kind: 'usdc' | 'sol', hAgo: number, status = 'confirmed'): FaucetHistoryRow => ({
  kind,
  status,
  ts: hoursAgo(hAgo),
});

describe('planFaucetGrants', () => {
  it('erste Anfrage: 10.000 USDC + einmalig 0,25 SOL', () => {
    expect(planFaucetGrants({ walletHistory: [], ipRequestsInWindow: 0, now })).toEqual({
      ok: true,
      grants: [
        { kind: 'usdc', amount: FAUCET_USDC_PER_CLICK },
        { kind: 'sol', amount: FAUCET_SOL_GRANT },
      ],
    });
  });

  it('SOL nur einmal je Wallet — auch nach Tagen nicht erneut', () => {
    const d = planFaucetGrants({ walletHistory: [row('sol', 200), row('usdc', 200)], ipRequestsInWindow: 0, now });
    expect(d).toEqual({ ok: true, grants: [{ kind: 'usdc', amount: FAUCET_USDC_PER_CLICK }] });
  });

  it('drei USDC-Bezüge in 24 h ⇒ Limit; ältere zählen nicht', () => {
    const three = [row('usdc', 1), row('usdc', 5), row('usdc', 23)];
    expect(planFaucetGrants({ walletHistory: three, ipRequestsInWindow: 0, now }).ok).toBe(false);
    const aged = [row('usdc', 1), row('usdc', 5), row('usdc', 25)];
    expect(planFaucetGrants({ walletHistory: aged, ipRequestsInWindow: 0, now }).ok).toBe(true);
  });

  it('fehlgeschlagene Zeilen zählen nicht, wartende schon', () => {
    const failed = [row('usdc', 1, 'failed'), row('usdc', 2, 'failed'), row('usdc', 3, 'failed')];
    expect(planFaucetGrants({ walletHistory: failed, ipRequestsInWindow: 0, now }).ok).toBe(true);
    const queued = [row('usdc', 1, 'queued'), row('usdc', 1, 'queued'), row('usdc', 1, 'queued')];
    expect(planFaucetGrants({ walletHistory: queued, ipRequestsInWindow: 0, now }).ok).toBe(false);
  });

  it('IP-Limit greift vor allem anderen', () => {
    const d = planFaucetGrants({ walletHistory: [], ipRequestsInWindow: FAUCET_MAX_PER_DAY_IP, now });
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.reason).toContain('network');
  });
});
