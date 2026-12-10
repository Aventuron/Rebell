import pg from "pg";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { twoFactor, jwt } from "better-auth/plugins";
import { oauthProvider } from "@better-auth/oauth-provider";
import { APIError } from "better-auth/api";

/**
 * Anmeldung mit Better Auth (Abklärung Sprint 1, feinkonzept/01-Technologie-Stack.md):
 * Better Auth übernimmt nur die Identität (Passwort, Zwei-Faktor, Sitzungen, OAuth 2.1 für MCP).
 * Rollen pro Unternehmen und API-Schlüssel bleiben in der eigenen Datenbank unter Row-Level Security.
 * Konten entstehen nur für eingeladene Benutzer (E-Mail muss in rebell.benutzer stehen).
 */
export interface AuthEinstellungen {
  /** Verbindung mit der Rolle der API; die Tabellen liegen im Schema "auth" */
  pool: pg.Pool;
  basisUrl: string;
  geheimnis: string;
  /** Nur für Oberflächentests ausschalten: Better Auth bremst sonst die vielen Anmeldungen von derselben Adresse */
  ratenbegrenzung?: boolean;
}

export function authOptionen(e: AuthEinstellungen) {
  return {
    appName: "Rebell",
    baseURL: e.basisUrl,
    basePath: "/v1/auth",
    secret: e.geheimnis,
    database: e.pool,
    telemetry: { enabled: false },
    emailAndPassword: { enabled: true, minPasswordLength: 12, autoSignIn: true },
    session: { expiresIn: 60 * 60 * 12, updateAge: 60 * 60 },
    advanced: { database: { generateId: "uuid" }, useSecureCookies: e.basisUrl.startsWith("https://") },
    rateLimit: { enabled: e.ratenbegrenzung ?? true, window: 60, max: 30 },
    plugins: [
      twoFactor({ issuer: "Rebell" }),
      jwt(),
      oauthProvider({
        loginPage: "/anmelden",
        consentPage: "/zustimmen",
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        scopes: ["openid", "profile", "email", "offline_access", "rebell:lesen", "rebell:schreiben"],
        // geschützte Ressource (RFC 8707): der MCP-Server; Tokens dafür sind JWT mit aud = .../mcp
        resources: [`${e.basisUrl}/mcp`],
        clientRegistrationDefaultResources: [`${e.basisUrl}/mcp`],
      }),
    ],
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const r = await e.pool.query("select rebell.benutzer_eingeladen($1) as ok", [user.email]);
            if (!r.rows[0]?.ok) throw new APIError("FORBIDDEN", { message: "Nur eingeladene Benutzer können ein Konto anlegen" });
            return { data: user };
          },
          after: async (user) => {
            await e.pool.query("select rebell.auth_verknuepfen($1, $2)", [user.email, user.id]);
          },
        },
      },
    },
  } satisfies BetterAuthOptions;
}

export function authErstellen(e: AuthEinstellungen) {
  return betterAuth(authOptionen(e));
}

export type Auth = ReturnType<typeof authErstellen>;

/** Pool für Better Auth: Suchpfad auf das Schema "auth". */
export function authPool(url: string): pg.Pool {
  return new pg.Pool({ connectionString: url, max: 10, options: "-c search_path=auth" });
}
