/**
 * Prüffälle Sprint 15 gegen PostgreSQL: Kontoauszug eines Kontos mit Anfangssaldo, laufendem Saldo und Endsaldo;
 * Storno sichtbar, Entwürfe nicht; Gegenkonto, MWST-Code und Kostenstelle; Mandantentrennung.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatenbank, type TestDb } from "./test/setup.js";
import { Rebell, buchungErfassen, buchungStornieren, geschaeftsjahrEroeffnen, kontenListe, kontenplanEinrichten, kontoauszug, kostenstelleAnlegen, mwstCodesListe, saldenliste, unternehmenAendern, type Absender } from "./index.js";

let t: TestDb;
let rebell: Rebell;
let inhaber: Absender;
let fremd: Absender;
let u: string;
let konto: Record<string, string>;

const auszug = (nummer: string, von: string, bis: string, wer: Absender = inhaber) => rebell.als(wer, "api", (trx, k) => kontoauszug(trx, k, u, { konto: nummer, von, bis }));
const fehlerCode = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return (e as { code?: string }).code;
  }
  return "kein Fehler";
};

beforeAll(async () => {
  t = await testDatenbank();
  rebell = new Rebell(t.api);
  const a = (await t.admin.query("select * from rebell.mandant_eroeffnen('S15', 'Auszug GmbH', 'gmbh', 'Inhaber', 'i@s15.test')")).rows[0];
  const b = (await t.admin.query("select * from rebell.mandant_eroeffnen('S15b', 'Fremd GmbH', 'gmbh', 'Inhaber', 'i@s15b.test')")).rows[0];
  inhaber = { typ: "benutzer", benutzerId: a.benutzer_id };
  fremd = { typ: "benutzer", benutzerId: b.benutzer_id };
  u = a.unternehmen_id;
  konto = await rebell.als(inhaber, "api", async (trx, k) => {
    await kontenplanEinrichten(trx, k, u, "gmbh", "vollstaendig", "effektiv");
    await unternehmenAendern(trx, k, u, { debitorenAktiv: true, kreditorenAktiv: true });
    await geschaeftsjahrEroeffnen(trx, k, u, "2025-01-01");
    await geschaeftsjahrEroeffnen(trx, k, u, "2026-01-01");
    return Object.fromEntries((await kontenListe(trx, k, u)).map((x) => [x.nummer, x.id]));
  });
  const b2 = (soll: string, haben: string, betrag: string, datum: string, text: string, buchen = true) =>
    rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, { unternehmenId: u, datum, text, buchen, zeilen: [{ kontoId: konto[soll]!, seite: "S", betrag }, { kontoId: konto[haben]!, seite: "H", betrag }] }));
  await b2("1020", "2800", "20000.00", "2025-01-05", "Gründung");
  await b2("1100", "3400", "50000.00", "2025-06-30", "Erlös Vorjahr");
  await b2("6000", "1020", "12000.00", "2025-12-31", "Miete Vorjahr");
  await b2("1020", "1100", "30000.00", "2026-02-01", "Zahlungseingang");
  await b2("5000", "1020", "8000.00", "2026-03-25", "Lohn");
  await b2("6500", "1020", "120.50", "2026-04-02", "Büromaterial");
  const falsch = await b2("6570", "1020", "999.00", "2026-04-03", "Falsch gebucht");
  await rebell.als(inhaber, "api", (trx, k) => buchungStornieren(trx, k, falsch.buchung.id, { datum: "2026-04-03" }));
  await b2("6000", "1020", "77777.00", "2026-04-04", "Nur ein Entwurf", false);
}, 60_000);

afterAll(async () => {
  await t?.ende();
});

describe("Sprint 15 Kontoauszug aus der Datenbank", () => {
  it("AK4/AK5/AK7: Bank im Geschäftsjahr: Saldovortrag, laufender Saldo, Endsaldo; Entwurf fehlt", async () => {
    const a = await auszug("1020", "2026-01-01", "2026-12-31");
    expect(a).toMatchObject({ unternehmen: "Auszug GmbH", konto: { nummer: "1020", art: "aktiv" }, von: "2026-01-01", bis: "2026-12-31", saldovortrag: true, anfangssaldo: "8000.00" });
    expect(a.zeilen.map((z) => [z.datum, z.text, z.soll, z.haben, z.saldo])).toEqual([
      ["2026-02-01", "Zahlungseingang", "30000.00", null, "38000.00"],
      ["2026-03-25", "Lohn", null, "8000.00", "30000.00"],
      ["2026-04-02", "Büromaterial", null, "120.50", "29879.50"],
      ["2026-04-03", "Falsch gebucht", null, "999.00", "28880.50"],
      ["2026-04-03", expect.stringContaining("Falsch gebucht"), "999.00", null, "29879.50"],
    ]);
    expect(a).toMatchObject({ summeSoll: "30999.00", summeHaben: "9119.50", umsatz: "21879.50", endsaldo: "29879.50" });
    expect(a.zeilen.every((z) => !!z.belegnummer)).toBe(true);
    expect(a.zeilen.map((z) => z.belegnummer)).toEqual([...a.zeilen.map((z) => z.belegnummer)].sort());
  });

  it("AK10: stornierte Buchung und Stornobuchung sind gekennzeichnet", async () => {
    const a = await auszug("6570", "2026-01-01", "2026-12-31");
    expect(a.zeilen.map((z) => [z.soll, z.haben, z.storniert, z.storno])).toEqual([
      ["999.00", null, true, false],
      [null, "999.00", false, true],
    ]);
    expect(a.endsaldo).toBe("0.00");
  });

  it("AK8: Gegenkonto mit Nummer und Bezeichnung bei genau einem Konto auf der Gegenseite", async () => {
    const a = await auszug("1020", "2026-02-01", "2026-02-28");
    expect(a.zeilen[0]!.gegenkonto).toMatchObject({ nummer: "1100" });
    expect(a.zeilen[0]!.gegenkonto!.bezeichnung).not.toBe("");
    expect(a).toMatchObject({ saldovortrag: false, anfangssaldo: "8000.00" });
  });

  it("AK6: Anfangssaldo: Bilanzkonto über alle Jahre, Erfolgskonto ab Beginn des Geschäftsjahres", async () => {
    // Erfolgskonto beginnt im neuen Geschäftsjahr bei null, trotz 12 000 im Vorjahr
    expect(await auszug("6000", "2026-01-01", "2026-12-31")).toMatchObject({ saldovortrag: false, anfangssaldo: "0.00", zeilen: [], endsaldo: "0.00" });
    // mitten im Geschäftsjahr: Erlös vom 30.6.2025 steht im Anfangssaldo (Haben-Überschuss negativ)
    expect(await auszug("3400", "2025-07-01", "2025-12-31")).toMatchObject({ anfangssaldo: "-50000.00", zeilen: [], endsaldo: "-50000.00" });
    // Bilanzkonto mitten im Jahr: alles davor
    expect(await auszug("1020", "2026-03-01", "2026-03-31")).toMatchObject({ saldovortrag: false, anfangssaldo: "38000.00", endsaldo: "30000.00" });
    // ohne «von»: ab Beginn des Geschäftsjahres von «bis»
    expect(await rebell.als(inhaber, "api", (trx, k) => kontoauszug(trx, k, u, { konto: "1020", bis: "2025-06-30" }))).toMatchObject({ von: "2025-01-01", saldovortrag: true, anfangssaldo: "0.00", endsaldo: "20000.00" });
    // erster Tag überhaupt: nichts davor
    expect(await auszug("1020", "2025-01-01", "2025-12-31")).toMatchObject({ saldovortrag: true, anfangssaldo: "0.00", endsaldo: "8000.00" });
  });

  it("AK7: Endsaldo = Anfangssaldo + Saldo der Saldenliste im selben Zeitraum, für jedes bebuchte Konto", async () => {
    const s = await rebell.als(inhaber, "api", (trx, k) => saldenliste(trx, k, u, { von: "2026-01-01", bis: "2026-12-31" }));
    expect(s.zeilen.length).toBeGreaterThan(3);
    for (const z of s.zeilen) {
      const a = await auszug(z.nummer, "2026-01-01", "2026-12-31");
      expect([z.nummer, a.umsatz, a.summeSoll, a.summeHaben]).toEqual([z.nummer, z.saldo, z.soll, z.haben]);
      expect(Number(a.endsaldo)).toBeCloseTo(Number(a.anfangssaldo) + Number(z.saldo), 2);
    }
  });

  it("AK8/AK9: mehrere Zeilen: «diverse» als Gegenkonto, Zeilentext, MWST-Code (auch auf der Steuerzeile) und Kostenstelle", async () => {
    expect((await auszug("6500", "2026-05-10", "2026-05-10")).spalten).toEqual({ mwst: false, kostenstelle: false });
    const vs = await rebell.als(inhaber, "api", async (trx, k) => {
      await unternehmenAendern(trx, k, u, { kostenstellenAktiv: true, mwstMethode: "effektiv" });
      await kostenstelleAnlegen(trx, k, u, { nummer: "100", bezeichnung: "Verwaltung" });
      return (await mwstCodesListe(trx, k, u)).find((c) => c.typ === "vorsteuer" && c.betragsart === "inklusive" && Number(c.satz) === 8.1 && !c.gesperrt)!;
    });
    const kst = (await rebell.als(inhaber, "api", (trx) => trx.selectFrom("rebell.kostenstelle").select("id").where("unternehmen_id", "=", u).executeTakeFirstOrThrow())).id;
    const b = await rebell.als(inhaber, "api", (trx, k) =>
      buchungErfassen(trx, k, {
        unternehmenId: u, datum: "2026-05-10", text: "Sammelrechnung", buchen: true,
        zeilen: [
          { kontoId: konto["6500"]!, seite: "S", betrag: "108.10", mwstCodeId: vs.id, kostenstelleId: kst, text: "Papier" },
          { kontoId: konto["6570"]!, seite: "S", betrag: "216.20", mwstCodeId: vs.id, kostenstelleId: kst },
          { kontoId: konto["1020"]!, seite: "H", betrag: "324.30" },
        ],
      }),
    );
    const steuerkonto = b.buchung.zeilen.find((z) => z.mwstBezugZeile !== null)!.kontoNummer;
    const bank = (await auszug("1020", "2026-05-10", "2026-05-10")).zeilen;
    expect(bank).toHaveLength(1);
    expect(bank[0]).toMatchObject({ text: "Sammelrechnung", gegenkonto: null, haben: "324.30", mwstCode: null, kostenstelle: null, buchungId: b.buchung.id });
    const aufwand = await auszug("6500", "2026-05-10", "2026-05-10");
    expect(aufwand.spalten).toEqual({ mwst: true, kostenstelle: true });
    expect(aufwand.zeilen[0]).toMatchObject({ text: "Papier", gegenkonto: { nummer: "1020" }, soll: "100.00", mwstCode: vs.code, kostenstelle: { nummer: "100", bezeichnung: "Verwaltung" } });
    const steuer = (await auszug(steuerkonto, "2026-05-10", "2026-05-10")).zeilen;
    expect(steuer.map((z) => [z.soll, z.mwstCode])).toEqual([["24.30", vs.code]]);
  });

  it("AK16/AK3: unbekanntes Konto, «von» nach «bis», Konto ohne Buchungen", async () => {
    expect(await fehlerCode(auszug("9999", "2026-01-01", "2026-12-31"))).toBe("nicht_gefunden");
    expect(await fehlerCode(auszug("1020", "2026-12-31", "2026-01-01"))).toBe("ungueltige_eingabe");
    expect(await auszug("1000", "2026-01-01", "2026-12-31")).toMatchObject({ zeilen: [], anfangssaldo: "0.00", endsaldo: "0.00", summeSoll: "0.00" });
  });

  it("AK15: Mandantentrennung: fremder Mandant erhält keinen Kontoauszug", async () => {
    expect(await fehlerCode(auszug("1020", "2026-01-01", "2026-12-31", fremd))).toBe("keine_berechtigung");
    // direkt gegen die Datenbank (Row-Level Security): der fremde Mandant sieht keine Zeile des Kontos
    const fremdeSicht = await rebell.als(fremd, "api", (trx) => trx.selectFrom("rebell.buchungszeile").select("id").where("konto_id", "=", konto["1020"]!).execute());
    expect(fremdeSicht).toEqual([]);
  });
});
