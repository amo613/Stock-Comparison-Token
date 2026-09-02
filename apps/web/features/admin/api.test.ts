import { describe, expect, it } from 'vitest';
import { adminErrorMessage, buildMapBody, shortMint } from './api.ts';

describe('adminErrorMessage', () => {
  it('503 → ADMIN_TOKEN nicht gesetzt', () => {
    expect(adminErrorMessage(503)).toContain('ADMIN_TOKEN');
  });

  it('401/403 → Token falsch', () => {
    expect(adminErrorMessage(401)).toBe('Wrong token.');
    expect(adminErrorMessage(403)).toBe('Wrong token.');
  });

  it('sonst Body-Fehler, Fallback HTTP-Status', () => {
    expect(adminErrorMessage(400, 'Body is not valid JSON')).toBe('Body is not valid JSON');
    expect(adminErrorMessage(500)).toBe('HTTP 500');
  });
});

const base = { underlyingId: '3', issuerId: '1', category: 'spot', symbol: '', name: '', decimals: '' };

describe('buildMapBody', () => {
  it('baut den minimalen Body, leere Optionale fehlen', () => {
    expect(buildMapBody(base)).toEqual({
      ok: true,
      body: { underlyingId: 3, issuerId: 1, category: 'spot' },
    });
  });

  it('nimmt getrimmte Optionale mit', () => {
    const r = buildMapBody({ ...base, symbol: ' AAPLx ', name: 'Apple xStock', decimals: '8' });
    expect(r).toEqual({
      ok: true,
      body: {
        underlyingId: 3,
        issuerId: 1,
        category: 'spot',
        symbol: 'AAPLx',
        name: 'Apple xStock',
        decimals: 8,
      },
    });
  });

  it('lehnt fehlende/kaputte IDs ab', () => {
    expect(buildMapBody({ ...base, underlyingId: '' }).ok).toBe(false);
    expect(buildMapBody({ ...base, underlyingId: '0' }).ok).toBe(false);
    expect(buildMapBody({ ...base, issuerId: '1.5' }).ok).toBe(false);
    expect(buildMapBody({ ...base, issuerId: 'abc' }).ok).toBe(false);
  });

  it('lehnt unbekannte Kategorie und decimals außerhalb 0–18 ab', () => {
    expect(buildMapBody({ ...base, category: 'wild' })).toEqual({
      ok: false,
      error: 'Category must be spot, leveraged or pre_ipo.',
    });
    expect(buildMapBody({ ...base, category: '' })).toEqual({ ok: false, error: 'Category missing.' });
    expect(buildMapBody({ ...base, decimals: '19' }).ok).toBe(false);
    expect(buildMapBody({ ...base, decimals: '-1' }).ok).toBe(false);
    expect(buildMapBody({ ...base, decimals: '0' })).toMatchObject({
      ok: true,
      body: { decimals: 0 },
    });
  });
});

describe('shortMint', () => {
  it('kürzt lange Mints, lässt kurze in Ruhe', () => {
    expect(shortMint('XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp')).toBe('XsbE…JzJp');
    expect(shortMint('kurz')).toBe('kurz');
  });
});
