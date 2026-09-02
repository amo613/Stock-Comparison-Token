// Next.js-Startup-Hook (läuft einmal pro Server-Prozess). Registriert den
// Jupiter-Budget-Zähler (Hebel 3) prozessweit — so bleiben die Route-Handler
// frei von Side-Effect-Imports (und ihre Tests von Redis).
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./lib/jupiter-hook.ts');
  }
}
