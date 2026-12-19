/**
 * Prüffälle Sprint 16 «Kreditoren & Agents» über die REST-API: Hochladen, Lesen im Hintergrund durch die Atomic-Agents
 * (Modell durch einen Ersatz-Client vertreten, das Gateway samt Protokoll ist echt), QR-Code, Schalter je Unternehmen,
 * ausgefallene Agents, Maske, Erfassen.
 */
import { generateKeyPairSync } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Rebell, Versiegler, bankverbindungHinzufuegen, geschaeftsjahrEroeffnen, kontenplanEinrichten, partnerAnlegen, schluesselHash, unternehmenAendern, zahlungsbedingungAnlegen } from "@rebell/db";
import { testDatenbank, type TestDb } from "@rebell/db/test";
import { Gateway } from "@rebell/gateway";
import { bauen } from "./app.js";
import { ALLE_AGENTS, ANTWORT_SCHEMA } from "./rechnung-agents.js";
import { DateiSpeicher } from "./speicher.js";
import { swissQrText, testRechnungPdf } from "./test-rechnung.js";

let t: TestDb;
let app: FastifyInstance;
let u1: string;
let fremdU: string;
let inhaberId: string;
let muster: string;
let ohneModell: () => Promise<FastifyInstance>;
const AGENT = "rbl_s16_agent_0123456789abcdef";
let n = 0;
const idem = () => `s16-test-${Date.now()}-${n++}`;
const mensch = () => ({ "x-test-benutzer": inhaberId, "idempotency-key": idem() });
const agent = () => ({ authorization: `Bearer ${AGENT}`, "idempotency-key": idem() });
const basis = () => `/v1/unternehmen/${u1}/lieferantenrechnungen`;

// ---- Ersatz für das Modell: antwortet je Atomic-Agent nach Drehbuch ----
type Erg = { schluessel?: string; position?: number; nr?: number; vorhanden?: boolean; wert?: string; wortlaut?: string; seite?: number; confidence?: string };
type Drehbuch = Record<string, Erg[] | "fehler" | "kaputt" | "abgelehnt">;
const aufrufe: { agent: string; params: Record<string, any>; beginn: number; ende: number }[] = [];
let drehbuch: Drehbuch = {};
let uhr = 0;
const w = (wert: string, mehr: Erg = {}): Erg[] => [{ wert, wortlaut: wert, ...mehr }];

/** Rechnung der Muster AG: 100.00 netto, 8.1 %, 108.10 brutto, eine Position */
const musterRechnung = (nummer: string, mehr: Drehbuch = {}): Drehbuch => ({
  positionen_abgrenzen: [{ position: 1, wert: "1 Beratung 1 Std 100.00", wortlaut: "1 Beratung 1 Std 100.00" }],
  lieferant_name: w("Muster AG"), lieferant_strasse: w("Musterstrasse"), lieferant_hausnummer: w("12"), lieferant_plz: w("8000"), lieferant_ort: w("Seldwyla"),
  rechnungsnummer: w(nummer), rechnungsreferenz: w("Auftrag 77"), uid: w("CHE-106.017.086"), mwst_id: w("CHE-106.017.086 MWST"),
  rechnungsdatum: w("20.11.2026"), waehrung: w("CHF"), nettobetrag: w("100.00"), bruttobetrag: w("108.10"),
  mwst_saetze: [{ schluessel: "satz", wert: "8.1", wortlaut: "MWST 8.1%" }, { schluessel: "grundlage", wert: "100.00", wortlaut: "100.00" }, { schluessel: "betrag", wert: "8.10", wortlaut: "8.10" }],
  zahlungsbedingung: [{ schluessel: "wortlaut", wert: "30 Tage netto", wortlaut: "30 Tage netto" }, { schluessel: "tage_netto", wert: "30", wortlaut: "30 Tage" }],
  iban: w("CH93 0076 2011 6238 5295 7"), bic: w("ZKBKCHZZ80A"), zahlungsreferenz: [], rechnungsinhalt: w("Beratung im November 2026"), belegart: w("rechnung"),
  rundungsbetrag: [], rechnungsempfaenger: w("A GmbH, 8000 Zürich"),
  pos_bezeichnung: [{ position: 1, wert: "Beratung", wortlaut: "Beratung" }], pos_anzahl: [{ position: 1, wert: "1", wortlaut: "1" }],
  pos_nettobetrag: [{ position: 1, wert: "100.00", wortlaut: "100.00" }], pos_mwst_satz: [{ position: 1, wert: "8.1", wortlaut: "8.1" }],
  pos_inhalt: [{ position: 1, wert: "Beratungsstunden", wortlaut: "Beratung" }],
  ...mehr,
});

const client = {
  messages: {
    create: async (params: Record<string, any>) => {
      const aufgabe = String(params.messages[0].content[1].text);
      const name = /^Dein Feld: (.+)$/m.exec(aufgabe)?.[1];
      const a = ALLE_AGENTS.find((x) => x.name === name)!;
      const eintrag = { agent: a.id, params, beginn: uhr++, ende: 0 };
      aufrufe.push(eintrag);
      await new Promise((r) => setTimeout(r, 2));
      eintrag.ende = uhr++;
      const d = drehbuch[a.id] ?? drehbuch["*"] ?? [];
      if (d === "fehler") throw Object.assign(new Error("overloaded"), { status: 529 });
      const text = d === "kaputt" ? "{ kein JSON" : JSON.stringify({
        ergebnisse: (d === "abgelehnt" ? [] : d).map((e) => ({ schluessel: "", position: 0, nr: 0, vorhanden: true, wert: "", wortlaut: "", seite: 1, confidence: "hoch", begruendung: "beschriftet", ...e })),
      });
      return {
        id: "msg_test", type: "message", role: "assistant", model: params.model, content: [{ type: "text", text }], stop_reason: d === "abgelehnt" ? "refusal" : "end_turn",
        usage: { input_tokens: 40, output_tokens: 30, cache_read_input_tokens: aufrufe.length > 1 ? 3000 : 0, cache_creation_input_tokens: aufrufe.length > 1 ? 0 : 3000 },
      };
    },
  },
};

let zaehler = 0;
const pdf = (mitQr = false) =>
  testRechnungPdf({ zeilen: ["Muster AG", `Rechnung T-${++zaehler}`, "Total CHF 108.10"], ...(mitQr ? { qr: swissQrText({ iban: "CH9300762011623852957", name: "Muster AG", plz: "8000", ort: "Seldwyla", betrag: "108.10", referenzart: "NON" }) } : {}) });
const hochladen = async (inhalt: Buffer, kopf = agent(), typ = "application/pdf") => {
  const r = await app.inject({ method: "POST", url: `${basis()}?dateiname=rechnung-${zaehler}.pdf`, headers: { ...kopf, "content-type": typ }, payload: inhalt });
  await app.rechnungLeser.leer();
  return r;
};
const detail = async (id: string) => (await app.inject({ method: "GET", url: `${basis()}/${id}`, headers: agent() })).json();
const schalter = async (an: boolean, kopf = mensch()) => app.inject({ method: "PATCH", url: `/v1/unternehmen/${u1}`, headers: kopf, payload: { kiAuslesenAktiv: an } });

beforeAll(async () => {
  t = await testDatenbank();
  const speicher = new DateiSpeicher(await mkdtemp(path.join(tmpdir(), "rebell-s16-")));
  const rebell = new Rebell(t.api, new Versiegler(generateKeyPairSync("ed25519").privateKey, speicher));
  for (const name of ["s16a", "s16b"] as const) {
    const r = (await t.admin.query("select * from rebell.mandant_eroeffnen($1, $2, 'gmbh', 'Inhaber', $3)", [name, name === "s16a" ? "A GmbH" : "B GmbH", `i@${name}.test`])).rows[0];
    if (name === "s16b") {
      fremdU = r.unternehmen_id;
      continue;
    }
    u1 = r.unternehmen_id;
    inhaberId = r.benutzer_id;
    muster = await rebell.als({ typ: "benutzer", benutzerId: r.benutzer_id }, "api", async (trx, k) => {
      await kontenplanEinrichten(trx, k, u1, "gmbh", "schlank", "effektiv");
      await geschaeftsjahrEroeffnen(trx, k, u1, "2026-01-01");
      await unternehmenAendern(trx, k, u1, { kreditorenAktiv: true, strasse: "Hauptstrasse", strasseNr: "1", plz: "8000", ort: "Zürich", uid: "CHE-109.322.551" });
      const s = await trx.insertInto("rebell.api_schluessel").values({ mandant_id: k.mandantId, bezeichnung: "Agent", praefix: AGENT.slice(0, 8), hash: schluesselHash(AGENT), agent_name: "Kreditorenbuchhalter" }).returning("id").executeTakeFirstOrThrow();
      await trx.insertInto("rebell.api_schluessel_berechtigung").values({ mandant_id: k.mandantId, api_schluessel_id: s.id, unternehmen_id: u1, rolle: "buchhalter" }).execute();
      const zb = await zahlungsbedingungAnlegen(trx, k, u1, { kuerzel: "30N", bezeichnung: "30 Tage netto", tageNetto: 30 });
      const p = await partnerAnlegen(trx, k, u1, { name: "Muster AG", strasse: "Musterstrasse", hausnummer: "12", plz: "8000", ort: "Seldwyla", uid: "CHE-106.017.086", lieferant: true, zahlungsbedingungLieferantId: zb.id });
      await bankverbindungHinzufuegen(trx, k, u1, p.id, { iban: "CH9300762011623852957" });
      return p.id;
    });
  }
  const sitzung = async (req: { headers: Record<string, unknown> }) => (req.headers["x-test-benutzer"] as string) ?? null;
  ohneModell = () => bauen({ rebell, speicher, sitzung: sitzung as never });
  app = await bauen({
    rebell, speicher, sitzung: async (req) => (req.headers["x-test-benutzer"] as string) ?? null,
    modell: new Gateway({ pool: t.api, monatslimitUsd: "5", client: client as never }),
  });
}, 60_000);

afterAll(async () => {
  await app?.rechnungLeser.leer();
  await app?.close();
  await t?.ende();
});

beforeEach(() => {
  aufrufe.length = 0;
  drehbuch = {};
});

describe("Schalter «Rechnungen durch KI auslesen» (AK5)", () => {
  it("Vorgabe aus: kein Modellaufruf; der QR-Code wird trotzdem gelesen und füllt die Maske vor", async () => {
    const r = await hochladen(await pdf(true));
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json()).toMatchObject({ status: "wird_gelesen", bereitsVorhanden: false, beleg: { dateiname: expect.stringContaining("rechnung-") } });
    expect(aufrufe).toHaveLength(0);
    const d = await detail(r.json().id);
    expect(d).toMatchObject({ status: "bereit", iban: "CH9300762011623852957", brutto: "108.10", waehrung: "CHF", lieferant: { id: muster } });
    expect(d.lesungen.every((x: { quelle: string }) => x.quelle !== "agent")).toBe(true);
    expect(d.lesungen.find((x: { feld: string }) => x.feld === "iban")).toMatchObject({ quelle: "qr", wert: "CH9300762011623852957", seite: 1 });
    expect(d.abgleich).toMatchObject({ ergebnis: "eindeutig", ueber: "iban", iban: "bekannt" });
  });

  it("ohne QR-Code und ohne Schalter: leere Maske zur Erfassung von Hand", async () => {
    const r = await hochladen(await pdf());
    expect(await detail(r.json().id)).toMatchObject({ status: "bereit", lieferant: null, rechnungsnummer: null, lesungen: [] });
    expect(aufrufe).toHaveLength(0);
  });

  it("nur der Inhaber schaltet ein; die Liste der Unternehmen zeigt den Schalter", async () => {
    expect((await schalter(true, agent())).statusCode).toBe(403);
    expect((await schalter(true)).statusCode).toBe(200);
    const u = (await app.inject({ method: "GET", url: "/v1/unternehmen", headers: agent() })).json();
    expect(u.find((x: { id: string }) => x.id === u1)).toMatchObject({ ki_auslesen_aktiv: true, ki_modell_angebunden: true });
  });

  it("ohne angebundenes Modell sagt die Liste der Unternehmen das (Hinweis in der Oberfläche)", async () => {
    const ohne = await ohneModell();
    try {
      const u = (await ohne.inject({ method: "GET", url: "/v1/unternehmen", headers: agent() })).json();
      expect(u.find((x: { id: string }) => x.id === u1).ki_modell_angebunden).toBe(false);
    } finally {
      await ohne.close();
    }
  });
});

describe("Atomic-Agents lesen im Hintergrund (Schalter ein)", () => {
  let rechnungId = "";
  let inhalt: Buffer;

  it("AK6: ein Aufruf je Atomic-Agent (34); zuerst wird abgegrenzt, danach lesen alle anderen gleichzeitig dasselbe PDF", async () => {
    drehbuch = musterRechnung("R-2026-100");
    inhalt = await pdf(true);
    const r = await hochladen(inhalt);
    expect(r.statusCode, r.body).toBe(201);
    rechnungId = r.json().id;
    expect(aufrufe.map((a) => a.agent).sort()).toEqual(ALLE_AGENTS.map((a) => a.id).sort());
    const [erster, ...rest] = aufrufe;
    expect(erster!.agent).toBe("positionen_abgrenzen");
    expect(rest.every((a) => a.beginn > erster!.ende)).toBe(true);
    // gleichzeitig: mindestens ein Aufruf beginnt, bevor ein früherer endet
    expect(rest.some((a, i) => rest.slice(0, i).some((b) => b.ende > a.beginn))).toBe(true);
    for (const a of aufrufe) {
      const [dokument, aufgabe] = a.params.messages[0].content;
      expect(a.params.model).toBe("claude-haiku-5-5");
      expect(a.params.thinking).toEqual({ type: "disabled" });
      expect(a.params.output_config).toEqual({ format: { type: "json_schema", schema: ANTWORT_SCHEMA } });
      expect(a.params.tools).toBeUndefined();
      expect(dokument).toEqual({ type: "document", source: { type: "base64", media_type: "application/pdf", data: inhalt.toString("base64") }, cache_control: { type: "ephemeral" } });
      expect(a.params.system).toEqual(aufrufe[0]!.params.system);
      expect(a.params.system[0].text).toContain("Name: A GmbH");
      expect(aufgabe.type).toBe("text");
    }
    expect(aufrufe.find((a) => a.agent === "pos_inhalt")!.params.messages[0].content[1].text).toContain("1: 1 Beratung 1 Std 100.00");
  });

  it("jeder Aufruf steht im Protokoll des Gateways (Agent, Modell, Version der Anweisungen, Kosten) und ist bei der Lesung vermerkt", async () => {
    const p = (await t.admin.query("select agent, modell, anweisungen_version, zweck, ergebnis, unternehmen_id from rebell.modell_aufruf where unternehmen_id = $1", [u1])).rows;
    expect(p).toHaveLength(34);
    expect(p.every((x) => x.modell === "claude-haiku-5-5" && x.anweisungen_version === "s16-1" && x.zweck === "lieferantenrechnung_lesen" && x.ergebnis === "ok")).toBe(true);
    const l = (await t.admin.query("select count(*)::int as n, count(modell_aufruf_id)::int as mit from rebell.rechnung_lesung where rechnung_id = $1 and quelle = 'agent'", [rechnungId])).rows[0];
    expect(l.n).toBeGreaterThan(25);
    expect(l.mit).toBe(l.n);
  });

  it("Ergebnis: Lieferant über die UID erkannt, Maske vorabgefüllt, Confidence je Wert, Vorschlag je MWST-Satz", async () => {
    const d = await detail(rechnungId);
    expect(d).toMatchObject({
      status: "bereit", lieferant: { id: muster, anzeigename: "Muster AG" }, rechnungsnummer: "R-2026-100", rechnungsreferenz: "Auftrag 77", rechnungsdatum: "2026-11-20",
      waehrung: "CHF", netto: "100.00", brutto: "108.10", iban: "CH9300762011623852957", faelligAm: "2026-12-20", typ: "rechnung",
    });
    expect(d.abgleich).toMatchObject({ ergebnis: "eindeutig", ueber: "uid", iban: "bekannt", abweichungen: [] });
    const feld = (f: string) => d.lesungen.find((x: { feld: string; quelle: string }) => x.feld === f && x.quelle === "agent");
    expect(feld("bruttobetrag")).toMatchObject({ wert: "108.10", wortlaut: "108.10", seite: 1, confidenceAgent: "hoch", confidence: "sehr_hoch", agent: "bruttobetrag", nichtGelesen: false });
    expect(feld("uid")).toMatchObject({ wert: "CHE-106.017.086", confidence: "sehr_hoch" });
    expect(feld("rechnungsinhalt")).toMatchObject({ wert: "Beratung im November 2026" });
    expect(d.lesungen.find((x: { feld: string; position: number }) => x.feld === "pos_inhalt" && x.position === 1)).toMatchObject({ wert: "Beratungsstunden" });
    expect(d.zeilenJeSatz).toHaveLength(1);
    expect(d.zeilenJeSatz[0]).toMatchObject({ netto: "100.00", mwst: "8.10", brutto: "108.10" });
  });

  it("AK4: dasselbe PDF nochmals: 200 bereitsVorhanden, kein weiterer Aufruf", async () => {
    const r = await hochladen(inhalt);
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ id: rechnungId, bereitsVorhanden: true });
    expect(aufrufe).toHaveLength(0);
  });

  it("Rechnung ohne Positionen: die Positions-Agents werden nicht aufgerufen (23 Aufrufe)", async () => {
    drehbuch = musterRechnung("R-2026-101", { positionen_abgrenzen: [] });
    const r = await hochladen(await pdf());
    expect(aufrufe).toHaveLength(23);
    expect((await detail(r.json().id)).status).toBe("bereit");
  });

  it("AK11: ausgefallene Agents (Fehler, unlesbare Antwort, Ablehnung) ergeben «nicht gelesen» und eine Warnung, nie einen Wert", async () => {
    drehbuch = musterRechnung("R-2026-102", { bic: "fehler", rechnungsreferenz: "kaputt", rechnungsinhalt: "abgelehnt" });
    const d = await detail((await hochladen(await pdf())).json().id);
    expect(d.status).toBe("bereit");
    for (const [f, grund] of [["bic", "Modell nicht erreichbar (529)"], ["rechnungsreferenz", "Antwort des Modells nicht lesbar"], ["rechnungsinhalt", "Das Modell hat die Antwort abgelehnt"]] as const)
      expect(d.lesungen.find((x: { feld: string }) => x.feld === f)).toMatchObject({ wert: null, nichtGelesen: true, grund: `nicht gelesen: ${grund}` });
    expect(d.rechnungsreferenz).toBeNull();
    expect(d.warnungen).toContainEqual({ art: "nicht_gelesen", felder: expect.arrayContaining(["bic", "rechnungsreferenz", "rechnungsinhalt"]) });
    expect(d.rechnungsnummer).toBe("R-2026-102");
  });

  it("alle Agents ausgefallen und kein QR-Code: Status «fehler» mit Grund; «Nochmals lesen» beginnt einen neuen Lauf", async () => {
    drehbuch = { "*": "fehler" };
    const id = (await hochladen(await pdf())).json().id;
    expect(await detail(id)).toMatchObject({ status: "fehler", fehler: expect.stringContaining("Modell nicht erreichbar (529)") });
    drehbuch = musterRechnung("R-2026-103");
    const r = await app.inject({ method: "POST", url: `${basis()}/${id}/nochmals-lesen`, headers: agent() });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().status).toBe("wird_gelesen");
    expect((await app.inject({ method: "POST", url: `${basis()}/${id}/nochmals-lesen`, headers: agent() })).json().code).toMatch(/rechnung_wird_gelesen|konflikt/);
    await app.rechnungLeser.leer();
    expect(await detail(id)).toMatchObject({ status: "bereit", fehler: null, rechnungsnummer: "R-2026-103" });
  });

  it("alle Agents ausgefallen, aber QR-Code vorhanden: bereit mit den Werten des QR-Codes und Warnung", async () => {
    drehbuch = { "*": "fehler" };
    const d = await detail((await hochladen(await pdf(true))).json().id);
    expect(d).toMatchObject({ status: "bereit", iban: "CH9300762011623852957", brutto: "108.10" });
    expect(d.warnungen.some((x: { art: string }) => x.art === "nicht_gelesen")).toBe(true);
  });

  it("kein Beleg (z. B. Offerte): Status «fehler», Keine Rechnung erkannt", async () => {
    drehbuch = { belegart: w("kein_beleg"), rechnungsinhalt: w("Offerte für Beratung") };
    expect(await detail((await hochladen(await pdf())).json().id)).toMatchObject({ status: "fehler", fehler: expect.stringContaining("Keine Rechnung erkannt") });
  });

});

describe("Hochladen: Prüfungen und Rechte", () => {
  it("kein PDF (PNG, Text), beschädigtes PDF: 422 beleg_kein_pdf, nichts in der Liste; ohne Idempotency-Key 400", async () => {
    const vorher = (await app.inject({ method: "GET", url: basis(), headers: agent() })).json().length;
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("Foto")]);
    expect((await hochladen(png, agent(), "image/png")).json().code).toBe("beleg_kein_pdf");
    expect((await hochladen(Buffer.from("%PDF-1.4\nkaputt\n%%EOF\n"))).json().code).toBe("beleg_kein_pdf");
    expect((await app.inject({ method: "GET", url: basis(), headers: agent() })).json()).toHaveLength(vorher);
    expect((await app.inject({ method: "POST", url: basis(), headers: { authorization: `Bearer ${AGENT}`, "content-type": "application/pdf" }, payload: await pdf() })).statusCode).toBe(400);
  });

  it("fremdes Unternehmen: 403; Liste nach Status", async () => {
    expect((await app.inject({ method: "POST", url: `/v1/unternehmen/${fremdU}/lieferantenrechnungen`, headers: { ...agent(), "content-type": "application/pdf" }, payload: await pdf() })).statusCode).toBe(403);
    expect((await app.inject({ method: "GET", url: `/v1/unternehmen/${fremdU}/lieferantenrechnungen`, headers: agent() })).statusCode).toBe(403);
    const fehler = (await app.inject({ method: "GET", url: `${basis()}?status=fehler`, headers: agent() })).json();
    expect(fehler.length).toBeGreaterThan(0);
    expect(fehler.every((x: { status: string }) => x.status === "fehler")).toBe(true);
  });
});

describe("Maske, Erfassen, Verwerfen", () => {
  it("Erfassung von Hand ohne PDF; Maske speichern; erfassen legt den Buchungsentwurf an; doppelte Rechnungsnummer 409", async () => {
    const r = await app.inject({ method: "POST", url: basis(), headers: mensch(), payload: {} });
    expect(r.statusCode, r.body).toBe(201);
    const id = r.json().id;
    expect(r.json()).toMatchObject({ status: "bereit", beleg: null });
    const zeilen = [{ konto: "6500", text: "Beratung", netto: "100.00", mwstCode: "IB81", mwst: "8.10", brutto: "108.10" }];
    const p = await app.inject({ method: "PATCH", url: `${basis()}/${id}`, headers: mensch(), payload: { lieferantId: muster, rechnungsnummer: "H-1", rechnungsdatum: "2026-12-01", kopftext: "Muster AG H-1" } });
    expect(p.statusCode, p.body).toBe(200);
    expect((await app.inject({ method: "POST", url: `${basis()}/${id}/erfassen`, headers: mensch(), payload: {} })).json().code).toBe("rechnung_unvollstaendig");
    const e = await app.inject({ method: "POST", url: `${basis()}/${id}/erfassen`, headers: mensch(), payload: { buchungsdatum: "2026-12-02", zeilen } });
    expect(e.statusCode, e.body).toBe(200);
    expect(e.json()).toMatchObject({ status: "erfasst", buchungId: expect.any(String), brutto: "108.10" });
    const b = (await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/buchungen/${e.json().buchungId}`, headers: mensch() })).json();
    expect(b.status).toBe("entwurf");
    expect((await app.inject({ method: "POST", url: `${basis()}/${id}/verwerfen`, headers: mensch() })).json().code).toBe("rechnung_abgeschlossen");

    const zweite = (await app.inject({ method: "POST", url: basis(), headers: mensch(), payload: {} })).json().id;
    const d = await app.inject({ method: "POST", url: `${basis()}/${zweite}/erfassen`, headers: mensch(), payload: { lieferantId: muster, rechnungsnummer: "H-1", rechnungsdatum: "2026-12-01", buchungsdatum: "2026-12-02", zeilen } });
    expect(d.json().code).toBe("rechnung_doppelt");
    const v = await app.inject({ method: "POST", url: `${basis()}/${zweite}/verwerfen`, headers: mensch() });
    expect(v.json().status).toBe("verworfen");
    expect((await app.inject({ method: "GET", url: basis(), headers: mensch() })).json().some((x: { id: string }) => x.id === zweite)).toBe(false);
  });

  it("AK14: Stammdaten aus der Rechnung aktualisieren nur durch Personen, nur die gewählten Felder", async () => {
    drehbuch = musterRechnung("R-2026-110", { lieferant_strasse: w("Neue Gasse"), lieferant_hausnummer: w("5") });
    const id = (await hochladen(await pdf())).json().id;
    const d = await detail(id);
    expect(d.abgleich.abweichungen).toEqual(expect.arrayContaining([{ feld: "strasse", alt: "Musterstrasse", neu: "Neue Gasse" }, { feld: "hausnummer", alt: "12", neu: "5" }]));
    expect((await app.inject({ method: "POST", url: `${basis()}/${id}/stammdaten`, headers: agent(), payload: { felder: ["strasse"] } })).json().code).toBe("nur_mensch");
    const r = await app.inject({ method: "POST", url: `${basis()}/${id}/stammdaten`, headers: mensch(), payload: { felder: ["strasse"] } });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().abgleich.abweichungen).toEqual([{ feld: "hausnummer", alt: "12", neu: "5" }]);
  });

  it("archiviertes PDF über belegId in die Liste nehmen; unbekannter Beleg 404", async () => {
    await schalter(false);
    const beleg = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/belege?dateiname=alt.pdf`, headers: { ...agent(), "content-type": "application/pdf" }, payload: await pdf(true) });
    const r = await app.inject({ method: "POST", url: basis(), headers: agent(), payload: { belegId: beleg.json().id } });
    expect(r.statusCode, r.body).toBe(201);
    await app.rechnungLeser.leer();
    expect(await detail(r.json().id)).toMatchObject({ status: "bereit", beleg: { id: beleg.json().id, dateiname: "alt.pdf" }, brutto: "108.10" });
    expect((await app.inject({ method: "POST", url: basis(), headers: agent(), payload: { belegId: "00000000-0000-4000-8000-000000000000" } })).statusCode).toBe(404);
  });
});

describe("GraphQL (lesend)", () => {
  it("Eingangsliste nach Status und einzelne Rechnung mit Lesungen; fremdes Unternehmen abgelehnt", async () => {
    const gql = (query: string) => app.inject({ method: "POST", url: "/v1/graphql", headers: { authorization: `Bearer ${AGENT}` }, payload: { query } });
    const l = (await gql(`{ lieferantenrechnungen(unternehmenId: "${u1}", status: erfasst) { id status rechnungsnummer brutto lieferant { anzeigename } zeilen { konto brutto } } }`)).json();
    expect(l.errors).toBeUndefined();
    expect(l.data.lieferantenrechnungen).toEqual([expect.objectContaining({ status: "erfasst", rechnungsnummer: "H-1", brutto: "108.10", lieferant: { anzeigename: "Muster AG" }, zeilen: [{ konto: "6500", brutto: "108.10" }] })]);
    const bereit = (await gql(`{ lieferantenrechnungen(unternehmenId: "${u1}", status: bereit) { id rechnungsnummer } }`)).json().data.lieferantenrechnungen;
    const id = bereit.find((x: { rechnungsnummer: string }) => x.rechnungsnummer === "R-2026-100").id;
    const d = (await gql(`{ lieferantenrechnung(unternehmenId: "${u1}", id: "${id}") { status lesungen { feld wert confidence quelle seite wortlaut } abgleich warnungen zeilenJeSatz { netto mwst } } }`)).json();
    expect(d.errors).toBeUndefined();
    expect(d.data.lieferantenrechnung.lesungen).toContainEqual({ feld: "rechnungsnummer", wert: "R-2026-100", confidence: "hoch", quelle: "agent", seite: 1, wortlaut: "R-2026-100" });
    expect(d.data.lieferantenrechnung.abgleich.ergebnis).toBe("eindeutig");
    expect((await gql(`{ lieferantenrechnungen(unternehmenId: "${fremdU}") { id } }`)).json().errors[0].message).toBe("keine_berechtigung");
  });
});

describe("Ausgabenlimit (als letzter Fall: das Protokoll der Modellaufrufe lässt sich nicht löschen)", () => {
  it("Monatslimit erreicht: kein Aufruf an das Modell, Status «fehler» mit Grund", async () => {
    await t.admin.query("insert into rebell.modell_aufruf (agent, zweck, modell, anweisungen_version, ergebnis, kosten_usd) values ('test', 'limit', 'claude-haiku-5-5', 't', 'ok', 5)");
    await schalter(true);
    drehbuch = musterRechnung("R-2026-104");
    expect(await detail((await hochladen(await pdf())).json().id)).toMatchObject({ status: "fehler", fehler: expect.stringContaining("Monatslimit") });
    expect(aufrufe).toHaveLength(0);
  });
});
