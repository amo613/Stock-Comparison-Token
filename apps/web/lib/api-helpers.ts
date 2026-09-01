import { z } from 'zod';
import { env } from '@ssc/shared/env';

/** Einheitliches Fehlerformat aller API-Routen: { error } + Status. */
export const jsonError = (status: number, message: string): Response =>
  Response.json({ error: message }, { status });

/**
 * Admin-Schutz: x-admin-token-Header gegen env.ADMIN_TOKEN. Fail-closed —
 * ohne konfiguriertes ADMIN_TOKEN ist die Admin-API aus (503).
 * Gibt bei Ablehnung die fertige Response zurück, sonst null.
 */
export const requireAdmin = (request: Request): Response | null => {
  if (!env.ADMIN_TOKEN) return jsonError(503, 'Admin-API nicht konfiguriert (ADMIN_TOKEN fehlt)');
  const token = request.headers.get('x-admin-token');
  if (!token) return jsonError(401, 'x-admin-token-Header fehlt');
  if (token !== env.ADMIN_TOKEN) return jsonError(403, 'Ungültiges Admin-Token');
  return null;
};

type Parsed<S extends z.ZodType> = { ok: true; data: z.output<S> } | { ok: false; response: Response };

/** Query-Parameter an der Trust-Boundary validieren — 400 bei Verstoß. */
export const parseQuery = <S extends z.ZodType>(request: Request, schema: S): Parsed<S> => {
  const parsed = schema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  return parsed.success
    ? { ok: true, data: parsed.data }
    : { ok: false, response: jsonError(400, z.prettifyError(parsed.error)) };
};

/** JSON-Body validieren — 400 bei kaputtem JSON oder Schema-Verstoß. */
export const parseBody = async <S extends z.ZodType>(
  request: Request,
  schema: S,
): Promise<Parsed<S>> => {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return { ok: false, response: jsonError(400, 'Body ist kein gültiges JSON') };
  }
  const parsed = schema.safeParse(raw);
  return parsed.success
    ? { ok: true, data: parsed.data }
    : { ok: false, response: jsonError(400, z.prettifyError(parsed.error)) };
};

/** Unerwartete Fehler als JSON-500 statt Next-HTML-Fehlerseite. */
export const withErrors =
  <Args extends unknown[]>(handler: (request: Request, ...args: Args) => Promise<Response>) =>
  async (request: Request, ...args: Args): Promise<Response> => {
    try {
      return await handler(request, ...args);
    } catch (err) {
      console.error('[api]', err);
      return jsonError(500, err instanceof Error ? err.message : 'Interner Fehler');
    }
  };
