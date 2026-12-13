/**
 * Prüffälle Sprint 11 «Mehrwertsteuer» gegen PostgreSQL: MWST-Codes pflegen (Stammdaten › Mehrwertsteuer),
 * Steuer beim Buchen aus dem Code, Überführung der bisherigen Codes. Regeln und Rechte erzwingt die Datenbank.
 */
import { cp, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "kysely";
import { ADMIN_URL, testDatenbank, type TestDb } from "./test/setup.js";
import {
  MIGRATIONEN,
  MWST_CODES_EFFEKTIV,
  MWST_CODES_SALDO,
  Rebell,
  buchungBuchen,
  buchungErfassen,
  buchungLesen,
  buchungStornieren,
  entwurfAendern,
  geschaeftsjahrEroeffnen,
  kontenListe,
  kontenplanEinrichten,
  kontoAendern,
  kontoLoeschen,
  migrieren,
  mwstCodeAendern,
  mwstCodeAnlegen,
  mwstCodeLoeschen,
  mwstCodesErgaenzen,
  mwstCodesListe,
  mwstCodesSammelaktion,
  unternehmenAendern,
  unternehmenAnlegen,
  type Absender,
  type BuchungAusgabe,
} from "./index.js";

let t: TestDb;
let rebell: Rebell;
let inhaber: Absender;
let buchhalter: Absender;
let fremd: Absender;
let u1: string;
let u2: string;
let konto: Record<string, string>;
let code: Record<string, string>;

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

const codes = async (u = u1, wer = inhaber) => Object.fromEntries((await als((trx, k) => mwstCodesListe(trx, k, u), wer)).map((c) => [c.code, c]));
const neu = (c: string, mehr: object = {}) =>
  als((trx, k) => mwstCodeAnlegen(trx, k, u1, { code: c, bezeichnung: `Test ${c}`, satz: "8.1", typ: "vorsteuer", betragsart: "inklusive", vorsteuerKonto: "1170", ziffer1: "400", ...mehr }));
const kurz = (b: BuchungAusgabe) => b.zeilen.map((z) => `${z.seite} ${z.kontoNummer} ${z.betrag}`);
type Z = { konto: string; seite: "S" | "H"; betrag: string; code?: string; mwstBetrag?: string };
const zeilen = (zs: Z[]) => zs.map((z) => ({ kontoId: konto[z.konto]!, seite: z.seite, betrag: z.betrag, ...(z.code ? { mwstCodeId: code[z.code]! } : {}), ...(z.mwstBetrag ? { mwstBetrag: z.mwstBetrag } : {}) }));
const buchen = async (zs: Z[], mehr: { datum?: string; buchen?: boolean; steuerdatum?: string } = {}) =>
  (await als((trx, k) => buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-05-04", buchen: true, ...mehr, zeilen: zeilen(zs) }))).buchung;

beforeAll(async () => {
  t = await testDatenbank();
  rebell = new Rebell(t.api);
  const a = (await t.admin.query("select * from rebell.mandant_eroeffnen('A', 'A GmbH', 'gmbh', 'Inhaber', 'i@a11.test')")).rows[0];
  const b = (await t.admin.query("select * from rebell.mandant_eroeffnen('B', 'B GmbH', 'gmbh', 'Inhaber', 'i@b11.test')")).rows[0];
  inhaber = { typ: "benutzer", benutzerId: a.benutzer_id };
  fremd = { typ: "benutzer", benutzerId: b.benutzer_id };
  u1 = a.unternehmen_id;
  u2 = b.unternehmen_id;
  const bh = await rebell.als(inhaber, "api", async (trx, k) => {
    await trx.updateTable("rebell.unternehmen").set({ mwst_methode: "effektiv" }).where("id", "=", u1).execute();
    await kontenplanEinrichten(trx, k, u1, "gmbh", "schlank", "effektiv");
    await geschaeftsjahrEroeffnen(trx, k, u1, "2026-01-01");
    await unternehmenAendern(trx, k, u1, { debitorenAktiv: true, kreditorenAktiv: true });
    const bh = (await trx.insertInto("rebell.benutzer").values({ mandant_id: k.mandantId, name: "Buchhalter", email: "bh@a11.test" }).returning("id").executeTakeFirstOrThrow()).id;
    await trx.insertInto("rebell.berechtigung").values({ mandant_id: k.mandantId, benutzer_id: bh, unternehmen_id: u1, rolle: "buchhalter" }).execute();
    return bh;
  });
  buchhalter = { typ: "benutzer", benutzerId: bh };
  await rebell.als(fremd, "api", async (trx, k) => {
    await trx.updateTable("rebell.unternehmen").set({ mwst_methode: "saldo" }).where("id", "=", u2).execute();
    await kontenplanEinrichten(trx, k, u2, "gmbh", "schlank", "saldo");
    await geschaeftsjahrEroeffnen(trx, k, u2, "2026-01-01");
  });
  konto = Object.fromEntries((await als((trx, k) => kontenListe(trx, k, u1))).map((x) => [x.nummer, x.id]));
  code = Object.fromEntries(Object.values(await codes()).map((c) => [c.code, c.id]));
}, 60_000);

afterAll(async () => {
  await t?.ende();
});

describe("AK8: Vorgabe je MWST-Methode", () => {
  it("effektive Methode: Retos 25 Codes mit Satz, Typ, Betragsart, Konten, Ziffern und Gültig von", async () => {
    const c = await codes();
    expect(Object.keys(c)).toHaveLength(25);
    expect(Object.keys(c).sort()).toEqual(MWST_CODES_EFFEKTIV.map((x) => x.kuerzel).sort());
    expect(c["V81"]).toMatchObject({ bezeichnung: "Verkauf und Dienstleistungen 8.1%", satz: "8.10", typ: "umsatzsteuer", betragsart: "inklusive", umsatzsteuerKonto: "2200", vorsteuerKonto: null, ziffer1: "200", ziffer2: "303", gueltigVon: "2024-01-01", gueltigBis: null, gesperrt: false, verwendet: false });
    expect(c["VS26"]).toMatchObject({ satz: "2.60", ziffer1: "235", ziffer2: "313" });
    expect(c["MD81"]).toMatchObject({ typ: "vorsteuer", umsatzsteuerKonto: null, vorsteuerKonto: "1170", ziffer1: "400", ziffer2: null });
    expect(c["IB38"]).toMatchObject({ satz: "3.80", vorsteuerKonto: "1171", ziffer1: "405" });
    // Bezugsteuer: beide Konten; Ziffer 1 geschuldete Steuer, Ziffer 2 Vorsteuer
    expect(c["B81"]).toMatchObject({ typ: "bezugsteuer", betragsart: "exklusive", umsatzsteuerKonto: "2200", vorsteuerKonto: "1171", ziffer1: "383", ziffer2: "405" });
    expect(c["F1050"]).toMatchObject({ satz: "100.00", typ: "andere", betragsart: "steuerbetrag", vorsteuerKonto: "1171", ziffer1: "470" });
    expect(c["Z0"]).toMatchObject({ satz: "0.00", typ: "andere", betragsart: "exklusive", ziffer1: "910" });
    expect(c["MD0"]).toMatchObject({ satz: "0.00", ziffer1: null, ziffer2: null });
  });

  it("Saldosteuersatz: S1 und S2 gesperrt bis zum Satz, dazu Bezugsteuer und 0%-Codes", async () => {
    const c = await codes(u2, fremd);
    expect(Object.keys(c).sort()).toEqual(MWST_CODES_SALDO.map((x) => x.kuerzel).sort());
    expect(c["S1"]).toMatchObject({ satz: "0.00", betragsart: "ohne", gesperrt: true, ziffer1: "200", ziffer2: "323", umsatzsteuerKonto: "2200" });
    expect(c["S2"]).toMatchObject({ gesperrt: true, ziffer2: "333" });
    expect(c["B81"]).toMatchObject({ typ: "bezugsteuer", vorsteuerKonto: null, ziffer2: null });
    // aktivieren erst mit Satz
    const aktivieren = () => rebell.als(fremd, "api", (trx, k) => mwstCodeAendern(trx, k, u2, "S1", { gesperrt: false }));
    expect(await fehlerCode(aktivieren())).toBe("ungueltige_eingabe");
    await rebell.als(fremd, "api", (trx, k) => mwstCodeAendern(trx, k, u2, "S1", { satz: "6.2" }));
    expect(await aktivieren()).toMatchObject({ satz: "6.20", gesperrt: false });
  });

  it("Wechsel der MWST-Methode ergänzt die Vorgabe; «Aus Vorgabe ergänzen» legt gelöschte Codes wieder an", async () => {
    const u = await als((trx, k) => unternehmenAnlegen(trx, k, { name: "Ohne MWST AG", rechtsform: "ag", kontenplan: "schlank", mwstMethode: "keine" }));
    expect(Object.keys(await codes(u))).toHaveLength(0);
    await als((trx, k) => unternehmenAendern(trx, k, u, { mwstMethode: "effektiv" }));
    expect(Object.keys(await codes(u))).toHaveLength(25);
    await als((trx, k) => mwstCodeLoeschen(trx, k, u, "Z0"));
    expect((await als((trx, k) => mwstCodesErgaenzen(trx, k, u))).angelegt).toEqual(["Z0"]);
    expect((await als((trx, k) => mwstCodesErgaenzen(trx, k, u))).angelegt).toEqual([]);
  });
});

describe("AK2: Codes pflegen", () => {
  it("anlegen, ändern, sperren, aktivieren, löschen", async () => {
    const c = await neu("T77", { satz: "7.7", gueltigVon: "2018-01-01", gueltigBis: "2023-12-31" });
    expect(c).toMatchObject({ code: "T77", bezeichnung: "Test T77", satz: "7.70", typ: "vorsteuer", vorsteuerKonto: "1170", gueltigVon: "2018-01-01", gueltigBis: "2023-12-31", gesperrt: false, verwendet: false });
    const g = await als((trx, k) => mwstCodeAendern(trx, k, u1, "T77", { code: "T78", bezeichnung: "Umbenannt", satz: "7.8", typ: "umsatzsteuer", umsatzsteuerKonto: "2200", vorsteuerKonto: null, ziffer1: "200", ziffer2: "302", gueltigBis: null }));
    expect(g).toMatchObject({ code: "T78", bezeichnung: "Umbenannt", satz: "7.80", typ: "umsatzsteuer", umsatzsteuerKonto: "2200", vorsteuerKonto: null, ziffer2: "302", gueltigBis: null });
    expect((await als((trx, k) => mwstCodeAendern(trx, k, u1, "T78", { gesperrt: true }))).gesperrt).toBe(true);
    expect((await als((trx, k) => mwstCodeAendern(trx, k, u1, "T78", { gesperrt: false }))).gesperrt).toBe(false);
    await als((trx, k) => mwstCodeLoeschen(trx, k, u1, "T78"));
    expect((await codes())["T78"]).toBeUndefined();
    expect(await fehlerCode(als((trx, k) => mwstCodeLoeschen(trx, k, u1, "T78")))).toBe("nicht_gefunden");
  });

  it("Eingaben werden geprüft", async () => {
    expect(await fehlerCode(neu("V81"))).toBe("mwst_code_vergeben");
    expect(await fehlerCode(neu("klein"))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu("ZUVIELEZEICHEN"))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu("T1", { satz: "100.5" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu("T1", { satz: "8.123" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu("T1", { ziffer1: "40" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu("T1", { gueltigVon: "2026-02-01", gueltigBis: "2026-01-31" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu("T1", { vorsteuerKonto: "9999" }))).toBe("nicht_gefunden");
    // Konten je Typ
    expect(await fehlerCode(neu("T1", { typ: "umsatzsteuer" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu("T1", { umsatzsteuerKonto: "2200" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu("T1", { typ: "andere", umsatzsteuerKonto: "2200" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu("T1", { typ: "bezugsteuer", umsatzsteuerKonto: "2200" }))).toBe("ungueltige_eingabe"); // Betragsart inklusive
    expect(await fehlerCode(neu("T1", { typ: "bezugsteuer", betragsart: "exklusive", vorsteuerKonto: "1170" }))).toBe("ungueltige_eingabe"); // ohne Umsatzsteuerkonto
    const b = await neu("T1", { typ: "bezugsteuer", betragsart: "exklusive", umsatzsteuerKonto: "2200", vorsteuerKonto: null, ziffer1: "383" });
    expect(b).toMatchObject({ typ: "bezugsteuer", umsatzsteuerKonto: "2200", vorsteuerKonto: null });
    await als((trx, k) => mwstCodeLoeschen(trx, k, u1, "T1"));
    // die Datenbank prüft dasselbe
    expect(await fehlerCode(als((trx) => sql`update rebell.mwst_code set satz = 101 where id = ${code["V81"]}`.execute(trx)))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(als((trx) => sql`update rebell.mwst_code set vorsteuer_konto_id = ${konto["1170"]} where id = ${code["V81"]}`.execute(trx)))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(als((trx) => sql`update rebell.mwst_code set kuerzel = 'V26' where id = ${code["V81"]}`.execute(trx)))).toBe("mwst_code_vergeben");
  });

  it("nur der Inhaber pflegt; der Buchhalter liest; ein fremder Mandant sieht und ändert nichts", async () => {
    expect(Object.keys(await codes(u1, buchhalter))).toContain("V81");
    expect(await fehlerCode(als((trx, k) => mwstCodeAnlegen(trx, k, u1, { code: "BH1", bezeichnung: "x", satz: "1", typ: "vorsteuer", betragsart: "inklusive", vorsteuerKonto: "1170" }), buchhalter))).toBe("keine_berechtigung");
    expect(await fehlerCode(als((trx, k) => mwstCodeAendern(trx, k, u1, "V81", { bezeichnung: "x" }), buchhalter))).toBe("keine_berechtigung");
    expect(await fehlerCode(als((trx, k) => mwstCodeLoeschen(trx, k, u1, "Z0"), buchhalter))).toBe("keine_berechtigung");
    expect(await fehlerCode(als((trx, k) => mwstCodesSammelaktion(trx, k, u1, { aktion: "sperren", codes: ["Z0"] }), buchhalter))).toBe("keine_berechtigung");
    expect(await fehlerCode(als((trx, k) => mwstCodesListe(trx, k, u1), fremd))).toBe("keine_berechtigung");
    expect(await fehlerCode(als((trx, k) => mwstCodeAendern(trx, k, u1, "V81", { bezeichnung: "x" }), fremd))).toBe("keine_berechtigung");
    // Row-Level Security: direkt per SQL sieht und ändert der fremde Mandant nichts
    const r = await rebell.als(fremd, "api", async (trx) => ({
      gesehen: (await trx.selectFrom("rebell.mwst_code").select("id").where("unternehmen_id", "=", u1).execute()).length,
      geaendert: Number((await trx.updateTable("rebell.mwst_code").set({ gesperrt: true }).where("unternehmen_id", "=", u1).executeTakeFirst()).numUpdatedRows),
      geloescht: Number((await trx.deleteFrom("rebell.mwst_code").where("unternehmen_id", "=", u1).executeTakeFirst()).numDeletedRows),
    }));
    expect(r).toEqual({ gesehen: 0, geaendert: 0, geloescht: 0 });
  });

  it("Konten hinter aktiven Codes sind geschützt, auch das Vorsteuerkonto der Bezugsteuer", async () => {
    const k = await als((trx, kx) => kontenListe(trx, kx, u1));
    expect(k.filter((x) => x.systemkonto).map((x) => x.nummer).sort()).toEqual(["1170", "1171", "2200"]);
    expect(await fehlerCode(als((trx, kx) => kontoAendern(trx, kx, u1, "2200", { gesperrt: true })))).toBe("konto_systemkonto");
    expect(await fehlerCode(als((trx, kx) => kontoLoeschen(trx, kx, u1, "1171")))).toBe("konto_systemkonto");
  });
});

describe("AK6: Steuer beim Buchen", () => {
  it("inklusive Vorsteuer und Umsatzsteuer, Skonto", async () => {
    const a = await buchen([{ konto: "6500", seite: "S", betrag: "108.10", code: "IB81" }, { konto: "1020", seite: "H", betrag: "108.10" }]);
    expect(a.status).toBe("gebucht");
    expect(kurz(a)).toEqual(["S 6500 100.00", "H 1020 108.10", "S 1171 8.10"]);
    expect(a.zeilen[0]).toMatchObject({ mwstCode: "IB81", mwstBetrag: "8.10", mwstGerechnet: "8.10", erfassterBetrag: "108.10", mwstBezugZeile: null });
    expect(a.zeilen[2]).toMatchObject({ mwstCode: "IB81", mwstBezugZeile: 1, text: "Steuer IB81 8.1%", mwstBetrag: null });
    const b = await buchen([{ konto: "1020", seite: "S", betrag: "1081.00" }, { konto: "3400", seite: "H", betrag: "1081.00", code: "V81" }]);
    expect(kurz(b)).toEqual(["S 1020 1081.00", "H 3400 1000.00", "H 2200 81.00"]);
    const c = await buchen([{ konto: "3800", seite: "S", betrag: "21.62", code: "VS81" }, { konto: "1100", seite: "H", betrag: "21.62" }]);
    expect(kurz(c)).toEqual(["S 3800 20.00", "H 1100 21.62", "S 2200 1.62"]);
  });

  it("Bezugsteuer: mit Vorsteuerkonto beide Seiten, ohne geht die Steuer in den Aufwand", async () => {
    const a = await buchen([{ konto: "4400", seite: "S", betrag: "1000.00", code: "B81" }, { konto: "2000", seite: "H", betrag: "1000.00" }]);
    expect(kurz(a)).toEqual(["S 4400 1000.00", "H 2000 1000.00", "H 2200 81.00", "S 1171 81.00"]);
    expect(a.zeilen[0]).toMatchObject({ mwstBetrag: "81.00", erfassterBetrag: "1000.00" });
    await neu("B81-O", { bezeichnung: "Bezugsteuer ohne Vorsteuerabzug", typ: "bezugsteuer", betragsart: "exklusive", umsatzsteuerKonto: "2200", vorsteuerKonto: null, ziffer1: "383" });
    code = Object.fromEntries(Object.values(await codes()).map((c) => [c.code, c.id]));
    const b = await buchen([{ konto: "4400", seite: "S", betrag: "1000.00", code: "B81-O" }, { konto: "2000", seite: "H", betrag: "1000.00" }]);
    expect(kurz(b)).toEqual(["S 4400 1081.00", "H 2000 1000.00", "H 2200 81.00"]);
  });

  it("Steuerbetrag, Satz 0% und exklusive", async () => {
    const a = await buchen([{ konto: "1171", seite: "S", betrag: "250.00", code: "F1050" }, { konto: "2210", seite: "H", betrag: "250.00" }]);
    expect(kurz(a)).toEqual(["S 1171 250.00", "H 2210 250.00"]);
    expect(a.zeilen[0]).toMatchObject({ mwstCode: "F1050", mwstBetrag: "250.00" });
    expect(await fehlerCode(buchen([{ konto: "6500", seite: "S", betrag: "250.00", code: "F1050" }, { konto: "2210", seite: "H", betrag: "250.00" }]))).toBe("mwst_konto_falsch");
    const b = await buchen([{ konto: "1100", seite: "S", betrag: "500.00" }, { konto: "3400", seite: "H", betrag: "500.00", code: "V0" }]);
    expect(kurz(b)).toEqual(["S 1100 500.00", "H 3400 500.00"]);
    expect(b.zeilen[1]).toMatchObject({ mwstCode: "V0", mwstBetrag: "0.00" });
    await neu("X81", { betragsart: "exklusive" });
    code = Object.fromEntries(Object.values(await codes()).map((c) => [c.code, c.id]));
    const c = await buchen([{ konto: "4200", seite: "S", betrag: "100.00", code: "X81" }, { konto: "2000", seite: "H", betrag: "108.10" }]);
    expect(kurz(c)).toEqual(["S 4200 100.00", "H 2000 108.10", "S 1170 8.10"]);
    // die Gegenseite muss die Steuer enthalten, sonst ist die Buchung nicht ausgeglichen
    expect(await fehlerCode(buchen([{ konto: "4200", seite: "S", betrag: "100.00", code: "X81" }, { konto: "2000", seite: "H", betrag: "100.00" }]))).toBe("soll_ungleich_haben");
  });

  it("AK7: überschriebener Steuerbetrag wird gebucht, gerechneter Wert bleibt sichtbar", async () => {
    const a = await buchen([{ konto: "6500", seite: "S", betrag: "108.10", code: "IB81", mwstBetrag: "8.15" }, { konto: "1020", seite: "H", betrag: "108.10" }]);
    expect(kurz(a)).toEqual(["S 6500 99.95", "H 1020 108.10", "S 1171 8.15"]);
    expect(a.zeilen[0]).toMatchObject({ mwstBetrag: "8.15", mwstGerechnet: "8.10", erfassterBetrag: "108.10" });
  });

  it("Entwurf: ändern rechnet neu; mit erfasstem Betrag und ohne Steuerzeilen lässt er sich wieder speichern", async () => {
    const e = await buchen([{ konto: "6500", seite: "S", betrag: "54.05", code: "IB81" }, { konto: "1020", seite: "H", betrag: "54.05" }], { buchen: false });
    expect(e.status).toBe("entwurf");
    expect(kurz(e)).toEqual(["S 6500 50.00", "H 1020 54.05", "S 1171 4.05"]);
    // wie die Oberfläche: Steuerzeilen weglassen, den erfassten Betrag zurückgeben
    const wieder = e.zeilen.filter((z) => z.mwstBezugZeile === null).map((z) => ({ kontoId: z.kontoId, seite: z.seite, betrag: z.erfassterBetrag ?? z.betrag, mwstCodeId: z.mwstCodeId }));
    const gleich = await als((trx, k) => entwurfAendern(trx, k, e.id, { zeilen: wieder }));
    expect(kurz(gleich)).toEqual(kurz(e));
    const neuer = await als((trx, k) => entwurfAendern(trx, k, e.id, { zeilen: zeilen([{ konto: "6500", seite: "S", betrag: "216.20", code: "IB81" }, { konto: "1020", seite: "H", betrag: "216.20" }]) }));
    expect(kurz(neuer)).toEqual(["S 6500 200.00", "H 1020 216.20", "S 1171 16.20"]);
    expect((await als((trx, k) => buchungBuchen(trx, k, e.id))).status).toBe("gebucht");
  });

  it("AK11: ein Storno kehrt auch die Steuerzeilen um", async () => {
    const a = await buchen([{ konto: "6500", seite: "S", betrag: "108.10", code: "IB81" }, { konto: "1020", seite: "H", betrag: "108.10" }]);
    const s = await als((trx, k) => buchungStornieren(trx, k, a.id));
    expect(kurz(s)).toEqual(["H 6500 100.00", "S 1020 108.10", "H 1171 8.10"]);
    expect(s.zeilen[0]).toMatchObject({ mwstCode: "IB81", mwstBetrag: "8.10", erfassterBetrag: "108.10" });
    expect(s.zeilen[2]!.mwstBezugZeile).toBe(1);
  });
});

describe("AK5: gesperrt und Gültigkeit", () => {
  it("gesperrter Code wird abgelehnt, schon im Entwurf; ein Storno bleibt möglich", async () => {
    await neu("G1");
    code = Object.fromEntries(Object.values(await codes()).map((c) => [c.code, c.id]));
    const z: Z[] = [{ konto: "6500", seite: "S", betrag: "108.10", code: "G1" }, { konto: "1020", seite: "H", betrag: "108.10" }];
    const gebucht = await buchen(z);
    const entwurf = await buchen(z, { buchen: false });
    await als((trx, k) => mwstCodeAendern(trx, k, u1, "G1", { gesperrt: true }));
    expect(await fehlerCode(buchen(z))).toBe("mwst_code_gesperrt");
    expect(await fehlerCode(buchen(z, { buchen: false }))).toBe("mwst_code_gesperrt");
    // ein früherer Entwurf lässt sich nicht mehr buchen (prüft die Datenbank), auch nicht direkt per SQL
    expect(await fehlerCode(als((trx, k) => buchungBuchen(trx, k, entwurf.id)))).toBe("mwst_code_gesperrt");
    expect(await fehlerCode(als((trx) => sql`update rebell.buchung set status = 'gebucht' where id = ${entwurf.id}`.execute(trx)))).toBe("mwst_code_gesperrt");
    expect((await als((trx, k) => buchungStornieren(trx, k, gebucht.id))).status).toBe("gebucht");
  });

  it("ausserhalb von Gültig von und Gültig bis wird abgelehnt; die Grenzen gehören dazu", async () => {
    await neu("G2", { gueltigVon: "2026-03-01", gueltigBis: "2026-06-30" });
    code = Object.fromEntries(Object.values(await codes()).map((c) => [c.code, c.id]));
    const z: Z[] = [{ konto: "6500", seite: "S", betrag: "108.10", code: "G2" }, { konto: "1020", seite: "H", betrag: "108.10" }];
    expect(await fehlerCode(buchen(z, { datum: "2026-02-28" }))).toBe("mwst_code_nicht_gueltig");
    expect(await fehlerCode(buchen(z, { datum: "2026-07-01" }))).toBe("mwst_code_nicht_gueltig");
    expect((await buchen(z, { datum: "2026-03-01" })).status).toBe("gebucht");
    const juni = await buchen(z, { datum: "2026-06-30" });
    // massgebend ist das Steuerdatum (ohne eigene Angabe gleich dem Buchungsdatum)
    expect((await buchen(z, { datum: "2026-07-03", steuerdatum: "2026-06-30" })).status).toBe("gebucht");
    expect(await fehlerCode(buchen(z, { datum: "2026-06-30", steuerdatum: "2026-07-01" }))).toBe("mwst_code_nicht_gueltig");
    // Entwurf mit gültigem Datum, danach Datum geändert: die Datenbank lehnt beim Buchen ab
    const e = await buchen(z, { datum: "2026-06-15", buchen: false });
    await als((trx, k) => entwurfAendern(trx, k, e.id, { datum: "2026-07-15" }));
    expect(await fehlerCode(als((trx, k) => buchungBuchen(trx, k, e.id)))).toBe("mwst_code_nicht_gueltig");
    // Storno mit späterem Datum ist ausgenommen
    expect((await als((trx, k) => buchungStornieren(trx, k, juni.id, { datum: "2026-08-01" }))).status).toBe("gebucht");
  });
});

describe("AK3: verwendeter Code", () => {
  it("Code, Satz, Typ und Betragsart sind fest, Löschen geht nicht; der Rest bleibt änderbar", async () => {
    const c = (await codes())["IB81"]!;
    expect(c.verwendet).toBe(true);
    for (const e of [{ code: "IB82" }, { satz: "8.2" }, { typ: "andere" as const }, { betragsart: "exklusive" as const }]) {
      expect(await fehlerCode(als((trx, k) => mwstCodeAendern(trx, k, u1, "IB81", e)))).toBe("mwst_code_verwendet");
    }
    expect(await fehlerCode(als((trx, k) => mwstCodeLoeschen(trx, k, u1, "IB81")))).toBe("mwst_code_verwendet");
    expect(await fehlerCode(als((trx) => sql`update rebell.mwst_code set satz = 9 where id = ${code["IB81"]}`.execute(trx)))).toBe("mwst_code_verwendet");
    expect(await fehlerCode(als((trx) => sql`delete from rebell.mwst_code where id = ${code["IB81"]}`.execute(trx)))).toBe("mwst_code_verwendet");
    const g = await als((trx, k) => mwstCodeAendern(trx, k, u1, "IB81", { bezeichnung: "Investitionen 8.1%", vorsteuerKonto: "1170", ziffer1: "400", ziffer2: null, gueltigVon: "2024-01-01", gueltigBis: "2027-12-31" }));
    expect(g).toMatchObject({ bezeichnung: "Investitionen 8.1%", vorsteuerKonto: "1170", ziffer1: "400", gueltigBis: "2027-12-31", verwendet: true });
    await als((trx, k) => mwstCodeAendern(trx, k, u1, "IB81", { vorsteuerKonto: "1171", ziffer1: "405", gueltigBis: null }));
  });

  it("ein Code als Vorschlag auf einem Konto lässt sich nicht löschen", async () => {
    await neu("G3");
    const id = (await codes())["G3"]!.id;
    await als((trx, k) => kontoAendern(trx, k, u1, "6510", { mwstCodeId: id }));
    expect(await fehlerCode(als((trx, k) => mwstCodeLoeschen(trx, k, u1, "G3")))).toBe("mwst_code_verwendet");
    await als((trx, k) => kontoAendern(trx, k, u1, "6510", { mwstCodeId: null }));
    await als((trx, k) => mwstCodeLoeschen(trx, k, u1, "G3"));
  });
});

describe("AK4: Sammelaktion", () => {
  it("Mögliches wird ausgeführt, Übersprungenes mit Grund gemeldet; nurPruefen speichert nichts", async () => {
    await neu("M1");
    await neu("M2");
    const pruefen = await als((trx, k) => mwstCodesSammelaktion(trx, k, u1, { aktion: "loeschen", codes: ["M1", "IB81", "GIBTSNICHT"], nurPruefen: true }));
    expect(pruefen).toMatchObject({ aktion: "loeschen", nurPruefen: true, erledigt: [{ code: "M1", bezeichnung: "Test M1" }] });
    expect(pruefen.uebersprungen.map((x) => [x.code, x.fehler])).toEqual([["IB81", "mwst_code_verwendet"], ["GIBTSNICHT", "nicht_gefunden"]]);
    expect((await codes())["M1"]).toBeDefined();
    const sperren = await als((trx, k) => mwstCodesSammelaktion(trx, k, u1, { aktion: "sperren", codes: ["M1", "M2", "G1"] }));
    expect(sperren.erledigt.map((x) => x.code)).toEqual(["M1", "M2"]);
    expect(sperren.uebersprungen.map((x) => [x.code, x.fehler])).toEqual([["G1", "unveraendert"]]);
    const aktiv = await als((trx, k) => mwstCodesSammelaktion(trx, k, u1, { aktion: "aktivieren", codes: ["M1"] }));
    expect(aktiv.erledigt.map((x) => x.code)).toEqual(["M1"]);
    const weg = await als((trx, k) => mwstCodesSammelaktion(trx, k, u1, { aktion: "loeschen", codes: ["M1", "M2"] }));
    expect(weg.erledigt.map((x) => x.code)).toEqual(["M1", "M2"]);
    const c = await codes();
    expect(c["M1"]).toBeUndefined();
    expect(c["M2"]).toBeUndefined();
    expect(await fehlerCode(als((trx, k) => mwstCodesSammelaktion(trx, k, u1, { aktion: "sperren", codes: [] })))).toBe("ungueltige_eingabe");
  });
});

describe("AK9: Überführung der bisherigen Codes (Migration 0021)", () => {
  it("neue Vorgabe für alle, alte ohne Buchung gelöscht, alte mit Buchung gesperrt, Buchungen unverändert, Vorschlagscodes umgestellt", async () => {
    // Datenbank auf dem Stand vor Sprint 11
    const name = `rebell_test_m21_${Date.now()}`;
    const server = new pg.Client({ connectionString: ADMIN_URL });
    await server.connect();
    await server.query(`create database ${name}`);
    const url = new URL(ADMIN_URL);
    url.pathname = `/${name}`;
    const c = new pg.Client({ connectionString: url.toString() });
    await c.connect();
    const ordner = await mkdtemp(path.join(tmpdir(), "rebell-m20-"));
    try {
      for (const d of (await readdir(MIGRATIONEN)).filter((x) => x.endsWith(".sql") && x < "0021")) await cp(path.join(MIGRATIONEN, d), path.join(ordner, d));
      await migrieren(c, ordner);
      const m = (await c.query("select * from rebell.mandant_eroeffnen('Alt', 'Alt GmbH', 'gmbh', 'Inhaber', 'i@alt.test')")).rows[0];
      const s = (await c.query("select * from rebell.mandant_eroeffnen('Saldo', 'Saldo GmbH', 'gmbh', 'Inhaber', 'i@saldo.test')")).rows[0];
      await c.query("begin");
      await c.query("select set_config('rebell.absender_typ', 'system', true), set_config('rebell.absender_id', 'test', true), set_config('rebell.weg', 'system', true)");
      for (const [x, methode] of [[m, "effektiv"], [s, "saldo"]] as const) {
        await c.query("update rebell.unternehmen set mwst_methode = $2 where id = $1", [x.unternehmen_id, methode]);
        for (const [nummer, art] of [["1020", "aktiv"], ["1170", "aktiv"], ["1171", "aktiv"], ["2200", "passiv"], ["3400", "ertrag"], ["6500", "aufwand"], ["6510", "aufwand"]]) {
          await c.query("insert into rebell.konto (mandant_id, unternehmen_id, nummer, bezeichnung, art) values ($1, $2, $3, $4, $5)", [x.mandant_id, x.unternehmen_id, nummer, JSON.stringify({ de: `Konto ${nummer}` }), art]);
        }
      }
      const alt = (kuerzel: string, art: string, satzart: string | null, ziffer: string, kontoNr: string | null, x = m, saldoNr: number | null = null) =>
        c.query(
          `insert into rebell.mwst_code (mandant_id, unternehmen_id, kuerzel, bezeichnung, art, satzart, saldo_satz_nr, ziffer, konto_id)
           values ($1, $2, $3, $4, $5, $6, $7, $8, (select id from rebell.konto where unternehmen_id = $2 and nummer = $9)) returning id`,
          [x.mandant_id, x.unternehmen_id, kuerzel, JSON.stringify({ de: `Alt ${kuerzel}` }), art, satzart, saldoNr, ziffer, kontoNr],
        ).then((r) => r.rows[0].id as string);
      const un = await alt("UN", "umsatzsteuer", "normal", "303", "2200");
      const vn = await alt("VN", "vorsteuer_material_dl", "normal", "400", "1170");
      await alt("IN", "vorsteuer_investitionen", "normal", "405", "1171");
      await alt("EX", "steuerbefreit", null, "220", null);
      await alt("BZ", "bezugsteuer", "normal", "383", "2200");
      await alt("S1", "saldosteuer", null, "323", "2200", s, 1);
      await alt("EX", "steuerbefreit", null, "220", null, s);
      // Vorschlagscodes auf Konten: UN (mit Buchung), IN (ohne Buchung), dazu ein gesperrtes Konto
      await c.query("update rebell.konto set mwst_code_id = $1 where unternehmen_id = $2 and nummer = '3400'", [un, m.unternehmen_id]);
      await c.query("update rebell.konto set mwst_code_id = (select id from rebell.mwst_code where unternehmen_id = $1 and kuerzel = 'IN') where unternehmen_id = $1 and nummer = '6500'", [m.unternehmen_id]);
      await c.query("update rebell.konto set mwst_code_id = $1 where unternehmen_id = $2 and nummer = '6510'", [vn, m.unternehmen_id]);
      await c.query("update rebell.konto set gesperrt = true where unternehmen_id = $1 and nummer = '6510'", [m.unternehmen_id]);
      // Entwurf mit den Codes UN und VN
      const b = (await c.query("insert into rebell.buchung (mandant_id, unternehmen_id, datum, text, erfasst_von) values ($1, $2, '2026-03-01', 'Alt', 'test') returning id", [m.mandant_id, m.unternehmen_id])).rows[0].id;
      const zeile = (nr: number, kontoNr: string, seite: string, codeId: string | null) =>
        c.query(
          "insert into rebell.buchungszeile (mandant_id, unternehmen_id, buchung_id, zeile, konto_id, seite, betrag, mwst_code_id) values ($1, $2, $3, $4, (select id from rebell.konto where unternehmen_id = $2 and nummer = $5), $6, 100, $7)",
          [m.mandant_id, m.unternehmen_id, b, nr, kontoNr, seite, codeId],
        );
      await zeile(1, "1020", "S", null);
      await zeile(2, "3400", "H", un);
      await zeile(3, "6500", "S", vn);
      await c.query("commit");
      const vorher = (await c.query("select zeile, konto_id, seite, betrag, mwst_code_id, mwst_betrag from rebell.buchungszeile where buchung_id = $1 order by zeile", [b])).rows;

      // spätere Migrationen laufen mit (Sprint 12: 0022)
      expect((await migrieren(c))[0]).toBe("0021_mwst_stammdaten.sql");

      const liste = async (u: string) =>
        Object.fromEntries(
          (await c.query(
            `select c.kuerzel, c.satz, c.typ, c.betragsart, c.gesperrt, c.ziffer_1, c.ziffer_2, c.gueltig_von::text as gueltig_von, u.nummer as ust, v.nummer as vst
               from rebell.mwst_code c left join rebell.konto u on u.id = c.umsatzsteuer_konto_id left join rebell.konto v on v.id = c.vorsteuer_konto_id
              where c.unternehmen_id = $1`, [u])).rows.map((r) => [r.kuerzel, r]),
        );
      const e = await liste(m.unternehmen_id);
      // 25 neue; von den alten bleiben nur UN und VN (mit Buchungszeile), gesperrt
      expect(Object.keys(e).sort()).toEqual([...MWST_CODES_EFFEKTIV.map((x) => x.kuerzel), "UN", "VN"].sort());
      expect(e["UN"]).toMatchObject({ gesperrt: true, satz: "8.10", typ: "umsatzsteuer", betragsart: "ohne", ziffer_1: "303", ust: "2200", vst: null, gueltig_von: null });
      expect(e["VN"]).toMatchObject({ gesperrt: true, typ: "vorsteuer", betragsart: "ohne", ziffer_1: "400", ust: null, vst: "1170" });
      expect(e["V81"]).toMatchObject({ gesperrt: false, satz: "8.10", typ: "umsatzsteuer", betragsart: "inklusive", ust: "2200", vst: null, ziffer_1: "200", ziffer_2: "303", gueltig_von: "2024-01-01" });
      expect(e["B81"]).toMatchObject({ typ: "bezugsteuer", ust: "2200", vst: "1171", ziffer_1: "383", ziffer_2: "405" });
      expect(e["F1050"]).toMatchObject({ satz: "100.00", betragsart: "steuerbetrag", ust: null, vst: "1171" });
      // Buchungszeilen unverändert
      expect((await c.query("select zeile, konto_id, seite, betrag, mwst_code_id, mwst_betrag from rebell.buchungszeile where buchung_id = $1 order by zeile", [b])).rows).toEqual(vorher);
      // Vorschlagscodes zeigen auf den entsprechenden neuen Code, auch am gesperrten Konto
      const vorschlag = Object.fromEntries(
        (await c.query("select k.nummer, c.kuerzel from rebell.konto k left join rebell.mwst_code c on c.id = k.mwst_code_id where k.unternehmen_id = $1", [m.unternehmen_id])).rows.map((r) => [r.nummer, r.kuerzel]),
      );
      expect(vorschlag).toMatchObject({ "3400": "V81", "6500": "IB81", "6510": "MD81", "1020": null });
      // Saldosteuersatz: S1 bleibt und ist gesperrt, EX ist ersetzt
      const sa = await liste(s.unternehmen_id);
      expect(Object.keys(sa).sort()).toEqual(["B81", "S1", "V0", "V0-E", "V0-N"]);
      expect(sa["S1"]).toMatchObject({ gesperrt: true, satz: "0.00", betragsart: "ohne", ziffer_1: "200", ziffer_2: "323", ust: "2200" });
      expect(sa["B81"]).toMatchObject({ typ: "bezugsteuer", ust: "2200", vst: null });
    } finally {
      await c.end();
      await server.query(`drop database if exists ${name} with (force)`);
      await server.end();
      await rm(ordner, { recursive: true, force: true });
    }
  }, 60_000);
});
