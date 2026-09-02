import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mono">
      <h1 style={{ fontSize: 18 }}>404 — this page does not exist.</h1>
      <p style={{ marginTop: 12 }}>
        <Link href="/" style={{ color: 'var(--violet)' }}>
          → Back to the overview
        </Link>
      </p>
    </main>
  );
}
