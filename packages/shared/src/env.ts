import { join, resolve } from 'node:path';
import { z } from 'zod';

// .env.local liegt im Repo-Root, aber Prozesse starten aus Root, apps/<x>
// oder Next-Build-Workern mit anderem CWD — deshalb: vom CWD aufwärts laufen,
// bis die Datei gefunden ist. Node >= 21.7 hat process.loadEnvFile (kein
// dotenv nötig). Außerhalb des Repos (Railway) kommt env aus der Umgebung.
{
  let dir = process.cwd();
  for (let i = 0; i < 6; i++) {
    try {
      process.loadEnvFile(join(dir, '.env.local'));
      break;
    } catch {
      /* nicht hier — eine Ebene höher versuchen */
    }
    const parent = resolve(dir, '..');
    if (parent === dir) break;
    dir = parent;
  }
}

const envSchema = z.object({
  // Postgres/TimescaleDB auf Railway: Dienste über das private Netz (…railway.internal),
  // lokal/Migrationen über den TCP-Proxy. Vorher NEON_DB_URL (bis 04.09.2026).
  DATABASE_URL: z.string().min(1),
  JUPITER_API_KEY: z.string().min(1),
  // Zweites Jupiter-Profil mit EIGENEM Limit (gemessen 02.09.2026: getrennte
  // 429-Töpfe). Rollen: A = Preise/Tag, B = Ultra. Fehlt B, läuft alles über A.
  JUPITER_API_KEY_2: z.string().optional(),
  JUPITER_REFERRAL_ACCOUNT: z.string().optional(),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  // Hermes verlangt seit 26.08.2026 einen Key für alle Preis-Routen (Messung 5).
  // Ohne Key: Referenzkurse bleiben stale => ehrlich KEINE Spreads (fail-safe).
  PYTH_API_KEY: z.string().optional(),
  // Verzögerte Long-Tail-Referenz (Option A). Kostenloser Key: finnhub.io.
  // Ohne Key wartet der delayed-refs-Job (lauter Log-Hinweis, kein Fehler).
  FINNHUB_API_KEY: z.string().optional(),
  HELIUS_RPC_URL: z.string().optional(),
  // Entscheidung #4 (plan.md): KEIN permanenter Helius-WebSocket in v1.
  // Bewusst ungenutzt; liegt in .env.local für die v2-Messung bereit.
  HELIUS_WEBSOCKET_URL: z.string().optional(),
  SOLANA_RPC_URL: z.string().optional(),
  // Devnet (Perp-Phase): Konto-Salden, Faucet, Publisher. Leer = öffentlicher Devnet-RPC.
  SOLANA_DEVNET_RPC_URL: z.string().optional(),
  // Devnet-Hot-Key (base58 oder JSON-Array): Faucet-Mint-Authority, SOL-Grants,
  // Oracle-Publisher. NUR Worker/Scripts; vor Mainnet rotieren (CLAUDE.md).
  SOLANA_PAYER_SECRET_KEY: z.string().optional(),
  SOLANA_PAYER_PUBKEY: z.string().optional(),
  // Eigener Test-USDC-Mint (E5), angelegt von scripts/create-test-usdc-mint.ts.
  TEST_USDC_MINT: z.string().optional(),
  WS_PORT: z.coerce.number().default(8081),
  // Schützt /api/admin/* (x-admin-token-Header). Unset => Admin-API fail-closed.
  ADMIN_TOKEN: z.string().optional(),
});

export const env = envSchema.parse(process.env);

/** Effektiver RPC: Helius bevorzugt, sonst öffentlicher Mainnet-RPC. */
export const solanaRpcUrl = () =>
  env.HELIUS_RPC_URL ?? env.SOLANA_RPC_URL ?? 'https://api.mainnet-beta.solana.com';

export const solanaDevnetRpcUrl = () =>
  env.SOLANA_DEVNET_RPC_URL || 'https://api.devnet.solana.com';
