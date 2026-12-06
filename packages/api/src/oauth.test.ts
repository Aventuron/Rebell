/**
 * Prüffälle F5 AK1 (OAuth): Ein MCP-Client wie Claude Desktop meldet sich mit OAuth 2.1 an
 * (dynamische Registrierung, PKCE, Anmeldeseite, Zustimmung) und ruft danach Werkzeuge mit den Rechten des Benutzers auf.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { Rebell } from "@rebell/db";
import { testDatenbank, type TestDb } from "@rebell/db/test";
import { bauen } from "./app.js";
import { authErstellen, authPool } from "./auth.js";
import { sitzungAus } from "./sitzung.js";
import { mcpAnbinden } from "./mcp.js";
import { seitenAnbinden } from "./seiten.js";

const BASIS = "http://localhost:3000";
const EMAIL = "inhaber@oauth.test";
const PASSWORT = "ein-langes-Passwort-2026";
// wie Claude (claude.ai und Claude Desktop)
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";

let t: TestDb;
let app: FastifyInstance;
let pool: pg.Pool;
let unternehmenId: string;

function apiUrl(): string {
  const u = new URL(process.env.TEST_DATABASE_URL ?? "postgres://rebell:dev@localhost:5432/postgres");
  u.pathname = `/${t.name}`;
  u.username = "rebell_api";
  u.password = "test-api";
  return u.toString();
}

const cookieAus = (r: { headers: Record<string, unknown> }) =>
  ([] as string[]).concat((r.headers["set-cookie"] as string | string[]) ?? []).map((c) => c.split(";")[0]).join("; ");
const b64url = (b: Buffer) => b.toString("base64url");

beforeAll(async () => {
  t = await testDatenbank();
  const r = await t.admin.query("select * from rebell.mandant_eroeffnen('OAuth', 'OAuth GmbH', 'gmbh', 'Inhaber', $1)", [EMAIL]);
  unternehmenId = r.rows[0].unternehmen_id;
  pool = authPool(apiUrl());
  const auth = authErstellen({ pool, basisUrl: BASIS, geheimnis: "testgeheimnis-".repeat(4) });
  app = await bauen({ rebell: new Rebell(t.api), auth, sitzung: sitzungAus(auth, pool) });
  await mcpAnbinden(app, { basisUrl: BASIS, auth, pool });
  seitenAnbinden(app);
  const konto = await app.inject({ method: "POST", url: "/v1/auth/sign-up/email", payload: { email: EMAIL, password: PASSWORT, name: "Inhaber" } });
  expect(konto.statusCode).toBe(200);
}, 60_000);

afterAll(async () => {
  await app?.close();
  await pool?.end();
  await t?.ende();
});

describe("F5 OAuth für MCP-Clients", () => {
  it("Metadaten: geschützte Ressource und Anmeldeserver sind auffindbar", async () => {
    const as = await app.inject({ method: "GET", url: "/.well-known/oauth-authorization-server/v1/auth" });
    expect(as.statusCode).toBe(200);
    const m = as.json();
    expect(m.issuer).toBe(`${BASIS}/v1/auth`);
    expect(m.registration_endpoint).toBe(`${BASIS}/v1/auth/oauth2/register`);
    expect(m.code_challenge_methods_supported).toContain("S256");
    const seite = await app.inject({ method: "GET", url: "/anmelden?x=1" });
    expect(seite.statusCode).toBe(200);
    expect(seite.headers["content-type"]).toContain("text/html");
    expect(seite.body).toContain("Bei Rebell anmelden");
  });

  it("AK1: Registrierung, Anmeldung, Zustimmung, Token und Werkzeugaufruf", async () => {
    // 1. dynamische Registrierung (wie Claude Desktop)
    const reg = await app.inject({
      method: "POST",
      url: "/v1/auth/oauth2/register",
      payload: { client_name: "Claude", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] },
    });
    expect(reg.statusCode, reg.body).toBeLessThan(300);
    const clientId: string = reg.json().client_id;

    // 2. Autorisierung mit PKCE: Weiterleitung auf die Anmeldeseite
    const verifier = b64url(randomBytes(32));
    const challenge = b64url(createHash("sha256").update(verifier).digest());
    const q = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: REDIRECT,
      scope: "openid offline_access rebell:lesen rebell:schreiben",
      state: "zustand-123",
      code_challenge: challenge,
      code_challenge_method: "S256",
      resource: `${BASIS}/mcp`,
    });
    const auth = await app.inject({ method: "GET", url: `/v1/auth/oauth2/authorize?${q}` });
    expect(auth.statusCode, auth.body).toBe(302);
    const zurAnmeldung = new URL(auth.headers.location as string, BASIS);
    expect(zurAnmeldung.pathname).toBe("/anmelden");

    // 3. Anmeldung mit der signierten Abfrage (so wie die Seite /anmelden)
    const anmelden = await app.inject({
      method: "POST",
      url: "/v1/auth/sign-in/email",
      headers: { accept: "application/json" },
      payload: { email: EMAIL, password: PASSWORT, oauth_query: zurAnmeldung.search.slice(1) },
    });
    expect(anmelden.statusCode, anmelden.body).toBe(200);
    const cookie = cookieAus(anmelden);
    const zurZustimmung = new URL(anmelden.json().url, BASIS);
    expect(zurZustimmung.pathname).toBe("/zustimmen");

    // 4. Zustimmung
    const zustimmen = await app.inject({
      method: "POST",
      url: "/v1/auth/oauth2/consent",
      headers: { cookie, accept: "application/json" },
      payload: { accept: true, oauth_query: zurZustimmung.search.slice(1) },
    });
    expect(zustimmen.statusCode, zustimmen.body).toBe(200);
    const zurueck = new URL(zustimmen.json().url);
    expect(`${zurueck.origin}${zurueck.pathname}`).toBe(REDIRECT);
    expect(zurueck.searchParams.get("state")).toBe("zustand-123");
    const code = zurueck.searchParams.get("code")!;

    // 5. Token (Formular wie im Standard)
    const token = await app.inject({
      method: "POST",
      url: "/v1/auth/oauth2/token",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: clientId, code_verifier: verifier, resource: `${BASIS}/mcp` }).toString(),
    });
    expect(token.statusCode, token.body).toBe(200);
    const zugang: string = token.json().access_token;
    expect(token.json().refresh_token).toBeTruthy();

    // 6. Werkzeugaufruf über MCP mit dem Token
    const mcp = (body: object) =>
      app.inject({
        method: "POST",
        url: "/mcp",
        headers: { authorization: `Bearer ${zugang}`, accept: "application/json, text/event-stream", "content-type": "application/json" },
        payload: body,
      });
    const init = await mcp({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } } });
    expect(init.statusCode, init.body).toBe(200);
    const liste = await mcp({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "unternehmen_auflisten", arguments: {} } });
    expect(liste.statusCode, liste.body).toBe(200);
    const text = liste.json().result.content[0].text as string;
    expect(JSON.parse(text).map((u: { id: string }) => u.id)).toEqual([unternehmenId]);
  });

  it("Eingeladene Benutzerin legt das Konto direkt im OAuth-Ablauf an und kommt zur Zustimmung", async () => {
    await t.admin.query("select * from rebell.mandant_eroeffnen('Neu', 'Neu GmbH', 'gmbh', 'Neu', 'neu@oauth.test')");
    const reg = await app.inject({ method: "POST", url: "/v1/auth/oauth2/register", payload: { client_name: "Claude", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none" } });
    const verifier = b64url(randomBytes(32));
    const q = new URLSearchParams({
      response_type: "code", client_id: reg.json().client_id, redirect_uri: REDIRECT, scope: "openid rebell:lesen", state: "s",
      code_challenge: b64url(createHash("sha256").update(verifier).digest()), code_challenge_method: "S256", resource: `${BASIS}/mcp`,
    });
    const auth = await app.inject({ method: "GET", url: `/v1/auth/oauth2/authorize?${q}` });
    const oauthQuery = new URL(auth.headers.location as string, BASIS).search.slice(1);
    const fremd = await app.inject({ method: "POST", url: "/v1/auth/sign-up/email", headers: { accept: "application/json" }, payload: { name: "X", email: "fremd2@oauth.test", password: PASSWORT, oauth_query: oauthQuery } });
    expect(fremd.statusCode).toBeGreaterThanOrEqual(400);
    const neu = await app.inject({ method: "POST", url: "/v1/auth/sign-up/email", headers: { accept: "application/json" }, payload: { name: "Neu", email: "neu@oauth.test", password: PASSWORT, oauth_query: oauthQuery } });
    expect(neu.statusCode, neu.body).toBe(200);
    const zurZustimmung = new URL(neu.json().url, BASIS);
    expect(zurZustimmung.pathname).toBe("/zustimmen");

    // F5 AK2: ein Token nur mit rebell:lesen darf nicht schreiben
    const ok = await app.inject({ method: "POST", url: "/v1/auth/oauth2/consent", headers: { cookie: cookieAus(neu), accept: "application/json" }, payload: { accept: true, oauth_query: zurZustimmung.search.slice(1) } });
    const code = new URL(ok.json().url).searchParams.get("code")!;
    const token = await app.inject({
      method: "POST",
      url: "/v1/auth/oauth2/token",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: reg.json().client_id, code_verifier: verifier, resource: `${BASIS}/mcp` }).toString(),
    });
    expect(token.statusCode, token.body).toBe(200);
    const r = await app.inject({
      method: "POST",
      url: "/mcp",
      headers: { authorization: `Bearer ${token.json().access_token}`, accept: "application/json, text/event-stream", "content-type": "application/json" },
      payload: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "buchung_erfassen", arguments: { unternehmenId: "00000000-0000-4000-8000-000000000000", datum: "2026-06-01", text: "x", zeilen: [{ kontoId: "00000000-0000-4000-8000-000000000001", seite: "S", betrag: "1.00" }, { kontoId: "00000000-0000-4000-8000-000000000002", seite: "H", betrag: "1.00" }], idempotenzSchluessel: "lesen-0001" } } },
    });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().result.isError).toBe(true);
    expect(r.json().result.content[0].text).toContain("nur lesen");
  });

  it("ein ungültiges Token wird abgewiesen", async () => {
    const r = await app.inject({ method: "POST", url: "/mcp", headers: { authorization: "Bearer erfunden.token.wert", "content-type": "application/json" }, payload: {} });
    expect(r.statusCode).toBe(401);
  });
});
