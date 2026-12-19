/**
 * Prüffälle Sprint 13 «Geschäftspartner» gegen PostgreSQL: Nummer, Sperren statt Löschen, UID, Dubletten,
 * Kontaktpersonen, Bankverbindungen, Sammelaktion und Rechte. Die Regeln erzwingt die Datenbank (Migration 0023).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "kysely";
import { testDatenbank, type TestDb } from "./test/setup.js";
import {
  Rebell,
  bankverbindungHinzufuegen,
  bankverbindungen,
  buchungBuchen,
  buchungErfassen,
  buchungStornieren,
  geschaeftsjahrEroeffnen,
  kontaktpersonAendern,
  kontaktpersonAnlegen,
  kontaktpersonEntfernen,
  kontenListe,
  kontenplanEinrichten,
  partnerAendern,
  partnerAnlegen,
  partnerLesen,
  partnerListe,
  partnerSammelaktion,
  schluesselHash,
  unternehmenAendern,
  unternehmenAnlegen,
  zahlungsbedingungAnlegen,
  type Absender,
  type PartnerEingabe,
  type PartnerSammelaktionEingabe,
} from "./index.js";

let t: TestDb;
let rebell: Rebell;
let inhaber: Absender;
let buchhalter: Absender;
let lesend: Absender;
let fremd: Absender;
let schluessel: Absender;
let u1: string;
let u2: string;
let konto: Record<string, string>;

const fehler = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e as { code?: string; daten?: unknown; message: string };
  }
  return { code: "kein Fehler", message: "" };
};
const fehlerCode = async (p: Promise<unknown>) => (await fehler(p)).code;

const als = <T>(fn: Parameters<Rebell["als"]>[2] extends (trx: infer A, k: infer B) => unknown ? (trx: A, k: B) => Promise<T> : never, wer: Absender = inhaber, weg: "api" | "mcp" = "api") =>
  rebell.als(wer, weg, fn);
const neu = (e: PartnerEingabe & { iban?: string }, wer: Absender = inhaber, u = u1) => als((trx, k) => partnerAnlegen(trx, k, u, { kunde: true, ...e }), wer);
const aendern = (kennung: string | number, e: PartnerEingabe, wer: Absender = inhaber) => als((trx, k) => partnerAendern(trx, k, u1, kennung, e), wer);
const lesen = (kennung: string | number, wer: Absender = inhaber) => als((trx, k) => partnerLesen(trx, k, u1, kennung), wer);
const sammel = (e: PartnerSammelaktionEingabe, wer: Absender = inhaber) => als((trx, k) => partnerSammelaktion(trx, k, u1, e), wer);
/** Forderung 1100 an Ertrag 3200 mit Partner auf der Soll-Zeile */
const buchen = (partnerId: string, buchen = true) =>
  als(async (trx, k) =>
    (await buchungErfassen(trx, k, {
      unternehmenId: u1, datum: "2026-03-01", buchen,
      zeilen: [
        { kontoId: konto["1100"]!, seite: "S", betrag: "100.00", geschaeftspartnerId: partnerId },
        { kontoId: konto["3200"]!, seite: "H", betrag: "100.00" },
      ],
    })).buchung,
  );

beforeAll(async () => {
  t = await testDatenbank();
  rebell = new Rebell(t.api);
  const a = (await t.admin.query("select * from rebell.mandant_eroeffnen('A', 'A GmbH', 'gmbh', 'Inhaber', 'i@a13.test')")).rows[0];
  const b = (await t.admin.query("select * from rebell.mandant_eroeffnen('B', 'B GmbH', 'gmbh', 'Inhaber', 'i@b13.test')")).rows[0];
  inhaber = { typ: "benutzer", benutzerId: a.benutzer_id };
  fremd = { typ: "benutzer", benutzerId: b.benutzer_id };
  u1 = a.unternehmen_id;
  ({ u2, buchhalter, lesend, konto } = await rebell.als(inhaber, "api", async (trx, k) => {
    await kontenplanEinrichten(trx, k, u1, "gmbh", "schlank", "keine");
    await geschaeftsjahrEroeffnen(trx, k, u1, "2026-01-01");
    await unternehmenAendern(trx, k, u1, { debitorenAktiv: true, kreditorenAktiv: true });
    const u2 = await unternehmenAnlegen(trx, k, { name: "A Zwei GmbH", rechtsform: "gmbh", kontenplan: "schlank" });
    const person = async (name: string, mail: string, rolle: "buchhalter" | "lesend") => {
      const id = (await trx.insertInto("rebell.benutzer").values({ mandant_id: k.mandantId, name, email: mail }).returning("id").executeTakeFirstOrThrow()).id;
      await trx.insertInto("rebell.berechtigung").values({ mandant_id: k.mandantId, benutzer_id: id, unternehmen_id: u1, rolle }).execute();
      return { typ: "benutzer", benutzerId: id } as Absender;
    };
    const s = await trx.insertInto("rebell.api_schluessel")
      .values({ mandant_id: k.mandantId, bezeichnung: "Agent", praefix: "rbl_s13a", hash: schluesselHash("rbl_s13_agent_0123456789"), direkt_buchen: true, agent_name: "Agent" })
      .returning("id").executeTakeFirstOrThrow();
    await trx.insertInto("rebell.api_schluessel_berechtigung").values({ mandant_id: k.mandantId, api_schluessel_id: s.id, unternehmen_id: u1, rolle: "buchhalter" }).execute();
    const konto = Object.fromEntries((await kontenListe(trx, k, u1)).map((x) => [x.nummer, x.id]));
    return { u2, buchhalter: await person("Buchhalterin", "b@a13.test", "buchhalter"), lesend: await person("Lesend", "l@a13.test", "lesend"), konto };
  }));
  schluessel = { typ: "api_schluessel", schluessel: "rbl_s13_agent_0123456789" };
}, 60_000);

afterAll(async () => {
  await t?.ende();
});

describe("AK2: Partnernummer, von Rebell vergeben, fortlaufend und lückenlos, nie änderbar", () => {
  it("beginnt bei 1001 und zählt je Unternehmen", async () => {
    expect((await neu({ name: "Bäckerei Hug AG", ort: "Luzern" })).nummer).toBe(1001);
    expect((await neu({ name: "Swisscom (Schweiz) AG", ort: "Ittigen", kunde: false, lieferant: true })).nummer).toBe(1002);
    expect((await neu({ name: "Erster in Zwei AG" }, inhaber, u2)).nummer).toBe(1001);
  });

  it("ein fehlgeschlagenes Anlegen hinterlässt keine Lücke", async () => {
    expect(await fehlerCode(neu({ name: "Falsche UID AG", uid: "CHE-116.281.711" }))).toBe("uid_ungueltig");
    const mitten = als(async (trx, k) => {
      await partnerAnlegen(trx, k, u1, { name: "Wird verworfen AG", kunde: true });
      throw new Error("Abbruch");
    });
    expect((await fehler(mitten)).message).toBe("Abbruch");
    expect((await neu({ name: "Garage Keller GmbH", ort: "Winterthur", lieferant: true })).nummer).toBe(1003);
  });

  it("gleichzeitiges Anlegen: jede Nummer genau einmal, ohne Lücke", async () => {
    const zehn = await Promise.all(Array.from({ length: 10 }, (_, i) => neu({ name: `Gleichzeitig ${i} AG` })));
    expect(zehn.map((p) => p.nummer).sort((a, b) => a - b)).toEqual([1004, 1005, 1006, 1007, 1008, 1009, 1010, 1011, 1012, 1013]);
  });

  it("die Nummer lässt sich weder setzen noch ändern, auch nicht direkt in der Datenbank", async () => {
    const gesetzt = await als(async (trx, k) => {
      const r = await sql<{ nummer: number }>`insert into rebell.geschaeftspartner (mandant_id, unternehmen_id, name, nummer) values (${k.mandantId}, ${u1}, 'Wunschnummer AG', 5) returning id, nummer`.execute(trx);
      await sql`insert into rebell.geschaeftspartner_rolle (mandant_id, unternehmen_id, partner_id, kunde) values (${k.mandantId}, ${u1}, ${(r.rows[0] as unknown as { id: string }).id}, true)`.execute(trx);
      return r.rows[0]!.nummer;
    });
    expect(gesetzt).toBe(1014);
    expect(await fehlerCode(als((trx) => sql`update rebell.geschaeftspartner set nummer = 7 where unternehmen_id = ${u1} and nummer = 1014`.execute(trx)))).toBe("stammdaten_unveraenderbar");
    const admin = t.admin.query("update rebell.geschaeftspartner set nummer = 7 where unternehmen_id = $1 and nummer = 1014", [u1]);
    expect(await admin.then(() => "kein Fehler", (e) => e.message)).toBe("stammdaten_unveraenderbar");
    expect(await fehlerCode(als((trx) => sql`update rebell.partner_nummer_zaehler set letzte = 1 where unternehmen_id = ${u1}`.execute(trx)))).toBe("keine_berechtigung");
  });

  it("lesen und ändern über die Nummer oder die id", async () => {
    const p = await lesen(1001);
    expect(p).toMatchObject({ nummer: 1001, name: "Bäckerei Hug AG", anzeigename: "Bäckerei Hug AG", art: "firma", bebucht: false, kontaktpersonen: [] });
    expect((await lesen(p.id)).nummer).toBe(1001);
    expect(await fehlerCode(lesen(999))).toBe("nicht_gefunden");
    expect(await fehlerCode(lesen("abc"))).toBe("nicht_gefunden");
  });
});

describe("AK3/AK4: Firma und Privatperson, Adresse und Kontakt", () => {
  it("Privatperson mit Anrede und Vorname; Anzeigename «Name Vorname»; Suche findet beides", async () => {
    const p = await neu({ art: "privatperson", anrede: "frau", vorname: "Anna", name: "Meier", strasse: "Seestrasse", hausnummer: "8", plz: "8002", ort: "Zürich", email: "anna.meier@beispiel.example", telefon: "+41 44 555 01 01", website: "www.beispiel.example", bemerkung: "Zahlt bar." });
    expect(p).toMatchObject({ art: "privatperson", anrede: "frau", vorname: "Anna", name: "Meier", anzeigename: "Meier Anna", strasse: "Seestrasse", hausnummer: "8", plz: "8002", ort: "Zürich", land: "CH", email: "anna.meier@beispiel.example", telefon: "+41 44 555 01 01", website: "www.beispiel.example", bemerkung: "Zahlt bar." });
    const suche = (s: string) => als(async (trx, k) => (await partnerListe(trx, k, u1, { suche: s })).map((x) => x.nummer));
    for (const s of ["Anna Meier", "meier anna", "anna.meier@", "Zürich", String(p.nummer)]) expect(await suche(s)).toContain(p.nummer);
    // Privatperson ohne Vorname und Anrede geht
    expect((await neu({ art: "privatperson", name: "Müller", ort: "Basel" })).anzeigename).toBe("Müller");
  });

  it("Firma ohne Anrede und Vorname; beim Wechsel zu Firma werden sie geleert", async () => {
    expect(await fehlerCode(neu({ name: "Firma mit Vorname AG", vorname: "Peter" }))).toBe("ungueltige_eingabe");
    const p = await neu({ art: "privatperson", anrede: "herr", vorname: "Peter", name: "Wechsler", ort: "Chur" });
    expect(await aendern(p.id, { art: "firma", name: "Wechsler Treuhand" })).toMatchObject({ art: "firma", anrede: null, vorname: null, anzeigename: "Wechsler Treuhand" });
    const direkt = als((trx) => sql`update rebell.geschaeftspartner set vorname = 'Peter' where id = ${p.id}`.execute(trx));
    expect(await fehlerCode(direkt)).toBe("ungueltige_eingabe");
  });

  it("ungültige E-Mail, PLZ (Schweiz), Land und fehlender Name werden abgelehnt", async () => {
    expect(await fehlerCode(neu({ name: "Mail AG", email: "keine-adresse" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu({ name: "PLZ AG", plz: "80021" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu({ name: "Land AG", land: "Schweiz" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu({ name: "  " }))).toBe("ungueltige_eingabe");
    expect((await neu({ name: "Ausland GmbH", land: "de", plz: "80331", ort: "München" })).land).toBe("DE");
    const direkt = (spalte: string, wert: string) => als((trx) => sql`update rebell.geschaeftspartner set ${sql.ref(spalte)} = ${wert} where unternehmen_id = ${u1} and nummer = 1001`.execute(trx));
    expect(await fehlerCode(direkt("email", "x"))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(direkt("plz", "123"))).toBe("ungueltige_eingabe");
  });

  it("AK7: mindestens Kunde oder Lieferant; Sammelkonto und Zahlungsbedingung je Rolle", async () => {
    expect(await fehlerCode(als((trx, k) => partnerAnlegen(trx, k, u1, { name: "Ohne Rolle AG" })))).toBe("ungueltige_eingabe");
    const zb = await als((trx, k) => zahlungsbedingungAnlegen(trx, k, u1, { kuerzel: "30N", bezeichnung: "30 Tage netto", tageNetto: 30 }));
    const p = await neu({ name: "Beides AG", ort: "Zug", lieferant: true, zahlungsbedingungKundeId: zb.id, mahnsperre: true });
    expect(p).toMatchObject({ kunde: true, lieferant: true, sammelkontoKunde: "1100", sammelkontoLieferant: "2000", zahlungsbedingungKundeId: zb.id, mahnsperre: true });
    expect(await fehlerCode(aendern(p.id, { kunde: false, lieferant: false }))).toBe("ungueltige_eingabe");
    expect(await aendern(p.id, { lieferant: false })).toMatchObject({ kunde: true, lieferant: false, sammelkontoLieferant: null });
  });
});

describe("AK10: UID je Unternehmen eindeutig; gleicher Name und Ort nur nach Bestätigung", () => {
  it("UID: zweite Erfassung abgelehnt, auch beim Ändern und direkt in der Datenbank", async () => {
    const p = await neu({ name: "Papeterie Zumstein AG", ort: "Bern", uid: "che116281710" });
    expect(p.uid).toBe("CHE-116.281.710");
    expect(await fehlerCode(neu({ name: "Andere mit gleicher UID AG", uid: "CHE-116.281.710" }))).toBe("uid_vergeben");
    expect(await fehlerCode(aendern(1001, { uid: "CHE-116.281.710" }))).toBe("uid_vergeben");
    const admin = t.admin.query("update rebell.geschaeftspartner set uid = 'CHE-116.281.710' where unternehmen_id = $1 and nummer = 1002", [u1]);
    expect(await admin.then(() => "kein Fehler", (e) => e.message)).toBe("uid_vergeben");
    // dieselbe UID nochmals am selben Partner speichern geht; in einem anderen Unternehmen ebenfalls
    expect((await aendern(p.id, { uid: "CHE-116.281.710" })).uid).toBe("CHE-116.281.710");
    expect((await neu({ name: "Papeterie Zumstein AG", uid: "CHE-116.281.710" }, inhaber, u2)).uid).toBe("CHE-116.281.710");
  });

  it("gleicher Name und Ort: Treffer statt Speichern; mit Bestätigung wird gespeichert", async () => {
    const f = await fehler(neu({ name: "  bäckerei   HUG ag ", ort: "luzern" }));
    expect(f.code).toBe("partner_dublette");
    expect(f.daten).toMatchObject([{ nummer: 1001, anzeigename: "Bäckerei Hug AG", ort: "Luzern", kunde: true, aktiv: true }]);
    // anderer Ort: keine Dublette
    const anders = await neu({ name: "Bäckerei Hug AG", ort: "Kriens" });
    const doppelt = await neu({ name: "Bäckerei Hug AG", ort: "Luzern", dublettenBestaetigt: true });
    expect(doppelt.nummer).toBe(anders.nummer + 1);
    // Privatperson: Name und Vorname zählen
    expect(await fehlerCode(neu({ art: "privatperson", name: "Meier", vorname: "Anna", ort: "Zürich" }))).toBe("partner_dublette");
    expect((await neu({ art: "privatperson", name: "Meier", vorname: "Beat", ort: "Zürich" })).anzeigename).toBe("Meier Beat");
  });

  it("beim Ändern von Name oder Ort wird ebenfalls geprüft, sonst nicht; gesperrte zählen mit", async () => {
    expect(await fehlerCode(aendern(1002, { name: "Bäckerei Hug AG", ort: "Kriens" }))).toBe("partner_dublette");
    expect((await aendern(1002, { telefon: "+41 58 555 00 00" })).telefon).toBe("+41 58 555 00 00");
    const p = await neu({ name: "Gesperrte Vorlage AG", ort: "Thun" });
    await aendern(p.id, { aktiv: false });
    const f = await fehler(neu({ name: "Gesperrte Vorlage AG", ort: "Thun" }));
    expect(f.daten).toMatchObject([{ nummer: p.nummer, aktiv: false }]);
  });
});

describe("AK8: kein Löschen, nur Sperren; gesperrt heisst weder ändern noch neu bebuchen", () => {
  let p: { id: string; nummer: number };
  it("Löschen geht nicht, weder für die Anwendung noch über die Regeln", async () => {
    p = await neu({ name: "Bleibt für immer AG", ort: "Olten" });
    for (const tabelle of ["geschaeftspartner_rolle", "geschaeftspartner", "bankverbindung"]) {
      expect(await fehlerCode(als((trx) => sql`delete from ${sql.table(`rebell.${tabelle}`)} where ${sql.ref(tabelle === "geschaeftspartner" ? "id" : "partner_id")} = ${p.id}`.execute(trx)))).toBe("keine_berechtigung");
    }
    expect((await lesen(p.id)).nummer).toBe(p.nummer);
  });

  it("bebucht: Kennzeichen; Rolle lässt sich nicht mehr wegnehmen", async () => {
    await aendern(p.id, { lieferant: true });
    await buchen(p.id);
    expect((await lesen(p.id)).bebucht).toBe(true);
    expect(await fehlerCode(aendern(p.id, { lieferant: false }))).toBe("partner_bebucht");
    expect((await aendern(p.id, { name: "Bleibt für immer GmbH" })).name).toBe("Bleibt für immer GmbH");
  });

  it("gesperrt: nur aktivieren; keine Änderung, keine Kontaktperson, keine IBAN, keine neue Buchung; Storno geht", async () => {
    const b = await buchen(p.id);
    const entwurf = await buchen(p.id, false);
    expect(await aendern(p.id, { aktiv: false })).toMatchObject({ aktiv: false });
    expect(await fehlerCode(aendern(p.id, { name: "Anders AG" }))).toBe("partner_gesperrt");
    expect(await fehlerCode(aendern(p.id, { mahnsperre: true }))).toBe("partner_gesperrt");
    expect(await fehlerCode(als((trx, k) => kontaktpersonAnlegen(trx, k, u1, p.id, { name: "Neu" })))).toBe("partner_gesperrt");
    expect(await fehlerCode(als((trx, k) => bankverbindungHinzufuegen(trx, k, u1, p.id, { iban: "CH9300762011623852957" })))).toBe("partner_gesperrt");
    expect(await fehlerCode(buchen(p.id))).toBe("partner_gesperrt");
    expect(await fehlerCode(als((trx, k) => buchungBuchen(trx, k, entwurf.id)))).toBe("partner_gesperrt");
    const storno = await als((trx, k) => buchungStornieren(trx, k, b.id));
    expect(storno.status).toBe("gebucht");
    // die Datenbank trägt auch bei gesperrten Partnern das Standard-Sammelkonto nach (kein Fehler durch die Sperre)
    await als((trx, k) => unternehmenAendern(trx, k, u1, { kreditorenAktiv: false }));
    await als((trx, k) => unternehmenAendern(trx, k, u1, { kreditorenAktiv: true }));
    // aktivieren, auch zusammen mit einer Änderung
    expect(await aendern(p.id, { aktiv: true, name: "Wieder da AG" })).toMatchObject({ aktiv: true, name: "Wieder da AG" });
    expect((await buchen(p.id)).status).toBe("gebucht");
  });
});

describe("AK5/AK6: Kontaktpersonen und Bankverbindungen", () => {
  it("Kontaktpersonen hinzufügen, ändern, entfernen", async () => {
    const kp = await als((trx, k) => kontaktpersonAnlegen(trx, k, u1, 1003, { anrede: "herr", vorname: "Markus", name: "Keller", funktion: "Geschäftsführer", email: "m.keller@garage-keller.example", telefon: "+41 52 555 01 20" }));
    expect(kp).toMatchObject({ anrede: "herr", vorname: "Markus", name: "Keller", funktion: "Geschäftsführer" });
    const zwei = await als((trx, k) => kontaktpersonAnlegen(trx, k, u1, 1003, { name: "Vogt" }, ), buchhalter);
    expect((await lesen(1003)).kontaktpersonen!.map((x) => x.name)).toEqual(["Keller", "Vogt"]);
    expect(await als((trx, k) => kontaktpersonAendern(trx, k, u1, 1003, zwei.id, { vorname: "Sandra", funktion: "Buchhaltung", anrede: "frau" }))).toMatchObject({ vorname: "Sandra", funktion: "Buchhaltung", anrede: "frau", name: "Vogt" });
    expect(await fehlerCode(als((trx, k) => kontaktpersonAnlegen(trx, k, u1, 1003, { name: "X", email: "falsch" })))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(als((trx, k) => kontaktpersonAnlegen(trx, k, u1, 1003, { vorname: "Ohne Name" })))).toBe("ungueltige_eingabe");
    // die Kontaktperson gehört zum Partner: über einen anderen Partner nicht erreichbar
    expect(await fehlerCode(als((trx, k) => kontaktpersonAendern(trx, k, u1, 1001, zwei.id, { name: "Y" })))).toBe("nicht_gefunden");
    await als((trx, k) => kontaktpersonEntfernen(trx, k, u1, 1003, kp.id));
    expect((await lesen(1003)).kontaktpersonen!.map((x) => x.name)).toEqual(["Vogt"]);
    expect(await fehlerCode(als((trx, k) => kontaktpersonAnlegen(trx, k, u1, 1003, { name: "Z" }), lesend))).toBe("keine_berechtigung");
  });

  it("Bankverbindungen: wer sie erfasst hat, Stand gültig/abgelöst/künftig; nur Menschen", async () => {
    const id = (await lesen(1003)).id;
    await als((trx, k) => bankverbindungHinzufuegen(trx, k, u1, id, { iban: "CH56 0483 5012 3456 7800 9", gueltigAb: "2025-01-01" }));
    await als((trx, k) => bankverbindungHinzufuegen(trx, k, u1, id, { iban: "CH93 0076 2011 6238 5295 7", gueltigAb: "2026-09-01" }), buchhalter);
    await als((trx, k) => bankverbindungHinzufuegen(trx, k, u1, id, { iban: "DE89370400440532013000", gueltigAb: "2099-01-01" }));
    const b = await als((trx, k) => bankverbindungen(trx, k, u1, id));
    expect(b.map((x) => [x.iban, x.gueltigAb, x.erfasstVon, x.stand])).toEqual([
      ["DE89370400440532013000", "2099-01-01", "Inhaber", "kuenftig"],
      ["CH9300762011623852957", "2026-09-01", "Buchhalterin", "gueltig"],
      ["CH5604835012345678009", "2025-01-01", "Inhaber", "abgeloest"],
    ]);
    expect(await fehlerCode(als((trx, k) => bankverbindungHinzufuegen(trx, k, u1, id, { iban: "CH9300762011623852958" })))).toBe("iban_ungueltig");
    expect(await fehlerCode(als((trx, k) => bankverbindungHinzufuegen(trx, k, u1, id, { iban: "CH9300762011623852957" }), schluessel))).toBe("nur_mensch");
    expect(await fehlerCode(als((trx, k) => bankverbindungHinzufuegen(trx, k, u1, id, { iban: "CH9300762011623852957" }), inhaber, "mcp"))).toBe("nur_mensch");
  });
});

describe("AK9: Sammelaktion sperren, aktivieren, ändern", () => {
  it("sperren und aktivieren über Nummern oder Bereich; Übersprungenes mit Grund; nurPruefen speichert nichts", async () => {
    const probe = await sammel({ aktion: "sperren", von: 1004, bis: 1006, nurPruefen: true });
    expect(probe.erledigt.map((x) => x.nummer)).toEqual([1004, 1005, 1006]);
    expect((await lesen(1004)).aktiv).toBe(true);
    const r = await sammel({ aktion: "sperren", nummern: [1004, 1005, 1005, 99999] });
    expect(r.erledigt.map((x) => x.nummer)).toEqual([1004, 1005]);
    expect(r.uebersprungen).toMatchObject([{ nummer: 99999, code: "nicht_gefunden" }]);
    const nochmals = await sammel({ aktion: "sperren", von: 1004, bis: 1006 });
    expect(nochmals.erledigt.map((x) => x.nummer)).toEqual([1006]);
    expect(nochmals.uebersprungen.map((x) => [x.nummer, x.code])).toEqual([[1004, "unveraendert"], [1005, "unveraendert"]]);
    const auf = await sammel({ aktion: "aktivieren", von: 1004, bis: 1005 }, buchhalter);
    expect(auf.erledigt.map((x) => x.nummer)).toEqual([1004, 1005]);
  });

  it("ändern: nur was zur Rolle passt; gesperrte übersprungen", async () => {
    const zb = (await als((trx, k) => zahlungsbedingungAnlegen(trx, k, u1, { kuerzel: "10N", bezeichnung: "10 Tage netto", tageNetto: 10 }))).id;
    const r = await sammel({ aktion: "aendern", von: 1001, bis: 1006, zahlungsbedingungKundeId: zb, sprache: "fr" });
    expect(r.erledigt.map((x) => x.nummer)).toEqual([1001, 1002, 1003, 1004, 1005]);
    expect(r.uebersprungen.map((x) => [x.nummer, x.code])).toEqual([[1006, "partner_gesperrt"]]);
    expect(await lesen(1001)).toMatchObject({ zahlungsbedingungKundeId: zb, sprache: "fr" });
    // 1002 ist nur Lieferant: die Zahlungsbedingung als Kunde bleibt leer, die Sprache ändert
    expect(await lesen(1002)).toMatchObject({ zahlungsbedingungKundeId: null, sprache: "fr" });
    expect((await sammel({ aktion: "aendern", nummern: [1001], sprache: "fr" })).uebersprungen).toMatchObject([{ nummer: 1001, code: "unveraendert" }]);
    expect((await sammel({ aktion: "aendern", nummern: [1001], sammelkontoKunde: "2000" })).uebersprungen).toMatchObject([{ nummer: 1001, code: "ungueltige_eingabe" }]);
    expect(await fehlerCode(sammel({ aktion: "aendern", nummern: [1001] }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(sammel({ aktion: "sperren", nummern: [1001], sprache: "de" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(sammel({ aktion: "sperren", nummern: [1001], von: 1 }))).toBe("ungueltige_eingabe");
  });
});

describe("AK11/AK14: Rechte, Mandantentrennung, Protokoll", () => {
  it("Buchhalter dürfen alles; Lesende nur lesen; API-Schlüssel legen an und ändern, sperren nicht", async () => {
    const p = await neu({ name: "Vom Buchhalter AG", ort: "Aarau" }, buchhalter);
    expect((await aendern(p.id, { aktiv: false }, buchhalter)).aktiv).toBe(false);
    expect((await aendern(p.id, { aktiv: true }, buchhalter)).aktiv).toBe(true);
    expect((await lesen(p.id, lesend)).nummer).toBe(p.nummer);
    expect(await fehlerCode(neu({ name: "Vom Lesenden AG" }, lesend))).toBe("keine_berechtigung");
    expect(await fehlerCode(aendern(p.id, { name: "X" }, lesend))).toBe("keine_berechtigung");
    expect(await fehlerCode(sammel({ aktion: "sperren", nummern: [p.nummer] }, lesend))).toBe("keine_berechtigung");
    const a = await neu({ name: "Vom Agenten AG", ort: "Baden" }, schluessel);
    expect((await aendern(a.id, { telefon: "+41 56 555 00 00" }, schluessel)).telefon).toBe("+41 56 555 00 00");
    expect(await fehlerCode(aendern(a.id, { aktiv: false }, schluessel))).toBe("keine_berechtigung");
    expect(await fehlerCode(sammel({ aktion: "sperren", nummern: [a.nummer] }, schluessel))).toBe("keine_berechtigung");
    // «aktiv: true» an einem aktiven Partner ändert nichts und ist dem Schlüssel erlaubt
    expect((await aendern(a.id, { aktiv: true, website: "agent.example" }, schluessel)).website).toBe("agent.example");
  });

  it("ein fremder Mandant sieht und ändert nichts", async () => {
    const r = await rebell.als(fremd, "api", async (trx) => ({
      p: (await trx.selectFrom("rebell.geschaeftspartner").select("id").execute()).length,
      kp: (await trx.selectFrom("rebell.kontaktperson").select("id").execute()).length,
      b: (await trx.selectFrom("rebell.bankverbindung").select("id").execute()).length,
    }));
    expect(r).toEqual({ p: 0, kp: 0, b: 0 });
    expect(await fehlerCode(rebell.als(fremd, "api", (trx, k) => partnerListe(trx, k, u1)))).toBe("keine_berechtigung");
    const id = (await lesen(1001)).id;
    const direkt = await rebell.als(fremd, "api", (trx) => sql`update rebell.geschaeftspartner set name = 'Gekapert' where id = ${id}`.execute(trx));
    expect(Number(direkt.numAffectedRows ?? 0)).toBe(0);
    expect((await lesen(1001)).name).toBe("Bäckerei Hug AG");
  });

  it("Änderungen an Partner und Kontaktperson stehen im Änderungsprotokoll", async () => {
    const id = (await lesen(1003)).id;
    const n = await als(async (trx) => ({
      partner: (await trx.selectFrom("rebell.aenderung").select("id").where("tabelle", "=", "geschaeftspartner").where("datensatz_id", "=", id).execute()).length,
      kontakt: (await trx.selectFrom("rebell.aenderung").select("aktion").where("tabelle", "=", "kontaktperson").execute()).map((x) => x.aktion).sort(),
    }));
    expect(n.partner).toBeGreaterThanOrEqual(2);
    expect(n.kontakt).toEqual(["aendern", "anlegen", "anlegen", "loeschen"]);
  });
});
