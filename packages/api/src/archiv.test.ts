/**
 * Prüffälle F9 über die REST-API: Hochladen, Verknüpfen, Abrufen (jeder Zugriff in der Kette),
 * Prüfung mit Belegen im Speicher, Sperre im Speicher.
 * Sprint 6: jedes Glied sofort versiegelt (signiert, gesperrt abgelegt); ohne Versiegelung 503 und kein Beleginhalt.
 */
import { generateKeyPairSync } from "node:crypto";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Rebell, Versiegler, geschaeftsjahrEroeffnen, kontenListe, kontenplanEinrichten, schluesselHash } from "@rebell/db";
import { testDatenbank, type TestDb } from "@rebell/db/test";
import { bauen } from "./app.js";
import { DateiSpeicher } from "./speicher.js";

let t: TestDb;
let app: FastifyInstance;
let ordner: string;
let speicher: DateiSpeicher;
let u1: string;
let fremdU: string;
let inhaberId: string;
let konto: Record<string, string>;
let mandantA: string;
let versiegler: Versiegler;
const AGENT = "rbl_f9_agent_0123456789abcdef";
const FREMD = "rbl_f9_fremd_0123456789abcdef";
let n = 0;
const idem = () => `f9-test-${Date.now()}-${n++}`;
const mensch = (i?: string) => ({ "x-test-benutzer": inhaberId, ...(i ? { "idempotency-key": i } : {}) });
const agent = (s = AGENT, i?: string) => ({ authorization: `Bearer ${s}`, ...(i ? { "idempotency-key": i } : {}) });
const pdf = (text: string) => Buffer.from(`%PDF-1.4\n% ${text}\n%%EOF\n`);
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("Foto Quittung")]);

beforeAll(async () => {
  t = await testDatenbank();
  ordner = await mkdtemp(path.join(tmpdir(), "rebell-f9-"));
  speicher = new DateiSpeicher(ordner);
  versiegler = new Versiegler(generateKeyPairSync("ed25519").privateKey, speicher);
  const rebell = new Rebell(t.api, versiegler);
  for (const [name, schluessel] of [["f9a", AGENT], ["f9b", FREMD]] as const) {
    const r = (await t.admin.query("select * from rebell.mandant_eroeffnen($1, $2, 'gmbh', 'Inhaber', $3)", [name, `${name} GmbH`, `i@${name}.test`])).rows[0];
    await rebell.als({ typ: "benutzer", benutzerId: r.benutzer_id }, "api", async (trx, k) => {
      await kontenplanEinrichten(trx, k, r.unternehmen_id, "gmbh", "schlank", "keine");
      await geschaeftsjahrEroeffnen(trx, k, r.unternehmen_id, "2026-01-01");
      const s = await trx.insertInto("rebell.api_schluessel").values({ mandant_id: k.mandantId, bezeichnung: name, praefix: schluessel.slice(0, 8), hash: schluesselHash(schluessel), agent_name: "Kreditorenbuchhalter" }).returning("id").executeTakeFirstOrThrow();
      await trx.insertInto("rebell.api_schluessel_berechtigung").values({ mandant_id: k.mandantId, api_schluessel_id: s.id, unternehmen_id: r.unternehmen_id, rolle: "buchhalter" }).execute();
      if (name === "f9a") konto = Object.fromEntries((await kontenListe(trx, k, r.unternehmen_id)).map((x) => [x.nummer, x.id]));
    });
    if (name === "f9a") {
      u1 = r.unternehmen_id;
      mandantA = r.mandant_id;
      inhaberId = r.benutzer_id;
    } else fremdU = r.unternehmen_id;
  }
  app = await bauen({ rebell, speicher, sitzung: async (req) => (req.headers["x-test-benutzer"] as string) ?? null });
}, 60_000);

afterAll(async () => {
  await app?.close();
  await t?.ende();
});

const hochladen = (inhalt: Buffer, typ = "application/pdf", kopf = agent(AGENT, idem()), name = "rechnung.pdf") =>
  app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/belege?dateiname=${encodeURIComponent(name)}`, headers: { ...kopf, "content-type": typ }, payload: inhalt });

describe("F9 Belegarchiv über REST", () => {
  let belegId = "";
  let buchungId = "";

  it("hochladen: 201 mit Prüfwert und Sperrfrist; derselbe Inhalt 200 bereitsVorhanden; falscher Typ 422; ohne Idempotency-Key 400", async () => {
    const r = await hochladen(pdf("Rechnung Druckerei"), "application/pdf", agent(AGENT, "f9-erster-beleg"), "Rechnung Druckerei Muster AG.pdf");
    expect(r.statusCode, r.body).toBe(201);
    const b = r.json();
    expect(b).toMatchObject({ dateiname: "Rechnung Druckerei Muster AG.pdf", medientyp: "application/pdf", gesperrtBis: "2036-12-31", kanal: "api", bereitsVorhanden: false });
    belegId = b.id;
    expect((await hochladen(pdf("Rechnung Druckerei"))).json()).toMatchObject({ id: belegId, bereitsVorhanden: true });
    expect((await hochladen(pdf("Rechnung Druckerei"), "application/pdf", agent(AGENT, "f9-erster-beleg"))).statusCode).toBe(200);
    expect((await hochladen(Buffer.from("kein beleg, nur text"), "application/octet-stream")).json().code).toBe("beleg_ungueltig");
    expect((await hochladen(png, "image/png")).json().medientyp).toBe("image/png");
    const ohne = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/belege`, headers: { ...agent(), "content-type": "application/pdf" }, payload: pdf("x") });
    expect(ohne.json().code).toBe("idempotenz_schluessel_fehlt");
  });

  it("verknüpfen und lösen; Liste nach Buchung", async () => {
    const b = await app.inject({
      method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: agent(AGENT, idem()),
      payload: { datum: "2026-12-02", text: "Druckerei", zeilen: [{ kontoId: konto["6500"], seite: "S", betrag: "180.00" }, { kontoId: konto["1020"], seite: "H", betrag: "180.00" }] },
    });
    buchungId = b.json().id;
    const pfad = `/v1/unternehmen/${u1}/belege/${belegId}/buchungen/${buchungId}`;
    expect((await app.inject({ method: "PUT", url: pfad, headers: agent() })).statusCode).toBe(204);
    expect((await app.inject({ method: "PUT", url: pfad, headers: agent() })).json().code).toBe("doppelt");
    const liste = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/belege?buchungId=${buchungId}`, headers: agent() });
    expect(liste.json().map((x: { id: string }) => x.id)).toEqual([belegId]);
    expect((await app.inject({ method: "DELETE", url: pfad, headers: agent() })).statusCode).toBe(204);
    expect((await app.inject({ method: "PUT", url: pfad, headers: agent() })).statusCode).toBe(204);
  });

  it("AK2: Abruf von Inhalt und Angaben steht mit Absender und Weg im Verlauf (Kette)", async () => {
    const inhalt = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/belege/${belegId}/inhalt`, headers: mensch() });
    expect(inhalt.statusCode).toBe(200);
    expect(inhalt.headers["content-type"]).toBe("application/pdf");
    expect(inhalt.rawPayload.toString()).toContain("Rechnung Druckerei");
    const a = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/belege/${belegId}`, headers: agent() });
    const verlauf = a.json().verlauf as { art: string; zweck?: string; absender: { typ: string } }[];
    expect(verlauf.map((v) => v.art)).toEqual(["beleg", "verknuepfen", "loesen", "verknuepfen", "zugriff", "zugriff"]);
    expect(verlauf[4]).toMatchObject({ zweck: "inhalt", absender: { typ: "benutzer" } });
    expect(verlauf[5]).toMatchObject({ zweck: "angaben", absender: { typ: "api_schluessel" } });
    expect(a.json().buchungen).toEqual([buchungId]);
  });

  it("Mandantentrennung: fremder Zugang bekommt weder Liste noch Inhalt", async () => {
    expect((await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/belege`, headers: agent(FREMD) })).statusCode).toBe(403);
    expect((await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/belege/${belegId}/inhalt`, headers: agent(FREMD) })).statusCode).toBe(404);
    expect((await app.inject({ method: "GET", url: `/v1/unternehmen/${fremdU}/belege/${belegId}`, headers: agent(FREMD) })).statusCode).toBe(404);
  });

  it("AK1 und AK3: Prüfung mit Inhalten ok; veränderte Datei im Speicher wird erkannt; Löschen vor Ablauf verweigert", async () => {
    const ok = await app.inject({ method: "GET", url: "/v1/archiv/pruefung?inhalte=true", headers: agent() });
    expect(ok.json()).toMatchObject({ ok: true, befunde: [], belege: { geprueft: 2, ohneInhalt: 0 } });
    expect(ok.json().glieder).toBeGreaterThan(5);

    const b = (await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/belege/${belegId}`, headers: agent() })).json();
    const datei = path.join(ordner, (await t.admin.query("select speicher_schluessel from rebell.beleg where id = $1", [belegId])).rows[0].speicher_schluessel);
    await expect(speicher.loeschenVersuchen(path.relative(ordner, datei))).rejects.toThrow(/beleg_gesperrt/);
    await writeFile(datei, pdf("Rechnung Druckerei, Betrag geändert"));
    const nachher = (await app.inject({ method: "GET", url: "/v1/archiv/pruefung?inhalte=true", headers: agent() })).json();
    expect(nachher.ok).toBe(false);
    expect(nachher.befunde.map((x: { befund: string }) => x.befund)).toContain(`Beleg ${b.id}: Inhalt weicht vom Prüfwert ab`);
    const abruf = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/belege/${belegId}/inhalt`, headers: agent() });
    expect(abruf.json().code).toBe("speicher_fehler");
  });

  it("ohne Belegspeicher: 503", async () => {
    const ohne = await bauen({ rebell: new Rebell(t.api) });
    const r = await ohne.inject({ method: "POST", url: `/v1/unternehmen/${u1}/belege`, headers: { ...agent(AGENT, idem()), "content-type": "application/pdf" }, payload: pdf("neu ohne speicher") });
    expect(r.statusCode).toBe(503);
    await ohne.close();
  });
});

describe("Sprint 6: sofortige Versiegelung über REST", () => {
  const kette = () => readdir(path.join(ordner, mandantA, "kette")).then((n) => n.filter((x) => x.endsWith(".json")).sort());
  const kennzahl = async (name: string) => Number(new RegExp(`^${name} (\\d+)$`, "m").exec((await app.inject({ method: "GET", url: "/kennzahlen" })).body)?.[1]);
  let belegId = "";

  it("AK1: Hochladen und Abruf sind sofort versiegelt: Objekt im Speicher, gesperrt, Verlauf zeigt «versiegelt am»", async () => {
    const vorher = (await kette()).length;
    const zaehler = await kennzahl("rebell_archiv_glieder_versiegelt_total");
    const r = await hochladen(pdf("Rechnung Sprint 6"));
    expect(r.statusCode, r.body).toBe(201);
    belegId = r.json().id;
    expect((await kette()).length).toBe(vorher + 1);
    const a = (await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/belege/${belegId}`, headers: mensch() })).json();
    const verlauf = a.verlauf as { nr: number; art: string; zeit: string; versiegeltAm: string | null; nachgetragen: boolean; pruefwert: string }[];
    expect(verlauf.map((v) => v.art)).toEqual(["beleg", "zugriff"]);
    for (const v of verlauf) {
      expect(v.nachgetragen).toBe(false);
      expect(Math.abs(Date.parse(v.versiegeltAm!) - Date.parse(v.zeit))).toBeLessThan(5000);
      const schluessel = `${mandantA}/kette/${String(v.nr).padStart(12, "0")}-${v.pruefwert}.json`;
      expect(JSON.parse(await readFile(path.join(ordner, schluessel), "utf8"))).toMatchObject({ nr: v.nr, pruefwert: v.pruefwert, versiegeltAm: v.versiegeltAm, schluessel: versiegler.schluessel });
      const sperre = await speicher.sperre(schluessel);
      expect(sperre).toMatchObject({ modus: "COMPLIANCE", bis: "2036-12-31T23:59:59.000Z" });
      // AK10: Zeitpunkt, den der Speicher selbst für das Objekt führt, liegt beim Zeitpunkt des Glieds
      expect(Math.abs(Date.parse(sperre.abgelegtAm!) - Date.parse(v.zeit))).toBeLessThan(5000);
      await expect(speicher.loeschenVersuchen(schluessel)).rejects.toThrow(/beleg_gesperrt/);
    }
    expect(await kennzahl("rebell_archiv_glieder_versiegelt_total")).toBe(zaehler + 2);
    expect(await kennzahl("rebell_archiv_versiegelung_bereit")).toBe(1);
  });

  it("AK2: ohne Siegelschlüssel 503 versiegelung_fehler; kein Beleg, kein Glied, kein Inhalt", async () => {
    const ohne = await bauen({ rebell: new Rebell(t.api), speicher, sitzung: async (req) => (req.headers["x-test-benutzer"] as string) ?? null });
    const stand = async () => (await t.admin.query("select (select count(*) from rebell.archiv_kette) as k, (select count(*) from rebell.beleg) as b, (select count(*) from rebell.beleg_verknuepfung) as v")).rows[0];
    const vorher = await stand();
    const buchung = (await app.inject({
      method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: agent(AGENT, idem()),
      payload: { datum: "2026-12-03", text: "Papier", zeilen: [{ kontoId: konto["6500"], seite: "S", betrag: "12.00" }, { kontoId: konto["1020"], seite: "H", betrag: "12.00" }] },
    })).json().id;
    const aufrufe = [
      await ohne.inject({ method: "POST", url: `/v1/unternehmen/${u1}/belege`, headers: { ...agent(AGENT, idem()), "content-type": "application/pdf" }, payload: pdf("ohne Siegel") }),
      await ohne.inject({ method: "GET", url: `/v1/unternehmen/${u1}/belege/${belegId}/inhalt`, headers: mensch() }),
      await ohne.inject({ method: "GET", url: `/v1/unternehmen/${u1}/belege/${belegId}`, headers: mensch() }),
      await ohne.inject({ method: "PUT", url: `/v1/unternehmen/${u1}/belege/${belegId}/buchungen/${buchung}`, headers: agent() }),
    ];
    for (const r of aufrufe) {
      expect(r.statusCode, r.body).toBe(503);
      expect(r.json().code).toBe("versiegelung_fehler");
      expect(r.body).not.toContain("Rechnung Sprint 6");
    }
    // ohne Glied geht es weiter: Liste und Buchungen
    expect((await ohne.inject({ method: "GET", url: `/v1/unternehmen/${u1}/belege`, headers: agent() })).statusCode).toBe(200);
    expect(await stand()).toEqual(vorher);
    expect((await ohne.inject({ method: "GET", url: "/kennzahlen" })).body).toContain("rebell_archiv_versiegelung_bereit 0");
    await ohne.close();
  });

  it("AK8: ein fehlgeschlagenes Versiegeln zählt in den Kennzahlen (Alarm)", async () => {
    const vorher = await kennzahl("rebell_archiv_versiegelung_fehler_total");
    const original = speicher.ablegen.bind(speicher);
    speicher.ablegen = async (schluessel, ...rest) => {
      if (schluessel.includes("/kette/")) throw new Error("Speicher nicht erreichbar");
      return original(schluessel, ...rest);
    };
    const r = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/belege/${belegId}/inhalt`, headers: mensch() });
    speicher.ablegen = original;
    expect(r.json()).toMatchObject({ code: "versiegelung_fehler", status: 503 });
    expect(await kennzahl("rebell_archiv_versiegelung_fehler_total")).toBe(vorher + 1);
    expect((await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/belege/${belegId}/inhalt`, headers: mensch() })).statusCode).toBe(200);
  });

  it("AK4: die Prüfung vergleicht jedes Glied mit dem Speicher und meldet Abweichungen", async () => {
    const pruefen = async () => (await app.inject({ method: "GET", url: "/v1/archiv/pruefung?inhalte=true", headers: agent() })).json();
    const sauber = await pruefen();
    // der veränderte Beleg aus dem Test davor bleibt der einzige Befund
    expect(sauber.befunde.map((x: { befund: string }) => x.befund).filter((x: string) => !x.includes("Inhalt weicht vom Prüfwert ab"))).toEqual([]);
    expect(sauber.versiegelung).toMatchObject({ glieder: sauber.glieder, nachgetragen: 0, imSpeicherGeprueft: sauber.glieder });
    const ohneSpeicher = (await app.inject({ method: "GET", url: "/v1/archiv/pruefung", headers: agent() })).json();
    expect(ohneSpeicher.versiegelung).toMatchObject({ glieder: sauber.glieder, imSpeicherGeprueft: 0 });

    const letzte = (await kette()).at(-1)!;
    const datei = path.join(ordner, mandantA, "kette", letzte);
    const original = await readFile(datei, "utf8");
    await writeFile(datei, original.replace(/"weg\\": \\"[a-z]+/, '"weg\\": \\"import'));
    const veraendert = await pruefen();
    await writeFile(datei, original);
    expect(veraendert.ok).toBe(false);
    expect(veraendert.befunde).toContainEqual({ nr: Number(letzte.slice(0, 12)), befund: "Glied weicht vom Speicher ab" });

    const fremd = path.join(ordner, mandantA, "kette", `${String(sauber.glieder + 50).padStart(12, "0")}-${"e".repeat(64)}.json`);
    await writeFile(fremd, original);
    expect((await pruefen()).befunde.map((x: { befund: string }) => x.befund).join()).toContain("Glied im Speicher ohne Eintrag in der Datenbank");
    // ein fremder Mandant sieht davon nichts
    const fremdBericht = (await app.inject({ method: "GET", url: "/v1/archiv/pruefung?inhalte=true", headers: agent(FREMD) })).json();
    expect(fremdBericht).toMatchObject({ ok: true, glieder: 0 });
  });

  it("die Kennzahlen sind nicht Teil der öffentlichen API (/v1)", async () => {
    expect((await app.inject({ method: "GET", url: "/v1/kennzahlen", headers: agent() })).statusCode).toBe(404);
    expect(JSON.stringify((await app.inject({ method: "GET", url: "/v1/openapi.json" })).json())).not.toContain("kennzahlen");
  });
});
