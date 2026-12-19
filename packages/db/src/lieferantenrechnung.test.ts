/**
 * Prüffälle Sprint 16 «Kreditoren & Agents» gegen PostgreSQL: Eingangsliste, Lesungen (nur anfügen), Abgleich mit den
 * Lieferantenstammdaten, Maske, Buchungsentwurf, doppelte Rechnungsnummer, Rechte. Regeln: Migration 0024.
 * Ohne Modellaufruf: die Lesungen der Agents sind hier vorgegeben.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "kysely";
import type { Lesung, RechnungsFeld, SwissQr } from "@rebell/domain";
import { swissQrLesen } from "@rebell/domain";
import { TestSpeicher, testDatenbank, testVersiegler, type TestDb } from "./test/setup.js";
import {
  Rebell,
  bankverbindungHinzufuegen,
  belegEintragen,
  belegPruefen,
  belegeListe,
  buchungBuchen,
  buchungLesen,
  buchungStornieren,
  entwurfLoeschen,
  geschaeftsjahrEroeffnen,
  kiAuslesenAktiv,
  kontenplanEinrichten,
  partnerAendern,
  partnerAnlegen,
  partnerLesen,
  rechnungAendern,
  rechnungAnlegen,
  rechnungErfassen,
  rechnungLesen,
  rechnungLesenFehler,
  rechnungLesenStarten,
  rechnungLesungenSpeichern,
  rechnungStammdatenUebernehmen,
  rechnungVerwerfen,
  rechnungenListe,
  schluesselHash,
  speicherSchluessel,
  sperrfrist,
  unternehmenAendern,
  zahlungsbedingungAnlegen,
  type Absender,
  type LesungEingabe,
  type RechnungEingabe,
} from "./index.js";

let t: TestDb;
let rebell: Rebell;
const speicher = new TestSpeicher();
let inhaber: Absender;
let buchhalter: Absender;
let lesend: Absender;
let fremd: Absender;
let schluessel: Absender;
let u1: string;
let muster: string;
let andere: string;
let zb30: string;
let zb10: string;

const fehler = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e as { code?: string; detail?: string; message: string };
  }
  return { code: "kein Fehler", message: "" };
};
const fehlerCode = async (p: Promise<unknown>) => (await fehler(p)).code;
const als = <T>(fn: Parameters<Rebell["als"]>[2] extends (trx: infer A, k: infer B) => unknown ? (trx: A, k: B) => Promise<T> : never, wer: Absender = inhaber, weg: "api" | "agent" = "api") =>
  rebell.als(wer, weg, fn);

let zaehler = 0;
async function pdfHochladen(wer: Absender = inhaber, inhalt?: Buffer) {
  const b = inhalt ?? Buffer.from(`%PDF-1.4\n% Rechnung ${++zaehler}\n%%EOF\n`);
  return als(async (trx, k) => {
    const p = belegPruefen(b);
    await speicher.ablegen(speicherSchluessel(k.mandantId, u1, p.sha256), b, p.medientyp, "2036-12-31");
    return belegEintragen(trx, k, { unternehmenId: u1, dateiname: `rechnung-${zaehler}.pdf`, ...p, speicherSchluessel: speicherSchluessel(k.mandantId, u1, p.sha256), gesperrtBis: await sperrfrist(trx, u1, "2026-12-19") });
  }, wer);
}

const l = (feld: RechnungsFeld, wert: string | null, mehr: Partial<LesungEingabe> = {}): LesungEingabe => ({
  feld, position: null, nr: 0, wert, wortlaut: wert, seite: 1, quelle: "agent", confidenceAgent: "hoch", confidence: null, grund: null,
  agent: feld, anweisungenVersion: "test-1", ...mehr,
});

/** Rechnung der Muster AG: 100.00 netto, 8.1 %, 108.10 brutto */
const musterLesungen = (mehr: LesungEingabe[] = [], ohne: RechnungsFeld[] = []): LesungEingabe[] =>
  [
    l("lieferant_name", "Muster AG"), l("lieferant_strasse", "Musterstrasse"), l("lieferant_hausnummer", "12"), l("lieferant_plz", "8000"), l("lieferant_ort", "Seldwyla"),
    l("rechnungsnummer", `R-${++zaehler}`), l("rechnungsreferenz", "Auftrag 77"), l("uid", "CHE-106.017.086"), l("mwst_id", "CHE-106.017.086 MWST"),
    l("rechnungsdatum", "2026-11-20"), l("waehrung", "CHF"), l("nettobetrag", "100.00"), l("bruttobetrag", "108.10"),
    l("mwst_satz", "8.1"), l("mwst_betrag", "8.10"), l("zahlungsbedingung", "30 Tage netto"), l("tage_netto", "30"),
    l("iban", "CH9300762011623852957"), l("bic", "ZKBKCHZZ80A"), l("zahlungsreferenz", null), l("rechnungsinhalt", "Beratung im November"), l("belegart", "rechnung"),
    l("rechnungsempfaenger", "A GmbH, Hauptstrasse 1, 8000 Zürich"),
    l("pos_bezeichnung", "Beratung", { position: 1 }), l("pos_nettobetrag", "100.00", { position: 1 }), l("pos_mwst_satz", "8.1", { position: 1 }), l("pos_inhalt", "Beratungsstunden", { position: 1 }),
  ].filter((x) => !ohne.includes(x.feld) && !mehr.some((m) => m.feld === x.feld && m.position === x.position && m.nr === x.nr)).concat(mehr);

async function gelesen(lesungen: LesungEingabe[], qr: SwissQr | null = null, wer: Absender = inhaber) {
  const beleg = await pdfHochladen(wer);
  const { rechnung } = await als((trx, k) => rechnungAnlegen(trx, k, u1, { belegId: beleg.id, lesen: true }), wer);
  await als((trx, k) => rechnungLesungenSpeichern(trx, k, u1, rechnung.id, { lauf: 1, lesungen, qr, qrSeite: qr ? 1 : null }), wer, "agent");
  return { id: rechnung.id, belegId: beleg.id };
}
const lesen = (id: string, wer: Absender = inhaber) => als((trx, k) => rechnungLesen(trx, k, u1, id), wer);
const aendern = (id: string, e: RechnungEingabe, wer: Absender = inhaber) => als((trx, k) => rechnungAendern(trx, k, u1, id, e), wer);
const erfassen = (id: string, e: RechnungEingabe = {}, wer: Absender = inhaber) => als((trx, k) => rechnungErfassen(trx, k, u1, id, e), wer);
const zeile = (mehr: object = {}) => ({ konto: "6500", text: "Beratung", netto: "100.00", mwstCode: "IB81", mwst: "8.10", brutto: "108.10", ...mehr });
const kurz = async (buchungId: string) => (await als((trx, k) => buchungLesen(trx, k, buchungId))).zeilen.map((z) => `${z.seite} ${z.kontoNummer} ${z.betrag}`);

beforeAll(async () => {
  t = await testDatenbank();
  rebell = new Rebell(t.api, testVersiegler(speicher));
  const a = (await t.admin.query("select * from rebell.mandant_eroeffnen('A', 'A GmbH', 'gmbh', 'Inhaber', 'i@a16.test')")).rows[0];
  const b = (await t.admin.query("select * from rebell.mandant_eroeffnen('B', 'B GmbH', 'gmbh', 'Inhaber', 'i@b16.test')")).rows[0];
  inhaber = { typ: "benutzer", benutzerId: a.benutzer_id };
  fremd = { typ: "benutzer", benutzerId: b.benutzer_id };
  u1 = a.unternehmen_id;
  ({ buchhalter, lesend, muster, andere, zb30, zb10 } = await rebell.als(inhaber, "api", async (trx, k) => {
    await kontenplanEinrichten(trx, k, u1, "gmbh", "schlank", "effektiv");
    await geschaeftsjahrEroeffnen(trx, k, u1, "2026-01-01");
    await unternehmenAendern(trx, k, u1, { kreditorenAktiv: true });
    const person = async (name: string, mail: string, rolle: "buchhalter" | "lesend") => {
      const id = (await trx.insertInto("rebell.benutzer").values({ mandant_id: k.mandantId, name, email: mail }).returning("id").executeTakeFirstOrThrow()).id;
      await trx.insertInto("rebell.berechtigung").values({ mandant_id: k.mandantId, benutzer_id: id, unternehmen_id: u1, rolle }).execute();
      return { typ: "benutzer", benutzerId: id } as Absender;
    };
    const s = await trx.insertInto("rebell.api_schluessel")
      .values({ mandant_id: k.mandantId, bezeichnung: "Agent", praefix: "rbl_s16a", hash: schluesselHash("rbl_s16_agent_0123456789"), direkt_buchen: false, agent_name: "Agent" })
      .returning("id").executeTakeFirstOrThrow();
    await trx.insertInto("rebell.api_schluessel_berechtigung").values({ mandant_id: k.mandantId, api_schluessel_id: s.id, unternehmen_id: u1, rolle: "buchhalter" }).execute();
    const zb30 = (await zahlungsbedingungAnlegen(trx, k, u1, { kuerzel: "30N", bezeichnung: "30 Tage netto", tageNetto: 30 })).id;
    const zb10 = (await zahlungsbedingungAnlegen(trx, k, u1, { kuerzel: "10N", bezeichnung: "10 Tage netto", tageNetto: 10 })).id;
    const muster = await partnerAnlegen(trx, k, u1, { name: "Muster AG", strasse: "Musterstrasse", hausnummer: "12", plz: "8000", ort: "Seldwyla", uid: "CHE-106.017.086", lieferant: true, zahlungsbedingungLieferantId: zb30 });
    await bankverbindungHinzufuegen(trx, k, u1, muster.id, { iban: "CH9300762011623852957" });
    const andere = await partnerAnlegen(trx, k, u1, { name: "Andere GmbH", plz: "3000", ort: "Bern", lieferant: true });
    await bankverbindungHinzufuegen(trx, k, u1, andere.id, { iban: "CH4431999123000889012" });
    return { buchhalter: await person("Buchhalterin", "b@a16.test", "buchhalter"), lesend: await person("Lesend", "l@a16.test", "lesend"), muster: muster.id, andere: andere.id, zb30, zb10 };
  }));
  schluessel = { typ: "api_schluessel", schluessel: "rbl_s16_agent_0123456789" };
}, 60_000);

afterAll(async () => {
  await t?.ende();
});

describe("AK2 bis AK4: Eingangsliste", () => {
  it("hochgeladenes PDF erscheint mit «wird gelesen»; nach dem Lesen «bereit»", async () => {
    const beleg = await pdfHochladen();
    const { rechnung, vorhanden } = await als((trx, k) => rechnungAnlegen(trx, k, u1, { belegId: beleg.id, lesen: true }));
    expect(vorhanden).toBe(false);
    expect(rechnung).toMatchObject({ status: "wird_gelesen", beleg: { id: beleg.id }, hochgeladenVon: "Inhaber" });
    expect((await als((trx, k) => rechnungenListe(trx, k, u1))).some((r) => r.id === rechnung.id)).toBe(true);
    await als((trx, k) => rechnungLesungenSpeichern(trx, k, u1, rechnung.id, { lauf: 1, lesungen: musterLesungen(), qr: null }), inhaber, "agent");
    expect((await lesen(rechnung.id)).status).toBe("bereit");
  });

  it("AK4: dasselbe PDF nochmals ergibt den bestehenden Eintrag, kein zweites Lesen", async () => {
    const beleg = await pdfHochladen();
    const erst = await als((trx, k) => rechnungAnlegen(trx, k, u1, { belegId: beleg.id, lesen: true }));
    const zweit = await als((trx, k) => rechnungAnlegen(trx, k, u1, { belegId: beleg.id, lesen: true }));
    expect(zweit.vorhanden).toBe(true);
    expect(zweit.rechnung.id).toBe(erst.rechnung.id);
    // die Datenbank erzwingt es auch gegen gleichzeitiges Hochladen
    expect(await fehlerCode(als((trx, k) => trx.insertInto("rebell.lieferantenrechnung").values({ mandant_id: k.mandantId, unternehmen_id: u1, beleg_id: beleg.id }).execute()))).toBe("doppelt");
  });

  it("AK3: Fehler beim Lesen zeigt den Grund; «Nochmals lesen» beginnt einen neuen Lauf, alte Lesungen bleiben", async () => {
    const beleg = await pdfHochladen();
    const { rechnung } = await als((trx, k) => rechnungAnlegen(trx, k, u1, { belegId: beleg.id, lesen: true }));
    await als((trx, k) => rechnungLesenFehler(trx, k, u1, rechnung.id, "Das PDF ist verschlüsselt"), inhaber, "agent");
    expect(await lesen(rechnung.id)).toMatchObject({ status: "fehler", fehler: "Das PDF ist verschlüsselt" });
    const neu = await als((trx, k) => rechnungLesenStarten(trx, k, u1, rechnung.id));
    expect(neu).toMatchObject({ lauf: 2, rechnung: { status: "wird_gelesen", fehler: null } });
    expect(await fehlerCode(als((trx, k) => rechnungLesenStarten(trx, k, u1, rechnung.id)))).toBe("rechnung_wird_gelesen");
    // ein Ergebnis des alten Laufs wird nicht mehr angenommen
    expect(await fehlerCode(als((trx, k) => rechnungLesungenSpeichern(trx, k, u1, rechnung.id, { lauf: 1, lesungen: musterLesungen(), qr: null })))).toBe("konflikt");
    await als((trx, k) => rechnungLesungenSpeichern(trx, k, u1, rechnung.id, { lauf: 2, lesungen: musterLesungen(), qr: null }));
    await als((trx, k) => rechnungLesenStarten(trx, k, u1, rechnung.id));
    await als((trx, k) => rechnungLesungenSpeichern(trx, k, u1, rechnung.id, { lauf: 3, lesungen: [l("lieferant_name", "Muster AG")], qr: null }));
    expect((await lesen(rechnung.id)).lesungen).toHaveLength(1);
    const alle = await t.admin.query("select lauf, count(*)::int as n from rebell.rechnung_lesung where rechnung_id = $1 group by lauf order by lauf", [rechnung.id]);
    expect(alle.rows.map((r) => r.lauf)).toEqual([2, 3]);
  });

  it("nach einem Neustart: unterbrochenes Lesen wird als Fehler gekennzeichnet", async () => {
    const beleg = await pdfHochladen();
    const { rechnung } = await als((trx, k) => rechnungAnlegen(trx, k, u1, { belegId: beleg.id, lesen: true }));
    await t.api.query("select rebell.rechnungen_lesen_abgebrochen()");
    expect(await lesen(rechnung.id)).toMatchObject({ status: "fehler", fehler: expect.stringMatching(/unterbrochen/) });
  });

  it("AK22: Verwerfen nimmt die Rechnung aus der Liste; der Beleg bleibt; dasselbe PDF lässt sich danach neu aufnehmen", async () => {
    const { id, belegId } = await gelesen(musterLesungen());
    expect((await als((trx, k) => rechnungVerwerfen(trx, k, u1, id))).status).toBe("verworfen");
    expect((await als((trx, k) => rechnungenListe(trx, k, u1))).some((r) => r.id === id)).toBe(false);
    expect((await als((trx, k) => rechnungenListe(trx, k, u1, { mitVerworfenen: true }))).some((r) => r.id === id)).toBe(true);
    expect((await als((trx, k) => belegeListe(trx, k, u1))).some((b) => b.id === belegId)).toBe(true);
    expect(await fehlerCode(aendern(id, { kopftext: "x" }))).toBe("rechnung_abgeschlossen");
    expect((await als((trx, k) => rechnungAnlegen(trx, k, u1, { belegId, lesen: true }))).vorhanden).toBe(false);
  });
});

describe("AK7: gelesene Werte bleiben gespeichert", () => {
  it("jeder Wert mit Agent, Wortlaut, Seite, Confidence des Agents, korrigierter Confidence und Grund", async () => {
    const { id } = await gelesen(musterLesungen([l("iban", "CH9300762011623852958", { wortlaut: "CH93 0076 2011 6238 5295 8", seite: 2, confidenceAgent: "hoch" })]));
    const zeilen = (await t.admin.query("select * from rebell.rechnung_lesung where rechnung_id = $1 and feld = 'iban'", [id])).rows;
    expect(zeilen).toHaveLength(1);
    expect(zeilen[0]).toMatchObject({
      lauf: 1, wert: "CH9300762011623852958", wortlaut: "CH93 0076 2011 6238 5295 8", seite: 2, quelle: "agent", agent: "iban", anweisungen_version: "test-1",
      confidence_agent: "hoch", confidence: "tief", grund: "Prüfziffer der IBAN stimmt nicht",
    });
  });

  it("Lesungen lassen sich weder ändern noch löschen; Änderungen in der Maske überschreiben sie nicht", async () => {
    const { id } = await gelesen(musterLesungen());
    expect(await fehlerCode(als((trx) => sql`update rebell.rechnung_lesung set wert = 'x' where rechnung_id = ${id}`.execute(trx)))).toBe("keine_berechtigung");
    await expect(t.admin.query("update rebell.rechnung_lesung set wert = 'x' where rechnung_id = $1", [id])).rejects.toThrow(/protokoll_unveraenderbar/);
    await expect(t.admin.query("delete from rebell.rechnung_lesung where rechnung_id = $1", [id])).rejects.toThrow(/protokoll_unveraenderbar/);
    await aendern(id, { rechnungsnummer: "VON-HAND-1", brutto: "999.00" });
    const r = await lesen(id);
    expect(r.rechnungsnummer).toBe("VON-HAND-1");
    expect(r.lesungen.find((x) => x.feld === "bruttobetrag")?.wert).toBe("108.10");
    expect(r.lesungen.find((x) => x.feld === "rechnungsnummer")?.wert).toMatch(/^R-/);
  });

  it("AK23: auch Werte, die die Maske nicht braucht, und Positionen samt gerechneten Werten", async () => {
    const r = await lesen((await gelesen(musterLesungen())).id);
    expect(r.lesungen.find((x) => x.feld === "bic")).toMatchObject({ wert: "ZKBKCHZZ80A", agent: "bic" });
    expect(r.lesungen.find((x) => x.feld === "rechnungsinhalt")?.wert).toBe("Beratung im November");
    expect(r.lesungen.find((x) => x.feld === "pos_inhalt" && x.position === 1)?.wert).toBe("Beratungsstunden");
    expect(r.lesungen.find((x) => x.feld === "pos_bruttobetrag" && x.position === 1)).toMatchObject({ wert: "108.10", quelle: "gerechnet", confidence: "mittel" });
  });

  it("AK11: ausgefallene Agents sind gekennzeichnet; nichts wird erfunden", async () => {
    const { id } = await gelesen(musterLesungen([l("bic", null, { nichtGelesen: true, confidenceAgent: null, grund: "Monatslimit erreicht" })]));
    const r = await lesen(id);
    expect(r.lesungen.find((x) => x.feld === "bic")).toMatchObject({ wert: null, nichtGelesen: true });
    expect(r.warnungen).toContainEqual({ art: "nicht_gelesen", felder: ["bic"] });
  });
});

describe("Maske vorabfüllen und AK12: Abgleich mit den Lieferantenstammdaten", () => {
  it("eindeutiger Lieferant: Lieferant, IBAN, Zahlungsbedingung, Fälligkeit, Kopftext und eine Zeile je MWST-Satz", async () => {
    const r = await lesen((await gelesen(musterLesungen())).id);
    expect(r).toMatchObject({
      status: "bereit", lieferant: { id: muster, nummer: 1001, anzeigename: "Muster AG" }, typ: "rechnung", rechnungsreferenz: "Auftrag 77",
      rechnungsdatum: "2026-11-20", buchungsdatum: new Date().toISOString().slice(0, 10), waehrung: "CHF", netto: "100.00", brutto: "108.10",
      zahlungsbedingungId: zb30, faelligAm: "2026-12-20", iban: "CH9300762011623852957", zahlungsreferenz: null,
    });
    expect(r.kopftext).toBe(`Muster AG, Rechnung ${r.rechnungsnummer}`);
    // zwei Vorsteuer-Codes mit 8.1 %: kein Vorschlag, die Person wählt
    expect(r.zeilen).toEqual([{ konto: null, text: null, netto: "100.00", mwstCode: null, mwst: "8.10", brutto: "108.10", kostenstelle: null }]);
    expect(r.abgleich).toMatchObject({ ergebnis: "eindeutig", ueber: "uid", lieferantId: muster, abweichungen: [], iban: "bekannt", warnungen: [] });
    expect(r.warnungen).toEqual([]);
    // gültige Prüfziffer und gleich wie in den Stammdaten
    expect(r.lesungen.find((x) => x.feld === "uid")?.confidence).toBe("sehr_hoch");
    expect(r.lesungen.find((x) => x.feld === "iban")?.confidence).toBe("sehr_hoch");
    expect(r.zeilenJePosition).toEqual([{ konto: null, text: "Beratung", netto: "100.00", mwstCode: null, mwst: "8.10", brutto: "108.10", kostenstelle: null }]);
  });

  it("eindeutig über die UID, Adresse weicht ab: Vorschlag je Feld; AK14: nur angehakte Felder ändern, nur durch Personen", async () => {
    const { id } = await gelesen(musterLesungen([l("lieferant_strasse", "Neue Gasse"), l("lieferant_hausnummer", "3")]));
    const r = await lesen(id);
    expect(r.lieferant?.id).toBe(muster);
    expect(r.abgleich?.abweichungen).toEqual([
      { feld: "strasse", alt: "Musterstrasse", neu: "Neue Gasse" },
      { feld: "hausnummer", alt: "12", neu: "3" },
    ]);
    expect(await fehlerCode(als((trx, k) => rechnungStammdatenUebernehmen(trx, k, u1, id, ["strasse"]), schluessel))).toBe("nur_mensch");
    expect(await fehlerCode(als((trx, k) => rechnungStammdatenUebernehmen(trx, k, u1, id, ["ort"])))).toBe("ungueltige_eingabe");
    await als((trx, k) => rechnungStammdatenUebernehmen(trx, k, u1, id, ["strasse"]), buchhalter);
    const p = await als((trx, k) => partnerLesen(trx, k, u1, muster));
    expect(p).toMatchObject({ strasse: "Neue Gasse", hausnummer: "12" });
    const protokoll = await t.admin.query("select absender_name from rebell.aenderung where tabelle = 'geschaeftspartner' and datensatz_id = $1 and aktion = 'aendern' order by id desc limit 1", [muster]);
    expect(protokoll.rows[0].absender_name).toBe("Buchhalterin");
    expect((await lesen(id)).abgleich?.abweichungen.map((a) => a.feld)).toEqual(["hausnummer"]);
    // zurück auf den Ausgangsstand für die folgenden Prüffälle
    await als((trx, k) => partnerAendern(trx, k, u1, muster, { strasse: "Musterstrasse" }));
  });

  it("nur über Name und PLZ: vermutet, nicht vorabgefüllt; die Person bestätigt", async () => {
    const { id } = await gelesen(musterLesungen([], ["uid", "mwst_id", "iban"]));
    const r = await lesen(id);
    expect(r.lieferant).toBeNull();
    expect(r.abgleich).toMatchObject({ ergebnis: "vermutet", ueber: "name_plz", lieferantId: muster, kandidatenListe: [{ id: muster, nummer: 1001, anzeigename: "Muster AG", ort: "Seldwyla" }] });
    expect((await aendern(id, { lieferantId: muster })).lieferant?.id).toBe(muster);
  });

  it("kein Treffer: Meldung, kein Lieferant; IBAN «neu» ohne Betrugswarnung", async () => {
    const r = await lesen((await gelesen(musterLesungen([l("lieferant_name", "Unbekannt AG"), l("uid", "CHE-116.281.710"), l("mwst_id", null), l("iban", "CH5604835012345678009")]))).id);
    expect(r.lieferant).toBeNull();
    expect(r.abgleich).toMatchObject({ ergebnis: "keiner", iban: "neu", warnungen: [] });
    // die Zahlungsbedingung der Rechnung (30 Tage) gibt es in den Stammdaten
    expect(r.zahlungsbedingungId).toBe(zb30);
    expect(r.kopftext).toMatch(/^Unbekannt AG, Rechnung/);
  });

  it("neue IBAN beim bekannten Lieferanten: Betrugswarnung; IBAN eines anderen Lieferanten: Warnung mit dessen Namen", async () => {
    const neu = await lesen((await gelesen(musterLesungen([l("iban", "CH5604835012345678009")]))).id);
    expect(neu.abgleich).toMatchObject({ lieferantId: muster, iban: "neu" });
    expect(neu.warnungen).toContainEqual({ art: "iban_neu" });
    const fremdeIban = await lesen((await gelesen(musterLesungen([l("iban", "CH4431999123000889012")]))).id);
    expect(fremdeIban.abgleich).toMatchObject({ iban: "fremd", ibanFremdLieferantId: andere, ibanFremdLieferant: "1002 Andere GmbH" });
    expect(fremdeIban.warnungen).toContainEqual({ art: "iban_fremd" });
  });

  it("über die IBAN gefunden, UID weicht ab: Warnung", async () => {
    const r = await lesen((await gelesen(musterLesungen([l("uid", "CHE-116.281.710"), l("mwst_id", null)]))).id);
    expect(r.abgleich).toMatchObject({ ergebnis: "eindeutig", ueber: "iban", lieferantId: muster });
    expect(r.warnungen).toContainEqual({ art: "uid_weicht_ab" });
  });

  it("die Person wählt einen anderen Lieferanten: der Vergleich gilt mit diesem", async () => {
    const { id } = await gelesen(musterLesungen());
    await aendern(id, { lieferantId: andere });
    const r = await lesen(id);
    expect(r.lieferant?.id).toBe(andere);
    expect(r.abgleich).toMatchObject({ lieferantId: andere, iban: "fremd", ibanFremdLieferantId: muster });
    expect(r.abgleich?.abweichungen.map((a) => a.feld)).toContain("name");
  });

  it("Zahlungsbedingung: andere Bedingung der Stammdaten wird abgefüllt mit Warnung; unbekannte: die des Lieferanten mit Warnung", async () => {
    const zehn = await lesen((await gelesen(musterLesungen([l("tage_netto", "10"), l("zahlungsbedingung", "10 Tage netto")]))).id);
    expect(zehn).toMatchObject({ zahlungsbedingungId: zb10, faelligAm: "2026-11-30" });
    expect(zehn.warnungen).toContainEqual({ art: "zahlungsbedingung", grund: "weicht_vom_lieferanten_ab", wortlaut: "10 Tage netto" });
    const fuenfundvierzig = await lesen((await gelesen(musterLesungen([l("tage_netto", "45"), l("zahlungsbedingung", "45 Tage")]))).id);
    expect(fuenfundvierzig.zahlungsbedingungId).toBe(zb30);
    expect(fuenfundvierzig.warnungen).toContainEqual({ art: "zahlungsbedingung", grund: "nicht_in_stammdaten", wortlaut: "45 Tage" });
  });

  it("N4: «Zahlbar bis» mit Datum ergibt die Tage netto und die Fälligkeit der Rechnung", async () => {
    const r = await lesen((await gelesen(musterLesungen([l("tage_netto", null), l("faellig_am", "2026-11-30"), l("zahlungsbedingung", "Zahlbar bis 30.11.2026")]))).id);
    expect(r).toMatchObject({ zahlungsbedingungId: zb10, faelligAm: "2026-11-30" });
  });

  it("AK10: QR-Code gilt bei Widerspruch; die Maske warnt; QR-Werte sind gekennzeichnet", async () => {
    const qr = swissQrLesen(
      ["SPC", "0200", "1", "CH9300762011623852957", "S", "Muster AG", "Musterstrasse", "12", "8000", "Seldwyla", "CH", "", "", "", "", "", "", "",
        "118.10", "CHF", "", "", "", "", "", "", "", "NON", "", "", "EPD", "//S1/10/QR-4711/11/261120/30/106017086/32/8.1/40/0:30"].join("\n"),
    )!;
    const r = await lesen((await gelesen(musterLesungen(), qr)).id);
    expect(r.brutto).toBe("118.10");
    expect(r.lesungen.find((x) => x.feld === "bruttobetrag" && x.quelle === "qr")).toMatchObject({ wert: "118.10", confidence: "sehr_hoch", seite: 1 });
    expect(r.lesungen.find((x) => x.feld === "bruttobetrag" && x.quelle === "agent")).toMatchObject({ wert: "108.10", confidence: "tief" });
    expect(r.warnungen).toContainEqual({ art: "qr_widerspruch", feld: "bruttobetrag", agent: "108.10", qr: "118.10" });
    expect(r.warnungen.some((w) => w.art === "qr_widerspruch" && w.feld === "rechnungsnummer")).toBe(true);
    expect(r.warnungen).toContainEqual({ art: "summe", zeilen: "108.10", rechnung: "118.10" });
    expect(r.lesungen.find((x) => x.feld === "iban" && x.quelle === "agent")?.confidence).toBe("sehr_hoch");
  });

  it("N3: Rechnungsempfänger ist nicht das eigene Unternehmen: Warnung", async () => {
    const r = await lesen((await gelesen(musterLesungen([l("rechnungsempfaenger", "Alpaca Finance GmbH")]))).id);
    expect(r.warnungen).toContainEqual({ art: "empfaenger", gelesen: "Alpaca Finance GmbH" });
  });

  it("N2 und zwei MWST-Sätze: Rundung im Netto der ersten Zeile, je Satz eine Zeile; eindeutiger Code wird vorgeschlagen", async () => {
    const r = await lesen(
      (await gelesen(musterLesungen([
        l("nettobetrag", "300.00"), l("bruttobetrag", "313.25"), l("rundungsbetrag", "-0.05"),
        l("mwst_satz", "8.1"), l("mwst_grundlage", "100.00"), l("mwst_betrag", "8.10"),
        l("mwst_satz", "2.6", { nr: 1 }), l("mwst_grundlage", "200.00", { nr: 1 }), l("mwst_betrag", "5.20", { nr: 1 }),
      ]))).id,
    );
    expect(r.zeilen.map((z) => [z.netto, z.mwst, z.brutto])).toEqual([["99.95", "8.10", "108.05"], ["200.00", "5.20", "205.20"]]);
    expect(r.warnungen.filter((w) => w.art === "summe")).toEqual([]);
  });
});

describe("AK20, AK21, AK15: Erfassen", () => {
  it("Rechnung: Rechnung gespeichert, Buchungsentwurf Aufwand und Vorsteuer an Kreditoren mit Lieferant, Beleg hängt an der Buchung", async () => {
    const { id, belegId } = await gelesen(musterLesungen());
    const r = await erfassen(id, { zeilen: [zeile()] });
    expect(r).toMatchObject({ status: "erfasst", buchungId: expect.any(String), erfasstAm: expect.any(String) });
    const b = await als((trx, k) => buchungLesen(trx, k, r.buchungId!));
    expect(b).toMatchObject({ status: "entwurf", belegdatum: "2026-11-20", datum: new Date().toISOString().slice(0, 10), text: r.kopftext });
    expect(await kurz(r.buchungId!)).toEqual(["S 6500 100.00", "H 2000 108.10", "S 1171 8.10"]);
    expect(b.zeilen.find((z) => z.kontoNummer === "2000")?.geschaeftspartnerId).toBe(muster);
    // das PDF gehört schon zum Entwurf; ein Glied der Prüfwert-Kette wird die Verknüpfung mit dem Freigeben
    const verknuepft = async () => (await t.admin.query("select aktion from rebell.beleg_verknuepfung where buchung_id = $1", [r.buchungId])).rows.map((x) => x.aktion);
    expect((await als((trx, k) => belegeListe(trx, k, u1, { buchungId: r.buchungId! }))).map((x) => x.id)).toEqual([belegId]);
    expect(await verknuepft()).toEqual([]);
    // der Entwurf lässt sich wie jeder Entwurf freigeben
    expect((await als((trx, k) => buchungBuchen(trx, k, r.buchungId!))).status).toBe("gebucht");
    expect(await verknuepft()).toEqual(["verknuepfen"]);
    expect((await als((trx, k) => belegeListe(trx, k, u1, { buchungId: r.buchungId! }))).map((x) => x.id)).toEqual([belegId]);
    expect(await fehlerCode(aendern(id, { kopftext: "x" }))).toBe("rechnung_abgeschlossen");
    expect(await fehlerCode(als((trx, k) => rechnungVerwerfen(trx, k, u1, id)))).toBe("rechnung_abgeschlossen");
  });

  it("Gutschrift: umgekehrt", async () => {
    const { id } = await gelesen(musterLesungen([l("belegart", "gutschrift")]));
    expect((await lesen(id)).typ).toBe("gutschrift");
    const r = await erfassen(id, { zeilen: [zeile()] });
    expect(await kurz(r.buchungId!)).toEqual(["H 6500 100.00", "S 2000 108.10", "H 1171 8.10"]);
  });

  it("überschriebener MWST-Betrag (Rundung der Rechnung), Code exklusive, Zeile ohne MWST und Rabatt als negative Zeile", async () => {
    const { id } = await gelesen(musterLesungen());
    const r = await erfassen(id, {
      zeilen: [
        zeile({ netto: "100.00", mwst: "8.15", brutto: "108.15" }),
        zeile({ konto: "6570", netto: "50.00", mwstCode: "I0", mwst: "0.00", brutto: "50.00" }),
        zeile({ konto: "6500", netto: "20.00", mwstCode: null, mwst: null, brutto: "20.00" }),
        zeile({ netto: "-10.00", mwst: "-0.81", brutto: "-10.81" }),
      ],
    });
    expect((await kurz(r.buchungId!)).sort()).toEqual(["H 1171 0.81", "H 2000 167.34", "H 6500 10.00", "S 1171 8.15", "S 6500 100.00", "S 6500 20.00", "S 6570 50.00"].sort());
  });

  it("wird der Entwurf gelöscht, ist die Rechnung wieder «bereit»; wird die Buchung storniert, bleibt sie «erfasst»", async () => {
    const a = await gelesen(musterLesungen());
    const erfasst = await erfassen(a.id, { zeilen: [zeile()] });
    await als((trx, k) => entwurfLoeschen(trx, k, erfasst.buchungId!));
    expect(await lesen(a.id)).toMatchObject({ status: "bereit", buchungId: null, erfasstAm: null });
    const nochmals = await erfassen(a.id);
    await als((trx, k) => buchungBuchen(trx, k, nochmals.buchungId!));
    await als((trx, k) => buchungStornieren(trx, k, nochmals.buchungId!, {}));
    expect((await lesen(a.id)).status).toBe("erfasst");
  });

  it("AK15: gleiche Rechnungsnummer beim gleichen Lieferanten wird abgelehnt (auch direkt in der Datenbank), mit Vorwarnung in der Maske", async () => {
    const a = await gelesen(musterLesungen([l("rechnungsnummer", "DOPPELT 1")]));
    await erfassen(a.id, { zeilen: [zeile()] });
    const b = await gelesen(musterLesungen([l("rechnungsnummer", "doppelt1")]));
    expect((await lesen(b.id)).warnungen).toContainEqual({ art: "rechnungsnummer_doppelt", rechnungId: a.id });
    expect(await fehlerCode(erfassen(b.id, { zeilen: [zeile()] }))).toBe("rechnung_doppelt");
    expect((await lesen(b.id)).status).toBe("bereit");
    // dieselbe Nummer bei einem anderen Lieferanten ist erlaubt
    expect((await erfassen(b.id, { lieferantId: andere, zeilen: [zeile()] })).status).toBe("erfasst");
  });

  it("AK21: Fremdwährung lässt sich nicht erfassen; die Rechnung bleibt mit Hinweis in der Liste", async () => {
    const { id } = await gelesen(musterLesungen([l("waehrung", "EUR")]));
    expect((await lesen(id)).warnungen).toContainEqual({ art: "fremdwaehrung", waehrung: "EUR" });
    expect(await fehlerCode(erfassen(id, { zeilen: [zeile()] }))).toBe("rechnung_fremdwaehrung");
    expect((await lesen(id)).status).toBe("bereit");
  });

  it("unvollständig: fehlender Lieferant, fehlende Rechnungsnummer, Zeile ohne Gegenkonto; Netto plus MWST muss Brutto ergeben", async () => {
    const { id } = await gelesen(musterLesungen([l("rechnungsnummer", null)], ["uid", "mwst_id", "iban"]));
    const f = await fehler(erfassen(id, { zeilen: [zeile()] }));
    expect(f.code).toBe("rechnung_unvollstaendig");
    expect(f.detail).toBe("Es fehlt: Lieferant, Rechnungsnummer");
    await aendern(id, { lieferantId: muster, rechnungsnummer: "OHNE-KONTO" });
    expect(await fehlerCode(erfassen(id, { zeilen: [zeile({ konto: null })] }))).toBe("rechnung_unvollstaendig");
    expect(await fehlerCode(erfassen(id, { zeilen: [zeile({ brutto: "108.20" })] }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(erfassen(id, { zeilen: [zeile({ konto: "9999x" })] }))).toBe("nicht_gefunden");
    expect(await fehlerCode(erfassen(id, { zeilen: [zeile({ mwstCode: null })] }))).toBe("ungueltige_eingabe");
  });

  it("Rechnung ohne PDF von Hand erfassen", async () => {
    const { rechnung } = await als((trx, k) => rechnungAnlegen(trx, k, u1, {}));
    expect(rechnung).toMatchObject({ status: "bereit", beleg: null, waehrung: "CHF" });
    const r = await erfassen(rechnung.id, { lieferantId: muster, rechnungsnummer: "HAND-1", rechnungsdatum: "2026-12-01", zahlungsbedingungId: zb30, kopftext: "Muster AG, Miete", zeilen: [zeile({ mwstCode: null, mwst: null, netto: "50.00", brutto: "50.00" })] });
    expect(r).toMatchObject({ status: "erfasst", faelligAm: "2026-12-31" });
    expect(await kurz(r.buchungId!)).toEqual(["S 6500 50.00", "H 2000 50.00"]);
    expect((await lesen(rechnung.id)).lesungen).toEqual([]);
  });

  it("Kreditoren müssen im Unternehmen aktiviert sein", async () => {
    const { id } = await gelesen(musterLesungen());
    await t.admin.query("alter table rebell.unternehmen disable trigger user");
    await t.admin.query("update rebell.unternehmen set kreditoren_aktiv = false where id = $1", [u1]);
    try {
      expect(await fehlerCode(erfassen(id, { zeilen: [zeile()] }))).toBe("nebenbuch_nicht_aktiv");
    } finally {
      await t.admin.query("update rebell.unternehmen set kreditoren_aktiv = true where id = $1", [u1]);
      await t.admin.query("alter table rebell.unternehmen enable trigger user");
    }
  });
});

describe("AK25 und AK27: Rechte", () => {
  it("Buchhalter und API-Schlüssel mit Rolle Buchhalter laden hoch, prüfen und erfassen; «lesend» sieht nur", async () => {
    const b = await gelesen(musterLesungen(), null, buchhalter);
    expect((await erfassen(b.id, { zeilen: [zeile()] }, buchhalter)).status).toBe("erfasst");
    const s = await gelesen(musterLesungen(), null, schluessel);
    expect((await erfassen(s.id, { zeilen: [zeile()] }, schluessel)).status).toBe("erfasst");
    const offen = await gelesen(musterLesungen());
    expect((await lesen(offen.id, lesend)).status).toBe("bereit");
    expect((await als((trx, k) => rechnungenListe(trx, k, u1), lesend)).length).toBeGreaterThan(0);
    expect(await fehlerCode(aendern(offen.id, { kopftext: "x" }, lesend))).toBe("keine_berechtigung");
    expect(await fehlerCode(erfassen(offen.id, {}, lesend))).toBe("keine_berechtigung");
    expect(await fehlerCode(als((trx, k) => rechnungAnlegen(trx, k, u1, {}), lesend))).toBe("keine_berechtigung");
    expect(await fehlerCode(als((trx, k) => rechnungVerwerfen(trx, k, u1, offen.id), lesend))).toBe("keine_berechtigung");
  });

  it("ein anderer Mandant sieht und ändert nichts (Row-Level Security direkt gegen die Datenbank)", async () => {
    const { id } = await gelesen(musterLesungen());
    expect(await fehlerCode(lesen(id, fremd))).toBe("keine_berechtigung");
    const direkt = await als(async (trx) => ({
      rechnungen: (await sql<{ n: number }>`select count(*)::int as n from rebell.lieferantenrechnung`.execute(trx)).rows[0]!.n,
      lesungen: (await sql<{ n: number }>`select count(*)::int as n from rebell.rechnung_lesung`.execute(trx)).rows[0]!.n,
      geaendert: Number((await sql`update rebell.lieferantenrechnung set kopftext = 'fremd' where id = ${id}`.execute(trx)).numAffectedRows ?? 0),
    }), fremd);
    expect(direkt).toEqual({ rechnungen: 0, lesungen: 0, geaendert: 0 });
    expect(await fehlerCode(als((trx, k) => trx.insertInto("rebell.lieferantenrechnung").values({ mandant_id: k.mandantId, unternehmen_id: u1 }).execute(), fremd))).toBe("keine_berechtigung");
    // «lesend» schreibt auch direkt nichts
    const alsLesend = await als(async (trx) => Number((await sql`update rebell.lieferantenrechnung set kopftext = 'lesend' where id = ${id}`.execute(trx)).numAffectedRows ?? 0), lesend);
    expect(alsLesend).toBe(0);
    // gelöscht wird nie
    expect(await fehlerCode(als((trx) => sql`delete from rebell.lieferantenrechnung where id = ${id}`.execute(trx)))).toBe("keine_berechtigung");
  });

  it("AK27: der Schalter «Rechnungen durch KI auslesen» ist aus; nur der Inhaber ändert ihn", async () => {
    expect(await als((trx, k) => kiAuslesenAktiv(trx, k, u1))).toBe(false);
    expect(await fehlerCode(als((trx, k) => unternehmenAendern(trx, k, u1, { kiAuslesenAktiv: true }), buchhalter))).toBe("keine_berechtigung");
    expect((await als((trx, k) => unternehmenAendern(trx, k, u1, { kiAuslesenAktiv: true }))).ki_auslesen_aktiv).toBe(true);
    expect(await als((trx, k) => kiAuslesenAktiv(trx, k, u1), lesend)).toBe(true);
    await als((trx, k) => unternehmenAendern(trx, k, u1, { kiAuslesenAktiv: false }));
  });

  it("jede Änderung an der Rechnung steht im Änderungsprotokoll", async () => {
    const { id } = await gelesen(musterLesungen());
    await aendern(id, { kopftext: "Protokoll" }, buchhalter);
    const p = await t.admin.query("select aktion, absender_name, weg from rebell.aenderung where tabelle = 'lieferantenrechnung' and datensatz_id = $1 order by id", [id]);
    expect(p.rows.map((x) => `${x.aktion} ${x.absender_name} ${x.weg}`)).toEqual(["anlegen Inhaber api", "aendern Inhaber agent", "aendern Buchhalterin api"]);
  });
});

export type { Lesung };
