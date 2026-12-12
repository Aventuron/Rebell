/**
 * Prüffälle K8 Teil 1 gegen PostgreSQL: Kontenplan und Saldovorträge aus einem (erfundenen) Banana-Export
 * übernehmen, Abstimmung je Konto, Abbruch bei Rückfrage, Differenz oder belegtem Geschäftsjahr.
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatenbank, type TestDb } from "./test/setup.js";
import { Rebell, bilanz, buchungErfassen, geschaeftsjahrEroeffnen, kontenListe, kontenplanEinrichten, unternehmenAendern, unternehmenAnlegen, uebernahmeAusfuehren, uebernahmeVorschau, type Absender } from "./index.js";

const EXPORT = readFileSync(new URL("../../domain/testdaten/banana-excel-muster.xml", import.meta.url), "utf8");
const ENTSCHEIDE = { "1091": { aktion: "anlegen" as const, gruppe: "100 Flüssige Mittel" } };

let t: TestDb;
let rebell: Rebell;
let inhaber: Absender;
let fremd: Absender;
let u: string;
let belegtU: string;

beforeAll(async () => {
  t = await testDatenbank();
  rebell = new Rebell(t.api);
  const a = (await t.admin.query("select * from rebell.mandant_eroeffnen('K8', 'Wechsel GmbH', 'gmbh', 'Inhaber', 'i@k8.test')")).rows[0];
  const b = (await t.admin.query("select * from rebell.mandant_eroeffnen('K8b', 'Fremd GmbH', 'gmbh', 'Inhaber', 'i@k8b.test')")).rows[0];
  inhaber = { typ: "benutzer", benutzerId: a.benutzer_id };
  fremd = { typ: "benutzer", benutzerId: b.benutzer_id };
  u = a.unternehmen_id;
  await rebell.als(inhaber, "api", async (trx, k) => {
    await kontenplanEinrichten(trx, k, u, "gmbh", "schlank", "keine");
    // Sprint 9: Buchungen auf Sammelkonten brauchen das aktivierte Nebenbuch
    await unternehmenAendern(trx, k, u, { debitorenAktiv: true, kreditorenAktiv: true });
    await geschaeftsjahrEroeffnen(trx, k, u, "2025-01-01");
    belegtU = await unternehmenAnlegen(trx, k, { name: "Belegt GmbH", rechtsform: "gmbh", kontenplan: "schlank" });
  });
}, 60_000);

afterAll(async () => {
  await t?.ende();
});

describe("K8 Teil 1: Kontenplan und Saldovorträge aus Banana", () => {
  it("Vorschau schreibt nichts und zeigt Rückfragen, Vortrag und Gruppen", async () => {
    const v = await rebell.als(inhaber, "api", (trx, k) => uebernahmeVorschau(trx, k, u, EXPORT));
    expect(v.format).toBe("banana-excel");
    expect(v.rueckfragen).toBe(1);
    expect(v.konten.find((x) => x.rueckfrage)!.quelle.nummer).toBe("1091");
    expect(v.vortrag).toMatchObject({ summeSoll: "23135.35", summeHaben: "23135.35", differenz: "0.00" });
    expect(v.gruppen.some((g) => g.gruppe === "100 Flüssige Mittel")).toBe(true);
    // 1120 gibt es weder im Unternehmen noch im Rahmen: wird angelegt
    expect(v.konten.find((x) => x.quelle.nummer === "1120")).toMatchObject({ aktion: "anlegen", gruppe: "114 Übrige kurzfristige Forderungen" });
  });

  it("ohne Entscheid zur Rückfrage: nichts übernommen (uebernahme_rueckfrage)", async () => {
    await expect(rebell.als(inhaber, "api", (trx, k) => uebernahmeAusfuehren(trx, k, u, { inhalt: EXPORT, beginn: "2025-01-01" }))).rejects.toThrow(
      /uebernahme_rueckfrage|Unklare/,
    );
    const konten = await rebell.als(inhaber, "api", (trx, k) => kontenListe(trx, k, u));
    expect(konten.some((x) => x.nummer === "1120")).toBe(false);
  });

  it("Quelle geht nicht auf: nichts übernommen (uebernahme_differenz)", async () => {
    const kaputt = EXPORT.replace(">12450.35<", ">12450.30<");
    await expect(rebell.als(inhaber, "api", (trx, k) => uebernahmeAusfuehren(trx, k, u, { inhalt: kaputt, beginn: "2025-01-01", entscheide: ENTSCHEIDE }))).rejects.toThrow(
      /uebernahme_differenz|geht nicht auf/,
    );
  });

  it("fremder Mandant: keine Berechtigung", async () => {
    await expect(rebell.als(fremd, "api", (trx, k) => uebernahmeVorschau(trx, k, u, EXPORT))).rejects.toThrow(/keine_berechtigung/);
  });

  it("AK2/AK3: Übernahme legt Konten an, bucht den Vortrag und stimmt je Konto mit der Quelle überein", async () => {
    const r = await rebell.als(inhaber, "import", (trx, k) =>
      uebernahmeAusfuehren(trx, k, u, { inhalt: EXPORT, beginn: "2025-01-01", entscheide: ENTSCHEIDE, idempotenzSchluessel: "k8-test-1" }),
    );
    expect(r.wiederholt).toBe(false);
    expect(r.buchung?.belegnummer).toBeTruthy();
    expect(r.angelegt).toEqual(expect.arrayContaining(["1025", "1091", "1120", "2202", "6585"]));
    expect(r.abstimmung.every((x) => x.differenz === "0.00")).toBe(true);
    expect(r.abstimmung.find((x) => x.nummer === "1100")).toMatchObject({ quelle: "3200.00", rebell: "3200.00", quellKonten: ["1100", "D1", "D2"] });

    const konten = await rebell.als(inhaber, "api", (trx, k) => kontenListe(trx, k, u));
    const k1020 = konten.find((x) => x.nummer === "1120")!;
    expect(k1020).toMatchObject({ art: "aktiv", gruppe: "114 Übrige kurzfristige Forderungen" });
    expect((k1020.bezeichnung as { de: string }).de).toBe("Kontokorrent Gesellschafter");
    const b = await rebell.als(inhaber, "api", (trx, k) => bilanz(trx, k, u, "2025-01-01"));
    expect(b.summeAktiven).toBe("23135.35");
    expect(b.summePassiven).toBe("23135.35");
    const quelle = (await t.admin.query("select quelle from rebell.buchung where id = $1", [r.buchung!.id])).rows[0].quelle;
    expect(quelle).toBe("import");
  });

  it("derselbe Idempotenz-Schlüssel liefert dasselbe Ergebnis; ein zweiter Import ins belegte Jahr wird verweigert", async () => {
    const r = await rebell.als(inhaber, "import", (trx, k) =>
      uebernahmeAusfuehren(trx, k, u, { inhalt: EXPORT, beginn: "2025-01-01", entscheide: ENTSCHEIDE, idempotenzSchluessel: "k8-test-1" }),
    );
    expect(r.wiederholt).toBe(true);
    await expect(
      rebell.als(inhaber, "import", (trx, k) => uebernahmeAusfuehren(trx, k, u, { inhalt: EXPORT, beginn: "2025-01-01", entscheide: ENTSCHEIDE, idempotenzSchluessel: "k8-test-2" })),
    ).rejects.toThrow(/uebernahme_nicht_leer/);
  });

  it("Geschäftsjahr mit Buchungen oder ohne Geschäftsjahr: verweigert", async () => {
    await rebell.als(inhaber, "api", async (trx, k) => {
      await geschaeftsjahrEroeffnen(trx, k, belegtU, "2025-01-01");
      const kt = Object.fromEntries((await kontenListe(trx, k, belegtU)).map((x) => [x.nummer, x.id]));
      await buchungErfassen(trx, k, { unternehmenId: belegtU, datum: "2025-03-01", buchen: true, zeilen: [{ kontoId: kt["1020"]!, seite: "S", betrag: "10.00" }, { kontoId: kt["2800"]!, seite: "H", betrag: "10.00" }] });
    });
    await expect(rebell.als(inhaber, "import", (trx, k) => uebernahmeAusfuehren(trx, k, belegtU, { inhalt: EXPORT, beginn: "2025-01-01", entscheide: ENTSCHEIDE }))).rejects.toThrow(
      /uebernahme_nicht_leer/,
    );
    await expect(rebell.als(inhaber, "import", (trx, k) => uebernahmeAusfuehren(trx, k, belegtU, { inhalt: EXPORT, beginn: "2024-01-01", entscheide: ENTSCHEIDE }))).rejects.toThrow(
      /keine_periode/,
    );
  });
});
