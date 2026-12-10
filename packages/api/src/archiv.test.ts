/**
 * Prüffälle F9 über die REST-API: Hochladen, Verknüpfen, Abrufen (jeder Zugriff in der Kette),
 * Prüfung mit Belegen im Speicher, Sperre im Speicher.
 */
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Rebell, geschaeftsjahrEroeffnen, kontenListe, kontenplanEinrichten, schluesselHash } from "@rebell/db";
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
  const rebell = new Rebell(t.api);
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
      inhaberId = r.benutzer_id;
    } else fremdU = r.unternehmen_id;
  }
  ordner = await mkdtemp(path.join(tmpdir(), "rebell-f9-"));
  speicher = new DateiSpeicher(ordner);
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
