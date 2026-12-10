/**
 * Prüffälle K8 Teil 1 (Kontenplan und Saldovorträge aus Banana) mit erfundenen Exporten im Aufbau von Banana.
 * Echte Exporte (Retos GmbH) liegen nie im Repository.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { abstimmen, bananaExportLesen, saldovortrag, zuordnungVorschlagen, type ZielKonto } from "./index.js";

const datei = (n: string) => readFileSync(new URL(`../testdaten/${n}`, import.meta.url), "utf8");
const ziel = (nummer: string, art: ZielKonto["art"], gruppe: string, sammelkonto: ZielKonto["sammelkonto"] = null): ZielKonto => ({
  nummer, bezeichnung: `Vorlage ${nummer}`, art, gruppe, sammelkonto, vorhanden: false,
});
const RAHMEN: ZielKonto[] = [
  ziel("1000", "aktiv", "100 Flüssige Mittel"),
  ziel("1020", "aktiv", "100 Flüssige Mittel"),
  ziel("1100", "aktiv", "110 Forderungen aus Lieferungen und Leistungen", "debitoren"),
  ziel("1176", "aktiv", "114 Übrige kurzfristige Forderungen"),
  ziel("2000", "passiv", "200 Verbindlichkeiten aus Lieferungen und Leistungen", "kreditoren"),
  ziel("2200", "passiv", "220 Übrige kurzfristige Verbindlichkeiten"),
  ziel("2800", "passiv", "280 Grund-, Gesellschafter- oder Stiftungskapital"),
  ziel("2950", "passiv", "290 Reserven und Jahresgewinn oder Jahresverlust"),
  ziel("2970", "passiv", "290 Reserven und Jahresgewinn oder Jahresverlust"),
  ziel("3400", "ertrag", "34 Dienstleistungserlöse"),
  ziel("6570", "aufwand", "65 Verwaltungs- und Informatikaufwand"),
  ziel("6950", "aufwand", "69 Finanzaufwand und Finanzertrag"),
];

describe("K8 Banana-Export lesen", () => {
  it("Excel (XML-Tabelle) und Text ergeben dieselben Konten; Gruppen, Totale und Kostenstellen fehlen", () => {
    const x = bananaExportLesen(datei("banana-excel-muster.xml"));
    const t = bananaExportLesen(datei("banana-text-muster.txt"));
    expect(x.format).toBe("banana-excel");
    expect(t.format).toBe("banana-text");
    expect(x.konten).toEqual(t.konten);
    expect(x.konten.map((k) => k.nummer)).toEqual(["1000", "1020", "1025", "1091", "1100", "1120", "1176", "2000", "2202", "2800", "2950", "2970", "3400", "6570", "6585", "6950", "D1", "D2", "K1"]);
    expect(x.konten.find((k) => k.nummer === "1020")).toMatchObject({ bezeichnung: "Bank Muster & Co. CHF", klasse: 1, gruppe: "100", eroeffnung: "12450.35", saldo: "9800.10" });
    expect(x.konten.find((k) => k.nummer === "1025")).toMatchObject({ waehrung: "EUR", eroeffnung: "2300.00" });
    expect(x.konten.find((k) => k.nummer === "2970")!.eroeffnung).toBe("-643.25");
  });

  it("andere Dateien werden abgelehnt (export_ungueltig)", () => {
    expect(() => bananaExportLesen("Name;Betrag\nA;1\n")).toThrow(/export_ungueltig|Spalten/);
    expect(() => bananaExportLesen('<?xml version="1.0"?><Workbook><Worksheet ss:Name="Journal"></Worksheet></Workbook>')).toThrow(/Konten/);
    expect(() => bananaExportLesen("Konto\tBKlasse\tGr\tEröffnung\n1000\t1\t100\tzehn\n")).toThrow(/kein Betrag/);
  });
});

describe("K8 Zuordnung zum KMU-Kontenrahmen (AK3)", () => {
  const konten = bananaExportLesen(datei("banana-excel-muster.xml")).konten;

  it("gleiche Nummer, Einzelkonten auf Sammelkonto, neue Konten in eindeutiger Gruppe; Unklares als Rückfrage", () => {
    const z = zuordnungVorschlagen(konten, RAHMEN);
    const von = (n: string) => z.find((x) => x.quelle.nummer === n)!;
    expect(von("1020")).toMatchObject({ aktion: "gleich", ziel: "1020", rueckfrage: null });
    expect(von("D1")).toMatchObject({ aktion: "sammelkonto", ziel: "1100", rueckfrage: null });
    expect(von("K1")).toMatchObject({ aktion: "sammelkonto", ziel: "2000", rueckfrage: null });
    expect(von("1120")).toMatchObject({ aktion: "anlegen", ziel: "1120", gruppe: "114 Übrige kurzfristige Forderungen", rueckfrage: null });
    expect(von("2202")).toMatchObject({ aktion: "anlegen", gruppe: "220 Übrige kurzfristige Verbindlichkeiten", rueckfrage: null });
    expect(von("6585")).toMatchObject({ aktion: "anlegen", gruppe: "65 Verwaltungs- und Informatikaufwand", rueckfrage: null });
    // 2970 liegt in Banana in der Untergruppe 297, im Rahmen in 290: gleiche Hauptgruppe, keine Rückfrage
    expect(von("2970").rueckfrage).toBeNull();
    // Rückfragen: Gruppe 109 gibt es im Rahmen nicht; 6950 ist in Banana Ertrag, im Rahmen (hier) Aufwand
    expect(von("1091").rueckfrage).toMatch(/Keine passende Gruppe/);
    expect(von("6950").rueckfrage).toMatch(/In Banana ertrag, im KMU-Kontenrahmen aufwand/);
    expect(z.filter((x) => x.rueckfrage).map((x) => x.quelle.nummer)).toEqual(["1091", "6950"]);
  });

  it("Entscheide lösen Rückfragen; Weglassen nur ohne Eröffnung; Zuordnen nur auf bekannte Konten", () => {
    const z = zuordnungVorschlagen(konten, RAHMEN, {
      "1091": { aktion: "anlegen", gruppe: "100 Flüssige Mittel" },
      "6950": { aktion: "anlegen" },
      "1025": { aktion: "zuordnen", ziel: "1020" },
    });
    expect(z.filter((x) => x.rueckfrage).map((x) => x.quelle.nummer)).toEqual(["6950"]); // gibt es schon als Aufwand
    const z2 = zuordnungVorschlagen(konten, RAHMEN, { "6950": { aktion: "zuordnen", ziel: "6950" }, "1091": { aktion: "weglassen" }, "1120": { aktion: "weglassen" }, "1000": { aktion: "zuordnen", ziel: "1010" } });
    const rf = Object.fromEntries(z2.filter((x) => x.rueckfrage).map((x) => [x.quelle.nummer, x.rueckfrage]));
    expect(Object.keys(rf)).toEqual(["1000", "1120"]);
    expect(rf["1120"]).toMatch(/Eröffnungssaldo/);
    expect(rf["1000"]).toMatch(/1010 gibt es/);
  });
});

describe("K8 Saldovorträge und Abstimmung (AK2)", () => {
  const konten = bananaExportLesen(datei("banana-excel-muster.xml")).konten;
  const z = zuordnungVorschlagen(konten, RAHMEN, { "1091": { aktion: "anlegen", gruppe: "100 Flüssige Mittel" }, "6950": { aktion: "zuordnen", ziel: "6950" } });

  it("Vortrag geht auf; Debitoren und Kreditoren summiert auf die Sammelkonten; Erfolgskonten ohne Vortrag", () => {
    const v = saldovortrag(z);
    expect(v).toMatchObject({ summeSoll: "23135.35", summeHaben: "23135.35", differenz: "0.00" });
    expect(v.zeilen).toContainEqual({ nummer: "1100", seite: "S", betrag: "3200.00" });
    expect(v.zeilen).toContainEqual({ nummer: "2000", seite: "H", betrag: "1150.00" });
    expect(v.zeilen).toContainEqual({ nummer: "2970", seite: "H", betrag: "643.25" });
    expect(v.zeilen.some((x) => x.nummer.startsWith("3") || x.nummer.startsWith("6"))).toBe(false);
  });

  it("Abstimmung markiert jede Differenz", () => {
    const v = saldovortrag(z);
    const gebucht = new Map(v.zeilen.map((x) => [x.nummer, x.seite === "S" ? x.betrag : `-${x.betrag}`]));
    expect(abstimmen(z, (n) => gebucht.get(n) ?? "0.00").differenzen).toBe(0);
    gebucht.set("1020", "12450.30");
    const a = abstimmen(z, (n) => gebucht.get(n) ?? "0.00");
    expect(a.differenzen).toBe(1);
    expect(a.konten.find((x) => x.nummer === "1020")).toMatchObject({ quelle: "12450.35", rebell: "12450.30", differenz: "-0.05" });
    expect(a.konten.find((x) => x.nummer === "1100")!.quellKonten).toEqual(["1100", "D1", "D2"]);
  });
});
