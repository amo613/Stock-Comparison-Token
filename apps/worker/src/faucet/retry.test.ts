import { describe, expect, it } from 'vitest';
import { decideRetry, RESEND_AFTER_MS } from './retry.ts';

const now = new Date('2026-09-03T10:00:00Z');
const sentAgo = (ms: number) => new Date(now.getTime() - ms);

describe('decideRetry', () => {
  it('nie gesendet ⇒ senden', () => {
    expect(decideRetry({ signature: null, sentAt: null }, null, now)).toEqual({ action: 'send' });
  });

  it('gesendet und on-chain bestätigt ⇒ nur noch die Zeile abschließen, KEIN zweites Senden', () => {
    expect(decideRetry({ signature: 'sig', sentAt: sentAgo(5_000) }, 'confirmed', now)).toEqual({ action: 'confirm' });
  });

  it('gesendet und on-chain gescheitert ⇒ fehlgeschlagen markieren', () => {
    expect(decideRetry({ signature: 'sig', sentAt: sentAgo(5_000) }, 'failed', now)).toMatchObject({ action: 'fail' });
  });

  it('gesendet, Status unbekannt: innerhalb der Blockhash-Gültigkeit warten, danach neu senden', () => {
    expect(decideRetry({ signature: 'sig', sentAt: sentAgo(RESEND_AFTER_MS - 1) }, 'unknown', now)).toEqual({ action: 'wait' });
    expect(decideRetry({ signature: 'sig', sentAt: sentAgo(RESEND_AFTER_MS) }, 'unknown', now)).toEqual({ action: 'send' });
  });
});
