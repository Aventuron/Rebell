/**
 * Prüffälle der REST-API (F1 bis F4 über die API, Definition of Done "erreichbar über API").
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Rebell, schluesselHash } from "@rebell/db";
import { testDatenbank, type TestDb } from "@rebell/db/test";
import { bauen } from "./app.js";

let t: TestDb;
let app: FastifyInstance;
let rebell: Rebell;
let u1: string;
let fremdU: string;
let konto: Record<string, string>;
const SCHLUESSEL_DIREKT = "rbl_direkt_0123456789abcdef";
const SCHLUESSEL_ENTWURF = "rbl_entwurf_0123456789abcdef";
const SCHLUESSEL_FREMD = "rbl_fremd_0123456789abcdef";
let inhaberId: string;

async function mandant(name: string) {
  const r = await t.admin.query("select * from rebell.mandant_eroeffnen($1, $2, 'gmbh', $3, $4)", [name, `${name} GmbH`, "Inhaber", `i@${name}.test`]);
  return r.rows[0] as { mandant_id: string; unternehmen_id: string; benutzer_id: string };
}

async function schluessel(benutzerId: string, unternehmenId: string, klartext: string, direkt: boolean) {
  await rebell.als({ typ: "benutzer", benutzerId }, "api", async (trx, k) => {
    const s = await trx
      .insertInto("rebell.api_schluessel")
      .values({ mandant_id: k.mandantId, bezeichnung: klartext, praefix: klartext.slice(0, 8), hash: schluesselHash(klartext), direkt_buchen: direkt, agent_name: "Testagent" })
      .returning("id")
      .executeTakeFirstOrThrow();
    await trx.insertInto("rebell.api_schluessel_berechtigung").values({ mandant_id: k.mandantId, api_schluessel_id: s.id, unternehmen_id: unternehmenId, rolle: "buchhalter" }).execute();
  });
}

const kopf = (s: string, idem?: string) => ({ authorization: `Bearer ${s}`, ...(idem ? { "idempotency-key": idem } : {}) });
let zaehler = 0;
const neuerSchluessel = () => `test-${Date.now()}-${zaehler++}`;

beforeAll(async () => {
  t = await testDatenbank();
  rebell = new Rebell(t.api);
  const a = await mandant("alpha");
  const b = await mandant("beta");
  inhaberId = a.benutzer_id;
  fremdU = b.unternehmen_id;
  app = await bauen({ rebell, sitzung: async (req) => (req.headers["x-test-benutzer"] as string) ?? null });
  // Unternehmen über die API anlegen (als Inhaber per Sitzung)
  const r = await app.inject({
    method: "POST",
    url: "/v1/unternehmen",
    headers: { "x-test-benutzer": inhaberId, "idempotency-key": "anlegen-0001" },
    payload: { name: "API GmbH", rechtsform: "gmbh", kontenplan: "schlank", mwstMethode: "effektiv" },
  });
  expect(r.statusCode).toBe(201);
  u1 = r.json().id;
  const gj = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/geschaeftsjahre`, headers: { "x-test-benutzer": inhaberId, "idempotency-key": "gj-2026-0001" }, payload: { beginn: "2026-01-01" } });
  expect(gj.statusCode).toBe(201);
  await schluessel(inhaberId, u1, SCHLUESSEL_DIREKT, true);
  await schluessel(inhaberId, u1, SCHLUESSEL_ENTWURF, false);
  await schluessel(b.benutzer_id, fremdU, SCHLUESSEL_FREMD, true);
  const k = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/konten`, headers: kopf(SCHLUESSEL_DIREKT) });
  konto = Object.fromEntries(k.json().map((x: { nummer: string; id: string }) => [x.nummer, x.id]));
}, 60_000);

afterAll(async () => {
  await app?.close();
  await t?.ende();
});

const buchung = (betrag = "250.00", datum = "2026-05-10") => ({
  datum,
  text: "Beratung bar",
  zeilen: [
    { kontoId: konto["1000"], seite: "S", betrag },
    { kontoId: konto["3400"], seite: "H", betrag },
  ],
});

describe("Anmeldung und Rechte", () => {
  it("ohne Anmeldung: 401 als Problem Details", async () => {
    const r = await app.inject({ method: "GET", url: "/v1/unternehmen" });
    expect(r.statusCode).toBe(401);
    expect(r.headers["content-type"]).toContain("application/problem+json");
    expect(r.json()).toMatchObject({ status: 401, code: "nicht_angemeldet" });
  });

  it("Sprint 4: Favoriten gehören dem Benutzer; setzen, wiederholen, entfernen; nicht für Schlüssel", async () => {
    const ich = { "x-test-benutzer": inhaberId };
    expect((await app.inject({ method: "GET", url: "/v1/favoriten", headers: ich })).json()).toEqual([]);
    expect((await app.inject({ method: "PUT", url: "/v1/favoriten/journal", headers: ich })).json()).toEqual(["journal"]);
    expect((await app.inject({ method: "PUT", url: "/v1/favoriten/bilanz", headers: ich })).json()).toEqual(["journal", "bilanz"]);
    expect((await app.inject({ method: "PUT", url: "/v1/favoriten/journal", headers: ich })).json()).toEqual(["journal", "bilanz"]);
    expect((await app.inject({ method: "DELETE", url: "/v1/favoriten/journal", headers: ich })).json()).toEqual(["bilanz"]);
    expect((await app.inject({ method: "PUT", url: "/v1/favoriten/Nicht%20gut", headers: ich })).statusCode).toBe(400);
    const schluessel = await app.inject({ method: "GET", url: "/v1/favoriten", headers: kopf(SCHLUESSEL_DIREKT) });
    expect(schluessel.statusCode).toBe(403);
    expect((await app.inject({ method: "GET", url: "/v1/favoriten" })).statusCode).toBe(401);
    expect((await app.inject({ method: "DELETE", url: "/v1/favoriten/bilanz", headers: ich })).json()).toEqual([]);
  });

  it("Sprint 5: Inhaber ändert Rechtsform und Adresse des Unternehmens; Prüfungen wie bei der Registrierung", async () => {
    const ich = (idem: string) => ({ "x-test-benutzer": inhaberId, "idempotency-key": idem });
    const url = `/v1/unternehmen/${u1}`;
    const r = await app.inject({ method: "PATCH", url, headers: ich("s5-adresse-0001"), payload: { strasse: " Bahnhofstrasse ", strasseNr: "12a", plz: "8001", ort: "Zürich", land: "CH" } });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ name: "API GmbH", rechtsform: "gmbh", strasse: "Bahnhofstrasse", strasse_nr: "12a", plz: "8001", ort: "Zürich", land: "CH" });
    const liste = await app.inject({ method: "GET", url: "/v1/unternehmen", headers: { "x-test-benutzer": inhaberId } });
    expect(liste.json().find((u: { id: string }) => u.id === u1)).toMatchObject({ strasse: "Bahnhofstrasse", ort: "Zürich", land: "CH" });
    // nur das genannte Feld ändert sich
    const nurOrt = await app.inject({ method: "PATCH", url, headers: ich("s5-adresse-0002"), payload: { ort: "Winterthur" } });
    expect(nurOrt.json()).toMatchObject({ strasse: "Bahnhofstrasse", plz: "8001", ort: "Winterthur" });
    // ungültig: leer, zu lang, unbekanntes Land, unbekannte Rechtsform, unbekanntes Feld
    for (const [i, payload] of [{ plz: "80010" }, { plz: "80331", land: "CH" }, { ort: "   " }, { strasseNr: "x".repeat(21) }, { plz: "1234567890123" }, { land: "XX" }, { land: "ch" }, { rechtsform: "verein" }, { email: "a@b.ch" }].entries()) {
      const f = await app.inject({ method: "PATCH", url, headers: ich(`s5-ungueltig-${i}000`), payload });
      expect(f.statusCode, JSON.stringify(payload)).toBe(400);
    }
    // Ausland: PLZ frei; zurück in die Schweiz nur mit vierstelliger PLZ
    expect((await app.inject({ method: "PATCH", url, headers: ich("s5-ausland-0001"), payload: { land: "DE", plz: "80331" } })).statusCode).toBe(200);
    expect((await app.inject({ method: "PATCH", url, headers: ich("s5-ausland-0002"), payload: { land: "CH" } })).statusCode).toBe(400);
    expect((await app.inject({ method: "PATCH", url, headers: ich("s5-ausland-0003"), payload: { land: "CH", plz: "8001" } })).statusCode).toBe(200);
    // GraphQL liefert die Felder lesend
    const g = await app.inject({ method: "POST", url: "/v1/graphql", headers: kopf(SCHLUESSEL_DIREKT), payload: { query: "{ unternehmen { name rechtsform strasse strasseNr plz ort land uid mwstNummer } }" } });
    expect(g.json().data.unternehmen[0]).toMatchObject({ strasse: "Bahnhofstrasse", strasseNr: "12a", plz: "8001", ort: "Winterthur", land: "CH" });
    // die Änderung steht im Protokoll, mit Absender
    const p = await t.admin.query("select absender_typ, absender_id, vorher ->> 'ort' as vorher, nachher ->> 'ort' as nachher from rebell.aenderung where tabelle = 'unternehmen' and datensatz_id = $1 and vorher ->> 'ort' = 'Zürich' and nachher ->> 'ort' <> 'Zürich'", [u1]);
    expect(p.rows[0]).toEqual({ absender_typ: "benutzer", absender_id: inhaberId, vorher: "Zürich", nachher: "Winterthur" });
  });

  it("Sprint 5: Rechtsform ist jederzeit änderbar, auch nach Buchungen; am Kontenplan ändert sich nichts", async () => {
    const ich = (idem: string) => ({ "x-test-benutzer": inhaberId, "idempotency-key": idem });
    const neu = await app.inject({ method: "POST", url: "/v1/unternehmen", headers: ich("s5-rf-anlegen-1"), payload: { name: "Wechsel GmbH", rechtsform: "gmbh", kontenplan: "schlank" } });
    const u = neu.json().id as string;
    await app.inject({ method: "POST", url: `/v1/unternehmen/${u}/geschaeftsjahre`, headers: ich("s5-rf-gj-00001"), payload: { beginn: "2026-01-01" } });
    // «bebucht» ändert mit der Buchung unten und gehört nicht zum Vergleich
    const konten = async () =>
      ((await app.inject({ method: "GET", url: `/v1/unternehmen/${u}/konten`, headers: { "x-test-benutzer": inhaberId } })).json() as { nummer: string; id: string; bebucht?: boolean }[]).map(
        ({ bebucht: _bebucht, ...k }) => k,
      );
    const vorher = await konten();
    expect(vorher.some((k) => k.nummer === "2850")).toBe(false);
    const id = (n: string) => vorher.find((k) => k.nummer === n)!.id;
    const b = await app.inject({
      method: "POST", url: `/v1/unternehmen/${u}/buchungen`, headers: ich("s5-rf-buchung-1"),
      payload: { datum: "2026-03-01", text: "Einlage", buchen: true, zeilen: [{ kontoId: id("1000"), seite: "S", betrag: "100.00" }, { kontoId: id("2800"), seite: "H", betrag: "100.00" }] },
    });
    expect(b.json().status).toBe("gebucht");
    const r = await app.inject({ method: "PATCH", url: `/v1/unternehmen/${u}`, headers: ich("s5-rf-wechsel-1"), payload: { rechtsform: "einzelfirma" } });
    expect(r.statusCode).toBe(200);
    expect(r.json().rechtsform).toBe("einzelfirma");
    const nachher = await konten();
    // der Kontenplan ist genau derselbe: nichts gelöscht, nichts ergänzt (Entscheid Reto)
    expect(nachher).toEqual(vorher);
    // zurück und zu einer anderen Kapitalgesellschaft: ebenfalls ohne Änderung am Kontenplan
    for (const [i, rechtsform] of ["ag", "andere", "gmbh"].entries()) {
      expect((await app.inject({ method: "PATCH", url: `/v1/unternehmen/${u}`, headers: ich(`s5-rf-zurueck-${i}`), payload: { rechtsform } })).json().rechtsform).toBe(rechtsform);
    }
    expect(await konten()).toEqual(vorher);
  });

  it("Sprint 5: nur der Inhaber ändert das Unternehmen; kein Schlüssel, kein fremder Mandant", async () => {
    const url = `/v1/unternehmen/${u1}`;
    expect((await app.inject({ method: "PATCH", url, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: { ort: "Basel" } })).statusCode).toBe(403);
    expect((await app.inject({ method: "PATCH", url, headers: kopf(SCHLUESSEL_FREMD, neuerSchluessel()), payload: { ort: "Basel" } })).statusCode).toBe(403);
    expect((await app.inject({ method: "PATCH", url, payload: { ort: "Basel" } })).statusCode).toBe(401);
    const r = await t.admin.query("select ort from rebell.unternehmen where id = $1", [u1]);
    expect(r.rows[0].ort).not.toBe("Basel");
  });

  it("Sprint 5: Profil lesen und ändern; Anzeigename folgt; E-Mail nicht änderbar; nicht für Schlüssel", async () => {
    const ich = { "x-test-benutzer": inhaberId };
    // Konto ohne Registrierung: der Anzeigename wird als Vorschlag geteilt
    expect((await app.inject({ method: "GET", url: "/v1/profil", headers: ich })).json()).toEqual({ vorname: "", name: "Inhaber", email: "i@alpha.test", emailNeu: null, ansicht: "system", dichte: "uebersichtlich" });
    const r = await app.inject({ method: "PUT", url: "/v1/profil", headers: ich, payload: { vorname: " Anna ", name: "Muster" } });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ vorname: "Anna", name: "Muster", email: "i@alpha.test", emailNeu: null, ansicht: "system", dichte: "uebersichtlich" });
    const b = await t.admin.query("select name, vorname, nachname, email from rebell.benutzer where id = $1", [inhaberId]);
    expect(b.rows[0]).toEqual({ name: "Anna Muster", vorname: "Anna", nachname: "Muster", email: "i@alpha.test" });
    const p = await t.admin.query("select absender_id, nachher ->> 'name' as name from rebell.aenderung where tabelle = 'benutzer' and datensatz_id = $1 order by zeitpunkt desc limit 1", [inhaberId]);
    expect(p.rows[0]).toEqual({ absender_id: inhaberId, name: "Anna Muster" });
    for (const payload of [{ vorname: "", name: "Muster" }, { vorname: "Anna", name: "  " }, { vorname: "x".repeat(101), name: "Muster" }, { vorname: "Anna" }, { vorname: "Anna", name: "Muster", email: "neu@alpha.test" }]) {
      expect((await app.inject({ method: "PUT", url: "/v1/profil", headers: ich, payload })).statusCode, JSON.stringify(payload)).toBe(400);
    }
    expect((await app.inject({ method: "GET", url: "/v1/profil", headers: kopf(SCHLUESSEL_DIREKT) })).statusCode).toBe(403);
    expect((await app.inject({ method: "PUT", url: "/v1/profil", headers: kopf(SCHLUESSEL_DIREKT), payload: { vorname: "A", name: "B" } })).statusCode).toBe(403);
    expect((await app.inject({ method: "GET", url: "/v1/profil" })).statusCode).toBe(401);
    // der Inhaber des anderen Mandanten ist unverändert
    const fremd = await t.admin.query("select name, vorname from rebell.benutzer where email = 'i@beta.test'");
    expect(fremd.rows[0]).toEqual({ name: "Inhaber", vorname: null });
    const g = await app.inject({ method: "POST", url: "/v1/graphql", headers: ich, payload: { query: "{ profil { vorname name email } }" } });
    expect(g.json().data.profil).toEqual({ vorname: "Anna", name: "Muster", email: "i@alpha.test" });
  });

  it("Sprint 8 AK5/AK6: Ansicht und Dichte gehören zur Person: lesen und ändern über REST, lesen über GraphQL, ungültige Werte abgelehnt", async () => {
    const ich = { "x-test-benutzer": inhaberId };
    const setzen = (payload: unknown, headers: Record<string, string> = ich) => app.inject({ method: "PUT", url: "/v1/profil", headers, payload: payload as object });
    // nur die Ansicht: Dichte und Namen bleiben
    const a = await setzen({ ansicht: "retro" });
    expect(a.statusCode).toBe(200);
    expect(a.json()).toMatchObject({ vorname: "Anna", name: "Muster", ansicht: "retro", dichte: "uebersichtlich" });
    // nur die Dichte: die Ansicht bleibt
    expect((await setzen({ dichte: "kompakt" })).json()).toMatchObject({ ansicht: "retro", dichte: "kompakt" });
    // alles zusammen, und zurück auf «wie mein Gerät»
    expect((await setzen({ vorname: "Anna", name: "Muster", ansicht: "system", dichte: "uebersichtlich" })).json()).toMatchObject({ ansicht: "system", dichte: "uebersichtlich" });
    expect((await setzen({ ansicht: "hell", dichte: "kompakt" })).json()).toMatchObject({ ansicht: "hell", dichte: "kompakt" });
    expect((await app.inject({ method: "GET", url: "/v1/profil", headers: ich })).json()).toMatchObject({ ansicht: "hell", dichte: "kompakt" });
    for (const payload of [{ ansicht: "dunkel" }, { dichte: "eng" }, { ansicht: "" }, { ansicht: null }, {}, { ansicht: "retro", vorname: "Anna" }, { ansicht: "retro", farbe: "blau" }]) {
      expect((await setzen(payload)).statusCode, JSON.stringify(payload)).toBe(400);
    }
    // nach den abgelehnten Versuchen unverändert
    const g = await app.inject({ method: "POST", url: "/v1/graphql", headers: ich, payload: { query: "{ profil { ansicht dichte } }" } });
    expect(g.json().data.profil).toEqual({ ansicht: "hell", dichte: "kompakt" });
    // die Änderung steht im Protokoll, mit der Person als Absender
    const p = await t.admin.query("select absender_id, nachher ->> 'ansicht' as ansicht from rebell.aenderung where tabelle = 'benutzer' and datensatz_id = $1 order by zeitpunkt desc limit 1", [inhaberId]);
    expect(p.rows[0]).toEqual({ absender_id: inhaberId, ansicht: "hell" });
    // nur die eigene Wahl: der Inhaber des anderen Mandanten ist unverändert, ein Schlüssel hat kein Profil, ohne Anmeldung nichts
    const fremd = await t.admin.query("select ansicht, dichte from rebell.benutzer where email = 'i@beta.test'");
    expect(fremd.rows[0]).toEqual({ ansicht: "system", dichte: "uebersichtlich" });
    expect((await setzen({ ansicht: "retro" }, kopf(SCHLUESSEL_DIREKT))).statusCode).toBe(403);
    expect((await app.inject({ method: "PUT", url: "/v1/profil", payload: { ansicht: "retro" } })).statusCode).toBe(401);
  });

  it("F1 AK1: ein Schlüssel sieht nur seine Unternehmen", async () => {
    const r = await app.inject({ method: "GET", url: "/v1/unternehmen", headers: kopf(SCHLUESSEL_DIREKT) });
    expect(r.json().map((u: { id: string }) => u.id)).toEqual([u1]);
    // Sprint 4: «inhaber» steuert das Menu; ein Schlüssel ist nie Inhaber, der Inhaber schon
    expect(r.json()[0].inhaber).toBe(false);
    const eigene = await app.inject({ method: "GET", url: "/v1/unternehmen", headers: { "x-test-benutzer": inhaberId } });
    expect(eigene.json().find((u: { id: string }) => u.id === u1).inhaber).toBe(true);
    const fremd = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/konten`, headers: kopf(SCHLUESSEL_FREMD) });
    expect(fremd.statusCode).toBe(403);
    expect(fremd.json().code).toBe("keine_berechtigung");
  });

  it("F1 AK4: Entwurfs-Schlüssel kann nicht direkt buchen", async () => {
    const r = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_ENTWURF, neuerSchluessel()), payload: { ...buchung(), buchen: true } });
    expect(r.statusCode).toBe(403);
    const e = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_ENTWURF, neuerSchluessel()), payload: buchung() });
    expect(e.statusCode).toBe(201);
    expect(e.json().status).toBe("entwurf");
  });

  it("eine Buchung kann nicht über das Unternehmen eines anderen Mandanten gelesen werden", async () => {
    const e = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: buchung() });
    const r = await app.inject({ method: "GET", url: `/v1/unternehmen/${fremdU}/buchungen/${e.json().id}`, headers: kopf(SCHLUESSEL_FREMD) });
    expect(r.statusCode).toBe(404);
  });
});

describe("F3 Buchen über die API", () => {
  it("Idempotency-Key ist Pflicht", async () => {
    const r = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT), payload: buchung() });
    expect(r.statusCode).toBe(400);
    expect(r.json().code).toBe("idempotenz_schluessel_fehlt");
  });

  it("AK2: derselbe Schlüssel zweimal ergibt dieselbe Buchung (201, dann 200)", async () => {
    const s = neuerSchluessel();
    const r1 = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, s), payload: { ...buchung(), buchen: true } });
    const r2 = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, s), payload: { ...buchung(), buchen: true } });
    expect(r1.statusCode).toBe(201);
    expect(r2.statusCode).toBe(200);
    expect(r2.json().id).toBe(r1.json().id);
    expect(r2.json().belegnummer).toBe(r1.json().belegnummer);
    const gleichzeitig = await Promise.all(
      Array.from({ length: 10 }, () => app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, "gleichzeitig-0001"), payload: buchung("3.00") })),
    );
    expect(new Set(gleichzeitig.map((r) => r.json().id)).size).toBe(1);
    expect(gleichzeitig.every((r) => r.statusCode === 200 || r.statusCode === 201)).toBe(true);
  });

  it("AK6: Fehler als Problem Details mit fachlichem Code", async () => {
    const r = await app.inject({
      method: "POST",
      url: `/v1/unternehmen/${u1}/buchungen`,
      headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()),
      payload: { ...buchung(), zeilen: [buchung().zeilen[0], { ...buchung().zeilen[1], betrag: "249.95" }], buchen: true },
    });
    expect(r.statusCode).toBe(422);
    expect(r.json()).toMatchObject({ code: "soll_ungleich_haben", status: 422, type: "https://rebell.ch/probleme/soll_ungleich_haben" });
    const z = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: { ...buchung(), zeilen: [{ ...buchung().zeilen[0], betrag: 250 }] } });
    expect(z.statusCode).toBe(400);
    expect(z.json().code).toBe("ungueltige_eingabe");
  });

  it("Entwurf ändern, buchen, stornieren, Protokoll lesen", async () => {
    const e = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: buchung("100.00") });
    const id = e.json().id;
    const p = await app.inject({ method: "PATCH", url: `/v1/unternehmen/${u1}/buchungen/${id}`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: { text: "Beratung Mai" } });
    expect(p.json().text).toBe("Beratung Mai");
    const g = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen/${id}/buchen`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()) });
    expect(g.statusCode).toBe(200);
    expect(g.json().status).toBe("gebucht");
    expect(g.json().belegnummer).toMatch(/^\d+$/);
    const nochmal = await app.inject({ method: "PATCH", url: `/v1/unternehmen/${u1}/buchungen/${id}`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: { text: "x" } });
    expect(nochmal.statusCode).toBe(409);
    expect(nochmal.json().code).toBe("buchung_unveraenderbar");
    const sk = neuerSchluessel();
    const s = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen/${id}/stornieren`, headers: kopf(SCHLUESSEL_DIREKT, sk), payload: {} });
    expect(s.statusCode).toBe(201);
    expect(s.json()).toMatchObject({ stornoVon: id, datum: "2026-05-10", status: "gebucht" });
    const s2 = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen/${id}/stornieren`, headers: kopf(SCHLUESSEL_DIREKT, sk), payload: {} });
    expect(s2.json().id).toBe(s.json().id);
    const prot = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/buchungen/${id}/protokoll`, headers: kopf(SCHLUESSEL_DIREKT) });
    const kopfZeilen = prot.json().filter((x: { tabelle: string }) => x.tabelle === "buchung");
    expect(kopfZeilen.map((x: { aktion: string }) => x.aktion)).toEqual(["anlegen", "aendern", "aendern", "aendern"]);
    expect(kopfZeilen[0].absender).toMatchObject({ typ: "api_schluessel", name: "Testagent" });
    expect(kopfZeilen[0].weg).toBe("api");
  });

  it("Liste mit Cursor", async () => {
    const r = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/buchungen?anzahl=2`, headers: kopf(SCHLUESSEL_DIREKT) });
    expect(r.json().eintraege).toHaveLength(2);
    expect(r.json().weiter).toBeTruthy();
    const r2 = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/buchungen?anzahl=2&nach=${r.json().weiter}`, headers: kopf(SCHLUESSEL_DIREKT) });
    expect(r2.json().eintraege[0].id > r.json().eintraege[1].id).toBe(true);
  });

  it("F6: Journal mit Zeilen (mitZeilen=true) in einem Aufruf", async () => {
    const r = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/buchungen?anzahl=5&mitZeilen=true`, headers: kopf(SCHLUESSEL_DIREKT) });
    expect(r.statusCode).toBe(200);
    for (const e of r.json().eintraege) {
      expect(e.zeilen.length).toBeGreaterThanOrEqual(2);
      expect(e.zeilen[0]).toMatchObject({ kontoNummer: expect.any(String), seite: expect.stringMatching(/^[SH]$/), betrag: expect.stringMatching(/^\d+\.\d{2}$/) });
    }
    const ohne = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/buchungen?anzahl=1`, headers: kopf(SCHLUESSEL_DIREKT) });
    expect(ohne.json().eintraege[0].zeilen).toBeUndefined();
  });
});

describe("F2 über die API", () => {
  it("MWST-Codes und Sätze", async () => {
    const c = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/mwst-codes`, headers: kopf(SCHLUESSEL_DIREKT) });
    expect(c.json().map((x: { code: string }) => x.code)).toContain("V81");
    const s = await app.inject({ method: "GET", url: `/v1/mwst-saetze`, headers: kopf(SCHLUESSEL_DIREKT) });
    expect(s.json()).toContainEqual(expect.objectContaining({ satzart: "normal", gueltig_ab: "2024-01-01", prozent: "8.10" }));
  });
});

describe("OpenAPI", () => {
  it("liefert eine OpenAPI-3.1-Beschreibung ohne Anmeldung", async () => {
    const r = await app.inject({ method: "GET", url: "/v1/openapi.json" });
    expect(r.statusCode).toBe(200);
    const doc = r.json();
    expect(doc.openapi).toBe("3.1.0");
    expect(Object.keys(doc.paths)).toContain("/v1/unternehmen/{unternehmenId}/buchungen");
  });
});

describe("GraphQL (nur lesend, F5)", () => {
  const gql = (s: string, query: string, variables?: object) =>
    app.inject({ method: "POST", url: "/v1/graphql", headers: kopf(s), payload: { query, ...(variables ? { variables } : {}) } });

  it("ohne Anmeldung: 401", async () => {
    const r = await app.inject({ method: "POST", url: "/v1/graphql", payload: { query: "{ unternehmen { id } }" } });
    expect(r.statusCode).toBe(401);
  });

  it("F1 AK1: ein Zugang sieht über GraphQL nur seine Unternehmen", async () => {
    const eigen = await gql(SCHLUESSEL_DIREKT, "{ unternehmen { id name } }");
    expect(eigen.json().data.unternehmen.map((u: { id: string }) => u.id)).toEqual([u1]);
    const fremd = await gql(SCHLUESSEL_FREMD, "{ unternehmen { id } }");
    expect(fremd.json().data.unternehmen.map((u: { id: string }) => u.id)).toEqual([fremdU]);
    const versuch = await gql(SCHLUESSEL_FREMD, "query($u: ID!) { konten(unternehmenId: $u) { nummer } }", { u: u1 });
    expect(versuch.json().errors[0].extensions.code).toBe("keine_berechtigung");
  });

  it("liest Buchung mit Zeilen und Protokoll, Saldo und Liste", async () => {
    const b = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: { ...buchung("80.00"), buchen: true } });
    expect(b.statusCode).toBe(201);
    const id = b.json().id;
    const r = await gql(
      SCHLUESSEL_ENTWURF,
      `query($id: ID!, $u: ID!) {
        buchung(id: $id) { status belegnummer zeilen { kontoNummer seite betrag } protokoll { aktion weg absender { typ name } } }
        saldo(unternehmenId: $u, kontonummer: "1000") { konto { nummer bezeichnung } saldo }
        buchungen(unternehmenId: $u, status: gebucht) { eintraege { id } }
      }`,
      { id, u: u1 },
    );
    const d = r.json().data;
    expect(r.json().errors).toBeUndefined();
    expect(d.buchung.status).toBe("gebucht");
    expect(d.buchung.zeilen).toHaveLength(2);
    expect(d.buchung.protokoll.length).toBeGreaterThan(0);
    expect(d.saldo.konto.nummer).toBe("1000");
    expect(d.buchungen.eintraege.map((e: { id: string }) => e.id)).toContain(id);
  });

  it("Mutationen gibt es nicht", async () => {
    const r = await gql(SCHLUESSEL_DIREKT, "mutation { x }");
    expect(r.json().errors?.length).toBeGreaterThan(0);
  });
});

describe("F7 Geschäftspartner und Kostenstellen über REST und GraphQL", () => {
  const mensch = (idem?: string) => ({ "x-test-benutzer": inhaberId, ...(idem ? { "idempotency-key": idem } : {}) });
  let partnerId = "";
  let ksId = "";

  it("AK1: Partner mit UID und IBAN (Prüfziffern), Problem Details bei Fehlern", async () => {
    const r = await app.inject({
      method: "POST", url: `/v1/unternehmen/${u1}/geschaeftspartner`, headers: mensch("partner-0001"),
      payload: { name: "Muster Kunde AG", kunde: true, strasse: "Bahnhofstrasse 1", plz: "3000", ort: "Bern", uid: "CHE116281710", iban: "CH93 0076 2011 6238 5295 7" },
    });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json()).toMatchObject({ name: "Muster Kunde AG", uid: "CHE-116.281.710", iban: "CH9300762011623852957", kunde: true, lieferant: false, nummer: 1001, art: "firma", anzeigename: "Muster Kunde AG", bebucht: false });
    partnerId = r.json().id;
    const uid = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/geschaeftspartner`, headers: mensch("partner-0002"), payload: { name: "X", kunde: true, uid: "CHE-116.281.711" } });
    expect(uid.statusCode).toBe(422);
    expect(uid.json().code).toBe("uid_ungueltig");
    const iban = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/geschaeftspartner/${partnerId}/bankverbindungen`, headers: mensch("iban-0001"), payload: { iban: "CH9300762011623852958" } });
    expect(iban.json().code).toBe("iban_ungueltig");
    // Agent mit API-Schlüssel darf keine IBAN setzen (Stufe C)
    const agent = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/geschaeftspartner/${partnerId}/bankverbindungen`, headers: kopf(SCHLUESSEL_DIREKT, "iban-0002"), payload: { iban: "DE89370400440532013000" } });
    expect(agent.statusCode).toBe(403);
    expect(agent.json().code).toBe("nur_mensch");
  });

  it("AK2: Pflicht-Kostenstelle über die API: ohne Kostenstelle 422 kostenstelle_fehlt, mit Kostenstelle gebucht", async () => {
    // Sprint 12: Kostenstellen pflegt nur der Inhaber; ein API-Schlüssel mit der Rolle Buchhalter darf nicht anlegen
    const zugang = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/kostenstellen`, headers: kopf(SCHLUESSEL_DIREKT, "kost-0000"), payload: { nummer: "200", bezeichnung: "Vertrieb" } });
    expect(zugang.statusCode).toBe(403);
    const ks = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/kostenstellen`, headers: { "x-test-benutzer": inhaberId, "idempotency-key": "kost-0001" }, payload: { nummer: "200", bezeichnung: "Vertrieb" } });
    expect(ks.statusCode).toBe(201);
    ksId = ks.json().id;
    const doppelt = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/kostenstellen`, headers: { "x-test-benutzer": inhaberId, "idempotency-key": "kost-0002" }, payload: { nummer: "200", bezeichnung: "Nochmal" } });
    expect(doppelt.json().code).toBe("doppelt");
    const pflicht = await app.inject({ method: "PATCH", url: `/v1/unternehmen/${u1}/konten/6000`, headers: { "x-test-benutzer": inhaberId, "idempotency-key": "konto-0001" }, payload: { kostenstelle: "pflicht" } });
    expect(pflicht.statusCode, pflicht.body).toBe(200);
    expect(pflicht.json().kostenstelle).toBe("pflicht");
    // die Regel gilt erst, wenn das Unternehmen die Kostenstellen aktiviert hat
    const an = await app.inject({ method: "PATCH", url: `/v1/unternehmen/${u1}`, headers: { "x-test-benutzer": inhaberId, "idempotency-key": "ks-aktiv-0001" }, payload: { kostenstellenAktiv: true } });
    expect(an.statusCode, an.body).toBe(200);
    expect(an.json().kostenstellen_aktiv).toBe(true);
    const zeilen = (ks?: string) => [
      { kontoId: konto["6000"], seite: "S", betrag: "1800.00", ...(ks ? { kostenstelleId: ks } : {}) },
      { kontoId: konto["1020"], seite: "H", betrag: "1800.00", geschaeftspartnerId: partnerId },
    ];
    const ohne = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, "miete-0001"), payload: { datum: "2026-06-01", text: "Miete", zeilen: zeilen(), buchen: true } });
    expect(ohne.statusCode).toBe(422);
    expect(ohne.json().code).toBe("kostenstelle_fehlt");
    const mit = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, "miete-0002"), payload: { datum: "2026-06-01", text: "Miete", zeilen: zeilen(ksId), buchen: true } });
    expect(mit.statusCode, mit.body).toBe(201);
    expect(mit.json().zeilen.map((z: { kostenstelleId: string | null; geschaeftspartnerId: string | null }) => [z.kostenstelleId, z.geschaeftspartnerId])).toEqual([[ksId, null], [null, partnerId]]);
  });

  it("AK3: über GraphQL lesbar; fremder Zugang sieht nichts", async () => {
    const q = `query($u: ID!) { kostenstellen(unternehmenId: $u) { nummer aktiv gueltigVon gueltigBis bebucht } geschaeftspartner(unternehmenId: $u, rolle: kunde) { name uid iban kunde }
      konten(unternehmenId: $u) { nummer kostenstelle } }`;
    const r = await app.inject({ method: "POST", url: "/v1/graphql", headers: kopf(SCHLUESSEL_DIREKT), payload: { query: q, variables: { u: u1 } } });
    const d = r.json().data;
    expect(d.kostenstellen).toEqual([{ nummer: "200", aktiv: true, gueltigVon: null, gueltigBis: null, bebucht: true }]);
    expect(d.geschaeftspartner).toEqual([{ name: "Muster Kunde AG", uid: "CHE-116.281.710", iban: "CH9300762011623852957", kunde: true }]);
    expect(d.konten.find((k: { nummer: string }) => k.nummer === "6000").kostenstelle).toBe("pflicht");
    const fremd = await app.inject({ method: "POST", url: "/v1/graphql", headers: kopf(SCHLUESSEL_FREMD), payload: { query: q, variables: { u: u1 } } });
    expect(fremd.json().errors[0].extensions.code).toBe("keine_berechtigung");
    const rest = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/geschaeftspartner?suche=muster`, headers: kopf(SCHLUESSEL_FREMD) });
    expect(rest.statusCode).toBe(403);
  });

  it("Sprint 9: Kostenstelle «nicht_erlaubt» lehnt die Kostenstelle ab (422); ohne «Kostenstellen aktivieren» im Unternehmen ruhen die Regeln", async () => {
    const k = (await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/konten`, headers: kopf(SCHLUESSEL_DIREKT) })).json() as { nummer: string; art: string; kostenstelle: string }[];
    // Vorgabe: Bilanzkonten «nicht_erlaubt», Erfolgsrechnung «pflicht»
    expect(k.filter((x) => x.kostenstelle !== (x.art === "aufwand" || x.art === "ertrag" ? "pflicht" : "nicht_erlaubt")).map((x) => x.nummer)).toEqual([]);
    const zeilen = (ks: string | null) => [
      { kontoId: konto["6000"], seite: "S", betrag: "10.00", kostenstelleId: ksId },
      { kontoId: konto["1020"], seite: "H", betrag: "10.00", ...(ks ? { kostenstelleId: ks } : {}) },
    ];
    const mit = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, "ks-nein-0001"), payload: { datum: "2026-06-02", text: "Miete", zeilen: zeilen(ksId), buchen: true } });
    expect(mit.statusCode).toBe(422);
    expect(mit.json().code).toBe("kostenstelle_nicht_erlaubt");
    const falsch = await app.inject({ method: "PATCH", url: `/v1/unternehmen/${u1}/konten/6000`, headers: { "x-test-benutzer": inhaberId, "idempotency-key": "konto-ks-0001" }, payload: { kostenstelle: "manchmal" } });
    expect(falsch.statusCode).toBe(400);
    // Kostenstellen im Unternehmen ausgeschaltet: die Regeln je Konto ruhen; ein API-Schlüssel darf nicht umschalten
    expect((await app.inject({ method: "PATCH", url: `/v1/unternehmen/${u1}`, headers: kopf(SCHLUESSEL_DIREKT, "ks-aktiv-0002"), payload: { kostenstellenAktiv: false } })).statusCode).toBe(403);
    const aus = await app.inject({ method: "PATCH", url: `/v1/unternehmen/${u1}`, headers: { "x-test-benutzer": inhaberId, "idempotency-key": "ks-aktiv-0003" }, payload: { kostenstellenAktiv: false } });
    expect(aus.statusCode, aus.body).toBe(200);
    expect(aus.json().kostenstellen_aktiv).toBe(false);
    const gq = await app.inject({ method: "POST", url: "/v1/graphql", headers: kopf(SCHLUESSEL_DIREKT), payload: { query: "{ unternehmen { id kostenstellenAktiv } }" } });
    expect(gq.json().data.unternehmen.find((x: { id: string }) => x.id === u1).kostenstellenAktiv).toBe(false);
    const ohne = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, "ks-nein-0002"), payload: { datum: "2026-06-02", text: "Miete", zeilen: [{ kontoId: konto["6000"], seite: "S", betrag: "10.00" }, { kontoId: konto["1020"], seite: "H", betrag: "10.00" }], buchen: true } });
    expect(ohne.statusCode, ohne.body).toBe(201);
    // ohne aktivierte Kostenstellen ist eine Buchung mit Kostenstelle nicht erlaubt
    const nichtAktiv = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, "ks-nein-0003"), payload: { datum: "2026-06-02", text: "Miete", zeilen: zeilen(null), buchen: true } });
    expect(nichtAktiv.statusCode).toBe(422);
    expect(nichtAktiv.json().code).toBe("kostenstellen_nicht_aktiv");
  });
});

describe("Unternehmen ändern (Inhaber): MWST-Methode nachträglich", () => {
  it("Inhaber stellt von keine auf effektiv; MWST-Codes werden ergänzt; Agent darf nicht", async () => {
    const neu = await app.inject({
      method: "POST", url: "/v1/unternehmen", headers: { "x-test-benutzer": inhaberId, "idempotency-key": "anlegen-ohne-mwst" },
      payload: { name: "Ohne MWST GmbH", rechtsform: "gmbh", kontenplan: "schlank" },
    });
    const id = neu.json().id;
    const vorher = await app.inject({ method: "GET", url: `/v1/unternehmen/${id}/mwst-codes`, headers: { "x-test-benutzer": inhaberId } });
    expect(vorher.json()).toEqual([]);
    const r = await app.inject({ method: "PATCH", url: `/v1/unternehmen/${id}`, headers: { "x-test-benutzer": inhaberId, "idempotency-key": "mwst-effektiv-1" }, payload: { mwstMethode: "effektiv", uid: "CHE116281710" } });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ mwst_methode: "effektiv", uid: "CHE-116.281.710" });
    const nachher = await app.inject({ method: "GET", url: `/v1/unternehmen/${id}/mwst-codes`, headers: { "x-test-benutzer": inhaberId } });
    expect(nachher.json().length).toBeGreaterThan(5);
    const agent = await app.inject({ method: "PATCH", url: `/v1/unternehmen/${u1}`, headers: kopf(SCHLUESSEL_DIREKT, "mwst-agent-1"), payload: { mwstMethode: "saldo" } });
    expect(agent.statusCode).toBe(403);
  });
});


describe("F8 Berichte über REST, GraphQL und Export", () => {
  const pfad = (b: string, q: string) => `/v1/unternehmen/${u1}/berichte/${b}?${q}`;
  const holen = (b: string, q: string, s = SCHLUESSEL_ENTWURF) => app.inject({ method: "GET", url: pfad(b, q), headers: kopf(s) });

  it("AK1: Bilanz ausgeglichen, Gewinn in der Bilanz = Ergebnis der Erfolgsrechnung, Saldenliste geht auf", async () => {
    const g = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: { ...buchung("1200.00", "2026-06-15"), buchen: true } });
    expect(g.statusCode).toBe(201);
    const b = await holen("bilanz", "stichtag=2026-12-31");
    expect(b.statusCode, b.body).toBe(200);
    const bilanz = b.json();
    expect(bilanz.summeAktiven).toBe(bilanz.summePassiven);
    const konten = bilanz.aktiven.flatMap((a: any) => a.positionen.flatMap((p: any) => p.gruppen.flatMap((g: any) => g.konten)));
    expect(Number(konten.find((k: { nummer: string }) => k.nummer === "1000").betrag)).toBeGreaterThanOrEqual(1200);
    expect(bilanz.aktiven[0].abschnitt).toBe("Umlaufvermögen");
    expect(bilanz.nichtZugeordnet).toEqual([]);
    const e = (await holen("erfolgsrechnung", "von=2026-01-01&bis=2026-12-31")).json();
    expect(e.ergebnis).toBe(bilanz.gewinnLaufend);
    expect(e.positionen[0].position).toMatch(/Nettoerlöse/);
    const s = (await holen("saldenliste", "bis=2026-12-31")).json();
    expect(s.summeSaldo).toBe("0.00");
    expect(s.summeSoll).toBe(s.summeHaben);
  });

  it("AK2: Entwürfe zählen nicht", async () => {
    const vorher = (await holen("saldenliste", "bis=2026-12-31")).json();
    const entwurf = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_ENTWURF, neuerSchluessel()), payload: buchung("99999.00", "2026-07-01") });
    expect(entwurf.json().status).toBe("entwurf");
    const nachher = (await holen("saldenliste", "bis=2026-12-31")).json();
    expect(nachher.summeSoll).toBe(vorher.summeSoll);
  });

  it("AK3: CSV (Semikolon, BOM) und PDF; Detail nach Gruppen umschaltbar", async () => {
    const csv = await holen("bilanz", "stichtag=2026-12-31&format=csv");
    expect(csv.statusCode).toBe(200);
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.headers["content-disposition"]).toContain('filename="bilanz-2026-12-31.csv"');
    expect([...csv.rawPayload.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(csv.body).toContain("Ebene;Konto;Bezeichnung;Betrag CHF");
    expect(csv.body).toContain("Total;;Total Aktiven;");
    expect(csv.body).not.toContain("Konto;1000;");
    const detail = await holen("bilanz", "stichtag=2026-12-31&format=csv&detail=true");
    expect(detail.body).toContain("Konto;1000;");
    const sl = await holen("saldenliste", "bis=2026-12-31&format=csv");
    expect(sl.body).toContain("Konto;Bezeichnung;Soll;Haben;Saldo");
    for (const [b, q] of [["bilanz", "stichtag=2026-12-31"], ["erfolgsrechnung", "von=2026-01-01&bis=2026-12-31"], ["saldenliste", "bis=2026-12-31"]]) {
      const pdf = await holen(b!, `${q}&format=pdf&detail=true`);
      expect(pdf.statusCode).toBe(200);
      expect(pdf.headers["content-type"]).toBe("application/pdf");
      expect(pdf.rawPayload.subarray(0, 5).toString()).toBe("%PDF-");
    }
  });

  it("Rechte: fremder Zugang 403, ungültige Eingaben 400", async () => {
    expect((await holen("bilanz", "stichtag=2026-12-31", SCHLUESSEL_FREMD)).statusCode).toBe(403);
    expect((await holen("bilanz", "")).statusCode).toBe(400);
    expect((await holen("erfolgsrechnung", "von=2026-12-31&bis=2026-01-01")).statusCode).toBe(400);
    expect((await holen("bilanz", "stichtag=2026-12-31&format=xls")).statusCode).toBe(400);
  });

  it("über GraphQL lesbar, mit denselben Zahlen", async () => {
    const r = await app.inject({
      method: "POST", url: "/v1/graphql", headers: kopf(SCHLUESSEL_ENTWURF),
      payload: {
        query: `query($u: ID!) {
          bilanz(unternehmenId: $u, stichtag: "2026-12-31") { summeAktiven summePassiven aktiven { abschnitt positionen { position gruppen { gruppe konten { nummer betrag } } } } }
          erfolgsrechnung(unternehmenId: $u, von: "2026-01-01", bis: "2026-12-31") { ergebnis }
          saldenliste(unternehmenId: $u, bis: "2026-12-31") { summeSaldo zeilen { nummer saldo } }
        }`,
        variables: { u: u1 },
      },
    });
    expect(r.json().errors).toBeUndefined();
    const d = r.json().data;
    const rest = (await holen("bilanz", "stichtag=2026-12-31")).json();
    expect(d.bilanz.summeAktiven).toBe(rest.summeAktiven);
    expect(d.bilanz.summeAktiven).toBe(d.bilanz.summePassiven);
    expect(d.saldenliste.summeSaldo).toBe("0.00");
  });

  it("Sprint 15 AK14: Kontoauszug über REST: Anfangssaldo, laufender Saldo, Endsaldo passen zur Saldenliste", async () => {
    const sl = (await holen("saldenliste", "von=2026-01-01&bis=2026-12-31")).json();
    const zeile = sl.zeilen.find((z: { nummer: string }) => z.nummer === "1000");
    const r = await holen("kontoauszug", "konto=1000&von=2026-01-01&bis=2026-12-31");
    expect(r.statusCode, r.body).toBe(200);
    const a = r.json();
    expect(a).toMatchObject({ konto: { nummer: "1000", art: "aktiv" }, von: "2026-01-01", bis: "2026-12-31", saldovortrag: true, summeSoll: zeile.soll, summeHaben: zeile.haben, umsatz: zeile.saldo });
    expect(a.zeilen.length).toBeGreaterThan(0);
    expect(a.zeilen.at(-1).saldo).toBe(a.endsaldo);
    expect(Object.keys(a.zeilen[0]).sort()).toEqual(["belegnummer", "buchungId", "datum", "gegenkonto", "haben", "kostenstelle", "mwstCode", "saldo", "soll", "storniert", "storno", "text"]);
    // Entwürfe fehlen: jede Zeile trägt eine Belegnummer
    expect(a.zeilen.every((z: { belegnummer: string | null }) => !!z.belegnummer)).toBe(true);
    // laufender Saldo je Zeile nachgerechnet (in Rappen)
    let lauf = Math.round(Number(a.anfangssaldo) * 100);
    for (const z of a.zeilen) {
      lauf += Math.round(Number(z.soll ?? 0) * 100) - Math.round(Number(z.haben ?? 0) * 100);
      expect(Math.round(Number(z.saldo) * 100)).toBe(lauf);
    }
  });

  it("Sprint 15 AK13: Kontoauszug als CSV und PDF", async () => {
    const csv = await holen("kontoauszug", "konto=1000&von=2026-01-01&bis=2026-12-31&format=csv");
    expect(csv.statusCode).toBe(200);
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.headers["content-disposition"]).toContain('filename="kontoauszug-1000-2026-01-01-2026-12-31.csv"');
    expect([...csv.rawPayload.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(csv.body).toMatch(/Kontoauszug 1000 /);
    expect(csv.body).toMatch(/\r\nDatum;Beleg;Text;Gegenkonto;(MWST;)?(Kostenstelle;)?Soll;Haben;Saldo;Hinweis\r\n/);
    expect(csv.body).toContain("2026-01-01;;Saldovortrag;");
    expect(csv.body).toContain(";Umsatz im Zeitraum;");
    expect(csv.body).toContain("2026-12-31;;Endsaldo;");
    const a = (await holen("kontoauszug", "konto=1000&von=2026-01-01&bis=2026-12-31")).json();
    expect(csv.body.trimEnd().split("\r\n")).toHaveLength(a.zeilen.length + 5);
    expect(csv.body.trimEnd().endsWith(`;${a.endsaldo};`)).toBe(true);
    const pdf = await holen("kontoauszug", "konto=1000&von=2026-01-01&bis=2026-12-31&format=pdf");
    expect(pdf.statusCode).toBe(200);
    expect(pdf.headers["content-type"]).toBe("application/pdf");
    expect(pdf.headers["content-disposition"]).toContain('filename="kontoauszug-1000-2026-01-01-2026-12-31.pdf"');
    expect(pdf.rawPayload.subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("Sprint 15 AK15/AK16: Kontoauszug: fremder Zugang 403, unbekanntes Konto 404, ungültige Eingaben 400", async () => {
    expect((await holen("kontoauszug", "konto=1000&von=2026-01-01&bis=2026-12-31", SCHLUESSEL_FREMD)).statusCode).toBe(403);
    const unbekannt = await holen("kontoauszug", "konto=9999&von=2026-01-01&bis=2026-12-31");
    expect(unbekannt.statusCode).toBe(404);
    expect(unbekannt.json().code).toBe("nicht_gefunden");
    expect((await holen("kontoauszug", "konto=1000&von=2026-12-31&bis=2026-01-01")).statusCode).toBe(400);
    expect((await holen("kontoauszug", "von=2026-01-01&bis=2026-12-31")).statusCode).toBe(400);
    expect((await holen("kontoauszug", "konto=1000&von=2026-01-01")).statusCode).toBe(400);
    // ohne «von»: ab Beginn des Geschäftsjahres
    expect((await holen("kontoauszug", "konto=1000&bis=2026-12-31")).json()).toMatchObject({ von: "2026-01-01", bis: "2026-12-31" });
    expect((await holen("kontoauszug", "konto=1000&von=2026-01-01&bis=2026-12-31&format=xls")).statusCode).toBe(400);
    expect((await app.inject({ method: "GET", url: pfad("kontoauszug", "konto=1000&von=2026-01-01&bis=2026-12-31") })).statusCode).toBe(401);
  });

  it("Sprint 15 AK14: Kontoauszug über GraphQL liefert dasselbe wie REST", async () => {
    const r = await app.inject({
      method: "POST",
      url: "/v1/graphql",
      headers: kopf(SCHLUESSEL_ENTWURF),
      payload: {
        query: `query($u: ID!) {
          kontoauszug(unternehmenId: $u, konto: "1000", von: "2026-01-01", bis: "2026-12-31") {
            unternehmen konto { nummer bezeichnung art gesperrt } von bis saldovortrag spalten { mwst kostenstelle } anfangssaldo summeSoll summeHaben umsatz endsaldo
            zeilen { buchungId datum belegnummer text gegenkonto { nummer bezeichnung } mwstCode kostenstelle { nummer bezeichnung } soll haben saldo storniert storno }
          }
        }`,
        variables: { u: u1 },
      },
    });
    expect(r.json().errors, r.body).toBeUndefined();
    expect(r.statusCode, r.body).toBe(200);
    const rest = (await holen("kontoauszug", "konto=1000&von=2026-01-01&bis=2026-12-31")).json();
    expect(r.json().data.kontoauszug).toEqual(rest);
  });
});

describe("F8 PDF-Export", () => {
  it("ein kurzer Bericht hat genau eine Seite", async () => {
    const pdf = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/berichte/bilanz?stichtag=2026-12-31&format=pdf`, headers: kopf(SCHLUESSEL_ENTWURF) });
    expect(pdf.rawPayload.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(1);
  });
});

describe("F10 Ergänzungen aus Buha über REST und GraphQL", () => {
  const inhaber = (idem?: string) => ({ "x-test-benutzer": inhaberId, ...(idem ? { "idempotency-key": idem } : {}) });

  it("Zahlungsbedingung anlegen, lesen, ändern; Fehler als Problem Details", async () => {
    const r = await app.inject({
      method: "POST", url: `/v1/unternehmen/${u1}/zahlungsbedingungen`, headers: inhaber(neuerSchluessel()),
      payload: { kuerzel: "30-2-10", bezeichnung: "30 Tage netto, 10 Tage 2 %", tageNetto: 30, skonto: [{ tage: 10, prozent: "2.00" }] },
    });
    expect(r.statusCode).toBe(201);
    const id = r.json().id;
    expect(r.json()).toMatchObject({ tageNetto: 30, skonto: [{ tage: 10, prozent: "2.00" }], raten: [] });
    const raten = await app.inject({
      method: "PATCH", url: `/v1/unternehmen/${u1}/zahlungsbedingungen/${id}`, headers: inhaber(neuerSchluessel()),
      payload: { raten: [{ prozent: "60.00", tage: 10 }, { prozent: "30.00", tage: 30 }] },
    });
    expect(raten.statusCode).toBe(422);
    expect(raten.json().code).toBe("zahlungsbedingung_ungueltig");
    const liste = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/zahlungsbedingungen`, headers: kopf(SCHLUESSEL_ENTWURF) });
    expect(liste.json().map((z: { kuerzel: string }) => z.kuerzel)).toContain("30-2-10");
    const fremd = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/zahlungsbedingungen`, headers: kopf(SCHLUESSEL_FREMD) });
    expect(fremd.statusCode).toBe(403);
  });

  it("Partner mit Zahlungsbedingung und Mahnsperre; Konto mit MWST-Pflicht; Beleg- und Steuerdatum", async () => {
    const zb = (await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/zahlungsbedingungen`, headers: kopf(SCHLUESSEL_ENTWURF) })).json()[0];
    const p = await app.inject({
      method: "POST", url: `/v1/unternehmen/${u1}/geschaeftspartner`, headers: inhaber(neuerSchluessel()),
      payload: { name: "F10 Kunde AG", kunde: true, zahlungsbedingungKundeId: zb.id, mahnsperre: true },
    });
    expect(p.statusCode).toBe(201);
    expect(p.json()).toMatchObject({ zahlungsbedingungKundeId: zb.id, mahnsperre: true });

    const kt = await app.inject({ method: "PATCH", url: `/v1/unternehmen/${u1}/konten/3200`, headers: inhaber(neuerSchluessel()), payload: { mwst: "ja" } });
    expect(kt.statusCode).toBe(200);
    expect(kt.json().mwst).toBe("ja");
    const ohne = await app.inject({
      method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()),
      payload: { datum: "2026-07-10", belegdatum: "2026-07-01", buchen: true, zeilen: [{ kontoId: konto["1100"], seite: "S", betrag: "10.00" }, { kontoId: konto["3200"], seite: "H", betrag: "10.00" }] },
    });
    expect(ohne.statusCode).toBe(422);
    expect(ohne.json().code).toBe("mwst_code_fehlt");
    await app.inject({ method: "PATCH", url: `/v1/unternehmen/${u1}/konten/3200`, headers: inhaber(neuerSchluessel()), payload: { mwst: "optional" } });

    const b = await app.inject({
      method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()),
      payload: { datum: "2026-07-10", belegdatum: "2026-07-01", steuerdatum: "2026-07-01", zeilen: [{ kontoId: konto["6500"], seite: "S", betrag: "10.00" }, { kontoId: konto["1020"], seite: "H", betrag: "10.00" }] },
    });
    expect(b.statusCode).toBe(201);
    expect(b.json()).toMatchObject({ datum: "2026-07-10", belegdatum: "2026-07-01", steuerdatum: "2026-07-01" });

    const g = await app.inject({
      method: "POST", url: "/v1/graphql", headers: kopf(SCHLUESSEL_ENTWURF),
      payload: {
        query: `query($u: ID!, $b: ID!) {
          zahlungsbedingungen(unternehmenId: $u) { kuerzel tageNetto skonto { tage prozent } raten { nr } }
          geschaeftspartner(unternehmenId: $u, suche: "F10") { name mahnsperre zahlungsbedingungKundeId }
          konten(unternehmenId: $u) { nummer mwst bebucht systemkonto }
          buchung(id: $b) { belegdatum steuerdatum }
        }`,
        variables: { u: u1, b: b.json().id },
      },
    });
    expect(g.json().errors).toBeUndefined();
    const d = g.json().data;
    expect(d.zahlungsbedingungen[0]).toMatchObject({ kuerzel: "30-2-10", skonto: [{ tage: 10, prozent: "2.00" }] });
    expect(d.geschaeftspartner[0]).toMatchObject({ mahnsperre: true, zahlungsbedingungKundeId: zb.id });
    expect(d.buchung).toEqual({ belegdatum: "2026-07-01", steuerdatum: "2026-07-01" });
  });
});

describe("Sprint 7: Kontenplan über die API", () => {
  const inhaber = (idem?: string) => ({ "x-test-benutzer": inhaberId, ...(idem ? { "idempotency-key": idem } : {}) });
  const konten = async () => Object.fromEntries((await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/konten`, headers: inhaber() })).json().map((x: { nummer: string }) => [x.nummer, x]));
  const basis = () => `/v1/unternehmen/${u1}/konten`;
  const neu = { nummer: "6588", bezeichnung: "Cloud-Dienste", art: "aufwand", gruppe: "65 Verwaltungs- und Informatikaufwand" };

  it("AK1/AK11: die Liste zeigt MWST, Status und die Kennzeichen bebucht und systemkonto; Kontengruppen abrufbar", async () => {
    const k = await konten();
    expect(k["1020"]).toMatchObject({ nummer: "1020", art: "aktiv", gruppe: "100 Flüssige Mittel", mwst: "optional", gesperrt: false, systemkonto: false, kostenstelle: "nicht_erlaubt" });
    expect(k["1100"]).toMatchObject({ sammelkonto: "debitoren", sammelkonto_standard: true, systemkonto: false });
    expect(k["2200"]).toMatchObject({ systemkonto: true });
    expect(k["1000"].bebucht).toBe(true);
    const g = await app.inject({ method: "GET", url: "/v1/kontengruppen", headers: inhaber() });
    expect(g.statusCode).toBe(200);
    expect(g.json()).toContainEqual({ art: "aktiv", gruppe: "100 Flüssige Mittel" });
    expect((await app.inject({ method: "GET", url: "/v1/kontengruppen" })).statusCode).toBe(401);
  });

  it("AK2: anlegen (201), vergebene Nummer (409), ungültige Eingaben (400), Idempotency-Key Pflicht", async () => {
    expect((await app.inject({ method: "POST", url: basis(), headers: inhaber(), payload: neu })).json().code).toBe("idempotenz_schluessel_fehlt");
    const r = await app.inject({ method: "POST", url: basis(), headers: inhaber(neuerSchluessel()), payload: neu });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ ...neu, bezeichnung: { de: "Cloud-Dienste" }, mwst: "optional", gesperrt: false, bebucht: false, systemkonto: false });
    const doppelt = await app.inject({ method: "POST", url: basis(), headers: inhaber(neuerSchluessel()), payload: neu });
    expect(doppelt.statusCode).toBe(409);
    expect(doppelt.json().code).toBe("konto_nummer_vergeben");
    for (const falsch of [{ ...neu, nummer: "65" }, { ...neu, nummer: "6589", art: "anders" }, { ...neu, nummer: "6589", gruppe: "100 Flüssige Mittel" }, { ...neu, nummer: "6589", mwst: "vielleicht" }, { nummer: "6589", bezeichnung: "x" }, { ...neu, nummer: "6589", sammelkonto: "debitoren" }]) {
      expect((await app.inject({ method: "POST", url: basis(), headers: inhaber(neuerSchluessel()), payload: falsch })).statusCode).toBe(400);
    }
  });

  it("AK3/AK4/AK4a: ändern; nach der ersten Buchung sind Nummer und Art fest; MWST ja/nein wirkt beim Buchen", async () => {
    const um = await app.inject({ method: "PATCH", url: `${basis()}/6588`, headers: inhaber(neuerSchluessel()), payload: { nummer: "6589", bezeichnung: "Cloud und Hosting" } });
    expect(um.statusCode).toBe(200);
    expect(um.json()).toMatchObject({ nummer: "6589", bezeichnung: { de: "Cloud und Hosting" } });
    const id = um.json().id;
    const buchen = (mwstCodeId?: string) =>
      app.inject({
        method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()),
        payload: { datum: "2026-08-03", buchen: true, zeilen: [{ kontoId: id, seite: "S", betrag: "20.00", ...(mwstCodeId ? { mwstCodeId } : {}) }, { kontoId: konto["1020"], seite: "H", betrag: "20.00" }] },
      });
    expect((await buchen()).statusCode).toBe(201);
    const fest = await app.inject({ method: "PATCH", url: `${basis()}/6589`, headers: inhaber(neuerSchluessel()), payload: { nummer: "6590" } });
    expect(fest.statusCode).toBe(409);
    expect(fest.json().code).toBe("konto_bebucht");
    expect((await app.inject({ method: "PATCH", url: `${basis()}/6589`, headers: inhaber(neuerSchluessel()), payload: { art: "ertrag", gruppe: "36 Übrige Erlöse aus Lieferungen und Leistungen" } })).json().code).toBe("konto_bebucht");
    expect((await app.inject({ method: "DELETE", url: `${basis()}/6589`, headers: inhaber() })).json().code).toBe("konto_bebucht");

    const codes = (await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/mwst-codes`, headers: inhaber() })).json() as { id: string; code: string }[];
    const vn = codes.find((c) => c.code === "MD81")!.id;
    const ja = await app.inject({ method: "PATCH", url: `${basis()}/6589`, headers: inhaber(neuerSchluessel()), payload: { mwst: "ja", mwstCodeId: vn, gruppe: "67 Sonstiger betrieblicher Aufwand", kostenstelle: "optional" } });
    expect(ja.json()).toMatchObject({ mwst: "ja", mwstCodeId: vn, gruppe: "67 Sonstiger betrieblicher Aufwand", bebucht: true });
    expect((await buchen()).json().code).toBe("mwst_code_fehlt");
    expect((await buchen(vn)).statusCode).toBe(201);
    const nein = await app.inject({ method: "PATCH", url: `${basis()}/6589`, headers: inhaber(neuerSchluessel()), payload: { mwst: "nein" } });
    expect(nein.json()).toMatchObject({ mwst: "nein", mwstCodeId: null });
    const mit = await buchen(vn);
    expect(mit.statusCode).toBe(422);
    expect(mit.json().code).toBe("mwst_code_nicht_erlaubt");
    expect((await buchen()).statusCode).toBe(201);
  });

  it("AK5/AK6/AK7: sperren, aktivieren; gesperrt ist nichts änderbar und nichts buchbar; Systemkonten geschützt", async () => {
    const id = (await konten())["6589"].id;
    const sperren = await app.inject({ method: "PATCH", url: `${basis()}/6589`, headers: inhaber(neuerSchluessel()), payload: { gesperrt: true } });
    expect(sperren.json().gesperrt).toBe(true);
    const aendern = await app.inject({ method: "PATCH", url: `${basis()}/6589`, headers: inhaber(neuerSchluessel()), payload: { bezeichnung: "geht nicht" } });
    expect(aendern.statusCode).toBe(422);
    expect(aendern.json().code).toBe("konto_gesperrt");
    const entwurf = await app.inject({
      method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_ENTWURF, neuerSchluessel()),
      payload: { datum: "2026-08-04", zeilen: [{ kontoId: id, seite: "S", betrag: "5.00" }, { kontoId: konto["1020"], seite: "H", betrag: "5.00" }] },
    });
    expect(entwurf.json().code).toBe("konto_gesperrt");
    expect((await app.inject({ method: "PATCH", url: `${basis()}/6589`, headers: inhaber(neuerSchluessel()), payload: { gesperrt: false } })).json().gesperrt).toBe(false);
    // Sprint 9: Sammelkonten sind über den Standard geschützt, nicht mehr als Systemkonto
    for (const [nummer, code] of [["1100", "sammelkonto_standard"], ["2000", "sammelkonto_standard"], ["2200", "konto_systemkonto"], ["1170", "konto_systemkonto"]] as const) {
      const r = await app.inject({ method: "PATCH", url: `${basis()}/${nummer}`, headers: inhaber(neuerSchluessel()), payload: { gesperrt: true } });
      expect(r.statusCode).toBe(409);
      expect(r.json().code).toBe(code);
      expect((await app.inject({ method: "DELETE", url: `${basis()}/${nummer}`, headers: inhaber() })).json().code).toBe(code);
    }
  });

  it("AK8: löschen nur unbebucht (204), danach 404", async () => {
    await app.inject({ method: "POST", url: basis(), headers: inhaber(neuerSchluessel()), payload: { ...neu, nummer: "6595" } });
    expect((await app.inject({ method: "DELETE", url: `${basis()}/6595`, headers: inhaber() })).statusCode).toBe(204);
    expect((await konten())["6595"]).toBeUndefined();
    expect((await app.inject({ method: "DELETE", url: `${basis()}/6595`, headers: inhaber() })).statusCode).toBe(404);
  });

  it("AK10: nur der Inhaber; ein Schlüssel (Buchhalter) liest, ändert aber nicht; fremder Mandant sieht nichts", async () => {
    expect((await app.inject({ method: "GET", url: basis(), headers: kopf(SCHLUESSEL_ENTWURF) })).statusCode).toBe(200);
    for (const r of [
      await app.inject({ method: "POST", url: basis(), headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: { ...neu, nummer: "6596" } }),
      await app.inject({ method: "PATCH", url: `${basis()}/6500`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: { gesperrt: true } }),
      await app.inject({ method: "DELETE", url: `${basis()}/6589`, headers: kopf(SCHLUESSEL_DIREKT) }),
      await app.inject({ method: "GET", url: basis(), headers: kopf(SCHLUESSEL_FREMD) }),
      await app.inject({ method: "PATCH", url: `${basis()}/6500`, headers: kopf(SCHLUESSEL_FREMD, neuerSchluessel()), payload: { bezeichnung: "fremd" } }),
    ]) {
      expect(r.statusCode).toBe(403);
      expect(r.json().code).toBe("keine_berechtigung");
    }
    expect((await konten())["6500"]).toMatchObject({ gesperrt: false });
  });

  it("AK11: GraphQL liefert die neuen Felder (lesend)", async () => {
    const g = await app.inject({
      method: "POST", url: "/v1/graphql", headers: kopf(SCHLUESSEL_ENTWURF),
      payload: { query: `query($u: ID!) { konten(unternehmenId: $u) { nummer bezeichnung art gruppe gesperrt mwst mwstCodeId bebucht systemkonto } }`, variables: { u: u1 } },
    });
    expect(g.json().errors).toBeUndefined();
    const k = Object.fromEntries(g.json().data.konten.map((x: { nummer: string }) => [x.nummer, x]));
    expect(k["6589"]).toMatchObject({ bezeichnung: "Cloud und Hosting", mwst: "nein", mwstCodeId: null, bebucht: true, systemkonto: false, gesperrt: false });
    expect(k["2200"]).toMatchObject({ systemkonto: true });
  });
});

describe("Sprint 9: Sammelkonten, Sammelaktion und Sammelkonto je Kunde und Lieferant über die API", () => {
  const inhaber = (idem?: string) => ({ "x-test-benutzer": inhaberId, ...(idem ? { "idempotency-key": idem } : {}) });
  const konten = async () => Object.fromEntries((await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/konten`, headers: inhaber() })).json().map((x: { nummer: string }) => [x.nummer, x]));
  const basis = () => `/v1/unternehmen/${u1}/konten`;
  const partner = () => `/v1/unternehmen/${u1}/geschaeftspartner`;
  const anlegen = (payload: object) => app.inject({ method: "POST", url: basis(), headers: inhaber(neuerSchluessel()), payload });
  const patch = (nummer: string, payload: object) => app.inject({ method: "PATCH", url: `${basis()}/${nummer}`, headers: inhaber(neuerSchluessel()), payload });
  const aktion = (payload: object, headers = inhaber(neuerSchluessel())) => app.inject({ method: "POST", url: `${basis()}/sammelaktion`, headers, payload });
  const DEB = { art: "aktiv", gruppe: "110 Forderungen aus Lieferungen und Leistungen", sammelkonto: "debitoren" };
  const AUFWAND = { art: "aufwand", gruppe: "65 Verwaltungs- und Informatikaufwand" };

  it("AK7/AK8/AK9: Sammelkonto anlegen, Standard wechseln; der Standard ist weder sperr- noch löschbar", async () => {
    const r = await anlegen({ nummer: "1101", bezeichnung: "Forderungen Ausland", ...DEB });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ sammelkonto: "debitoren", sammelkontoStandard: false, systemkonto: false });
    expect((await anlegen({ nummer: "1102", bezeichnung: "x", ...DEB, sammelkonto: "kreditoren" })).statusCode).toBe(400);
    expect((await anlegen({ nummer: "1102", bezeichnung: "x", ...DEB, sammelkonto: "anders" })).statusCode).toBe(400);
    const standard = await patch("1101", { sammelkontoStandard: true });
    expect(standard.json()).toMatchObject({ sammelkontoStandard: true });
    let k = await konten();
    expect([k["1100"].sammelkonto_standard, k["1101"].sammelkonto_standard]).toEqual([false, true]);
    for (const versuch of [await patch("1101", { gesperrt: true }), await patch("1101", { sammelkontoStandard: false }), await app.inject({ method: "DELETE", url: `${basis()}/1101`, headers: inhaber() })]) {
      expect(versuch.statusCode).toBe(409);
      expect(versuch.json().code).toBe("sammelkonto_standard");
    }
    await patch("1100", { sammelkontoStandard: true });
    k = await konten();
    expect([k["1100"].sammelkonto_standard, k["1101"].sammelkonto_standard]).toEqual([true, false]);
    // null entfernt das Kennzeichen wieder (unbebucht, kein Standard)
    expect((await anlegen({ nummer: "1103", bezeichnung: "Forderungen kurz", ...DEB })).statusCode).toBe(201);
    const ohne = await patch("1103", { sammelkonto: null });
    expect(ohne.statusCode).toBe(200);
    expect(ohne.json()).toMatchObject({ sammelkonto: null, sammelkontoStandard: false });
    // bebucht: das Kennzeichen bleibt fest
    const fest = await patch("1000", { sammelkonto: "debitoren" });
    expect(fest.statusCode).toBe(409);
    expect(fest.json().code).toBe("konto_bebucht");
  });

  it("AK10/AK11: Sammelkonto je Kunde und Lieferant: Vorgabe Standard, eigene Wahl, falsche Art; Sperre nur ohne aktive Verweise", async () => {
    // Nebenbücher: ohne Aktivierung kein Sammelkonto von selbst; aktivieren darf nur der Inhaber, dann wird nachgetragen
    const k0 = await app.inject({ method: "POST", url: partner(), headers: inhaber(neuerSchluessel()), payload: { name: "Sprint Neun Früh AG", kunde: true, lieferant: true } });
    expect(k0.json()).toMatchObject({ sammelkontoKunde: null, sammelkontoLieferant: null });
    // ohne aktiviertes Nebenbuch ist eine Buchung auf sein Sammelkonto nicht erlaubt
    const kt = await konten();
    const aufDebitoren = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: { datum: "2026-06-03", text: "Rechnung", zeilen: [{ kontoId: kt["1100"].id, seite: "S", betrag: "10.00" }, { kontoId: kt["1020"].id, seite: "H", betrag: "10.00" }], buchen: true } });
    expect(aufDebitoren.statusCode).toBe(422);
    expect(aufDebitoren.json().code).toBe("nebenbuch_nicht_aktiv");
    expect((await app.inject({ method: "PATCH", url: `/v1/unternehmen/${u1}`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: { debitorenAktiv: true } })).statusCode).toBe(403);
    const an = await app.inject({ method: "PATCH", url: `/v1/unternehmen/${u1}`, headers: inhaber(neuerSchluessel()), payload: { debitorenAktiv: true, kreditorenAktiv: true } });
    expect(an.json()).toMatchObject({ debitoren_aktiv: true, kreditoren_aktiv: true });
    const liste = await app.inject({ method: "GET", url: "/v1/unternehmen", headers: inhaber() });
    expect(liste.json().find((x: { id: string }) => x.id === u1)).toMatchObject({ debitoren_aktiv: true, kreditoren_aktiv: true });
    const gq = await app.inject({ method: "POST", url: "/v1/graphql", headers: kopf(SCHLUESSEL_DIREKT), payload: { query: "{ unternehmen { id debitorenAktiv kreditorenAktiv } }" } });
    expect(gq.json().data.unternehmen.find((x: { id: string }) => x.id === u1)).toMatchObject({ debitorenAktiv: true, kreditorenAktiv: true });
    const nach = (await app.inject({ method: "GET", url: `${partner()}?suche=${encodeURIComponent("Sprint Neun Früh")}`, headers: inhaber() })).json();
    expect(nach[0]).toMatchObject({ sammelkontoKunde: "1100", sammelkontoLieferant: "2000" });
    const k1 = await app.inject({ method: "POST", url: partner(), headers: inhaber(neuerSchluessel()), payload: { name: "Sprint Neun Kunde AG", kunde: true } });
    expect(k1.statusCode).toBe(201);
    expect(k1.json()).toMatchObject({ sammelkontoKunde: "1100", sammelkontoLieferant: null });
    // auch ein Schlüssel (Buchhalter) legt Partner mit Sammelkonto an
    const k2 = await app.inject({ method: "POST", url: partner(), headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: { name: "Sprint Neun Ausland GmbH", kunde: true, lieferant: true, sammelkontoKunde: "1101" } });
    expect(k2.json()).toMatchObject({ sammelkontoKunde: "1101", sammelkontoLieferant: "2000" });
    for (const falsch of ["2000", "1020", "9999"]) {
      const r = await app.inject({ method: "POST", url: partner(), headers: inhaber(neuerSchluessel()), payload: { name: "Falsch", kunde: true, sammelkontoKunde: falsch } });
      expect(r.statusCode).toBe(400);
      expect(r.json().code).toBe("ungueltige_eingabe");
    }
    const sperren = await patch("1101", { gesperrt: true });
    expect(sperren.statusCode).toBe(409);
    expect(sperren.json().code).toBe("sammelkonto_verwendet");
    expect((await app.inject({ method: "DELETE", url: `${basis()}/1101`, headers: inhaber() })).json().code).toBe("sammelkonto_verwendet");
    const um = await app.inject({ method: "PATCH", url: `${partner()}/${k2.json().id}`, headers: inhaber(neuerSchluessel()), payload: { sammelkontoKunde: null } });
    expect(um.json()).toMatchObject({ sammelkontoKunde: "1100" });
    expect((await patch("1101", { gesperrt: true })).json().gesperrt).toBe(true);
    expect((await patch("1101", { gesperrt: false })).json().gesperrt).toBe(false);
    const g = await app.inject({
      method: "POST", url: "/v1/graphql", headers: kopf(SCHLUESSEL_ENTWURF),
      payload: { query: `query($u: ID!) { konten(unternehmenId: $u) { nummer sammelkonto sammelkontoStandard } geschaeftspartner(unternehmenId: $u, suche: "Sprint Neun") { name sammelkontoKunde sammelkontoLieferant } }`, variables: { u: u1 } },
    });
    expect(g.json().errors).toBeUndefined();
    expect(g.json().data.konten.filter((x: { sammelkonto: string | null }) => x.sammelkonto === "debitoren")).toEqual([
      { nummer: "1100", sammelkonto: "debitoren", sammelkontoStandard: true },
      { nummer: "1101", sammelkonto: "debitoren", sammelkontoStandard: false },
    ]);
    expect([...g.json().data.geschaeftspartner].sort((a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name))).toEqual([
      { name: "Sprint Neun Ausland GmbH", sammelkontoKunde: "1100", sammelkontoLieferant: "2000" },
      { name: "Sprint Neun Früh AG", sammelkontoKunde: "1100", sammelkontoLieferant: "2000" },
      { name: "Sprint Neun Kunde AG", sammelkontoKunde: "1100", sammelkontoLieferant: null },
    ]);
  });

  it("AK4/AK5/AK6b: Sammelaktion mit Liste und Bereich; nur prüfen; Ergebnis je Konto", async () => {
    for (const nummer of ["6801", "6802", "6803"]) expect((await anlegen({ nummer, bezeichnung: `Sammel ${nummer}`, ...AUFWAND })).statusCode).toBe(201);
    expect((await app.inject({ method: "POST", url: `${basis()}/sammelaktion`, headers: inhaber(), payload: { aktion: "sperren", nummern: ["6801"] } })).json().code).toBe("idempotenz_schluessel_fehlt");
    const sperren = await aktion({ aktion: "sperren", nummern: ["6801", "1100", "2200", "9990"] });
    expect(sperren.statusCode).toBe(200);
    expect(sperren.json()).toMatchObject({ aktion: "sperren", nurPruefen: false, erledigt: [{ nummer: "6801", bezeichnung: "Sammel 6801" }] });
    expect(sperren.json().uebersprungen.map((x: { nummer: string; code: string }) => [x.nummer, x.code])).toEqual([["1100", "sammelkonto_standard"], ["2200", "konto_systemkonto"], ["9990", "nicht_gefunden"]]);
    expect(sperren.json().uebersprungen[0].meldung).toContain("Standard-Sammelkonto");
    const aendern = await aktion({ aktion: "aendern", von: "6801", bis: "6803", mwst: "ja", kostenstelle: "nicht_erlaubt" });
    expect(aendern.json().erledigt.map((x: { nummer: string }) => x.nummer)).toEqual(["6802", "6803"]);
    expect(aendern.json().uebersprungen.map((x: { nummer: string; code: string }) => [x.nummer, x.code])).toEqual([["6801", "konto_gesperrt"]]);
    let k = await konten();
    expect([k["6801"].mwst, k["6802"].mwst, k["6803"].kostenstelle]).toEqual(["optional", "ja", "nicht_erlaubt"]);
    const pruefen = await aktion({ aktion: "loeschen", von: "6801", bis: "6803", nurPruefen: true });
    expect(pruefen.json()).toMatchObject({ nurPruefen: true });
    expect(pruefen.json().erledigt.map((x: { nummer: string }) => x.nummer)).toEqual(["6802", "6803"]);
    expect((await konten())["6802"]).toBeDefined();
    const loeschen = await aktion({ aktion: "loeschen", von: "6801", bis: "6803" });
    expect(loeschen.json().erledigt.map((x: { nummer: string }) => x.nummer)).toEqual(["6802", "6803"]);
    k = await konten();
    expect([k["6801"]?.gesperrt, k["6802"], k["6803"]]).toEqual([true, undefined, undefined]);
    expect((await aktion({ aktion: "aktivieren", nummern: ["6801"] })).json().erledigt).toHaveLength(1);
    expect((await aktion({ aktion: "loeschen", nummern: ["6801"] })).json().erledigt).toHaveLength(1);
  });

  it("AK13: ungültige Aufrufe (400); nur der Inhaber; fremder Mandant erreicht nichts", async () => {
    for (const falsch of [{ aktion: "sperren" }, { aktion: "anders", nummern: ["6500"] }, { aktion: "sperren", nummern: [] }, { aktion: "sperren", nummern: ["65"] }, { aktion: "aendern", nummern: ["6500"] }, { aktion: "sperren", nummern: ["6500"], von: "1", bis: "2" }, { aktion: "sperren", von: "abc", bis: "2" }, { aktion: "sperren", nummern: ["6500"], mehr: true }]) {
      expect((await aktion(falsch)).statusCode).toBe(400);
    }
    for (const r of [await aktion({ aktion: "sperren", nummern: ["6500"] }, kopf(SCHLUESSEL_DIREKT, neuerSchluessel())), await aktion({ aktion: "sperren", nummern: ["6500"] }, kopf(SCHLUESSEL_FREMD, neuerSchluessel()))]) {
      expect(r.statusCode).toBe(403);
      expect(r.json().code).toBe("keine_berechtigung");
    }
    expect((await app.inject({ method: "POST", url: `${basis()}/sammelaktion`, payload: { aktion: "sperren", nummern: ["6500"] } })).statusCode).toBe(401);
    expect((await konten())["6500"]).toMatchObject({ gesperrt: false });
  });
});

describe("Sprint 11: Mehrwertsteuer über die API", () => {
  const inhaber = (idem?: string) => ({ "x-test-benutzer": inhaberId, ...(idem ? { "idempotency-key": idem } : {}) });
  const basis = () => `/v1/unternehmen/${u1}/mwst-codes`;
  type Code = { id: string; code: string; satz: string; typ: string; betragsart: string; umsatzsteuerKonto: string | null; vorsteuerKonto: string | null; ziffer1: string | null; ziffer2: string | null; gueltigVon: string | null; gueltigBis: string | null; gesperrt: boolean; verwendet: boolean };
  const codes = async () => Object.fromEntries(((await app.inject({ method: "GET", url: basis(), headers: inhaber() })).json() as Code[]).map((c) => [c.code, c]));
  const buchen = (zeilen: unknown[], extra: Record<string, unknown> = {}) =>
    app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: { datum: "2026-09-01", text: "Sprint 11", buchen: true, zeilen, ...extra } });

  it("AK1: die Liste zeigt Retos Vorgabe mit Satz, Typ, zwei Konten, Ziffern und Gültigkeit", async () => {
    const c = await codes();
    expect(Object.keys(c)).toHaveLength(25);
    expect(c["V81"]).toMatchObject({ satz: "8.10", typ: "umsatzsteuer", betragsart: "inklusive", umsatzsteuerKonto: "2200", vorsteuerKonto: null, ziffer1: "200", ziffer2: "303", gueltigVon: "2024-01-01", gueltigBis: null, gesperrt: false });
    expect(c["MD81"]).toMatchObject({ typ: "vorsteuer", umsatzsteuerKonto: null, vorsteuerKonto: "1170", ziffer1: "400" });
    expect(c["B81"]).toMatchObject({ typ: "bezugsteuer", betragsart: "exklusive", umsatzsteuerKonto: "2200", vorsteuerKonto: "1171", ziffer1: "383", ziffer2: "405" });
  });

  it("AK2/AK3: anlegen (201), vergebener Code (409), falsche Angaben (400); ändern; Idempotency-Key Pflicht", async () => {
    const neu = { code: "V77", bezeichnung: "Umsatz 7.7% (alt)", satz: "7.7", typ: "umsatzsteuer", betragsart: "inklusive", umsatzsteuerKonto: "2200", ziffer1: "200", ziffer2: "302", gueltigBis: "2023-12-31" };
    expect((await app.inject({ method: "POST", url: basis(), headers: inhaber(), payload: neu })).statusCode).toBe(400);
    const r = await app.inject({ method: "POST", url: basis(), headers: inhaber(neuerSchluessel()), payload: neu });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json()).toMatchObject({ code: "V77", satz: "7.70", ziffer2: "302", gueltigBis: "2023-12-31", verwendet: false, gesperrt: false });
    const doppelt = await app.inject({ method: "POST", url: basis(), headers: inhaber(neuerSchluessel()), payload: neu });
    expect(doppelt.statusCode).toBe(409);
    expect(doppelt.json().code).toBe("mwst_code_vergeben");
    for (const falsch of [{ ...neu, code: "v78" }, { ...neu, code: "V78", satz: "8,1" }, { ...neu, code: "V78", typ: "anders" }, { ...neu, code: "V78", ziffer1: "20" }, { code: "V78", bezeichnung: "x" }]) {
      expect((await app.inject({ method: "POST", url: basis(), headers: inhaber(neuerSchluessel()), payload: falsch })).statusCode).toBe(400);
    }
    // Typ und Konten passen nicht zusammen
    const konten = await app.inject({ method: "POST", url: basis(), headers: inhaber(neuerSchluessel()), payload: { ...neu, code: "V78", vorsteuerKonto: "1170" } });
    expect(konten.statusCode).toBe(400);
    expect(konten.json().code).toBe("ungueltige_eingabe");
    expect((await app.inject({ method: "POST", url: basis(), headers: inhaber(neuerSchluessel()), payload: { ...neu, code: "V78", umsatzsteuerKonto: "9999" } })).statusCode).toBe(404);
    const um = await app.inject({ method: "PATCH", url: `${basis()}/V77`, headers: inhaber(neuerSchluessel()), payload: { code: "V77-A", satz: "7.70", bezeichnung: "Umsatz 7.7% bis 2023", gueltigVon: "2018-01-01" } });
    expect(um.statusCode, um.body).toBe(200);
    expect(um.json()).toMatchObject({ code: "V77-A", bezeichnung: "Umsatz 7.7% bis 2023", gueltigVon: "2018-01-01" });
    expect((await app.inject({ method: "PATCH", url: `${basis()}/V77`, headers: inhaber(neuerSchluessel()), payload: { bezeichnung: "x" } })).statusCode).toBe(404);
  });

  it("AK6/AK7/AK10: Buchen rechnet die Steuer, ergänzt die Steuerzeile und meldet sie in REST und GraphQL; Steuerbetrag überschreibbar", async () => {
    const c = await codes();
    const r = await buchen([{ kontoId: konto["1020"], seite: "S", betrag: "1081.00" }, { kontoId: konto["3200"], seite: "H", betrag: "1081.00", mwstCodeId: c["V81"]!.id }]);
    expect(r.statusCode, r.body).toBe(201);
    const z = r.json().zeilen as { zeile: number; kontoNummer: string; seite: string; betrag: string; mwstCode: string | null; mwstBetrag: string | null; mwstGerechnet: string | null; erfassterBetrag: string | null; mwstBezugZeile: number | null }[];
    expect(z).toHaveLength(3);
    expect(z[1]).toMatchObject({ kontoNummer: "3200", seite: "H", betrag: "1000.00", mwstCode: "V81", mwstBetrag: "81.00", mwstGerechnet: "81.00", erfassterBetrag: "1081.00", mwstBezugZeile: null });
    expect(z[2]).toMatchObject({ kontoNummer: "2200", seite: "H", betrag: "81.00", mwstCode: "V81", mwstBezugZeile: 2 });

    // Bezugsteuer: geschuldete Steuer im Haben auf 2200, Vorsteuer im Soll auf 1171
    const b = await buchen([{ kontoId: konto["6500"] ?? konto["6570"], seite: "S", betrag: "1000.00", mwstCodeId: c["B81"]!.id }, { kontoId: konto["1020"], seite: "H", betrag: "1000.00" }]);
    expect(b.statusCode, b.body).toBe(201);
    const bz = b.json().zeilen as typeof z;
    expect(bz.map((x) => `${x.kontoNummer} ${x.seite} ${x.betrag}`)).toEqual(expect.arrayContaining(["2200 H 81.00", "1171 S 81.00"]));

    // überschriebener Steuerbetrag: gebucht 81.05, gerechnet 81.00
    const u = await buchen([{ kontoId: konto["1020"], seite: "S", betrag: "1081.00" }, { kontoId: konto["3200"], seite: "H", betrag: "1081.00", mwstCodeId: c["V81"]!.id, mwstBetrag: "81.05" }]);
    expect(u.statusCode, u.body).toBe(201);
    expect(u.json().zeilen[1]).toMatchObject({ betrag: "999.95", mwstBetrag: "81.05", mwstGerechnet: "81.00" });

    const g = await app.inject({
      method: "POST", url: "/v1/graphql", headers: kopf(SCHLUESSEL_DIREKT),
      payload: { query: `query($u: ID!, $b: ID!) { mwstCodes(unternehmenId: $u) { code satz typ umsatzsteuerKonto vorsteuerKonto ziffer1 ziffer2 verwendet } buchung(id: $b) { zeilen { kontoNummer mwstCode mwstBetrag mwstGerechnet erfassterBetrag mwstBezugZeile } } }`, variables: { u: u1, b: r.json().id } },
    });
    expect(g.json().errors).toBeUndefined();
    expect(g.json().data.mwstCodes.find((x: { code: string }) => x.code === "V81")).toMatchObject({ satz: "8.10", typ: "umsatzsteuer", umsatzsteuerKonto: "2200", verwendet: true });
    expect(g.json().data.buchung.zeilen[2]).toMatchObject({ kontoNummer: "2200", mwstCode: "V81", mwstBezugZeile: 2 });
  });

  it("AK6: Vorschau «So wird gebucht» rechnet wie das Buchen und speichert nichts", async () => {
    const c = await codes();
    const vorher = (await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT) })).json().eintraege.length;
    const v = await app.inject({
      method: "POST", url: `/v1/unternehmen/${u1}/buchungen/vorschau`, headers: kopf(SCHLUESSEL_DIREKT),
      payload: { datum: "2026-09-01", zeilen: [{ kontoId: konto["3200"], seite: "H", betrag: "108.10", mwstCodeId: c["V81"]!.id }] },
    });
    expect(v.statusCode, v.body).toBe(200);
    expect(v.json()).toMatchObject({ summeSoll: "0.00", summeHaben: "108.10" });
    expect(v.json().zeilen.map((x: { kontoNummer: string; betrag: string }) => `${x.kontoNummer} ${x.betrag}`)).toEqual(["3200 100.00", "2200 8.10"]);
    expect((await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT) })).json().eintraege.length).toBe(vorher);
  });

  it("AK3/AK5: verwendeter Code hat Code, Satz, Typ fest; sperren und Gültigkeit wirken beim Buchen; löschen nur unverwendet", async () => {
    const c = await codes();
    expect(c["V81"]!.verwendet).toBe(true);
    for (const fest of [{ satz: "8.5" }, { code: "V82" }, { typ: "andere" }, { betragsart: "exklusive" }]) {
      const r = await app.inject({ method: "PATCH", url: `${basis()}/V81`, headers: inhaber(neuerSchluessel()), payload: fest });
      expect(r.statusCode, JSON.stringify(fest)).toBe(409);
      expect(r.json().code).toBe("mwst_code_verwendet");
    }
    expect((await app.inject({ method: "DELETE", url: `${basis()}/V81`, headers: inhaber() })).json().code).toBe("mwst_code_verwendet");
    const zeilen = [{ kontoId: konto["1020"], seite: "S", betrag: "108.10" }, { kontoId: konto["3200"], seite: "H", betrag: "108.10", mwstCodeId: c["V81"]!.id }];
    // Gültigkeit: massgebend ist das Steuerdatum
    const bis = await app.inject({ method: "PATCH", url: `${basis()}/V81`, headers: inhaber(neuerSchluessel()), payload: { gueltigBis: "2026-08-31", bezeichnung: "Umsatz 8.1% (bis August)" } });
    expect(bis.statusCode, bis.body).toBe(200);
    const zuSpaet = await buchen(zeilen);
    expect(zuSpaet.statusCode).toBe(422);
    expect(zuSpaet.json().code).toBe("mwst_code_nicht_gueltig");
    expect((await buchen(zeilen, { steuerdatum: "2026-08-31" })).statusCode).toBe(201);
    await app.inject({ method: "PATCH", url: `${basis()}/V81`, headers: inhaber(neuerSchluessel()), payload: { gueltigBis: null } });
    // Sperre
    expect((await app.inject({ method: "PATCH", url: `${basis()}/V81`, headers: inhaber(neuerSchluessel()), payload: { gesperrt: true } })).json().gesperrt).toBe(true);
    const gesperrt = await buchen(zeilen);
    expect(gesperrt.statusCode).toBe(422);
    expect(gesperrt.json().code).toBe("mwst_code_gesperrt");
    await app.inject({ method: "PATCH", url: `${basis()}/V81`, headers: inhaber(neuerSchluessel()), payload: { gesperrt: false } });
    expect((await buchen(zeilen)).statusCode).toBe(201);
    // unverwendet: löschen geht, danach 404
    expect((await app.inject({ method: "DELETE", url: `${basis()}/V77-A`, headers: inhaber() })).statusCode).toBe(204);
    expect((await app.inject({ method: "DELETE", url: `${basis()}/V77-A`, headers: inhaber() })).statusCode).toBe(404);
  });

  it("AK4/AK8: Sammelaktion und «Aus Vorgabe ergänzen»", async () => {
    const aktion = (payload: unknown) => app.inject({ method: "POST", url: `${basis()}/sammelaktion`, headers: inhaber(neuerSchluessel()), payload });
    const pruefen = await aktion({ aktion: "loeschen", codes: ["V81", "V26", "XX"], nurPruefen: true });
    expect(pruefen.statusCode, pruefen.body).toBe(200);
    expect(pruefen.json().erledigt.map((x: { code: string }) => x.code)).toEqual(["V26"]);
    expect(pruefen.json().uebersprungen.map((x: { code: string; fehler: string }) => `${x.code} ${x.fehler}`)).toEqual(["V81 mwst_code_verwendet", "XX nicht_gefunden"]);
    expect((await codes())["V26"]).toBeDefined();
    const echt = await aktion({ aktion: "loeschen", codes: ["V26"] });
    expect(echt.json().erledigt).toHaveLength(1);
    expect((await codes())["V26"]).toBeUndefined();
    const sperren = await aktion({ aktion: "sperren", codes: ["V38", "V0"] });
    expect(sperren.json().erledigt).toHaveLength(2);
    expect((await aktion({ aktion: "sperren", codes: ["V38"] })).json().uebersprungen[0].fehler).toBe("unveraendert");
    await aktion({ aktion: "aktivieren", codes: ["V38", "V0"] });
    const erg = await app.inject({ method: "POST", url: `${basis()}/ergaenzen`, headers: inhaber() });
    expect(erg.statusCode, erg.body).toBe(200);
    expect(erg.json().angelegt).toEqual(["V26"]);
    expect((await app.inject({ method: "POST", url: `${basis()}/ergaenzen`, headers: inhaber() })).json().angelegt).toEqual([]);
  });

  it("AK2/AK10: nur der Inhaber pflegt; ein Schlüssel (Buchhalter) liest; fremder Mandant sieht und ändert nichts", async () => {
    const lesen = await app.inject({ method: "GET", url: basis(), headers: kopf(SCHLUESSEL_DIREKT) });
    expect(lesen.statusCode).toBe(200);
    const neu = { code: "T1", bezeichnung: "Test", satz: "1", typ: "umsatzsteuer", betragsart: "inklusive", umsatzsteuerKonto: "2200" };
    for (const r of [
      await app.inject({ method: "POST", url: basis(), headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: neu }),
      await app.inject({ method: "PATCH", url: `${basis()}/V38`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: { gesperrt: true } }),
      await app.inject({ method: "DELETE", url: `${basis()}/V38`, headers: kopf(SCHLUESSEL_DIREKT) }),
      await app.inject({ method: "POST", url: `${basis()}/sammelaktion`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: { aktion: "sperren", codes: ["V38"] } }),
      await app.inject({ method: "POST", url: `${basis()}/ergaenzen`, headers: kopf(SCHLUESSEL_DIREKT) }),
    ]) {
      expect(r.statusCode, r.body).toBe(403);
    }
    for (const r of [
      await app.inject({ method: "GET", url: basis(), headers: kopf(SCHLUESSEL_FREMD) }),
      await app.inject({ method: "PATCH", url: `${basis()}/V38`, headers: kopf(SCHLUESSEL_FREMD, neuerSchluessel()), payload: { gesperrt: true } }),
      await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen/vorschau`, headers: kopf(SCHLUESSEL_FREMD), payload: { datum: "2026-09-01", zeilen: [{ kontoId: konto["1020"], seite: "S", betrag: "1.00" }] } }),
    ]) {
      expect([403, 404]).toContain(r.statusCode);
    }
    // ein Code des fremden Unternehmens lässt sich nicht buchen
    const fremd = ((await app.inject({ method: "GET", url: `/v1/unternehmen/${fremdU}/mwst-codes`, headers: kopf(SCHLUESSEL_FREMD) })).json() as Code[])[0];
    if (fremd) {
      const r = await buchen([{ kontoId: konto["1020"], seite: "S", betrag: "10.00" }, { kontoId: konto["3200"], seite: "H", betrag: "10.00", mwstCodeId: fremd.id }]);
      expect(r.statusCode).toBe(422);
      expect(r.json().code).toBe("mwst_code_fremd");
    }
    expect((await codes())["V38"]!.gesperrt).toBe(false);
  });
});

describe("Sprint 12: Kostenstellenstammdaten über REST und GraphQL", () => {
  const basis = () => `/v1/unternehmen/${u1}/kostenstellen`;
  let n = 0;
  const ich = () => ({ "x-test-benutzer": inhaberId, "idempotency-key": `s12-${++n}-${Date.now()}` });
  type Ks = { id: string; nummer: string; bezeichnung: string; aktiv: boolean; gueltigVon: string | null; gueltigBis: string | null; bebucht: boolean };
  const liste = async () => Object.fromEntries(((await app.inject({ method: "GET", url: basis(), headers: { "x-test-benutzer": inhaberId } })).json() as Ks[]).map((x) => [x.nummer, x]));
  const anlegen = (payload: object) => app.inject({ method: "POST", url: basis(), headers: ich(), payload });
  const aendern = (kennung: string, payload: object) => app.inject({ method: "PATCH", url: `${basis()}/${kennung}`, headers: ich(), payload });
  const sammel = (payload: object) => app.inject({ method: "POST", url: `${basis()}/sammelaktion`, headers: ich(), payload });
  const buchen = (ks: string, datum: string) =>
    app.inject({
      method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, `s12-b-${++n}-${Date.now()}`),
      payload: { datum, text: "Sprint 12", buchen: true, zeilen: [{ kontoId: konto["6500"], seite: "S", betrag: "50.00", kostenstelleId: ks }, { kontoId: konto["1020"], seite: "H", betrag: "50.00" }] },
    });

  beforeAll(async () => {
    const an = await app.inject({ method: "PATCH", url: `/v1/unternehmen/${u1}`, headers: ich(), payload: { kostenstellenAktiv: true } });
    expect(an.statusCode, an.body).toBe(200);
  });

  it("AK2: anlegen mit Gültigkeit, ändern über Nummer und id, sperren, aktivieren, löschen", async () => {
    const neu = await anlegen({ nummer: "S12-1", bezeichnung: "Projekt Umbau", gueltigVon: "2026-03-01", gueltigBis: "2026-12-31" });
    expect(neu.statusCode, neu.body).toBe(201);
    expect(neu.json()).toMatchObject({ nummer: "S12-1", bezeichnung: "Projekt Umbau", aktiv: true, gueltigVon: "2026-03-01", gueltigBis: "2026-12-31", bebucht: false });
    expect((await anlegen({ nummer: "S12-1", bezeichnung: "Doppelt" })).json().code).toBe("doppelt");
    expect((await anlegen({ nummer: "S12 2", bezeichnung: "Leerzeichen" })).statusCode).toBe(400);
    expect((await anlegen({ nummer: "S12-2", bezeichnung: "Verdreht", gueltigVon: "2026-12-31", gueltigBis: "2026-01-01" })).statusCode).toBe(400);
    const a = await aendern("S12-1", { nummer: "S12-9", bezeichnung: "Projekt Umbau Büro", gueltigBis: null });
    expect(a.statusCode, a.body).toBe(200);
    expect(a.json()).toMatchObject({ nummer: "S12-9", bezeichnung: "Projekt Umbau Büro", gueltigVon: "2026-03-01", gueltigBis: null });
    expect((await aendern(neu.json().id, { aktiv: false })).json()).toMatchObject({ nummer: "S12-9", aktiv: false });
    const gesperrt = await aendern("S12-9", { bezeichnung: "Geht nicht" });
    expect(gesperrt.statusCode).toBe(409);
    expect(gesperrt.json().code).toBe("kostenstelle_gesperrt");
    expect((await app.inject({ method: "DELETE", url: `${basis()}/S12-9`, headers: { "x-test-benutzer": inhaberId } })).json().code).toBe("kostenstelle_gesperrt");
    expect((await aendern("S12-9", { aktiv: true })).json().aktiv).toBe(true);
    expect((await aendern("S12-9", {})).statusCode).toBe(400);
    expect((await aendern("gibt-es-nicht", { bezeichnung: "x" })).statusCode).toBe(404);
    expect((await app.inject({ method: "DELETE", url: `${basis()}/S12-9`, headers: { "x-test-benutzer": inhaberId } })).statusCode).toBe(204);
    expect((await liste())["S12-9"]).toBeUndefined();
  });

  it("AK3/AK6: bebucht bleibt die Nummer fest; ausserhalb der Gültigkeit und gesperrt wird nicht gebucht", async () => {
    const ks = (await anlegen({ nummer: "810", bezeichnung: "Projekt Messe", gueltigVon: "2026-04-01", gueltigBis: "2026-09-30" })).json() as Ks;
    const frueh = await buchen(ks.id, "2026-03-31");
    expect(frueh.statusCode).toBe(422);
    expect(frueh.json().code).toBe("kostenstelle_nicht_gueltig");
    expect((await buchen(ks.id, "2026-10-01")).json().code).toBe("kostenstelle_nicht_gueltig");
    expect((await buchen(ks.id, "2026-04-01")).statusCode).toBe(201);
    expect((await liste())["810"]!.bebucht).toBe(true);
    const nummer = await aendern("810", { nummer: "811" });
    expect(nummer.statusCode).toBe(409);
    expect(nummer.json().code).toBe("kostenstelle_bebucht");
    expect((await app.inject({ method: "DELETE", url: `${basis()}/810`, headers: { "x-test-benutzer": inhaberId } })).json().code).toBe("kostenstelle_bebucht");
    expect((await aendern("810", { bezeichnung: "Projekt Messe Basel", gueltigBis: "2026-12-31" })).json()).toMatchObject({ bezeichnung: "Projekt Messe Basel", gueltigBis: "2026-12-31" });
    await aendern("810", { aktiv: false });
    expect((await buchen(ks.id, "2026-05-01")).json().code).toBe("kostenstelle_inaktiv");
    await aendern("810", { aktiv: true });
  });

  it("AK4/AK5: Sammelaktion mit Bereich und Liste, nurPruefen, Übersprungenes mit Grund", async () => {
    for (const nr of ["820", "821", "822"]) expect((await anlegen({ nummer: nr, bezeichnung: `Stelle ${nr}` })).statusCode).toBe(201);
    const a = await sammel({ aktion: "aendern", von: "820", bis: "829", gueltigVon: "2027-01-01" });
    expect(a.statusCode, a.body).toBe(200);
    expect(a.json()).toMatchObject({ aktion: "aendern", nurPruefen: false, erledigt: [{ nummer: "820" }, { nummer: "821" }, { nummer: "822" }], uebersprungen: [] });
    expect((await liste())["821"]).toMatchObject({ gueltigVon: "2027-01-01", gueltigBis: null });
    const leeren = await sammel({ aktion: "aendern", nummern: ["820", "821", "822"], gueltigVon: null, gueltigBis: "2027-12-31" });
    expect(leeren.json().erledigt).toHaveLength(3);
    expect((await liste())["822"]).toMatchObject({ gueltigVon: null, gueltigBis: "2027-12-31" });
    const s = await sammel({ aktion: "sperren", nummern: ["821", "999"] });
    expect(s.json().erledigt).toEqual([{ nummer: "821", bezeichnung: "Stelle 821" }]);
    expect(s.json().uebersprungen).toMatchObject([{ nummer: "999", code: "nicht_gefunden" }]);
    const pruefen = await sammel({ aktion: "loeschen", nummern: ["810", "820", "821", "822"], nurPruefen: true });
    expect(pruefen.json().erledigt.map((x: { nummer: string }) => x.nummer)).toEqual(["820", "822"]);
    expect(pruefen.json().uebersprungen.map((x: { nummer: string; code: string }) => [x.nummer, x.code])).toEqual([["810", "kostenstelle_bebucht"], ["821", "kostenstelle_gesperrt"]]);
    expect((await liste())["820"]).toBeDefined();
    expect((await sammel({ aktion: "aktivieren", nummern: ["821"] })).json().erledigt).toHaveLength(1);
    expect((await sammel({ aktion: "loeschen", von: "820", bis: "822" })).json().erledigt).toHaveLength(3);
    expect(Object.keys(await liste()).filter((x) => x.startsWith("82"))).toEqual([]);
    expect((await sammel({ aktion: "aendern", nummern: ["810"] })).statusCode).toBe(400);
    expect((await sammel({ aktion: "sperren", nummern: ["810"], von: "1", bis: "9" })).statusCode).toBe(400);
  });

  it("AK10/AK11: nur der Inhaber pflegt; ein Schlüssel (Buchhalter) liest; fremder Mandant sieht und ändert nichts; GraphQL liest die neuen Felder", async () => {
    expect((await app.inject({ method: "GET", url: basis(), headers: kopf(SCHLUESSEL_DIREKT) })).statusCode).toBe(200);
    for (const r of [
      await app.inject({ method: "POST", url: basis(), headers: kopf(SCHLUESSEL_DIREKT, `s12-x-${++n}-${Date.now()}`), payload: { nummer: "830", bezeichnung: "Nein" } }),
      await app.inject({ method: "PATCH", url: `${basis()}/810`, headers: kopf(SCHLUESSEL_DIREKT, `s12-x-${++n}-${Date.now()}`), payload: { bezeichnung: "Nein" } }),
      await app.inject({ method: "DELETE", url: `${basis()}/810`, headers: kopf(SCHLUESSEL_DIREKT) }),
      await app.inject({ method: "POST", url: `${basis()}/sammelaktion`, headers: kopf(SCHLUESSEL_DIREKT, `s12-x-${++n}-${Date.now()}`), payload: { aktion: "sperren", nummern: ["810"] } }),
    ]) {
      expect(r.statusCode, r.body).toBe(403);
    }
    for (const r of [
      await app.inject({ method: "GET", url: basis(), headers: kopf(SCHLUESSEL_FREMD) }),
      await app.inject({ method: "PATCH", url: `${basis()}/810`, headers: kopf(SCHLUESSEL_FREMD, `s12-x-${++n}-${Date.now()}`), payload: { bezeichnung: "Fremd" } }),
      await app.inject({ method: "DELETE", url: `${basis()}/810`, headers: kopf(SCHLUESSEL_FREMD) }),
    ]) {
      expect(r.statusCode, r.body).toBe(403);
    }
    expect((await liste())["810"]).toMatchObject({ bezeichnung: "Projekt Messe Basel", aktiv: true });
    const q = `query($u: ID!) { kostenstellen(unternehmenId: $u) { nummer bezeichnung aktiv gueltigVon gueltigBis bebucht } }`;
    const g = await app.inject({ method: "POST", url: "/v1/graphql", headers: kopf(SCHLUESSEL_DIREKT), payload: { query: q, variables: { u: u1 } } });
    expect(g.json().data.kostenstellen).toContainEqual({ nummer: "810", bezeichnung: "Projekt Messe Basel", aktiv: true, gueltigVon: "2026-04-01", gueltigBis: "2026-12-31", bebucht: true });
    const fremd = await app.inject({ method: "POST", url: "/v1/graphql", headers: kopf(SCHLUESSEL_FREMD), payload: { query: q, variables: { u: u1 } } });
    expect(fremd.json().errors[0].extensions.code).toBe("keine_berechtigung");
  });
});

describe("Sprint 13: Geschäftspartner über REST und GraphQL", () => {
  const inhaber = (idem?: string) => ({ "x-test-benutzer": inhaberId, ...(idem ? { "idempotency-key": idem } : {}) });
  const basis = () => `/v1/unternehmen/${u1}/geschaeftspartner`;
  type P = { id: string; nummer: number; anzeigename: string; aktiv: boolean; kontaktpersonen?: { id: string; name: string }[] } & Record<string, unknown>;
  const anlegen = (payload: object, headers: Record<string, string> = inhaber(neuerSchluessel())) => app.inject({ method: "POST", url: basis(), headers, payload });
  const aendern = (kennung: string | number, payload: object, headers: Record<string, string> = inhaber(neuerSchluessel())) => app.inject({ method: "PATCH", url: `${basis()}/${kennung}`, headers, payload });
  let firma: P;
  let privat: P;

  it("AK2/AK3/AK4: anlegen mit allen Angaben; die Nummer vergibt Rebell fortlaufend und nimmt keine an", async () => {
    const r = await anlegen({
      name: "Garage Keller GmbH", zusatz: "Abteilung Buchhaltung", strasse: "Industriestrasse", hausnummer: "12a", plz: "8400", ort: "Winterthur", email: "buchhaltung@garage-keller.example",
      telefon: "+41 52 555 01 23", website: "www.garage-keller.example", bemerkung: "Rechnungen immer mit Bestellnummer.", uid: "CHE-109.322.551", kunde: true, lieferant: true,
    });
    expect(r.statusCode, r.body).toBe(201);
    firma = r.json();
    expect(firma).toMatchObject({ art: "firma", anzeigename: "Garage Keller GmbH", hausnummer: "12a", plz: "8400", email: "buchhaltung@garage-keller.example", bemerkung: "Rechnungen immer mit Bestellnummer.", kunde: true, lieferant: true, aktiv: true, bebucht: false, kontaktpersonen: [] });
    expect(firma.nummer).toBeGreaterThan(1000);
    const p = await anlegen({ art: "privatperson", anrede: "frau", vorname: "Anna", name: "Meier", strasse: "Seestrasse", hausnummer: "8", plz: "8002", ort: "Zürich", kunde: true });
    expect(p.statusCode, p.body).toBe(201);
    privat = p.json();
    expect(privat).toMatchObject({ nummer: firma.nummer + 1, art: "privatperson", anrede: "frau", vorname: "Anna", name: "Meier", anzeigename: "Meier Anna" });
    // eine mitgegebene Nummer lehnt das Schema ab; ohne Idempotency-Key und ohne Name geht es nicht
    expect((await anlegen({ name: "Wunschnummer AG", kunde: true, nummer: 5 })).statusCode).toBe(400);
    expect((await aendern(firma.id, { nummer: 5 })).statusCode).toBe(400);
    expect((await anlegen({ name: "Ohne Schlüssel AG", kunde: true }, inhaber())).statusCode).toBe(400);
    expect((await anlegen({ kunde: true })).statusCode).toBe(400);
    for (const falsch of [{ email: "keine-adresse" }, { plz: "80021" }, { vorname: "Peter" }, { land: "CHE" }]) {
      const f = await anlegen({ name: `Falsch ${JSON.stringify(falsch)}`, kunde: true, ...falsch });
      expect(f.statusCode, JSON.stringify(falsch)).toBe(400);
    }
  });

  it("AK1: lesen über Kennung oder Nummer; Suche nach Nummer, Vorname, Ort und E-Mail; Filter Rolle und nurAktive", async () => {
    expect((await app.inject({ method: "GET", url: `${basis()}/${firma.nummer}`, headers: inhaber() })).json().id).toBe(firma.id);
    expect((await app.inject({ method: "GET", url: `${basis()}/${firma.id}`, headers: inhaber() })).json().nummer).toBe(firma.nummer);
    expect((await app.inject({ method: "GET", url: `${basis()}/999999`, headers: inhaber() })).statusCode).toBe(404);
    expect((await app.inject({ method: "GET", url: `${basis()}/abc`, headers: inhaber() })).statusCode).toBe(400);
    const suche = async (q: string) => ((await app.inject({ method: "GET", url: `${basis()}?${q}`, headers: kopf(SCHLUESSEL_ENTWURF) })).json() as P[]).map((x) => x.nummer);
    expect(await suche(`suche=${firma.nummer}`)).toContain(firma.nummer);
    expect(await suche("suche=Anna")).toEqual([privat.nummer]);
    expect(await suche("suche=garage-keller.example")).toEqual([firma.nummer]);
    expect(await suche("suche=Winterthur&rolle=lieferant")).toEqual([firma.nummer]);
    expect(await suche("suche=Meier&rolle=lieferant")).toEqual([]);
    const alle = await suche("");
    expect(alle).toEqual([...alle].sort((a, b) => a - b));
  });

  it("AK10: gleiche UID 409 uid_vergeben; gleicher Name und Ort 409 partner_dublette mit Treffern, mit Bestätigung 201", async () => {
    const uid = await anlegen({ name: "Andere mit gleicher UID AG", kunde: true, uid: "CHE-109.322.551" });
    expect(uid.statusCode).toBe(409);
    expect(uid.json().code).toBe("uid_vergeben");
    const d = await anlegen({ name: "garage  keller gmbh", ort: "WINTERTHUR", lieferant: true });
    expect(d.statusCode).toBe(409);
    expect(d.json()).toMatchObject({ code: "partner_dublette", treffer: [{ id: firma.id, nummer: firma.nummer, anzeigename: "Garage Keller GmbH", ort: "Winterthur", kunde: true, lieferant: true, aktiv: true }] });
    const trotzdem = await anlegen({ name: "Garage Keller GmbH", ort: "Winterthur", lieferant: true, dublettenBestaetigt: true });
    expect(trotzdem.statusCode, trotzdem.body).toBe(201);
    expect(trotzdem.json().nummer).toBe(privat.nummer + 1);
    const um = await aendern(privat.id, { art: "firma", name: "Garage Keller GmbH", ort: "Winterthur" });
    expect(um.json().code).toBe("partner_dublette");
  });

  it("AK5/AK6: Kontaktpersonen und Bankverbindungen; IBAN nur durch Menschen", async () => {
    const kp = await app.inject({ method: "POST", url: `${basis()}/${firma.nummer}/kontaktpersonen`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: { anrede: "herr", vorname: "Markus", name: "Keller", funktion: "Geschäftsführer", email: "m.keller@garage-keller.example" } });
    expect(kp.statusCode, kp.body).toBe(201);
    const id = kp.json().id;
    const g = await app.inject({ method: "PATCH", url: `${basis()}/${firma.id}/kontaktpersonen/${id}`, headers: inhaber(neuerSchluessel()), payload: { telefon: "+41 52 555 01 20", funktion: null } });
    expect(g.json()).toMatchObject({ name: "Keller", telefon: "+41 52 555 01 20", funktion: null });
    expect((await app.inject({ method: "POST", url: `${basis()}/${firma.id}/kontaktpersonen`, headers: inhaber(neuerSchluessel()), payload: { name: "X", email: "falsch" } })).statusCode).toBe(400);
    expect(((await app.inject({ method: "GET", url: `${basis()}/${firma.id}/kontaktpersonen`, headers: inhaber() })).json() as { name: string }[]).map((x) => x.name)).toEqual(["Keller"]);
    expect((await app.inject({ method: "GET", url: `${basis()}/${firma.id}`, headers: inhaber() })).json().kontaktpersonen).toHaveLength(1);
    const zwei = await app.inject({ method: "POST", url: `${basis()}/${firma.id}/kontaktpersonen`, headers: inhaber(neuerSchluessel()), payload: { name: "Vogt" } });
    expect((await app.inject({ method: "DELETE", url: `${basis()}/${firma.id}/kontaktpersonen/${zwei.json().id}`, headers: inhaber(neuerSchluessel()) })).statusCode).toBe(204);
    expect((await app.inject({ method: "DELETE", url: `${basis()}/${firma.id}/kontaktpersonen/${zwei.json().id}`, headers: inhaber(neuerSchluessel()) })).statusCode).toBe(404);

    const iban = await app.inject({ method: "POST", url: `${basis()}/${firma.nummer}/bankverbindungen`, headers: inhaber(neuerSchluessel()), payload: { iban: "CH93 0076 2011 6238 5295 7", gueltigAb: "2026-09-01" } });
    expect(iban.statusCode, iban.body).toBe(201);
    expect(iban.json()).toMatchObject([{ iban: "CH9300762011623852957", gueltigAb: "2026-09-01", erfasstVon: "Anna Muster", stand: "gueltig" }]);
    const agent = await app.inject({ method: "POST", url: `${basis()}/${firma.nummer}/bankverbindungen`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: { iban: "DE89370400440532013000" } });
    expect(agent.statusCode).toBe(403);
    expect(agent.json().code).toBe("nur_mensch");
  });

  it("AK8/AK11: sperren und aktivieren nur als Person; gesperrt 409; kein DELETE", async () => {
    const schluessel = await aendern(privat.id, { aktiv: false }, kopf(SCHLUESSEL_DIREKT, neuerSchluessel()));
    expect(schluessel.statusCode).toBe(403);
    expect((await aendern(privat.id, { telefon: "+41 44 555 01 01" }, kopf(SCHLUESSEL_DIREKT, neuerSchluessel()))).json().telefon).toBe("+41 44 555 01 01");
    expect((await aendern(privat.nummer, { aktiv: false })).json().aktiv).toBe(false);
    const gesperrt = await aendern(privat.id, { ort: "Bern" });
    expect(gesperrt.statusCode).toBe(409);
    expect(gesperrt.json().code).toBe("partner_gesperrt");
    const buchung = await app.inject({
      method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()),
      payload: { datum: "2026-09-02", text: "Sprint 13", buchen: true, zeilen: [{ kontoId: konto["1100"], seite: "S", betrag: "50.00", geschaeftspartnerId: privat.id }, { kontoId: konto["1020"], seite: "H", betrag: "50.00" }] },
    });
    expect(buchung.statusCode).toBe(409);
    expect(buchung.json().code).toBe("partner_gesperrt");
    expect((await aendern(privat.id, { aktiv: true, ort: "Bern", plz: "3011" })).json()).toMatchObject({ aktiv: true, ort: "Bern" });
    expect((await app.inject({ method: "DELETE", url: `${basis()}/${privat.id}`, headers: inhaber(neuerSchluessel()) })).statusCode).toBe(404);
    // ein Zugang, der nur Entwürfe erstellen darf, legt Partner an (Rolle Buchhalter); ein fremder sieht nichts
    expect((await anlegen({ name: "Vom Entwurfszugang AG", kunde: true }, kopf(SCHLUESSEL_ENTWURF, neuerSchluessel()))).statusCode).toBe(201);
    expect((await app.inject({ method: "GET", url: `${basis()}/${firma.id}`, headers: kopf(SCHLUESSEL_FREMD) })).statusCode).toBe(403);
    expect((await aendern(firma.id, { name: "Gekapert" }, kopf(SCHLUESSEL_FREMD, neuerSchluessel()))).statusCode).toBe(403);
  });

  it("AK9: Sammelaktion sperren, aktivieren, ändern; nur als Person; nurPruefen speichert nichts", async () => {
    const sammel = (payload: object, headers: Record<string, string> = inhaber(neuerSchluessel())) => app.inject({ method: "POST", url: `${basis()}/sammelaktion`, headers, payload });
    expect((await sammel({ aktion: "sperren", nummern: [firma.nummer] }, kopf(SCHLUESSEL_DIREKT, neuerSchluessel()))).statusCode).toBe(403);
    expect((await sammel({ aktion: "loeschen", nummern: [firma.nummer] })).statusCode).toBe(400);
    const probe = await sammel({ aktion: "sperren", von: firma.nummer, bis: privat.nummer, nurPruefen: true });
    expect(probe.json()).toMatchObject({ nurPruefen: true, erledigt: [{ nummer: firma.nummer, anzeigename: "Garage Keller GmbH" }, { nummer: privat.nummer }], uebersprungen: [] });
    const r = await sammel({ aktion: "sperren", nummern: [firma.nummer, privat.nummer, 999999] });
    expect(r.json().erledigt.map((x: { nummer: number }) => x.nummer)).toEqual([firma.nummer, privat.nummer]);
    expect(r.json().uebersprungen).toMatchObject([{ nummer: 999999, code: "nicht_gefunden" }]);
    const a = await sammel({ aktion: "aendern", von: firma.nummer, bis: privat.nummer, sprache: "fr" });
    expect(a.json().uebersprungen.map((x: { code: string }) => x.code)).toEqual(["partner_gesperrt", "partner_gesperrt"]);
    expect((await sammel({ aktion: "aktivieren", von: firma.nummer, bis: privat.nummer })).json().erledigt).toHaveLength(2);
    const b = await sammel({ aktion: "aendern", von: firma.nummer, bis: privat.nummer, sprache: "fr", mahnsperre: true });
    expect(b.json().erledigt).toHaveLength(2);
    expect((await app.inject({ method: "GET", url: `${basis()}/${privat.id}`, headers: inhaber() })).json()).toMatchObject({ sprache: "fr", mahnsperre: true, aktiv: true });
  });

  it("AK12/AK14: GraphQL liest die neuen Felder; «zentral» gibt es nicht mehr; fremder Zugang sieht nichts", async () => {
    const q = `query($u: ID!) { geschaeftspartner(unternehmenId: $u, suche: "Garage Keller", rolle: kunde) { nummer art anzeigename hausnummer email bebucht aktiv kontaktpersonen { name telefon } } }`;
    const g = await app.inject({ method: "POST", url: "/v1/graphql", headers: kopf(SCHLUESSEL_ENTWURF), payload: { query: q, variables: { u: u1 } } });
    expect(g.json().errors).toBeUndefined();
    expect(g.json().data.geschaeftspartner).toEqual([{ nummer: firma.nummer, art: "firma", anzeigename: "Garage Keller GmbH", hausnummer: "12a", email: "buchhaltung@garage-keller.example", bebucht: false, aktiv: true, kontaktpersonen: [{ name: "Keller", telefon: "+41 52 555 01 20" }] }]);
    const alt = await app.inject({ method: "POST", url: "/v1/graphql", headers: kopf(SCHLUESSEL_ENTWURF), payload: { query: `query($u: ID!) { geschaeftspartner(unternehmenId: $u) { zentral } }`, variables: { u: u1 } } });
    expect(alt.json().errors?.length).toBeGreaterThan(0);
    const fremd = await app.inject({ method: "POST", url: "/v1/graphql", headers: kopf(SCHLUESSEL_FREMD), payload: { query: q, variables: { u: u1 } } });
    expect(fremd.json().errors[0].extensions.code).toBe("keine_berechtigung");
    expect((await anlegen({ name: "Zentral AG", kunde: true, partnerId: firma.id })).statusCode).toBe(400);
  });
});
