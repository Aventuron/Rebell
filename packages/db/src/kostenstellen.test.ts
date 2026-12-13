/**
 * Prüffälle Sprint 12 «Kostenstellenstammdaten» gegen PostgreSQL: Regeln und Rechte erzwingt die Datenbank.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "kysely";
import { testDatenbank, type TestDb } from "./test/setup.js";
import {
  Rebell,
  buchungErfassen,
  buchungStornieren,
  geschaeftsjahrEroeffnen,
  kontenListe,
  kontenplanEinrichten,
  kostenstelleAendern,
  kostenstelleAnlegen,
  kostenstelleLoeschen,
  kostenstellenListe,
  kostenstellenSammelaktion,
  unternehmenAendern,
  type Absender,
  type KostenstellenSammelaktionEingabe,
} from "./index.js";

let t: TestDb;
let rebell: Rebell;
let inhaber: Absender;
let buchhalter: Absender;
let fremd: Absender;
let u1: string;
let u2: string;
let konto: Record<string, string>;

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

const liste = async () => Object.fromEntries((await als((trx, k) => kostenstellenListe(trx, k, u1))).map((x) => [x.nummer, x]));
const neu = (nummer: string, mehr: object = {}, wer: Absender = inhaber) => als((trx, k) => kostenstelleAnlegen(trx, k, u1, { nummer, bezeichnung: `Stelle ${nummer}`, ...mehr }), wer);
const aendern = (nummer: string, e: object, wer: Absender = inhaber) => als((trx, k) => kostenstelleAendern(trx, k, u1, nummer, e), wer);
const loeschen = (nummer: string, wer: Absender = inhaber) => als((trx, k) => kostenstelleLoeschen(trx, k, u1, nummer), wer);
const sammel = (e: KostenstellenSammelaktionEingabe, wer: Absender = inhaber) => als((trx, k) => kostenstellenSammelaktion(trx, k, u1, e), wer);
/** Aufwand 6500 an Bank 1020 mit Kostenstelle auf der Aufwandzeile */
const buchen = (ksId: string, datum = "2026-03-01", buchen = true) =>
  als((trx, k) =>
    buchungErfassen(trx, k, {
      unternehmenId: u1, datum, buchen,
      zeilen: [
        { kontoId: konto["6500"]!, seite: "S", betrag: "100.00", kostenstelleId: ksId },
        { kontoId: konto["1020"]!, seite: "H", betrag: "100.00" },
      ],
    }),
  );

beforeAll(async () => {
  t = await testDatenbank();
  rebell = new Rebell(t.api);
  const a = (await t.admin.query("select * from rebell.mandant_eroeffnen('A', 'A GmbH', 'gmbh', 'Inhaber', 'i@a12.test')")).rows[0];
  const b = (await t.admin.query("select * from rebell.mandant_eroeffnen('B', 'B GmbH', 'gmbh', 'Inhaber', 'i@b12.test')")).rows[0];
  inhaber = { typ: "benutzer", benutzerId: a.benutzer_id };
  fremd = { typ: "benutzer", benutzerId: b.benutzer_id };
  u1 = a.unternehmen_id;
  u2 = b.unternehmen_id;
  const bh = await rebell.als(inhaber, "api", async (trx, k) => {
    await kontenplanEinrichten(trx, k, u1, "gmbh", "schlank", "keine");
    await geschaeftsjahrEroeffnen(trx, k, u1, "2026-01-01");
    await unternehmenAendern(trx, k, u1, { kostenstellenAktiv: true });
    const id = (await trx.insertInto("rebell.benutzer").values({ mandant_id: k.mandantId, name: "Buchhalter", email: "bh@a12.test" }).returning("id").executeTakeFirstOrThrow()).id;
    await trx.insertInto("rebell.berechtigung").values({ mandant_id: k.mandantId, benutzer_id: id, unternehmen_id: u1, rolle: "buchhalter" }).execute();
    return id;
  });
  buchhalter = { typ: "benutzer", benutzerId: bh };
  await rebell.als(fremd, "api", async (trx, k) => {
    await kontenplanEinrichten(trx, k, u2, "gmbh", "schlank", "keine");
    await geschaeftsjahrEroeffnen(trx, k, u2, "2026-01-01");
  });
  konto = Object.fromEntries((await als((trx, k) => kontenListe(trx, k, u1))).map((x) => [x.nummer, x.id]));
}, 60_000);

afterAll(async () => {
  await t?.ende();
});

describe("AK2: anlegen, ändern, sperren, aktivieren, löschen", () => {
  it("eine neue Kostenstelle steht in der Liste, mit Gültigkeit", async () => {
    const ks = await neu("100", { bezeichnung: "  Verwaltung  " });
    expect(ks).toMatchObject({ nummer: "100", bezeichnung: "Verwaltung", aktiv: true, gueltigVon: null, gueltigBis: null, bebucht: false });
    const p = await neu("900", { bezeichnung: "Projekt Umbau", gueltigVon: "2026-03-01", gueltigBis: "2026-12-31" });
    expect(p).toMatchObject({ gueltigVon: "2026-03-01", gueltigBis: "2026-12-31" });
    expect(Object.keys(await liste())).toEqual(["100", "900"]);
  });

  it("doppelte Nummer, falsche Nummer, leere Bezeichnung und verdrehte Gültigkeit werden abgelehnt", async () => {
    expect(await fehlerCode(neu("100"))).toBe("doppelt");
    expect(await fehlerCode(neu("A B"))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu("x".repeat(21)))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu("101", { bezeichnung: "  " }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu("101", { gueltigVon: "2026-12-31", gueltigBis: "2026-01-01" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu("101", { gueltigVon: "31.12.2026" }))).toBe("ungueltige_eingabe");
    // auch die Datenbank selbst
    expect(await fehlerCode(als((trx) => sql`update rebell.kostenstelle set gueltig_von = '2027-01-01', gueltig_bis = '2026-01-01' where unternehmen_id = ${u1} and nummer = '100'`.execute(trx)))).not.toBe("kein Fehler");
  });

  it("unbebucht lässt sich alles ändern, auch die Nummer; über Nummer oder id", async () => {
    await neu("110");
    const ks = await aendern("110", { nummer: "A-110", bezeichnung: "Geschäftsleitung", gueltigVon: "2026-01-01", gueltigBis: "2026-06-30" });
    expect(ks).toMatchObject({ nummer: "A-110", bezeichnung: "Geschäftsleitung", gueltigVon: "2026-01-01", gueltigBis: "2026-06-30" });
    expect(await aendern(ks.id, { gueltigBis: null })).toMatchObject({ nummer: "A-110", gueltigVon: "2026-01-01", gueltigBis: null });
    expect(await fehlerCode(aendern("A-110", { nummer: "100" }))).toBe("doppelt");
    expect(await fehlerCode(aendern("A-110", {}))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(aendern("777", { bezeichnung: "x" }))).toBe("nicht_gefunden");
  });

  it("gesperrt: nur aktivieren ist erlaubt, löschen nicht", async () => {
    expect(await aendern("A-110", { aktiv: false })).toMatchObject({ aktiv: false });
    expect(await fehlerCode(aendern("A-110", { bezeichnung: "anders" }))).toBe("kostenstelle_gesperrt");
    expect(await fehlerCode(aendern("A-110", { gueltigBis: "2026-12-31" }))).toBe("kostenstelle_gesperrt");
    expect(await fehlerCode(loeschen("A-110"))).toBe("kostenstelle_gesperrt");
    expect(await aendern("A-110", { aktiv: true })).toMatchObject({ aktiv: true, bezeichnung: "Geschäftsleitung" });
  });

  it("unbebucht und aktiv lässt sich löschen", async () => {
    await loeschen("A-110");
    expect((await liste())["A-110"]).toBeUndefined();
    expect(await fehlerCode(loeschen("A-110"))).toBe("nicht_gefunden");
  });
});

describe("AK3: bebuchte Kostenstelle", () => {
  for (const [fall, gebucht] of [["im Entwurf", false], ["gebucht", true]] as const) {
    it(`${fall}: Nummer fest, nicht löschbar; Bezeichnung, Gültigkeit und Status änderbar`, async () => {
      const nr = gebucht ? "210" : "200";
      const ks = await neu(nr);
      await buchen(ks.id, "2026-03-01", gebucht);
      expect((await liste())[nr]!.bebucht).toBe(true);
      expect(await fehlerCode(aendern(nr, { nummer: `${nr}X` }))).toBe("kostenstelle_bebucht");
      expect(await fehlerCode(loeschen(nr))).toBe("kostenstelle_bebucht");
      expect(await aendern(nr, { bezeichnung: "Neu benannt", gueltigVon: "2026-01-01" })).toMatchObject({ bezeichnung: "Neu benannt", gueltigVon: "2026-01-01" });
      expect(await aendern(nr, { aktiv: false })).toMatchObject({ aktiv: false });
      expect(await aendern(nr, { aktiv: true })).toMatchObject({ aktiv: true });
    });
  }

  it("auch storniert zählt als bebucht", async () => {
    const ks = await neu("220");
    const b = await buchen(ks.id);
    await als((trx, k) => buchungStornieren(trx, k, b.buchung.id, {}));
    expect(await fehlerCode(loeschen("220"))).toBe("kostenstelle_bebucht");
  });
});

describe("AK6: Buchen mit gesperrter oder nicht gültiger Kostenstelle", () => {
  it("ausserhalb «Gültig von/bis» wird abgelehnt, innerhalb und an den Grenzen gebucht", async () => {
    const p = (await liste())["900"]!; // 01.03.2026 bis 31.12.2026
    expect(await fehlerCode(buchen(p.id, "2026-02-28"))).toBe("kostenstelle_nicht_gueltig");
    expect((await buchen(p.id, "2026-03-01")).buchung.status).toBe("gebucht");
    expect((await buchen(p.id, "2026-12-31")).buchung.status).toBe("gebucht");
    const nurVon = await neu("910", { gueltigVon: "2026-06-01" });
    expect(await fehlerCode(buchen(nurVon.id, "2026-05-31"))).toBe("kostenstelle_nicht_gueltig");
    expect((await buchen(nurVon.id, "2026-06-01")).buchung.status).toBe("gebucht");
    const nurBis = await neu("920", { gueltigBis: "2026-06-30" });
    expect(await fehlerCode(buchen(nurBis.id, "2026-07-01"))).toBe("kostenstelle_nicht_gueltig");
    expect((await buchen(nurBis.id, "2026-06-30")).buchung.status).toBe("gebucht");
  });

  it("ein Entwurf ist erlaubt; gesperrt wird beim Buchen abgelehnt", async () => {
    const p = (await liste())["900"]!;
    expect((await buchen(p.id, "2026-01-15", false)).buchung.status).toBe("entwurf");
    const ks = await neu("930");
    await aendern("930", { aktiv: false });
    expect(await fehlerCode(buchen(ks.id))).toBe("kostenstelle_inaktiv");
  });

  it("ein Storno geht auch, wenn die Kostenstelle inzwischen gesperrt oder abgelaufen ist", async () => {
    const ks = await neu("940");
    const b = await buchen(ks.id, "2026-04-01");
    await aendern("940", { gueltigBis: "2026-03-31" });
    await aendern("940", { aktiv: false });
    const s = await als((trx, k) => buchungStornieren(trx, k, b.buchung.id, {}));
    expect(s.status).toBe("gebucht");
    expect(s.id).not.toBe(b.buchung.id);
  });
});

describe("AK4/AK5: Sammelaktion", () => {
  beforeAll(async () => {
    for (const n of ["300", "310", "320", "90", "P-1"]) await neu(n);
    await buchen((await liste())["310"]!.id);
  });

  it("Bereich mit reinen Zahlen vergleicht als Zahl; «aendern» setzt und leert die Gültigkeit", async () => {
    const r = await sammel({ aktion: "aendern", von: "300", bis: "320", gueltigVon: "2027-01-01" });
    expect(r.erledigt.map((x) => x.nummer)).toEqual(["300", "310", "320"]);
    expect(r.uebersprungen).toEqual([]);
    expect((await liste())["310"]).toMatchObject({ gueltigVon: "2027-01-01", gueltigBis: null });
    // 90 liegt vor 100 und damit im Bereich 1 bis 99, nicht im Bereich 100 bis 999
    expect((await sammel({ aktion: "aendern", von: "1", bis: "99", gueltigBis: "2026-12-31", nurPruefen: true })).erledigt.map((x) => x.nummer)).toEqual(["90"]);
    expect((await liste())["90"]!.gueltigBis).toBeNull();
    const zurueck = await sammel({ aktion: "aendern", nummern: ["300", "310", "320", "300"], gueltigVon: null });
    expect(zurueck.erledigt).toHaveLength(3);
    expect((await sammel({ aktion: "aendern", nummern: ["300"], gueltigVon: null })).uebersprungen).toMatchObject([{ nummer: "300", code: "unveraendert" }]);
  });

  it("Bereich mit Buchstaben vergleicht alphabetisch", async () => {
    const r = await sammel({ aktion: "sperren", von: "P-0", bis: "P-9", nurPruefen: true });
    expect(r.erledigt.map((x) => x.nummer)).toEqual(["P-1"]);
  });

  it("sperren und aktivieren: Mögliches wird ausgeführt, der Rest mit Grund gemeldet", async () => {
    await aendern("320", { aktiv: false });
    const r = await sammel({ aktion: "sperren", nummern: ["300", "310", "320", "999"] });
    expect(r.erledigt.map((x) => x.nummer)).toEqual(["300", "310"]);
    expect(r.uebersprungen.map((x) => [x.nummer, x.code])).toEqual([["320", "unveraendert"], ["999", "nicht_gefunden"]]);
    // gesperrte werden von «aendern» übersprungen
    const a = await sammel({ aktion: "aendern", nummern: ["300", "90"], gueltigBis: "2026-12-31" });
    expect(a.erledigt.map((x) => x.nummer)).toEqual(["90"]);
    expect(a.uebersprungen).toMatchObject([{ nummer: "300", code: "kostenstelle_gesperrt" }]);
    const akt = await sammel({ aktion: "aktivieren", von: "300", bis: "320" });
    expect(akt.erledigt).toHaveLength(3);
  });

  it("löschen: «nurPruefen» speichert nichts; bebuchte werden übersprungen", async () => {
    const vor = await sammel({ aktion: "loeschen", nummern: ["300", "310", "320"], nurPruefen: true });
    expect(vor.erledigt.map((x) => x.nummer)).toEqual(["300", "320"]);
    expect(vor.uebersprungen).toMatchObject([{ nummer: "310", code: "kostenstelle_bebucht" }]);
    expect((await liste())["300"]).toBeDefined();
    const r = await sammel({ aktion: "loeschen", nummern: ["300", "310", "320"] });
    expect(r.erledigt.map((x) => x.nummer)).toEqual(["300", "320"]);
    expect(Object.keys(await liste())).not.toContain("300");
    expect((await liste())["310"]).toBeDefined();
  });

  it("falsche Eingaben werden abgelehnt", async () => {
    expect(await fehlerCode(sammel({ aktion: "sperren" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(sammel({ aktion: "sperren", nummern: ["90"], von: "1", bis: "9" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(sammel({ aktion: "sperren", nummern: [] }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(sammel({ aktion: "aendern", nummern: ["90"] }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(sammel({ aktion: "sperren", nummern: ["90"], gueltigVon: "2026-01-01" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(sammel({ aktion: "aendern", von: "1", gueltigVon: "2026-01-01" }))).toBe("ungueltige_eingabe");
  });
});

describe("AK10/AK11: Rechte und Mandantentrennung", () => {
  it("ein Buchhalter listet auf, ändert aber nichts", async () => {
    expect((await als((trx, k) => kostenstellenListe(trx, k, u1), buchhalter)).length).toBeGreaterThan(0);
    expect(await fehlerCode(neu("500", {}, buchhalter))).toBe("keine_berechtigung");
    expect(await fehlerCode(aendern("100", { bezeichnung: "x" }, buchhalter))).toBe("keine_berechtigung");
    expect(await fehlerCode(loeschen("100", buchhalter))).toBe("keine_berechtigung");
    expect(await fehlerCode(sammel({ aktion: "sperren", nummern: ["100"] }, buchhalter))).toBe("keine_berechtigung");
  });

  it("ein fremder Mandant sieht und ändert nichts", async () => {
    expect(await fehlerCode(als((trx, k) => kostenstellenListe(trx, k, u1), fremd))).toBe("keine_berechtigung");
    expect(await fehlerCode(neu("600", {}, fremd))).toBe("keine_berechtigung");
    expect(await fehlerCode(aendern("100", { bezeichnung: "x" }, fremd))).toBe("keine_berechtigung");
    expect(await fehlerCode(loeschen("100", fremd))).toBe("keine_berechtigung");
    // auch an der Datenbank vorbei an den Funktionen: Zeilen des anderen Mandanten sind unsichtbar
    const gesehen = await als((trx) => trx.selectFrom("rebell.kostenstelle").select("id").where("unternehmen_id", "=", u1).execute(), fremd);
    expect(gesehen).toEqual([]);
    const geloescht = await als((trx) => trx.deleteFrom("rebell.kostenstelle").where("unternehmen_id", "=", u1).executeTakeFirst(), fremd);
    expect(geloescht.numDeletedRows).toBe(0n);
    expect((await liste())["100"]).toBeDefined();
  });
});
