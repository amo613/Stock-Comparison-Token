import { describe, expect, it } from 'vitest';
import { isOAuthReturn, safeNextPath, signInHref, withoutOAuthParams } from './redirect.ts';

describe('safeNextPath', () => {
  it('erlaubt nur relative App-Pfade und behält Query + Hash', () => {
    expect(safeNextPath('/asset/TSLA')).toBe('/asset/TSLA');
    expect(safeNextPath('/asset/TSLA?konvergenz=SNDKon#panel')).toBe('/asset/TSLA?konvergenz=SNDKon#panel');
    expect(safeNextPath(['/vault', '/x'])).toBe('/vault');
    // Normalisierung durch den Parser ist erwünscht (nie außerhalb der App).
    expect(safeNextPath('/asset/../account')).toBe('/account');
  });

  it('blockt Open-Redirects — auch die Parser-Tricks mit Steuerzeichen und Backslash', () => {
    expect(safeNextPath('https://evil.io')).toBeNull();
    expect(safeNextPath('//evil.io')).toBeNull();
    expect(safeNextPath('/\\evil.io')).toBeNull();
    expect(safeNextPath('/\t/evil.io')).toBeNull();
    expect(safeNextPath('/\n/evil.io')).toBeNull();
    expect(safeNextPath('/\r\n\t/evil.io/x')).toBeNull();
    expect(safeNextPath('/\\\\evil.io')).toBeNull();
    expect(safeNextPath('asset/TSLA')).toBeNull();
    expect(safeNextPath('')).toBeNull();
    expect(safeNextPath(undefined)).toBeNull();
  });
});

describe('OAuth-Rücksprung', () => {
  it('erkennt Privys Google-Redirect nur mit Code UND State', () => {
    expect(isOAuthReturn('?privy_oauth_code=abc&privy_oauth_state=xyz&privy_oauth_provider=google')).toBe(true);
    expect(isOAuthReturn('?privy_oauth_code=abc')).toBe(false);
    expect(isOAuthReturn('?tab=1')).toBe(false);
    expect(isOAuthReturn('')).toBe(false);
  });

  it('entfernt genau die OAuth-Parameter und behält den Rest der URL', () => {
    expect(
      withoutOAuthParams('http://localhost:3002/asset/TSLA?privy_oauth_code=a&tab=1&privy_oauth_state=b&privy_oauth_provider=google#panel'),
    ).toBe('/asset/TSLA?tab=1#panel');
    expect(withoutOAuthParams('http://localhost:3002/?privy_oauth_code=a&privy_oauth_state=b')).toBe('/');
    expect(withoutOAuthParams('http://localhost:3002/methodology')).toBe('/methodology');
  });
});

describe('signInHref', () => {
  it('öffnet den Login und hängt einen Rücksprung nur an, wenn er nicht /account ist', () => {
    expect(signInHref()).toBe('/account?login=1');
    expect(signInHref('/account')).toBe('/account?login=1');
    expect(signInHref('/asset/TSLA?konvergenz=SNDKon')).toBe(
      '/account?login=1&next=%2Fasset%2FTSLA%3Fkonvergenz%3DSNDKon',
    );
  });
});
