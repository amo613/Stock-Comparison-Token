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
      <h1>Something broke.</h1>
      <p className="muted" style={{ marginTop: 8 }}>
        The page stopped with an error. Try again — if it persists, it is a bug on our side.
      </p>
      {(error.digest || error.message) && (
        <p className="mono faint" style={{ marginTop: 8, fontSize: 12 }}>
          {error.digest ? `Digest: ${error.digest}` : error.message}
        </p>
      )}
      <button type="button" className="btn btn-ghost" onClick={reset} style={{ marginTop: 16 }}>
        Try again
      </button>
    </main>
  );
}
