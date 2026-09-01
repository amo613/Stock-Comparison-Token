'use client';

// Ehrliche Fehlerseite: kein Beschönigen, Digest fürs Server-Log, Retry.
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main>
      <h1>Da ist etwas kaputtgegangen.</h1>
      <p className="muted" style={{ marginTop: 8 }}>
        Die Seite ist mit einem Fehler abgebrochen. Erneut versuchen — wenn es bleibt, ist es ein
        Bug bei uns.
      </p>
      {(error.digest || error.message) && (
        <p className="mono faint" style={{ marginTop: 8, fontSize: 12 }}>
          {error.digest ? `Digest: ${error.digest}` : error.message}
        </p>
      )}
      <button type="button" className="btn btn-ghost" onClick={reset} style={{ marginTop: 16 }}>
        Erneut versuchen
      </button>
    </main>
  );
}
