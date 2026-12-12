/**
 * Sprint 5: E-Mail-Adresse im Profil ändern (Vorgabe Reto 12.12.2026).
 * Die neue Adresse muss in Rebell einzigartig sein und wird über einen Link erneut bestätigt; bis dahin gilt die alte.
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
const ANNA = "anna@alt.test";
const BEAT = "beat@andere.test";
const PASSWORT = "ein-langes-Passwort-2026";
let anna = "";
let beat = "";

function apiUrl(): string {
  const u = new URL(process.env.TEST_DATABASE_URL ?? "postgres://rebell:dev@localhost:5432/postgres");
  u.pathname = `/${t.name}`;
  u.username = "rebell_api";
  u.password = "test-api";
  return u.toString();
}
const cookieAus = (r: { headers: Record<string, unknown> }) =>
  ([] as string[]).concat((r.headers["set-cookie"] as string | string[]) ?? []).map((c) => c.split(";")[0]).join("; ");
let absender = 0;
const anmelden = (email: string) =>
  app.inject({ method: "POST", url: "/v1/auth/sign-in/email", headers: { "x-forwarded-for": `10.8.0.${++absender}` }, payload: { email, password: PASSWORT } });
const ruf = (methode: "GET" | "POST", url: string, cookie: string, payload?: unknown) =>
  app.inject({ method: methode, url, headers: { cookie, ...(methode === "POST" ? { origin: BASIS } : {}) }, ...(payload !== undefined ? { payload } : {}) });
const wechseln = (cookie: string, email: string, passwort = PASSWORT) => ruf("POST", "/v1/profil/email", cookie, { email, passwort });
const bestaetigen = (token: string) => app.inject({ method: "POST", url: "/v1/profil/email/bestaetigen", payload: { token } });
function tokenAus(email: string): string {
  const m = post.gesendet.filter((n) => n.an === email && n.betreff.includes("bestätige deine neue")).at(-1);
  if (!m) throw new Error(`keine Bestätigungsmail an ${email}`);
  return /\/profil\/email-bestaetigen#token=([\w-]+)/.exec(m.text)![1]!;
}

beforeAll(async () => {
  t = await testDatenbank();
  await t.admin.query("select * from rebell.mandant_eroeffnen('Alt', 'Alt GmbH', 'gmbh', 'Anna Muster', $1)", [ANNA]);
  await t.admin.query("select * from rebell.mandant_eroeffnen('Andere', 'Andere AG', 'ag', 'Beat Beispiel', $1)", [BEAT]);
  pool = authPool(apiUrl());
  const auth = authErstellen({ pool, basisUrl: BASIS, geheimnis: "testgeheimnis-".repeat(4), ratenbegrenzung: false });
  app = await bauen({ rebell: new Rebell(t.api), auth, sitzung: sitzungAus(auth, pool), post });
  anna = cookieAus(await app.inject({ method: "POST", url: "/v1/auth/sign-up/email", payload: { email: ANNA, password: PASSWORT, name: "Anna Muster" } }));
  beat = cookieAus(await app.inject({ method: "POST", url: "/v1/auth/sign-up/email", payload: { email: BEAT, password: PASSWORT, name: "Beat Beispiel" } }));
}, 60_000);

afterAll(async () => {
  await app?.close();
  await pool?.end();
  await t?.ende();
});

describe("Sprint 5: E-Mail-Adresse ändern", () => {
  it("verlangt Anmeldung, das richtige Passwort und eine gültige, andere Adresse", async () => {
    expect((await app.inject({ method: "POST", url: "/v1/profil/email", payload: { email: "x@neu.test", passwort: PASSWORT } })).statusCode).toBe(401);
    const falsch = await wechseln(anna, "anna@neu.test", "falsches-Passwort-2026");
    expect(falsch.statusCode).toBe(403);
    expect(falsch.json().code).toBe("passwort_falsch");
    expect((await wechseln(anna, "keine-adresse")).statusCode).toBe(400);
    expect((await wechseln(anna, ANNA)).statusCode).toBe(400);
    // fremde Seite (CSRF)
    const csrf = await app.inject({ method: "POST", url: "/v1/profil/email", headers: { cookie: anna, origin: "https://boese.example" }, payload: { email: "anna@neu.test", passwort: PASSWORT } });
    expect(csrf.statusCode).toBe(403);
    expect(post.gesendet).toHaveLength(0);
    expect((await ruf("GET", "/v1/profil", anna)).json()).toMatchObject({ email: ANNA, emailNeu: null });
  });

  it("vergebene Adresse: gleiche Antwort, kein Wechsel, Hinweis an die Inhaberin der Adresse", async () => {
    const r = await wechseln(anna, ` ${BEAT.toUpperCase()} `);
    expect(r.statusCode).toBe(202);
    expect(r.json().status).toBe("bestaetigung_gesendet");
    await new Promise((f) => setTimeout(f, 50));
    expect(post.gesendet.filter((n) => n.an === BEAT).map((n) => n.betreff)).toEqual(["Rebell: Für diese E-Mail-Adresse gibt es schon ein Konto"]);
    expect((await ruf("GET", "/v1/profil", anna)).json().emailNeu).toBeNull();
    expect((await t.admin.query("select count(*)::int as n from rebell.email_wechsel")).rows[0].n).toBe(0);
  });

  it("neue Adresse: Link an die neue Adresse; bis zur Bestätigung gilt die alte; danach Anmeldung nur noch mit der neuen", async () => {
    const r = await wechseln(anna, "Anna@Neu.Test");
    expect(r.statusCode).toBe(202);
    expect((await ruf("GET", "/v1/profil", anna)).json()).toMatchObject({ email: ANNA, emailNeu: "anna@neu.test" });
    // Beat sieht Annas offenen Wechsel nicht
    expect((await ruf("GET", "/v1/profil", beat)).json()).toMatchObject({ email: BEAT, emailNeu: null });
    expect((await anmelden(ANNA)).statusCode).toBe(200);
    expect((await anmelden("anna@neu.test")).statusCode).toBe(401);
    // ein neuer Auftrag ersetzt den alten Link
    const alt = tokenAus("anna@neu.test");
    await wechseln(anna, "anna@neu.test");
    const token = tokenAus("anna@neu.test");
    expect(token).not.toBe(alt);
    expect((await bestaetigen(alt)).statusCode).toBe(410);
    expect((await bestaetigen("x".repeat(43))).statusCode).toBe(410);
    const ok = await bestaetigen(token);
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ status: "bestaetigt", email: "anna@neu.test" });
    expect((await bestaetigen(token)).statusCode).toBe(410);
    // beide Tabellen tragen die neue Adresse, die bestehende Sitzung bleibt
    const b = await t.admin.query(`select b.email, u.email as auth_email, u."emailVerified" as ok from rebell.benutzer b join auth."user" u on u.id::text = b.auth_id where b.name = 'Anna Muster'`);
    expect(b.rows[0]).toEqual({ email: "anna@neu.test", auth_email: "anna@neu.test", ok: true });
    expect((await ruf("GET", "/v1/profil", anna)).json()).toMatchObject({ email: "anna@neu.test", emailNeu: null });
    expect((await anmelden("anna@neu.test")).statusCode).toBe(200);
    expect((await anmelden(ANNA)).statusCode).toBe(401);
    // Protokoll mit der Person als Absender, Hinweis an die bisherige Adresse
    const p = await t.admin.query("select absender_typ, vorher ->> 'email' as vorher, nachher ->> 'email' as nachher from rebell.aenderung where tabelle = 'benutzer' order by zeitpunkt desc limit 1");
    expect(p.rows[0]).toEqual({ absender_typ: "benutzer", vorher: ANNA, nachher: "anna@neu.test" });
    await new Promise((f) => setTimeout(f, 50));
    expect(post.gesendet.some((n) => n.an === ANNA && n.betreff === "Rebell: Deine E-Mail-Adresse wurde geändert")).toBe(true);
  });

  it("Adresse wird zwischen Auftrag und Bestätigung vergeben: der Link gilt nicht mehr (409)", async () => {
    expect((await wechseln(beat, "frei@neu.test")).statusCode).toBe(202);
    const token = tokenAus("frei@neu.test");
    await t.admin.query("select * from rebell.mandant_eroeffnen('Dritte', 'Dritte GmbH', 'gmbh', 'Dritte Person', 'frei@neu.test')");
    expect((await bestaetigen(token)).statusCode).toBe(409);
    expect((await ruf("GET", "/v1/profil", beat)).json()).toMatchObject({ email: BEAT, emailNeu: null });
  });

  it("abgelaufener Link (nach 24 Stunden): 410, die Adresse bleibt", async () => {
    expect((await wechseln(beat, "spaet@neu.test")).statusCode).toBe(202);
    const token = tokenAus("spaet@neu.test");
    await t.admin.query("update rebell.email_wechsel set gueltig_bis = now() - interval '1 minute'");
    expect((await ruf("GET", "/v1/profil", beat)).json().emailNeu).toBeNull();
    expect((await bestaetigen(token)).statusCode).toBe(410);
    expect((await anmelden(BEAT)).statusCode).toBe(200);
  });

  it("Bremse: höchstens fünf Versuche in zehn Minuten; nicht über API-Schlüssel", async () => {
    let letzter = 0;
    for (let i = 0; i < 6; i++) letzter = (await wechseln(beat, `b${i}@neu.test`, "falsches-Passwort-2026")).statusCode;
    expect(letzter).toBe(429);
    const schluessel = await app.inject({ method: "POST", url: "/v1/profil/email", headers: { authorization: "Bearer rbl_gibt_es_nicht_1234567890" }, payload: { email: "x@neu.test", passwort: PASSWORT } });
    expect([401, 403]).toContain(schluessel.statusCode);
  });
});
