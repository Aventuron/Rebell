/**
 * Abklärung Better Auth (Sprint 1): Anmeldung nur für eingeladene Benutzer, Sitzung gibt Zugriff
 * mit den Rollen aus der eigenen Datenbank, Zwei-Faktor (TOTP) einschaltbar.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { Rebell } from "@rebell/db";
import { testDatenbank, type TestDb } from "@rebell/db/test";
import { bauen } from "./app.js";
import { authErstellen, authPool } from "./auth.js";
import { sitzungAus } from "./sitzung.js";

let t: TestDb;
let app: FastifyInstance;
let pool: pg.Pool;
let unternehmenId: string;
const EMAIL = "inhaberin@auth.test";
const PASSWORT = "ein-langes-Passwort-2026";

function apiUrl(): string {
  const u = new URL(process.env.TEST_DATABASE_URL ?? "postgres://rebell:dev@localhost:5432/postgres");
  u.pathname = `/${t.name}`;
  u.username = "rebell_api";
  u.password = "test-api";
  return u.toString();
}

/** TOTP nach RFC 6238 (SHA-1, 6 Stellen, 30 Sekunden) aus einem Base32-Geheimnis */
function totp(base32: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of base32.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => Number.parseInt(b, 2)));
  const zaehler = Buffer.alloc(8);
  zaehler.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const h = createHmac("sha1", key).update(zaehler).digest();
  const o = h[h.length - 1]! & 0xf;
  const code = (h.readUInt32BE(o) & 0x7fffffff) % 1_000_000;
  return String(code).padStart(6, "0");
}

const cookieAus = (r: { headers: Record<string, unknown> }) =>
  ([] as string[]).concat((r.headers["set-cookie"] as string | string[]) ?? []).map((c) => c.split(";")[0]).join("; ");

beforeAll(async () => {
  t = await testDatenbank();
  const r = await t.admin.query("select * from rebell.mandant_eroeffnen('Auth', 'Auth GmbH', 'gmbh', 'Inhaberin', $1)", [EMAIL]);
  unternehmenId = r.rows[0].unternehmen_id;
  pool = authPool(apiUrl());
  const auth = authErstellen({ pool, basisUrl: "http://localhost:3000", geheimnis: "testgeheimnis-".repeat(4) });
  app = await bauen({ rebell: new Rebell(t.api), auth, sitzung: sitzungAus(auth, pool) });
}, 60_000);

afterAll(async () => {
  await app?.close();
  await pool?.end();
  await t?.ende();
});

describe("Anmeldung (Better Auth)", () => {
  it("nicht eingeladene E-Mail kann kein Konto anlegen", async () => {
    const r = await app.inject({ method: "POST", url: "/v1/auth/sign-up/email", payload: { email: "fremd@auth.test", password: PASSWORT, name: "Fremd" } });
    expect(r.statusCode).toBeGreaterThanOrEqual(400);
  });

  let cookie = "";
  it("eingeladene Benutzerin legt Konto an und erhält Zugriff auf ihr Unternehmen", async () => {
    const r = await app.inject({ method: "POST", url: "/v1/auth/sign-up/email", payload: { email: EMAIL, password: PASSWORT, name: "Inhaberin" } });
    expect(r.statusCode).toBe(200);
    cookie = cookieAus(r);
    const u = await app.inject({ method: "GET", url: "/v1/unternehmen", headers: { cookie } });
    expect(u.statusCode).toBe(200);
    expect(u.json().map((x: { id: string }) => x.id)).toEqual([unternehmenId]);
    // zweites Konto mit derselben Einladung geht nicht
    const nochmal = await app.inject({ method: "POST", url: "/v1/auth/sign-up/email", payload: { email: EMAIL.toUpperCase(), password: PASSWORT, name: "X" } });
    expect(nochmal.statusCode).toBeGreaterThanOrEqual(400);
  });

  it("F6: Schreiben mit Sitzung nur von der eigenen Herkunft (CSRF-Schutz)", async () => {
    const body = { datum: "2026-03-01", zeilen: [] };
    const fremd = await app.inject({
      method: "POST", url: `/v1/unternehmen/${unternehmenId}/buchungen`,
      headers: { cookie, origin: "https://boese.example", "idempotency-key": "csrf-test-1" }, payload: body,
    });
    expect(fremd.statusCode).toBe(403);
    expect(fremd.json().code).toBe("fremde_herkunft");
    const ohne = await app.inject({ method: "POST", url: `/v1/unternehmen/${unternehmenId}/buchungen`, headers: { cookie, "idempotency-key": "csrf-test-2" }, payload: body });
    expect(ohne.json().code).toBe("fremde_herkunft");
    // eigene Herkunft: die Anfrage kommt bis zur Prüfung des Inhalts
    const eigen = await app.inject({
      method: "POST", url: `/v1/unternehmen/${unternehmenId}/buchungen`,
      headers: { cookie, origin: "http://localhost:3000", "idempotency-key": "csrf-test-3" }, payload: body,
    });
    expect(eigen.json().code).not.toBe("fremde_herkunft");
    // Lesen bleibt ohne Herkunft möglich
    expect((await app.inject({ method: "GET", url: "/v1/unternehmen", headers: { cookie } })).statusCode).toBe(200);
  });

  it("zu kurzes Passwort wird abgelehnt", async () => {
    const r = await app.inject({ method: "POST", url: "/v1/auth/sign-in/email", payload: { email: EMAIL, password: "kurz" } });
    expect(r.statusCode).toBeGreaterThanOrEqual(400);
  });

  it("Zwei-Faktor (TOTP) einschalten: danach verlangt die Anmeldung den Code", async () => {
    const ein = await app.inject({ method: "POST", url: "/v1/auth/two-factor/enable", headers: { cookie }, payload: { password: PASSWORT } });
    expect(ein.statusCode).toBe(200);
    const uri: string = ein.json().totpURI;
    const geheimnis = new URL(uri).searchParams.get("secret")!;
    const bestaetigt = await app.inject({ method: "POST", url: "/v1/auth/two-factor/verify-totp", headers: { cookie }, payload: { code: totp(geheimnis) } });
    expect(bestaetigt.statusCode).toBe(200);

    const anmelden = await app.inject({ method: "POST", url: "/v1/auth/sign-in/email", payload: { email: EMAIL, password: PASSWORT } });
    expect(anmelden.statusCode).toBe(200);
    expect(anmelden.json().twoFactorRedirect).toBe(true);
    const zwischen = cookieAus(anmelden);
    // ohne Code kein Zugriff
    const ohne = await app.inject({ method: "GET", url: "/v1/unternehmen", headers: { cookie: zwischen } });
    expect(ohne.statusCode).toBe(401);
    const code = await app.inject({ method: "POST", url: "/v1/auth/two-factor/verify-totp", headers: { cookie: zwischen }, payload: { code: totp(geheimnis) } });
    expect(code.statusCode).toBe(200);
    const mit = await app.inject({ method: "GET", url: "/v1/unternehmen", headers: { cookie: cookieAus(code) } });
    expect(mit.statusCode).toBe(200);
  });
});
