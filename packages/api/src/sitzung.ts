import type pg from "pg";
import type { FastifyRequest } from "fastify";
import type { Auth } from "./auth.js";

/** Liest die Sitzung aus Better Auth und liefert den Rebell-Benutzer dazu. */
export function sitzungAus(auth: Auth, pool: pg.Pool) {
  return async (req: FastifyRequest): Promise<string | null> => {
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.append(k, Array.isArray(v) ? v.join(", ") : String(v));
    const s = await auth.api.getSession({ headers });
    if (!s) return null;
    const r = await pool.query<{ id: string | null }>("select rebell.benutzer_zu_auth($1) as id", [s.user.id]);
    return r.rows[0]?.id ?? null;
  };
}
