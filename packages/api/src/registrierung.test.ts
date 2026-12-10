/**
 * Intent F11: Registrieren mit Genehmigung. Die Nummern (AK) beziehen sich auf intents/F11-registrieren-mit-genehmigung.md.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { Rebell, kontenFuer, registrierungenAufraeumen } from "@rebell/db";
import { testDatenbank, type TestDb } from "@rebell/db/test";
import { bauen } from "./app.js";
import { authErstellen, authPool } from "./auth.js";
import { sitzungAus } from "./sitzung.js";
import { TestPost } from "./post.js";
import { mcpAnbinden } from "./mcp.js";

let t: TestDb;
let app: FastifyInstance;
let pool: pg.Pool;
const post = new TestPost();
const BASIS = "http://localhost:3000";
const ADMIN = "reto@betreiber.test";
const FREMD = "inhaber@fremd.test";
const PASSWORT = "ein-langes-Passwort-2026";
let adminCookie = "";
let fremdCookie = "";

function apiUrl(): string {
  const u = new URL(process.env.TEST_DATABASE_URL ?? "postgres://rebell:dev@localhost:5432/postgres");
  u.pathname = `/${t.name}`;
  u.username = "rebell_api";
  u.password = "test-api";
  return u.toString();
}

function totp(base32: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of base32.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => Number.parseInt(b, 2)));
  const zaehler = Buffer.alloc(8);
  zaehler.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const h = createHmac("sha1", key).update(zaehler).digest();
  const o = h[h.length - 1]! & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

const cookieAus = (r: { headers: Record<string, unknown> }) =>
  ([] as string[]).concat((r.headers["set-cookie"] as string | string[]) ?? []).map((c) => c.split(";")[0]).join("; ");

const eingabe = (email: string, mehr: Record<string, unknown> = {}) => ({
  vorname: "Anna", name: "Muster", email, passwort: PASSWORT, unternehmen: "Muster Treuhand GmbH", rechtsform: "gmbh",
  strasse: "Bahnhofstrasse", strasseNr: "12a", plz: "8001", ort: "Zürich", land: "CH", ...mehr,
});
const registrieren = (email: string, mehr: Record<string, unknown> = {}) => app.inject({ method: "POST", url: "/v1/registrierungen", payload: eingabe(email, mehr) });
// Better Auth bremst Anmeldeversuche pro Absenderadresse; im Test kommt jeder Versuch von einer anderen Adresse
let absender = 0;
const anmelden = (email: string, passwort = PASSWORT) =>
  app.inject({ method: "POST", url: "/v1/auth/sign-in/email", headers: { "x-forwarded-for": `10.9.${Math.floor(++absender / 250)}.${absender % 250}` }, payload: { email, password: passwort } });
const stand = (email: string, passwort = PASSWORT) => app.inject({ method: "POST", url: "/v1/registrierungen/stand", payload: { email, passwort } });
const adminRuf = (methode: "GET" | "POST", url: string, cookie: string, payload?: unknown) =>
  app.inject({ method: methode, url, headers: { cookie, ...(methode === "POST" ? { origin: BASIS } : {}) }, ...(payload !== undefined ? { payload } : {}) });
/** Token aus dem Link der letzten Bestätigungsmail an diese Adresse */
function tokenAus(email: string): string {
  const m = post.gesendet.filter((n) => n.an === email && n.betreff.includes("bestätige")).at(-1);
  if (!m) throw new Error(`keine Bestätigungsmail an ${email}`);
  return /\/registrieren\/bestaetigen#token=([\w-]+)/.exec(m.text)![1]!;
}
const bestaetigen = (token: string) => app.inject({ method: "POST", url: "/v1/registrierungen/bestaetigen", payload: { token } });
const offene = async () => (await adminRuf("GET", "/v1/admin/registrierungen", adminCookie)).json() as { id: string; email: string; unternehmen: string }[];

beforeAll(async () => {
  t = await testDatenbank();
  await t.admin.query("select * from rebell.mandant_eroeffnen('Betreiber', 'Betreiber GmbH', 'gmbh', 'Reto', $1)", [ADMIN]);
  await t.admin.query("select * from rebell.mandant_eroeffnen('Fremd', 'Fremd AG', 'ag', 'Fremde Inhaberin', $1)", [FREMD]);
  pool = authPool(apiUrl());
  const auth = authErstellen({ pool, basisUrl: BASIS, geheimnis: "testgeheimnis-".repeat(4) });
  app = await bauen({ rebell: new Rebell(t.api), auth, sitzung: sitzungAus(auth, pool), post, registrierungGrenze: 1000 });
  await mcpAnbinden(app, { basisUrl: BASIS, auth, pool });
  adminCookie = cookieAus(await app.inject({ method: "POST", url: "/v1/auth/sign-up/email", payload: { email: ADMIN, password: PASSWORT, name: "Reto" } }));
  fremdCookie = cookieAus(await app.inject({ method: "POST", url: "/v1/auth/sign-up/email", payload: { email: FREMD, password: PASSWORT, name: "Fremde Inhaberin" } }));
  await t.admin.query("select rebell.super_admin_eintragen($1)", [ADMIN]);
}, 60_000);

afterAll(async () => {
  await app?.close();
  await pool?.end();
  await t?.ende();
});

describe("F11 Registrieren", () => {
  it("AK1: alle elf Felder sind Pflicht, Passwort mindestens 12 Zeichen, Land aus der Liste, PLZ Schweiz vier Ziffern", async () => {
    for (const feld of ["vorname", "name", "email", "passwort", "unternehmen", "rechtsform", "strasse", "strasseNr", "plz", "ort", "land"]) {
      const e: Record<string, unknown> = eingabe("pflicht@neu.test");
      delete e[feld];
      const r = await app.inject({ method: "POST", url: "/v1/registrierungen", payload: e });
      expect(r.statusCode, feld).toBe(400);
      const leer = await registrieren("pflicht@neu.test", { [feld]: feld === "land" || feld === "rechtsform" ? "" : "   " });
      expect(leer.statusCode, `${feld} leer`).toBe(400);
    }
    expect((await registrieren("pflicht@neu.test", { passwort: "nur-11-lang" })).statusCode).toBe(400);
    expect((await registrieren("pflicht@neu.test", { land: "XX" })).statusCode).toBe(400);
    expect((await registrieren("pflicht@neu.test", { rechtsform: "verein" })).statusCode).toBe(400);
    expect((await registrieren("pflicht@neu.test", { plz: "80010" })).statusCode).toBe(400);
    expect((await registrieren("keine-adresse", {})).statusCode).toBe(400);
    expect(post.gesendet).toHaveLength(0);
    // Ausland: PLZ frei
    expect((await registrieren("ausland@neu.test", { land: "DE", plz: "80331", ort: "München" })).statusCode).toBe(202);
  });

  it("AK2/AK3: Bestätigungsmail mit Link; vorher keine Anmeldung, die Seite sagt «E-Mail noch nicht bestätigt»", async () => {
    post.gesendet.length = 0;
    const r = await registrieren("Anna@Neu.Test");
    expect(r.statusCode).toBe(202);
    expect(post.gesendet).toHaveLength(1);
    expect(post.gesendet[0]!.an).toBe("anna@neu.test");
    expect(post.gesendet[0]!.text).toContain(`${BASIS}/registrieren/bestaetigen#token=`);
    expect(post.gesendet[0]!.text).toContain("24 Stunden");
    expect((await anmelden("anna@neu.test")).statusCode).toBeGreaterThanOrEqual(400);
    expect((await stand("anna@neu.test")).json().status).toBe("email_unbestaetigt");
    // ohne das richtige Passwort verrät der Stand nichts
    expect((await stand("anna@neu.test", "falsches-Passwort-2026")).statusCode).toBe(404);
    expect((await stand("niemand@neu.test")).statusCode).toBe(404);
    // in der Datenbank liegt nur der Hash von Passwort und Token
    const z = (await t.admin.query("select passwort_hash, token_hash from rebell.registrierung where email = 'anna@neu.test'")).rows[0];
    expect(z.passwort_hash).not.toContain(PASSWORT);
    expect(z.token_hash).not.toBe(tokenAus("anna@neu.test"));
  });

  it("AK2: Link gilt 24 Stunden und nur einmal; die Mail lässt sich neu anfordern", async () => {
    const alt = tokenAus("anna@neu.test");
    // abgelaufen
    await t.admin.query("update rebell.registrierung set token_gueltig_bis = now() - interval '1 minute' where email = 'anna@neu.test'");
    const abgelaufen = await bestaetigen(alt);
    expect(abgelaufen.statusCode).toBe(410);
    expect(abgelaufen.json().code).toBe("link_ungueltig");
    // neu anfordern: neuer Link, der alte gilt nicht mehr
    const neu = await app.inject({ method: "POST", url: "/v1/registrierungen/bestaetigung-neu", payload: { email: "anna@neu.test" } });
    expect(neu.statusCode).toBe(202);
    const token = tokenAus("anna@neu.test");
    expect(token).not.toBe(alt);
    expect((await bestaetigen(alt)).statusCode).toBe(410);
    // unbekannte Adresse: gleiche Antwort, keine Mail
    const vorher = post.gesendet.length;
    expect((await app.inject({ method: "POST", url: "/v1/registrierungen/bestaetigung-neu", payload: { email: "niemand@neu.test" } })).statusCode).toBe(202);
    expect(post.gesendet).toHaveLength(vorher);
    expect((await bestaetigen("x".repeat(43))).statusCode).toBe(410);
    // gültig, danach verbraucht
    const ok = await bestaetigen(token);
    expect(ok.statusCode).toBe(200);
    expect(ok.json().status).toBe("bestaetigt");
    expect((await bestaetigen(token)).statusCode).toBe(410);
  });

  it("AK3/AK6: nach der Bestätigung «Wartet auf Genehmigung», Hinweis-Mail an den Super-Admin", async () => {
    expect((await anmelden("anna@neu.test")).statusCode).toBeGreaterThanOrEqual(400);
    expect((await stand("anna@neu.test")).json().status).toBe("wartet_auf_genehmigung");
    await expect.poll(() => post.gesendet.filter((n) => n.an === ADMIN && n.betreff.includes("wartet auf Genehmigung")).length).toBe(1);
    expect(post.gesendet.find((n) => n.an === ADMIN)!.text).toContain(`${BASIS}/admin`);
  });

  it("AK7: Super-Admin-Seite nur für Super-Admins und nur mit Zwei-Faktor", async () => {
    // ohne Anmeldung
    expect((await app.inject({ method: "GET", url: "/v1/admin/registrierungen" })).statusCode).toBe(401);
    // anderer Benutzer (Inhaberin eines anderen Mandanten)
    const fremd = await adminRuf("GET", "/v1/admin/registrierungen", fremdCookie);
    expect(fremd.statusCode).toBe(403);
    expect(fremd.json().code).toBe("keine_berechtigung");
    expect((await adminRuf("GET", "/v1/admin/ich", fremdCookie)).json()).toEqual({ superAdmin: false, zweiFaktor: false });
    // Super-Admin ohne Zwei-Faktor
    const ohne = await adminRuf("GET", "/v1/admin/registrierungen", adminCookie);
    expect(ohne.statusCode).toBe(403);
    expect(ohne.json().code).toBe("zwei_faktor_noetig");
    expect((await adminRuf("GET", "/v1/admin/ich", adminCookie)).json()).toEqual({ superAdmin: true, zweiFaktor: false });
    const id = (await t.admin.query("select id from rebell.registrierung where email = 'anna@neu.test'")).rows[0].id;
    expect((await adminRuf("POST", `/v1/admin/registrierungen/${id}/genehmigen`, adminCookie)).json().code).toBe("zwei_faktor_noetig");
    expect((await adminRuf("POST", `/v1/admin/registrierungen/${id}/genehmigen`, fremdCookie)).statusCode).toBe(403);
    expect((await adminRuf("POST", `/v1/admin/registrierungen/${id}/ablehnen`, fremdCookie, {})).statusCode).toBe(403);

    // Zwei-Faktor einschalten und neu anmelden
    const ein = await app.inject({ method: "POST", url: "/v1/auth/two-factor/enable", headers: { cookie: adminCookie }, payload: { password: PASSWORT } });
    const geheimnis = new URL(ein.json().totpURI).searchParams.get("secret")!;
    expect((await app.inject({ method: "POST", url: "/v1/auth/two-factor/verify-totp", headers: { cookie: adminCookie }, payload: { code: totp(geheimnis) } })).statusCode).toBe(200);
    const an = await anmelden(ADMIN);
    const code = await app.inject({ method: "POST", url: "/v1/auth/two-factor/verify-totp", headers: { cookie: cookieAus(an) }, payload: { code: totp(geheimnis) } });
    adminCookie = cookieAus(code);
    expect((await adminRuf("GET", "/v1/admin/ich", adminCookie)).json()).toEqual({ superAdmin: true, zweiFaktor: true });
    expect((await adminRuf("GET", "/v1/admin/registrierungen", adminCookie)).statusCode).toBe(200);
    // Schreiben nur von der eigenen Herkunft (CSRF)
    const csrf = await app.inject({ method: "POST", url: `/v1/admin/registrierungen/${id}/genehmigen`, headers: { cookie: adminCookie, origin: "https://boese.example" } });
    expect(csrf.json().code).toBe("fremde_herkunft");
  });

  it("AK4: die Liste zeigt nur Registrierungen mit bestätigter E-Mail, mit allen Angaben, die älteste zuoberst", async () => {
    await registrieren("bruno@neu.test", { vorname: "Bruno", unternehmen: "Bruno Einzelfirma" });
    await registrieren("carla@neu.test", { vorname: "Carla", unternehmen: "Carla AG" });
    expect((await bestaetigen(tokenAus("carla@neu.test"))).statusCode).toBe(200);
    const liste = await offene();
    expect(liste.map((r) => r.email)).toEqual(["anna@neu.test", "carla@neu.test"]);
    expect(liste[0]).toMatchObject({
      vorname: "Anna", name: "Muster", email: "anna@neu.test", unternehmen: "Muster Treuhand GmbH", rechtsform: "gmbh",
      strasse: "Bahnhofstrasse", strasseNr: "12a", plz: "8001", ort: "Zürich", land: "CH",
    });
    expect(Date.parse((liste[0] as never as { bestaetigtAm: string }).bestaetigtAm)).not.toBeNaN();
    expect(JSON.stringify(liste)).not.toContain("passwort");
  });

  it("AK5/AK8: Genehmigen legt Mandant, Unternehmen und Inhaber an; Mail «freigeschaltet»; Anmeldung geht; protokolliert", async () => {
    const id = (await offene()).find((r) => r.email === "anna@neu.test")!.id;
    const r = await adminRuf("POST", `/v1/admin/registrierungen/${id}/genehmigen`, adminCookie);
    expect(r.statusCode).toBe(200);
    expect(r.json().status).toBe("genehmigt");
    expect(post.gesendet.some((n) => n.an === "anna@neu.test" && n.betreff.includes("freigeschaltet"))).toBe(true);
    expect((await offene()).map((x) => x.email)).toEqual(["carla@neu.test"]);
    // zweimal genehmigen geht nicht
    expect((await adminRuf("POST", `/v1/admin/registrierungen/${id}/genehmigen`, adminCookie)).statusCode).toBe(409);

    const an = await anmelden("anna@neu.test");
    expect(an.statusCode).toBe(200);
    const cookie = cookieAus(an);
    const u = (await app.inject({ method: "GET", url: "/v1/unternehmen", headers: { cookie } })).json();
    expect(u).toHaveLength(1);
    expect(u[0]).toMatchObject({ name: "Muster Treuhand GmbH", strasse: "Bahnhofstrasse", strasse_nr: "12a", plz: "8001", ort: "Zürich", land: "CH", rechtsform: "gmbh", eingerichtet: false });
    expect(u[0].id).toBe(r.json().unternehmenId);
    // falsches Passwort bleibt falsch; der Hash der Registrierung ist gelöscht
    expect((await anmelden("anna@neu.test", "falsches-Passwort-2026")).statusCode).toBeGreaterThanOrEqual(400);
    const reg = (await t.admin.query("select status, passwort_hash, mandant_id from rebell.registrierung where id = $1", [id])).rows[0];
    expect(reg).toMatchObject({ status: "genehmigt", passwort_hash: null, mandant_id: r.json().mandantId });
    // Rolle Inhaber, eigener Mandant
    const rolle = (await t.admin.query("select b.rolle from rebell.berechtigung b join rebell.benutzer n on n.id = b.benutzer_id where n.email = 'anna@neu.test'")).rows;
    expect(rolle).toEqual([{ rolle: "inhaber" }]);
    // Protokoll: wer, wann, welche Registrierung
    const p = (await t.admin.query("select * from rebell.betreiber_protokoll where registrierung_id = $1", [id])).rows;
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ handlung: "registrierung_genehmigt", benutzer_name: "Reto", mandant_id: r.json().mandantId });
    expect(p[0].zeitpunkt).toBeInstanceOf(Date);
    await expect(t.admin.query("update rebell.betreiber_protokoll set grund = 'x'")).rejects.toThrow(/protokoll_unveraenderbar/);
    await expect(t.admin.query("delete from rebell.betreiber_protokoll")).rejects.toThrow(/protokoll_unveraenderbar/);
  });

  it("Festlegung 2: beim ersten Anmelden wählt die Inhaberin Kontenplan, MWST und Geschäftsjahr (einmal)", async () => {
    const cookie = cookieAus(await anmelden("anna@neu.test"));
    const id = (await app.inject({ method: "GET", url: "/v1/unternehmen", headers: { cookie } })).json()[0].id;
    const kopf = (schluessel: string) => ({ cookie, origin: BASIS, "idempotency-key": schluessel });
    const ein = await app.inject({
      method: "POST", url: `/v1/unternehmen/${id}/einrichten`, headers: kopf("einrichten-1"),
      payload: { rechtsform: "gmbh", kontenplan: "schlank", mwstMethode: "effektiv", geschaeftsjahrBeginn: "2026-01-01" },
    });
    expect(ein.statusCode).toBe(204);
    const konten = (await app.inject({ method: "GET", url: `/v1/unternehmen/${id}/konten`, headers: { cookie } })).json();
    expect(konten.length).toBeGreaterThan(20);
    expect((await app.inject({ method: "GET", url: "/v1/unternehmen", headers: { cookie } })).json()[0]).toMatchObject({ rechtsform: "gmbh", mwst_methode: "effektiv", eingerichtet: true });
    const nochmal = await app.inject({
      method: "POST", url: `/v1/unternehmen/${id}/einrichten`, headers: kopf("einrichten-2"),
      payload: { rechtsform: "ag", kontenplan: "vollstaendig", geschaeftsjahrBeginn: "2026-01-01" },
    });
    expect(nochmal.statusCode).toBe(409);
    expect(nochmal.json().code).toBe("bereits_eingerichtet");
    // Mandantentrennung: die neue Inhaberin sieht nur ihr Unternehmen, die fremde Inhaberin sieht es nicht
    const fremd = (await app.inject({ method: "GET", url: "/v1/unternehmen", headers: { cookie: fremdCookie } })).json();
    expect(fremd.map((x: { name: string }) => x.name)).toEqual(["Fremd AG"]);
    expect((await app.inject({ method: "GET", url: `/v1/unternehmen/${id}/konten`, headers: { cookie: fremdCookie } })).statusCode).toBe(403);
  });

  it("AK5/AK8: Ablehnen mit Begründung: Absage per Mail, es entsteht nichts, protokolliert", async () => {
    const id = (await offene()).find((r) => r.email === "carla@neu.test")!.id;
    const mandanten = (await t.admin.query("select count(*)::int as n from rebell.mandant")).rows[0].n;
    const r = await adminRuf("POST", `/v1/admin/registrierungen/${id}/ablehnen`, adminCookie, { begruendung: "Angaben unvollständig" });
    expect(r.statusCode).toBe(200);
    const absage = post.gesendet.find((n) => n.an === "carla@neu.test" && n.betreff.includes("nicht freigeschaltet"));
    expect(absage?.text).toContain("Angaben unvollständig");
    expect((await t.admin.query("select count(*)::int as n from rebell.mandant")).rows[0].n).toBe(mandanten);
    expect((await t.admin.query("select 1 from rebell.benutzer where email = 'carla@neu.test'")).rowCount).toBe(0);
    expect((await anmelden("carla@neu.test")).statusCode).toBeGreaterThanOrEqual(400);
    expect(await offene()).toEqual([]);
    const p = (await t.admin.query("select handlung, grund, benutzer_name from rebell.betreiber_protokoll where registrierung_id = $1", [id])).rows;
    expect(p).toEqual([{ handlung: "registrierung_abgelehnt", grund: "Angaben unvollständig", benutzer_name: "Reto" }]);
    expect((await adminRuf("POST", `/v1/admin/registrierungen/${id}/genehmigen`, adminCookie)).statusCode).toBe(409);
    // nach einer Absage ist eine neue Registrierung möglich; ohne Begründung ablehnen geht auch
    expect((await registrieren("carla@neu.test")).statusCode).toBe(202);
    expect((await bestaetigen(tokenAus("carla@neu.test"))).statusCode).toBe(200);
    const neu = (await offene())[0]!.id;
    expect((await adminRuf("POST", `/v1/admin/registrierungen/${neu}/ablehnen`, adminCookie, {})).statusCode).toBe(200);
  });

  it("AK9: schon verwendete Adresse führt zu keinem zweiten Konto, und die Seite verrät es nicht", async () => {
    post.gesendet.length = 0;
    const vorher = (await t.admin.query("select count(*)::int as n from rebell.registrierung")).rows[0].n;
    // bestehendes Konto (genehmigt) und eingeladenes Konto
    for (const email of ["anna@neu.test", "ANNA@neu.test", FREMD]) {
      const r = await registrieren(email);
      expect(r.statusCode).toBe(202);
      expect(r.json()).toEqual({ status: "bestaetigung_gesendet" });
    }
    expect((await t.admin.query("select count(*)::int as n from rebell.registrierung")).rows[0].n).toBe(vorher);
    // keine Bestätigungsmail, nur der Hinweis an die Inhaberin der Adresse
    await expect.poll(() => post.gesendet.length).toBe(3);
    expect(post.gesendet.every((n) => n.betreff.includes("gibt es schon ein Konto"))).toBe(true);
    // wartende Registrierung: ebenfalls kein zweiter Eintrag
    await registrieren("dora@neu.test");
    expect((await bestaetigen(tokenAus("dora@neu.test"))).statusCode).toBe(200);
    expect((await registrieren("dora@neu.test")).statusCode).toBe(202);
    expect((await t.admin.query("select count(*)::int as n from rebell.registrierung where email = 'dora@neu.test'")).rows[0].n).toBe(1);
    // zwei unbestätigte Versuche: jeder Link bestätigt nur seine eigenen Angaben, der andere verfällt
    await registrieren("emil@neu.test", { unternehmen: "Erster Versuch" });
    const erster = tokenAus("emil@neu.test");
    await registrieren("emil@neu.test", { unternehmen: "Zweiter Versuch" });
    expect((await bestaetigen(erster)).statusCode).toBe(200);
    expect((await bestaetigen(tokenAus("emil@neu.test"))).statusCode).toBe(410);
    expect((await offene()).find((r) => r.email === "emil@neu.test")!.unternehmen).toBe("Erster Versuch");
    // höchstens drei unbestätigte Versuche pro Adresse und Tag
    post.gesendet.length = 0;
    for (let i = 0; i < 5; i++) expect((await registrieren("flut@neu.test")).statusCode).toBe(202);
    expect(post.gesendet.filter((n) => n.an === "flut@neu.test")).toHaveLength(3);
  });

  it("Rechtsform «Andere» (Reto 10.12.2026): wählbar und überall wie eine GmbH behandelt", async () => {
    const formen = ["andere"] as const;
    for (const f of formen) {
      expect(kontenFuer(f, "schlank")).toEqual(kontenFuer("gmbh", "schlank"));
      expect(kontenFuer(f, "vollstaendig")).toEqual(kontenFuer("gmbh", "vollstaendig"));
    }
    expect(kontenFuer("einzelfirma", "vollstaendig")).not.toEqual(kontenFuer("gmbh", "vollstaendig"));
    // Registrieren mit «Andere», genehmigen, einrichten: Kontenplan wie bei der GmbH
    expect((await registrieren("verein@neu.test", { unternehmen: "Turnverein Muster", rechtsform: "andere" })).statusCode).toBe(202);
    expect((await bestaetigen(tokenAus("verein@neu.test"))).statusCode).toBe(200);
    const reg = (await offene()).find((r) => r.email === "verein@neu.test")!;
    expect(reg).toMatchObject({ rechtsform: "andere" });
    expect((await adminRuf("POST", `/v1/admin/registrierungen/${reg.id}/genehmigen`, adminCookie)).statusCode).toBe(200);
    const cookie = cookieAus(await anmelden("verein@neu.test"));
    const u = (await app.inject({ method: "GET", url: "/v1/unternehmen", headers: { cookie } })).json()[0];
    expect(u).toMatchObject({ rechtsform: "andere", eingerichtet: false });
    const ein = await app.inject({
      method: "POST", url: `/v1/unternehmen/${u.id}/einrichten`, headers: { cookie, origin: BASIS, "idempotency-key": "einrichten-verein-1" },
      payload: { rechtsform: "andere", kontenplan: "schlank", geschaeftsjahrBeginn: "2026-01-01" },
    });
    expect(ein.statusCode).toBe(204);
    const konten = (await app.inject({ method: "GET", url: `/v1/unternehmen/${u.id}/konten`, headers: { cookie } })).json() as { nummer: string }[];
    expect(konten.map((k) => k.nummer).sort()).toEqual(kontenFuer("gmbh", "schlank").map((k) => k.nummer).sort());
  });

  it("AK10: Genehmigen nur für Super-Admins mit Sitzung: nicht mit API-Schlüssel, nicht über MCP", async () => {
    const mitSchluessel = await app.inject({ method: "GET", url: "/v1/admin/registrierungen", headers: { authorization: "Bearer rbl_unbekannt_0123456789" } });
    expect(mitSchluessel.statusCode).toBe(403);
    const werkzeuge = await app.inject({
      method: "POST", url: "/mcp", headers: { authorization: "Bearer rbl_unbekannt_0123456789", accept: "application/json, text/event-stream" },
      payload: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    });
    expect(werkzeuge.body).not.toMatch(/registrierung|genehmig/i);
    const doku = (await app.inject({ method: "GET", url: "/v1/openapi.json" })).json();
    expect(Object.keys(doku.paths)).toEqual(expect.arrayContaining(["/v1/registrierungen", "/v1/admin/registrierungen/{registrierungId}/genehmigen", "/v1/admin/registrierungen/{registrierungId}/ablehnen"]));
  });

  it("Fachregel Datenschutz: abgelehnte und nie bestätigte Registrierungen werden nach 30 Tagen gelöscht", async () => {
    await t.admin.query("update rebell.registrierung set entschieden_am = now() - interval '31 days' where status = 'abgelehnt' and email = 'carla@neu.test'");
    await t.admin.query("update rebell.registrierung set erstellt_am = now() - interval '31 days' where status = 'unbestaetigt' and email = 'bruno@neu.test'");
    const n = await registrierungenAufraeumen(t.api);
    expect(n).toBe(3);
    const rest = (await t.admin.query("select email, status from rebell.registrierung where email in ('carla@neu.test', 'bruno@neu.test', 'anna@neu.test', 'dora@neu.test') order by email")).rows;
    expect(rest).toEqual([{ email: "anna@neu.test", status: "genehmigt" }, { email: "dora@neu.test", status: "bestaetigt" }]);
  });

  it("Versand fällt aus: die Registrierung meldet es, und die Mail lässt sich später neu anfordern", async () => {
    post.ausfall = true;
    const r = await registrieren("gina@neu.test");
    expect(r.statusCode).toBe(503);
    expect(r.json().code).toBe("post_fehler");
    post.ausfall = false;
    expect((await app.inject({ method: "POST", url: "/v1/registrierungen/bestaetigung-neu", payload: { email: "gina@neu.test" } })).statusCode).toBe(202);
    expect((await bestaetigen(tokenAus("gina@neu.test"))).statusCode).toBe(200);
  });

  it("Bremse: zu viele öffentliche Aufrufe von derselben Adresse werden abgewiesen", async () => {
    const auth = authErstellen({ pool, basisUrl: BASIS, geheimnis: "testgeheimnis-".repeat(4) });
    const klein = await bauen({ rebell: new Rebell(t.api), auth, post: new TestPost(), registrierungGrenze: 3 });
    const ruf = (ip: string) => klein.inject({ method: "POST", url: "/v1/registrierungen/stand", headers: { "x-forwarded-for": `1.1.1.1, ${ip}` }, payload: { email: "x@y.test", passwort: "irgendein-Passwort" } });
    for (let i = 0; i < 3; i++) expect((await ruf("10.0.0.1")).statusCode).toBe(404);
    const zuViel = await ruf("10.0.0.1");
    expect(zuViel.statusCode).toBe(429);
    expect(zuViel.json().code).toBe("zu_viele_anfragen");
    expect((await ruf("10.0.0.2")).statusCode).toBe(404);
    await klein.close();
  });
});
