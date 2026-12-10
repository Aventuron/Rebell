/**
 * Passwort vergessen (Sprint 3, Ergänzung Reto 10.12.2026): Link per E-Mail, eine Stunde gültig, einmal verwendbar.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { Rebell } from "@rebell/db";
import { testDatenbank, type TestDb } from "@rebell/db/test";
import { bauen } from "./app.js";
import { authErstellen, authPool } from "./auth.js";
import { sitzungAus } from "./sitzung.js";
import { TestPost } from "./post.js";

let t: TestDb;
let app: FastifyInstance;
let pool: pg.Pool;
const post = new TestPost();
const BASIS = "http://localhost:3000";
const EMAIL = "inhaberin@passwort.test";
const ALT = "ein-langes-Passwort-2026";
const NEU = "ein-ganz-neues-Passwort-2027";
let cookie = "";

const cookieAus = (r: { headers: Record<string, unknown> }) =>
  ([] as string[]).concat((r.headers["set-cookie"] as string | string[]) ?? []).map((c) => c.split(";")[0]).join("; ");
let absender = 0;
const kopf = () => ({ "x-forwarded-for": `10.8.0.${++absender}`, origin: BASIS });
const anmelden = (passwort: string) => app.inject({ method: "POST", url: "/v1/auth/sign-in/email", headers: kopf(), payload: { email: EMAIL, password: passwort } });
const verlangen = (email: string) => app.inject({ method: "POST", url: "/v1/auth/request-password-reset", headers: kopf(), payload: { email } });
const setzen = (token: string, newPassword: string) => app.inject({ method: "POST", url: "/v1/auth/reset-password", headers: kopf(), payload: { token, newPassword } });
const tokenAus = () => /\/passwort-neu#token=([\w-]+)/.exec(post.gesendet.filter((n) => n.an === EMAIL).at(-1)!.text)![1]!;

beforeAll(async () => {
  t = await testDatenbank();
  await t.admin.query("select * from rebell.mandant_eroeffnen('Passwort', 'Passwort GmbH', 'gmbh', 'Inhaberin', $1)", [EMAIL]);
  const u = new URL(process.env.TEST_DATABASE_URL ?? "postgres://rebell:dev@localhost:5432/postgres");
  u.pathname = `/${t.name}`;
  u.username = "rebell_api";
  u.password = "test-api";
  pool = authPool(u.toString());
  const auth = authErstellen({ pool, basisUrl: BASIS, geheimnis: "testgeheimnis-".repeat(4), post });
  app = await bauen({ rebell: new Rebell(t.api), auth, sitzung: sitzungAus(auth, pool), post });
  cookie = cookieAus(await app.inject({ method: "POST", url: "/v1/auth/sign-up/email", payload: { email: EMAIL, password: ALT, name: "Inhaberin" } }));
}, 60_000);

afterAll(async () => {
  await app?.close();
  await pool?.end();
  await t?.ende();
});

describe("Passwort vergessen", () => {
  it("unbekannte Adresse: gleiche Antwort, keine E-Mail", async () => {
    const r = await verlangen("niemand@passwort.test");
    expect(r.statusCode).toBe(200);
    const bekannt = await verlangen(EMAIL);
    expect(bekannt.statusCode).toBe(200);
    expect(bekannt.json()).toEqual(r.json());
    await expect.poll(() => post.gesendet.length).toBe(1);
    expect(post.gesendet[0]!.an).toBe(EMAIL);
    expect(post.gesendet[0]!.text).toContain(`${BASIS}/passwort-neu#token=`);
    expect(post.gesendet[0]!.text).toContain("eine Stunde");
  });

  it("zu kurzes neues Passwort und falsches Token werden abgelehnt; das alte Passwort gilt weiter", async () => {
    expect((await setzen(tokenAus(), "zu-kurz")).statusCode).toBe(400);
    expect((await setzen("x".repeat(24), NEU)).statusCode).toBe(400);
    expect((await anmelden(ALT)).statusCode).toBe(200);
  });

  it("mit dem Link ein neues Passwort setzen: das alte gilt nicht mehr, bisherige Sitzungen enden, der Link gilt nur einmal", async () => {
    expect((await app.inject({ method: "GET", url: "/v1/unternehmen", headers: { cookie } })).statusCode).toBe(200);
    const token = tokenAus();
    expect((await setzen(token, NEU)).statusCode).toBe(200);
    expect((await anmelden(ALT)).statusCode).toBeGreaterThanOrEqual(400);
    const neu = await anmelden(NEU);
    expect(neu.statusCode).toBe(200);
    expect((await app.inject({ method: "GET", url: "/v1/unternehmen", headers: { cookie: cookieAus(neu) } })).statusCode).toBe(200);
    // die Sitzung von vor dem Zurücksetzen ist beendet
    expect((await app.inject({ method: "GET", url: "/v1/unternehmen", headers: { cookie } })).statusCode).toBe(401);
    // zweite Verwendung desselben Links
    expect((await setzen(token, "noch-ein-anderes-Passwort")).statusCode).toBe(400);
    expect((await anmelden(NEU)).statusCode).toBe(200);
    // in der Datenbank steht das Passwort nur als Hash
    const hash = (await t.admin.query(`select password from auth.account where "providerId" = 'credential'`)).rows[0].password;
    expect(hash).not.toContain(NEU);
  });

  it("der Link gilt eine Stunde", async () => {
    await verlangen(EMAIL);
    await expect.poll(() => post.gesendet.length).toBe(2);
    await t.admin.query(`update auth.verification set "expiresAt" = now() - interval '1 minute' where identifier like 'reset-password:%'`);
    expect((await setzen(tokenAus(), "abgelaufenes-Passwort-2027")).statusCode).toBe(400);
    expect((await anmelden(NEU)).statusCode).toBe(200);
  });
});
