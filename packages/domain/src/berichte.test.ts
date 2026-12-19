/** Prüffälle F8: Bilanz ausgeglichen, Saldenliste null, Gliederung nach OR 959a/959b */
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { bilanzErstellen, ergebnisAus, erfolgsrechnungErstellen, kontoauszugErstellen, saldenlisteErstellen, stelle, type KontoauszugBewegung, type KontoSaldo } from "./index.js";

const KONTEN: Omit<KontoSaldo, "soll" | "haben">[] = [
  { nummer: "1000", bezeichnung: "Kasse", art: "aktiv", gruppe: "100 Flüssige Mittel" },
  { nummer: "1020", bezeichnung: "Bank", art: "aktiv", gruppe: "100 Flüssige Mittel" },
  { nummer: "1100", bezeichnung: "Forderungen", art: "aktiv", gruppe: "110 Forderungen aus Lieferungen und Leistungen" },
  { nummer: "1170", bezeichnung: "Vorsteuer", art: "aktiv", gruppe: "114 Übrige kurzfristige Forderungen" },
  { nummer: "1109", bezeichnung: "Delkredere", art: "passiv", gruppe: "110 Forderungen aus Lieferungen und Leistungen" },
  { nummer: "1510", bezeichnung: "Mobiliar", art: "aktiv", gruppe: "150 Mobile Sachanlagen" },
  { nummer: "2000", bezeichnung: "Kreditoren", art: "passiv", gruppe: "200 Verbindlichkeiten aus Lieferungen und Leistungen" },
  { nummer: "2200", bezeichnung: "Umsatzsteuer", art: "passiv", gruppe: "220 Übrige kurzfristige Verbindlichkeiten" },
  { nummer: "2450", bezeichnung: "Darlehen", art: "passiv", gruppe: "240 Langfristige verzinsliche Verbindlichkeiten" },
  { nummer: "2800", bezeichnung: "Stammkapital", art: "passiv", gruppe: "280 Grund-, Gesellschafter- oder Stiftungskapital" },
  { nummer: "2980", bezeichnung: "Eigene Anteile", art: "passiv", gruppe: "290 Reserven und Jahresgewinn oder Jahresverlust" },
  { nummer: "3400", bezeichnung: "Dienstleistungserlöse", art: "ertrag", gruppe: "34 Dienstleistungserlöse" },
  { nummer: "4400", bezeichnung: "Bezogene Dienstleistungen", art: "aufwand", gruppe: "44 Aufwand für bezogene Dienstleistungen" },
  { nummer: "5000", bezeichnung: "Löhne", art: "aufwand", gruppe: "50 Lohnaufwand" },
  { nummer: "6000", bezeichnung: "Miete", art: "aufwand", gruppe: "60 Raumaufwand" },
  { nummer: "6800", bezeichnung: "Abschreibungen", art: "aufwand", gruppe: "68 Abschreibungen und Wertberichtigungen" },
  { nummer: "6950", bezeichnung: "Finanzertrag", art: "ertrag", gruppe: "69 Finanzaufwand und Finanzertrag" },
  { nummer: "8900", bezeichnung: "Direkte Steuern", art: "aufwand", gruppe: "89 Direkte Steuern" },
];

/** Bucht zufällige, ausgeglichene Buchungen (in Rappen) und liefert die Kontosalden */
function salden(buchungen: { soll: number; haben: number; rappen: bigint }[]): KontoSaldo[] {
  const s = KONTEN.map(() => ({ soll: 0n, haben: 0n }));
  for (const b of buchungen) {
    s[b.soll]!.soll += b.rappen;
    s[b.haben]!.haben += b.rappen;
  }
  const chf = (r: bigint) => `${r / 100n}.${String(r % 100n).padStart(2, "0")}`;
  return KONTEN.map((k, i) => ({ ...k, soll: chf(s[i]!.soll), haben: chf(s[i]!.haben) }));
}

const buchung = fc.record({
  soll: fc.integer({ min: 0, max: KONTEN.length - 1 }),
  haben: fc.integer({ min: 0, max: KONTEN.length - 1 }),
  rappen: fc.bigInt({ min: 1n, max: 100_000_000n }),
});

describe("F8 AK1/AK2: Bilanz ausgeglichen, Saldenliste null (Zufallsfälle)", () => {
  it("in 100 % von 2000 Zufallsfällen: Aktiven = Passiven (mit Gewinn oder Verlust) und Saldenliste = 0", () => {
    fc.assert(
      fc.property(fc.array(buchung, { minLength: 1, maxLength: 60 }), fc.boolean(), (bs, einzelfirma) => {
        const ks = salden(bs);
        const sl = saldenlisteErstellen(ks);
        expect(sl.summeSaldo).toBe("0.00");
        expect(sl.summeSoll).toBe(sl.summeHaben);
        const b = bilanzErstellen(ks, { laufend: ergebnisAus(ks), vorjahre: "0.00" }, einzelfirma);
        expect(b.summeAktiven).toBe(b.summePassiven);
        expect(b.nichtZugeordnet).toEqual([]);
        // Gewinn in der Bilanz = Ergebnis der Erfolgsrechnung
        expect(erfolgsrechnungErstellen(ks).ergebnis).toBe(b.gewinnLaufend);
      }),
      { numRuns: 2000 },
    );
  });

  it("Gewinn aus Vorjahren und laufendem Jahr getrennt, Summe bleibt ausgeglichen", () => {
    const vorjahr = salden([{ soll: 1, haben: 11, rappen: 500_000n }]); // Erlös 5000 im Vorjahr
    const jahr = salden([{ soll: 14, haben: 1, rappen: 120_000n }]); // Miete 1200 im laufenden Jahr
    const gesamt = salden([{ soll: 1, haben: 11, rappen: 500_000n }, { soll: 14, haben: 1, rappen: 120_000n }]);
    const b = bilanzErstellen(gesamt, { laufend: ergebnisAus(jahr), vorjahre: ergebnisAus(vorjahr) });
    expect(b.gewinnVorjahre).toBe("5000.00");
    expect(b.gewinnLaufend).toBe("-1200.00");
    expect(b.summeAktiven).toBe("3800.00");
    expect(b.summePassiven).toBe("3800.00");
  });
});

describe("F8 AK3: Gliederung nach OR 959a und 959b", () => {
  it("Bilanzpositionen in der Reihenfolge des Gesetzes", () => {
    const ks = salden([
      { soll: 1, haben: 9, rappen: 2_000_000n }, // Bank an Stammkapital 20 000
      { soll: 5, haben: 1, rappen: 300_000n }, // Mobiliar
      { soll: 2, haben: 11, rappen: 1_000_000n }, // Forderung an Erlös
      { soll: 15, haben: 5, rappen: 60_000n }, // Abschreibung
    ]);
    const b = bilanzErstellen(ks, { laufend: ergebnisAus(ks), vorjahre: "0.00" });
    expect(b.aktiven.map((a) => [a.abschnitt, a.positionen.map((p) => p.position)])).toEqual([
      ["Umlaufvermögen", ["Flüssige Mittel und kurzfristig gehaltene Aktiven mit Börsenkurs", "Forderungen aus Lieferungen und Leistungen"]],
      ["Anlagevermögen", ["Sachanlagen"]],
    ]);
    expect(b.passiven.find((a) => a.abschnitt === "Eigenkapital")!.positionen.map((p) => [p.position, p.betrag])).toEqual([
      ["Grund-, Gesellschafter- oder Stiftungskapital", "20000.00"],
      ["Freiwillige Gewinnreserven oder kumulierte Verluste", "9400.00"],
    ]);
    // Detail nach Kontengruppen
    expect(b.aktiven[1]!.positionen[0]!.gruppen[0]).toMatchObject({ gruppe: "150 Mobile Sachanlagen", betrag: "2400.00" });
  });

  it("Delkredere (Passivkonto im Aktivbereich) mindert die Forderungen", () => {
    const ks = salden([{ soll: 2, haben: 11, rappen: 100_000n }, { soll: 15, haben: 4, rappen: 5_000n }]);
    const b = bilanzErstellen(ks, { laufend: ergebnisAus(ks), vorjahre: "0.00" });
    expect(b.aktiven[0]!.positionen.find((p) => p.position.startsWith("Forderungen"))!.betrag).toBe("950.00");
    expect(b.summeAktiven).toBe(b.summePassiven);
  });

  it("Erfolgsrechnung im Gesamtkostenverfahren: Positionen in der Reihenfolge von OR 959b Abs. 2", () => {
    const ks = salden([
      { soll: 2, haben: 11, rappen: 1_000_000n },
      { soll: 12, haben: 1, rappen: 200_000n },
      { soll: 13, haben: 1, rappen: 400_000n },
      { soll: 14, haben: 1, rappen: 150_000n },
      { soll: 1, haben: 16, rappen: 1_000n },
      { soll: 17, haben: 1, rappen: 30_000n },
    ]);
    const er = erfolgsrechnungErstellen(ks);
    expect(er.positionen.map((p) => [p.position, p.betrag])).toEqual([
      ["Nettoerlöse aus Lieferungen und Leistungen", "10000.00"],
      ["Materialaufwand", "-2000.00"],
      ["Personalaufwand", "-4000.00"],
      ["Übriger betrieblicher Aufwand", "-1500.00"],
      ["Finanzaufwand und Finanzertrag", "10.00"],
      ["Direkte Steuern", "-300.00"],
    ]);
    expect(er.ergebnis).toBe("2210.00");
  });

  it("Zuordnung über die Kontonummer, auch bei fünf- oder sechsstelligen Konten", () => {
    expect(stelle({ nummer: "10200", art: "aktiv" })?.position).toBe("Flüssige Mittel und kurzfristig gehaltene Aktiven mit Börsenkurs");
    expect(stelle({ nummer: "6800", art: "aufwand" })?.position).toBe("Abschreibungen und Wertberichtigungen auf Positionen des Anlagevermögens");
    expect(stelle({ nummer: "9200", art: "passiv" })).toBeNull();
  });
});

describe("Sprint 15 Kontoauszug", () => {
  const z = (seite: "S" | "H", b: string, mehr: Partial<KontoauszugBewegung> = {}): KontoauszugBewegung => ({ buchungId: "b", datum: "2026-01-01", belegnummer: null, text: "", gegenkonto: null, mwstCode: null, kostenstelle: null, seite, betrag: b, storniert: false, storno: false, ...mehr });

  it("AK7: laufender Saldo = Anfangssaldo plus Soll minus Haben; Umsatz und Endsaldo", () => {
    const a = kontoauszugErstellen("1000.00", [z("H", "250.50"), z("S", "100.00"), z("H", "1000.00")]);
    expect(a.zeilen.map((x) => [x.soll, x.haben, x.saldo])).toEqual([
      [null, "250.50", "749.50"],
      ["100.00", null, "849.50"],
      [null, "1000.00", "-150.50"],
    ]);
    expect(a).toMatchObject({ anfangssaldo: "1000.00", summeSoll: "100.00", summeHaben: "1250.50", umsatz: "-1150.50", endsaldo: "-150.50" });
  });

  it("AK16: ohne Bewegungen ist der Endsaldo der Anfangssaldo", () => {
    expect(kontoauszugErstellen("-42.10", [])).toEqual({ anfangssaldo: "-42.10", zeilen: [], summeSoll: "0.00", summeHaben: "0.00", umsatz: "0.00", endsaldo: "-42.10" });
  });

  it("rechnet ohne Rundungsfehler (0.10 + 0.20) und reicht die übrigen Angaben durch", () => {
    const a = kontoauszugErstellen("0.00", [z("S", "0.10", { storniert: true }), z("S", "0.20", { storno: true, gegenkonto: { nummer: "1020", bezeichnung: "Bank" } })]);
    expect(a.endsaldo).toBe("0.30");
    expect(a.zeilen[0]).toMatchObject({ storniert: true, storno: false, gegenkonto: null });
    expect(a.zeilen[1]).toMatchObject({ storno: true, gegenkonto: { nummer: "1020", bezeichnung: "Bank" } });
  });
});
