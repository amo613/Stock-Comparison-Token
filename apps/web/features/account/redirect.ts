// Login-Rücksprung (?next=) — reine Funktionen, getestet.

// Dummy-Origin nur zum Parsen: bleibt sie nach dem Parsen erhalten, war der
// Wert ein relativer Pfad innerhalb der App.
const PARSE_BASE = 'http://fairwert.invalid';

/**
 * Nur relative Pfade innerhalb der App — kein Open-Redirect über ?next=.
 * Geprüft wird NACH dem URL-Parsen: der Parser entfernt Tab/Zeilenumbrüche
 * und liest Backslashes als Slashes, deshalb würden „/\t/evil.io“ oder
 * „/\\evil.io“ einen reinen String-Check passieren und trotzdem nach außen
 * führen. Liefert den normalisierten Pfad (+ Query + Hash) oder null.
 */
export const safeNextPath = (raw: string | string[] | undefined): string | null => {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (!v || !v.startsWith('/')) return null;
  let url: URL;
  try {
    url = new URL(v, PARSE_BASE);
  } catch {
    return null;
  }
  if (url.origin !== PARSE_BASE) return null;
  return url.pathname + url.search + url.hash;
};

/** Link auf die Konto-Seite mit automatisch geöffnetem Login und optionalem Rücksprung. */
export const signInHref = (next?: string | null): string =>
  next && next !== '/account'
    ? `/account?login=1&next=${encodeURIComponent(next)}`
    : '/account?login=1';
