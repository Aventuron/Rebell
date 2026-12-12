/**
 * Prüffälle Sprint 9 «Kontoplan anpassen» gegen PostgreSQL: Sammelkonten mit Standard, Sammelkonto je Kunde und
 * Lieferant, Sammelaktion (sperren, aktivieren, löschen, ändern) mit Liste oder Kontobereich.
 * Regeln und Rechte erzwingt die Datenbank.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "kysely";
import { imKontobereich } from "@rebell/domain";
import { testDatenbank, type TestDb } from "./test/setup.js";
import {
  Rebell,
  buchungErfassen,
  geschaeftsjahrEroeffnen,
  kontenListe,
  kontenSammelaktion,
  kontenplanEinrichten,
  kontoAendern,
  kontoAnlegen,
  kontoLoeschen,
  partnerAendern,
  partnerAnlegen,
  partnerLesen,
  unternehmenAendern,
  type Absender,
  type SammelaktionEingabe,
} from "./index.js";

let t: TestDb;
let rebell: Rebell;
let inhaber: Absender;
let buchhalter: Absender;
let fremd: Absender;
let u1: string;
let u2: string;

const fehlerCode = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return (e as { code?: string }).code;
  }
  return "kein Fehler";
};

const als = <T>(fn: Parameters<Rebell["als"]>[2] extends (trx: infer A, k: infer B) => unknown ? (trx: A, k: B) => Promise<T> : never, wer: Absender = inhaber) =>
  rebell.als(wer, "api", fn);

const liste = async (u = u1, wer = inhaber) => Object.fromEntries((await als((trx, k) => kontenListe(trx, k, u), wer)).map((x) => [x.nummer, x]));
const DEB = { art: "aktiv" as const, gruppe: "110 Forderungen aus Lieferungen und Leistungen", sammelkonto: "debitoren" as const };
const KRED = { art: "passiv" as const, gruppe: "200 Verbindlichkeiten aus Lieferungen und Leistungen", sammelkonto: "kreditoren" as const };
const AUFWAND = { art: "aufwand" as const, gruppe: "65 Verwaltungs- und Informatikaufwand" };
const neu = (nummer: string, mehr: object = AUFWAND) => als((trx, k) => kontoAnlegen(trx, k, u1, { nummer, bezeichnung: `Test ${nummer}`, ...AUFWAND, ...mehr }));
const aendern = (nummer: string, e: Parameters<typeof kontoAendern>[4]) => als((trx, k) => kontoAendern(trx, k, u1, nummer, e));
const aktion = (e: SammelaktionEingabe, wer = inhaber, u = u1) => als((trx, k) => kontenSammelaktion(trx, k, u, e), wer);
const partner = (e: Parameters<typeof partnerAnlegen>[3]) => als((trx, k) => partnerAnlegen(trx, k, u1, e));
const buchen = async (soll: string, haben: string) => {
  const l = await liste();
  return als((trx, k) =>
    buchungErfassen(trx, k, {
      unternehmenId: u1, datum: "2026-03-01", buchen: true,
      zeilen: [{ kontoId: l[soll]!.id, seite: "S", betrag: "10.00" }, { kontoId: l[haben]!.id, seite: "H", betrag: "10.00" }],
    }),
  );
};

beforeAll(async () => {
  t = await testDatenbank();
  rebell = new Rebell(t.api);
  const a = (await t.admin.query("select * from rebell.mandant_eroeffnen('A', 'A GmbH', 'gmbh', 'Inhaber', 'i@a9.test')")).rows[0];
  const b = (await t.admin.query("select * from rebell.mandant_eroeffnen('B', 'B GmbH', 'gmbh', 'Inhaber', 'i@b9.test')")).rows[0];
  inhaber = { typ: "benutzer", benutzerId: a.benutzer_id };
  fremd = { typ: "benutzer", benutzerId: b.benutzer_id };
  u1 = a.unternehmen_id;
  u2 = b.unternehmen_id;
  const bh = await rebell.als(inhaber, "api", async (trx, k) => {
    await kontenplanEinrichten(trx, k, u1, "gmbh", "schlank", "keine");
    await unternehmenAendern(trx, k, u1, { debitorenAktiv: true, kreditorenAktiv: true });
    await geschaeftsjahrEroeffnen(trx, k, u1, "2026-01-01");
    const id = (await trx.insertInto("rebell.benutzer").values({ mandant_id: k.mandantId, name: "Buchhalter", email: "bh@a9.test" }).returning("id").executeTakeFirstOrThrow()).id;
    await trx.insertInto("rebell.berechtigung").values({ mandant_id: k.mandantId, benutzer_id: id, unternehmen_id: u1, rolle: "buchhalter" }).execute();
    return id;
  });
  buchhalter = { typ: "benutzer", benutzerId: bh };
  await rebell.als(fremd, "api", async (trx, k) => {
    await kontenplanEinrichten(trx, k, u2, "gmbh", "schlank", "keine");
  });
}, 60_000);

afterAll(async () => {
  await t?.ende();
});

describe("AK7: Kennzeichen Sammelkonto", () => {
  it("unbebucht: Debitoren nur an Aktivkonten, Kreditoren nur an Passivkonten; setzen und zurücksetzen", async () => {
    expect(await neu("1101", DEB)).toMatchObject({ sammelkonto: "debitoren", sammelkontoStandard: false, systemkonto: false });
    expect(await neu("2001", KRED)).toMatchObject({ sammelkonto: "kreditoren", sammelkontoStandard: false });
    expect(await fehlerCode(neu("2002", { ...KRED, sammelkonto: "debitoren" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu("6590", { sammelkonto: "kreditoren" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu("6590", { sammelkontoStandard: true }))).toBe("ungueltige_eingabe");
    await neu("1102", { art: "aktiv", gruppe: DEB.gruppe });
    expect(await aendern("1102", { sammelkonto: "debitoren" })).toMatchObject({ sammelkonto: "debitoren", sammelkontoStandard: false });
    expect(await aendern("1102", { sammelkonto: null })).toMatchObject({ sammelkonto: null, sammelkontoStandard: false });
    // die Datenbank selbst: falsche Art
    const l = await liste();
    expect(await fehlerCode(als((trx) => sql`update rebell.konto set sammelkonto = 'kreditoren' where id = ${l["1102"]!.id}`.execute(trx)))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(als((trx) => sql`update rebell.konto set sammelkonto_standard = true where id = ${l["1102"]!.id}`.execute(trx)))).toBe("ungueltige_eingabe");
  });

  it("bebucht: das Kennzeichen bleibt fest (setzen und entfernen), auch direkt in der Datenbank", async () => {
    await neu("1103", DEB);
    await buchen("1103", "1020");
    await buchen("1000", "1020");
    expect(await fehlerCode(aendern("1103", { sammelkonto: null }))).toBe("konto_bebucht");
    expect(await fehlerCode(aendern("1000", { sammelkonto: "debitoren" }))).toBe("konto_bebucht");
    const l = await liste();
    expect(await fehlerCode(als((trx) => sql`update rebell.konto set sammelkonto = null where id = ${l["1103"]!.id}`.execute(trx)))).toBe("konto_bebucht");
    // alles andere bleibt am bebuchten Sammelkonto änderbar
    expect((await aendern("1103", { bezeichnung: "Forderungen Ausland" })).bezeichnung).toMatchObject({ de: "Forderungen Ausland" });
  });
});

describe("AK8/AK9/AK12: Standard-Sammelkonto", () => {
  it("AK12: die Sammelkonten aus dem Kontenrahmen sind der Standard ihrer Art", async () => {
    const l = await liste();
    expect(l["1100"]).toMatchObject({ sammelkonto: "debitoren", sammelkonto_standard: true });
    expect(l["2000"]).toMatchObject({ sammelkonto: "kreditoren", sammelkonto_standard: true });
  });

  it("AK8: ein neuer Standard löst den bisherigen in derselben Änderung ab, auch bei bebuchten Konten", async () => {
    await buchen("1100", "1020");
    expect(await aendern("1101", { sammelkontoStandard: true })).toMatchObject({ sammelkontoStandard: true });
    let l = await liste();
    expect(Object.values(l).filter((x) => x.sammelkonto === "debitoren" && x.sammelkonto_standard).map((x) => x.nummer)).toEqual(["1101"]);
    expect(l["2000"]!.sammelkonto_standard).toBe(true);
    // zurück auf das bebuchte 1100
    await aendern("1100", { sammelkontoStandard: true });
    l = await liste();
    expect(Object.values(l).filter((x) => x.sammelkonto === "debitoren" && x.sammelkonto_standard).map((x) => x.nummer)).toEqual(["1100"]);
    // beim Anlegen gleich als Standard
    expect(await neu("2003", { ...KRED, sammelkontoStandard: true })).toMatchObject({ sammelkontoStandard: true });
    expect((await liste())["2000"]!.sammelkonto_standard).toBe(false);
    await aendern("2000", { sammelkontoStandard: true });
  });

  it("AK8: den Standard gibt ein Konto nur ab, indem ein anderes Standard wird; je Art höchstens einer (Datenbank)", async () => {
    expect(await fehlerCode(aendern("1100", { sammelkontoStandard: false }))).toBe("sammelkonto_standard");
    const l = await liste();
    expect(await fehlerCode(als((trx) => sql`update rebell.konto set sammelkonto_standard = false where id = ${l["1100"]!.id}`.execute(trx)))).toBe("sammelkonto_standard");
    // direkt gesetzt löst der Trigger den bisherigen ab: es bleibt bei genau einem
    await als((trx) => sql`update rebell.konto set sammelkonto_standard = true where id = ${l["1101"]!.id}`.execute(trx));
    const anzahl = await als((trx) => sql<{ n: number }>`select count(*)::int as n from rebell.konto where unternehmen_id = ${u1} and sammelkonto = 'debitoren' and sammelkonto_standard`.execute(trx));
    expect(anzahl.rows[0]!.n).toBe(1);
    await aendern("1100", { sammelkontoStandard: true });
  });

  it("AK9: das Standard-Sammelkonto lässt sich weder sperren noch löschen noch zurücksetzen, solange es weitere gibt", async () => {
    expect(await fehlerCode(aendern("2000", { gesperrt: true }))).toBe("sammelkonto_standard");
    expect(await fehlerCode(als((trx, k) => kontoLoeschen(trx, k, u1, "2000")))).toBe("sammelkonto_standard");
    expect(await fehlerCode(aendern("2000", { sammelkonto: null }))).toBe("sammelkonto_standard");
    // ein gesperrtes Sammelkonto wird nicht Standard
    await aendern("2001", { gesperrt: true });
    expect(await fehlerCode(aendern("2001", { sammelkontoStandard: true }))).toBe("konto_gesperrt");
    await aendern("2001", { gesperrt: false });
    // die übrigen Sammelkonten lassen sich sperren und, unbebucht, löschen
    expect((await aendern("2003", { gesperrt: true })).gesperrt).toBe(true);
    await aendern("2003", { gesperrt: false });
    await als((trx, k) => kontoLoeschen(trx, k, u1, "2003"));
    expect((await liste())["2003"]).toBeUndefined();
  });

  it("das erste Sammelkonto einer Art wird von selbst Standard", async () => {
    // Unternehmen 2 (fremder Mandant) verliert beide Kreditoren-Sammelkonten nicht; darum hier ein eigener Fall in u1:
    // alle weiteren Debitoren-Sammelkonten weg, das letzte zurücksetzen, dann neu setzen
    const l = await liste(u2, fremd);
    expect(l["1100"]!.sammelkonto_standard).toBe(true);
    await rebell.als(fremd, "api", (trx, k) => kontoAendern(trx, k, u2, "1100", { sammelkonto: null }));
    expect((await liste(u2, fremd))["1100"]).toMatchObject({ sammelkonto: null, sammelkonto_standard: false });
    await rebell.als(fremd, "api", (trx, k) => kontoAendern(trx, k, u2, "1100", { sammelkonto: "debitoren" }));
    expect((await liste(u2, fremd))["1100"]).toMatchObject({ sammelkonto: "debitoren", sammelkonto_standard: true });
  });
});

describe("AK10/AK11: Sammelkonto bei Kunden und Lieferanten", () => {
  let kunde: string;
  it("Nebenbücher: ohne Aktivierung erhält niemand ein Sammelkonto von selbst; beim Aktivieren wird der Standard nachgetragen", async () => {
    // neue Unternehmen starten ohne Debitoren und Kreditoren (hier für die übrigen Prüffälle aktiviert: zurückstellen)
    await als((trx, k) => unternehmenAendern(trx, k, u1, { debitorenAktiv: false, kreditorenAktiv: false }));
    // ohne aktiviertes Nebenbuch ist eine Buchung auf sein Sammelkonto nicht erlaubt, auch direkt in der Datenbank; ein Entwurf bleibt möglich
    expect(await fehlerCode(buchen("1100", "3200"))).toBe("nebenbuch_nicht_aktiv");
    expect(await fehlerCode(buchen("6500", "2000"))).toBe("nebenbuch_nicht_aktiv");
    const l0 = await liste();
    const entwurf = await als((trx, k) => buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-03-01", zeilen: [{ kontoId: l0["1100"]!.id, seite: "S", betrag: "10.00" }, { kontoId: l0["3200"]!.id, seite: "H", betrag: "10.00" }] }));
    expect(await fehlerCode(als((trx) => sql`update rebell.buchung set status = 'gebucht' where id = ${entwurf.buchung.id}`.execute(trx)))).toBe("nebenbuch_nicht_aktiv");
    const vorher = await partner({ name: "Früh AG", kunde: true, lieferant: true });
    expect(vorher).toMatchObject({ sammelkontoKunde: null, sammelkontoLieferant: null });
    // ein angegebenes Sammelkonto wird auch ohne Aktivierung geprüft und übernommen
    expect(await fehlerCode(partner({ name: "Früh Falsch AG", kunde: true, sammelkontoKunde: "2000" }))).toBe("ungueltige_eingabe");
    expect(await partner({ name: "Früh Gewählt AG", kunde: true, sammelkontoKunde: "1100" })).toMatchObject({ sammelkontoKunde: "1100" });
    // nur der Inhaber aktiviert; jedes Nebenbuch für sich
    expect(await fehlerCode(rebell.als(buchhalter, "api", (trx, k) => unternehmenAendern(trx, k, u1, { debitorenAktiv: true })))).toBe("keine_berechtigung");
    expect(await als((trx, k) => unternehmenAendern(trx, k, u1, { debitorenAktiv: true }))).toMatchObject({ debitoren_aktiv: true, kreditoren_aktiv: false });
    expect(await als((trx, k) => partnerLesen(trx, k, u1, vorher.id))).toMatchObject({ sammelkontoKunde: "1100", sammelkontoLieferant: null });
    expect(await partner({ name: "Halb AG", kunde: true, lieferant: true })).toMatchObject({ sammelkontoKunde: "1100", sammelkontoLieferant: null });
    // Debitoren ist aktiv, Kreditoren nicht: nur das Sammelkonto Debitoren ist bebuchbar
    expect((await buchen("1100", "3200")).buchung.status).toBe("gebucht");
    expect(await fehlerCode(buchen("6500", "2000"))).toBe("nebenbuch_nicht_aktiv");
    await als((trx, k) => unternehmenAendern(trx, k, u1, { kreditorenAktiv: true }));
    expect(await als((trx, k) => partnerLesen(trx, k, u1, vorher.id))).toMatchObject({ sammelkontoKunde: "1100", sammelkontoLieferant: "2000" });
    // deaktivieren lässt hinterlegte Sammelkonten stehen
    await als((trx, k) => unternehmenAendern(trx, k, u1, { kreditorenAktiv: false }));
    expect((await als((trx, k) => partnerLesen(trx, k, u1, vorher.id))).sammelkontoLieferant).toBe("2000");
    await als((trx, k) => unternehmenAendern(trx, k, u1, { kreditorenAktiv: true }));
  });

  it("AK11: ohne Angabe gilt der Standard der Art; nur für die Rollen, die der Partner hat", async () => {
    const k = await partner({ name: "Kunde Muster AG", kunde: true });
    kunde = k.id;
    expect(k).toMatchObject({ sammelkontoKunde: "1100", sammelkontoLieferant: null });
    expect(await partner({ name: "Lieferant Muster AG", lieferant: true })).toMatchObject({ sammelkontoKunde: null, sammelkontoLieferant: "2000" });
    expect(await partner({ name: "Beides AG", kunde: true, lieferant: true, sammelkontoKunde: "1101", sammelkontoLieferant: "2001" })).toMatchObject({ sammelkontoKunde: "1101", sammelkontoLieferant: "2001" });
    // wer Lieferant wird, erhält den Standard Kreditoren; wer es nicht mehr ist, verliert das Sammelkonto
    expect(await als((trx, kx) => partnerAendern(trx, kx, u1, kunde, { lieferant: true }))).toMatchObject({ sammelkontoKunde: "1100", sammelkontoLieferant: "2000" });
    expect(await als((trx, kx) => partnerAendern(trx, kx, u1, kunde, { lieferant: false }))).toMatchObject({ sammelkontoLieferant: null });
  });

  it("AK11: falsche Art, kein Sammelkonto, unbekanntes oder gesperrtes Konto werden abgelehnt", async () => {
    expect(await fehlerCode(partner({ name: "X", kunde: true, sammelkontoKunde: "2000" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(partner({ name: "X", kunde: true, sammelkontoKunde: "1020" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(partner({ name: "X", kunde: true, sammelkontoKunde: "9999" }))).toBe("ungueltige_eingabe");
    await neu("1104", DEB);
    await aendern("1104", { gesperrt: true });
    expect(await fehlerCode(partner({ name: "X", kunde: true, sammelkontoKunde: "1104" }))).toBe("konto_gesperrt");
    // direkt in der Datenbank: Konto eines fremden Unternehmens
    const fremdesKonto = (await liste(u2, fremd))["1100"]!.id;
    expect(await fehlerCode(als((trx) => sql`update rebell.geschaeftspartner_rolle set sammelkonto_kunde_id = ${fremdesKonto} where partner_id = ${kunde}`.execute(trx)))).not.toBe("kein Fehler");
    // der Buchhalter darf Partner pflegen, auch das Sammelkonto
    expect(await als((trx, kx) => partnerAendern(trx, kx, u1, kunde, { sammelkontoKunde: "1101" }), buchhalter)).toMatchObject({ sammelkontoKunde: "1101" });
    // null stellt zurück auf den Standard
    expect(await als((trx, kx) => partnerAendern(trx, kx, u1, kunde, { sammelkontoKunde: null }))).toMatchObject({ sammelkontoKunde: "1100" });
  });

  it("AK10: sperren nur ohne aktive Kunden oder Lieferanten; löschen und zurücksetzen nur ohne Verweis", async () => {
    await neu("1105", DEB);
    const p = await partner({ name: "Ausland GmbH", kunde: true, sammelkontoKunde: "1105" });
    expect(await fehlerCode(aendern("1105", { gesperrt: true }))).toBe("sammelkonto_verwendet");
    const l = await liste();
    expect(await fehlerCode(als((trx) => sql`update rebell.konto set gesperrt = true where id = ${l["1105"]!.id}`.execute(trx)))).toBe("sammelkonto_verwendet");
    expect(await fehlerCode(als((trx, k) => kontoLoeschen(trx, k, u1, "1105")))).toBe("sammelkonto_verwendet");
    expect(await fehlerCode(aendern("1105", { sammelkonto: null }))).toBe("sammelkonto_verwendet");
    // Kunde inaktiv: sperren geht, löschen und zurücksetzen weiterhin nicht
    await als((trx, k) => partnerAendern(trx, k, u1, p.id, { aktiv: false }));
    expect((await aendern("1105", { gesperrt: true })).gesperrt).toBe(true);
    // wieder aktivieren, solange das Sammelkonto gesperrt ist, wird abgelehnt
    expect(await fehlerCode(als((trx, k) => partnerAendern(trx, k, u1, p.id, { aktiv: true })))).toBe("konto_gesperrt");
    await aendern("1105", { gesperrt: false });
    expect(await fehlerCode(als((trx, k) => kontoLoeschen(trx, k, u1, "1105")))).toBe("sammelkonto_verwendet");
    // anderes Sammelkonto hinterlegen: jetzt lässt es sich löschen
    await als((trx, k) => partnerAendern(trx, k, u1, p.id, { aktiv: true, sammelkontoKunde: "1100" }));
    await als((trx, k) => kontoLoeschen(trx, k, u1, "1105"));
    expect((await als((trx, k) => partnerLesen(trx, k, u1, p.id))).sammelkontoKunde).toBe("1100");
  });

  it("legt ein Unternehmen sein erstes Sammelkonto erst nach den Partnern an, erhalten sie es nachträglich", async () => {
    const id = await rebell.als(fremd, "api", async (trx, k) => {
      await kontoAendern(trx, k, u2, "2000", { sammelkonto: null });
      const p = await partnerAnlegen(trx, k, u2, { name: "Lieferant ohne Sammelkonto", lieferant: true });
      expect(p.sammelkontoLieferant).toBeNull();
      return p.id;
    });
    // ohne Sammelkonto der Art lässt sich das Nebenbuch nicht aktivieren
    expect(await fehlerCode(rebell.als(fremd, "api", (trx, k) => unternehmenAendern(trx, k, u2, { kreditorenAktiv: true })))).toBe("sammelkonto_fehlt");
    expect((await rebell.als(fremd, "api", (trx, k) => unternehmenAendern(trx, k, u2, { debitorenAktiv: true }))).debitoren_aktiv).toBe(true);
    await rebell.als(fremd, "api", async (trx, k) => {
      await kontoAendern(trx, k, u2, "2000", { sammelkonto: "kreditoren" });
      await unternehmenAendern(trx, k, u2, { kreditorenAktiv: true });
    });
    expect((await rebell.als(fremd, "api", (trx, k) => partnerLesen(trx, k, u2, id))).sammelkontoLieferant).toBe("2000");
    // solange das Nebenbuch aktiv ist, gibt das letzte Sammelkonto der Art sein Kennzeichen nicht ab
    await rebell.als(fremd, "api", (trx, k) => partnerAendern(trx, k, u2, id, { lieferant: false, kunde: true }));
    expect(await fehlerCode(rebell.als(fremd, "api", (trx, k) => kontoAendern(trx, k, u2, "2000", { sammelkonto: null })))).toBe("sammelkonto_fehlt");
    await rebell.als(fremd, "api", (trx, k) => unternehmenAendern(trx, k, u2, { kreditorenAktiv: false }));
    expect((await rebell.als(fremd, "api", (trx, k) => kontoAendern(trx, k, u2, "2000", { sammelkonto: null }))).sammelkonto).toBeNull();
  });
});

describe("AK4/AK5/AK6: Sammelaktion", () => {
  it("der Kontobereich vergleicht Ziffernfolgen von links, beide Grenzen gehören dazu", () => {
    expect(["1000", "1020", "1199", "10001", "11990"].every((n) => imKontobereich(n, "1000", "1199"))).toBe(true);
    expect(["0999", "1200", "999", "2000"].some((n) => imKontobereich(n, "1000", "1199"))).toBe(false);
    expect(imKontobereich("6500", "6", "6")).toBe(true);
  });

  it("AK4: sperren und aktivieren einer gemischten Auswahl: Erlaubtes wird ausgeführt, der Rest mit Grund gemeldet", async () => {
    for (const n of ["6701", "6702", "6703"]) await neu(n);
    const r = await aktion({ aktion: "sperren", nummern: ["6701", "6702", "1100", "9998", "6701"] });
    expect(r.erledigt.map((x) => x.nummer)).toEqual(["6701", "6702"]);
    expect(r.erledigt[0]!.bezeichnung).toBe("Test 6701");
    expect(r.uebersprungen.map((x) => [x.nummer, x.code])).toEqual([["1100", "sammelkonto_standard"], ["9998", "nicht_gefunden"]]);
    expect(r.uebersprungen[0]!.meldung).toContain("Standard-Sammelkonto");
    const l = await liste();
    expect([l["6701"]!.gesperrt, l["6702"]!.gesperrt, l["1100"]!.gesperrt, l["6703"]!.gesperrt]).toEqual([true, true, false, false]);
    // nochmals sperren: bereits gesperrt gilt als unverändert
    expect((await aktion({ aktion: "sperren", nummern: ["6701", "6703"] })).uebersprungen.map((x) => [x.nummer, x.code])).toEqual([["6701", "unveraendert"]]);
    const a = await aktion({ aktion: "aktivieren", nummern: ["6701", "6702", "6703", "1020"] });
    expect(a.erledigt.map((x) => x.nummer)).toEqual(["6701", "6702", "6703"]);
    expect(a.uebersprungen.map((x) => [x.nummer, x.code])).toEqual([["1020", "unveraendert"]]);
  });

  it("AK5: löschen: nur prüfen ändert nichts und zeigt, was geschehen würde; danach wird gelöscht, was erlaubt ist", async () => {
    await aktion({ aktion: "sperren", nummern: ["6703"] });
    const auswahl = ["6701", "6702", "6703", "1020", "1100", "1103"];
    const vorschau = await aktion({ aktion: "loeschen", nummern: auswahl, nurPruefen: true });
    expect(vorschau.nurPruefen).toBe(true);
    expect(vorschau.erledigt.map((x) => x.nummer)).toEqual(["6701", "6702"]);
    expect(Object.fromEntries(vorschau.uebersprungen.map((x) => [x.nummer, x.code]))).toEqual({ "6703": "konto_gesperrt", "1020": "konto_bebucht", "1100": "sammelkonto_standard", "1103": "konto_bebucht" });
    expect(Object.keys(await liste())).toEqual(expect.arrayContaining(["6701", "6702"]));
    const r = await aktion({ aktion: "loeschen", nummern: auswahl });
    expect(r.erledigt).toEqual(vorschau.erledigt);
    expect(r.uebersprungen).toEqual(vorschau.uebersprungen);
    const l = await liste();
    expect(l["6701"]).toBeUndefined();
    expect(l["6702"]).toBeUndefined();
    expect(l["6703"]).toBeDefined();
  });

  it("AK6b: ändern setzt MWST und Kostenstelle; «nicht angegeben» bleibt je Konto; gesperrte werden übersprungen", async () => {
    for (const n of ["6711", "6712", "6713"]) await neu(n);
    // neue Aufwandkonten stehen auf «pflicht» (Vorgabe nach der Art)
    await aendern("6712", { kostenstelle: "optional" });
    await buchen("6711", "1020");
    const r = await aktion({ aktion: "aendern", nummern: ["6711", "6712", "6713", "6703"], mwst: "nein" });
    expect(r.erledigt.map((x) => x.nummer)).toEqual(["6711", "6712", "6713"]);
    expect(r.uebersprungen.map((x) => [x.nummer, x.code])).toEqual([["6703", "konto_gesperrt"]]);
    let l = await liste();
    expect([l["6711"]!.mwst, l["6712"]!.mwst, l["6713"]!.mwst, l["6703"]!.mwst]).toEqual(["nein", "nein", "nein", "optional"]);
    expect([l["6711"]!.kostenstelle, l["6712"]!.kostenstelle]).toEqual(["pflicht", "optional"]);
    // Bereich über von und bis, beide Felder
    const b = await aktion({ aktion: "aendern", von: "6711", bis: "6713", mwst: "nein", kostenstelle: "optional" });
    expect(b.erledigt.map((x) => x.nummer)).toEqual(["6711", "6713"]);
    expect(b.uebersprungen.map((x) => [x.nummer, x.code])).toEqual([["6712", "unveraendert"]]);
    l = await liste();
    expect([l["6711"]!.kostenstelle, l["6712"]!.kostenstelle, l["6713"]!.kostenstelle]).toEqual(["optional", "optional", "optional"]);
  });

  it("Bereich für sperren; ungültige Aufrufe werden abgelehnt", async () => {
    const r = await aktion({ aktion: "sperren", von: "671", bis: "671" });
    expect(r.erledigt.map((x) => x.nummer)).toEqual(["6711", "6712", "6713"]);
    await aktion({ aktion: "aktivieren", von: "6711", bis: "6713" });
    expect(await fehlerCode(aktion({ aktion: "sperren" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(aktion({ aktion: "sperren", nummern: [] }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(aktion({ aktion: "sperren", nummern: ["6711"], von: "1", bis: "2" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(aktion({ aktion: "sperren", von: "6711" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(aktion({ aktion: "aendern", nummern: ["6711"] }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(aktion({ aktion: "sperren", nummern: ["6711"], mwst: "ja" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(aktion({ aktion: "sperren", nummern: Array.from({ length: 501 }, (_, i) => String(100000 + i)) }))).toBe("ungueltige_eingabe");
  });

  it("jede Änderung der Sammelaktion steht im Änderungsprotokoll", async () => {
    await neu("6721");
    const vorher = (await t.admin.query("select count(*)::int as n from rebell.aenderung where tabelle = 'konto'")).rows[0].n;
    await aktion({ aktion: "loeschen", nummern: ["6721", "1020"], nurPruefen: true });
    expect((await t.admin.query("select count(*)::int as n from rebell.aenderung where tabelle = 'konto'")).rows[0].n).toBe(vorher);
    await aktion({ aktion: "loeschen", nummern: ["6721", "1020"] });
    expect((await t.admin.query("select count(*)::int as n from rebell.aenderung where tabelle = 'konto'")).rows[0].n).toBe(vorher + 1);
  });
});

describe("AK13: Rechte und Mandantentrennung", () => {
  it("nur der Inhaber: der Buchhalter darf weder Sammelaktion noch Sammelkonto setzen", async () => {
    expect(await fehlerCode(aktion({ aktion: "sperren", nummern: ["6711"] }, buchhalter))).toBe("keine_berechtigung");
    expect(await fehlerCode(als((trx, k) => kontoAendern(trx, k, u1, "1101", { sammelkontoStandard: true }), buchhalter))).toBe("keine_berechtigung");
  });

  it("ein fremder Mandant erreicht mit der Sammelaktion nichts", async () => {
    expect(await fehlerCode(aktion({ aktion: "sperren", nummern: ["6711"] }, fremd))).toBe("keine_berechtigung");
    // eigene Kontonummern des fremden Mandanten treffen nie ein Konto von A
    const r = await aktion({ aktion: "sperren", nummern: ["6711"] }, fremd, u2);
    expect(r.erledigt).toEqual([]);
    expect(r.uebersprungen.map((x) => x.code)).toEqual(["nicht_gefunden"]);
    expect((await liste())["6711"]!.gesperrt).toBe(false);
  });
});
