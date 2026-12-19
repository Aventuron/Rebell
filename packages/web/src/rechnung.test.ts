import { describe, expect, it } from "vitest";
import type { RechnungLesung, RechnungZeile } from "./api.js";
import { betraegeSumme, fundstelleSuchen, lesungZumFeld, rechnungBetragLesen, zeileRechnen } from "./rechnung.js";

const z = (mehr: Partial<RechnungZeile>): RechnungZeile => ({ konto: null, text: null, netto: null, mwstCode: null, mwst: null, brutto: null, kostenstelle: null, ...mehr });

describe("Kontierungszeile rechnen", () => {
  it("Beträge lesen: Tausenderzeichen, Komma, negativ, null; ungültig ergibt null", () => {
    expect(["100", "1'234.5", "-12,30", "0", " 49.90 ", "abc", "", "1.234"].map(rechnungBetragLesen)).toEqual(["100.00", "1234.50", "-12.30", "0.00", "49.90", null, null, null]);
  });

  it("AK19: Netto eingeben: MWST und Brutto werden gerechnet (kaufmännisch auf Rappen; 8.1 %, 2.6 %, 3.8 %)", () => {
    expect(zeileRechnen(z({ netto: "185.00" }), "netto", "3.8")).toMatchObject({ mwst: "7.03", brutto: "192.03" });
    expect(zeileRechnen(z({ netto: "100.00" }), "netto", "8.1")).toMatchObject({ netto: "100.00", mwst: "8.10", brutto: "108.10" });
    expect(zeileRechnen(z({ netto: "58.79" }), "netto", "8.1")).toMatchObject({ mwst: "4.76", brutto: "63.55" });
    expect(zeileRechnen(z({ netto: "-20.00" }), "netto", "2.6")).toMatchObject({ mwst: "-0.52", brutto: "-20.52" });
  });

  it("Brutto eingeben: Netto und MWST werden gerechnet", () => {
    expect(zeileRechnen(z({ brutto: "108.10" }), "brutto", "8.1")).toMatchObject({ netto: "100.00", mwst: "8.10", brutto: "108.10" });
    expect(zeileRechnen(z({ brutto: "550.00" }), "brutto", "8.1")).toMatchObject({ netto: "508.79", mwst: "41.21" });
  });

  it("MWST-Betrag der Rechnung überschreibt den gerechneten; Brutto folgt", () => {
    expect(zeileRechnen(z({ netto: "100.00", mwst: "8.15", brutto: "108.10" }), "mwst", "8.1")).toMatchObject({ netto: "100.00", mwst: "8.15", brutto: "108.15" });
  });

  it("Code wechseln: rechnet ab Netto neu; ohne Code oder Satz 0 ist Brutto gleich Netto", () => {
    expect(zeileRechnen(z({ netto: "100.00", mwst: "8.10", brutto: "108.10" }), "mwstCode", "2.6")).toMatchObject({ mwst: "2.60", brutto: "102.60" });
    expect(zeileRechnen(z({ netto: "100.00", mwst: "8.10", brutto: "108.10" }), "mwstCode", null)).toMatchObject({ netto: "100.00", mwst: null, brutto: "100.00" });
    expect(zeileRechnen(z({ brutto: "50.00" }), "brutto", "0")).toMatchObject({ netto: "50.00", mwst: "0.00", brutto: "50.00" });
    expect(zeileRechnen(z({ brutto: "108.10" }), "mwstCode", "8.1")).toMatchObject({ netto: "100.00", mwst: "8.10" });
  });

  it("Summe der Zeilen", () => {
    expect(betraegeSumme(["486.45", "63.55", null, "-0.02"])).toBe("549.98");
  });
});

describe("Confidence und Fundstelle", () => {
  const l = (mehr: Partial<RechnungLesung>): RechnungLesung => ({ feld: "iban", position: null, nr: 0, wert: "CH93", wortlaut: null, seite: 1, quelle: "agent", agent: "iban", confidenceAgent: "hoch", confidence: "hoch", grund: null, nichtGelesen: false, ...mehr });

  it("Lesung zum Feld: Agent vor QR-Code; QR-Marke, wenn der QR-Code den Wert trägt; nur QR-Code: dessen Lesung", () => {
    const beide = [l({ quelle: "qr", confidence: "sehr_hoch", agent: null }), l({ confidence: "sehr_hoch" })];
    expect(lesungZumFeld(beide, "iban")).toMatchObject({ lesung: { quelle: "agent" }, qr: true });
    expect(lesungZumFeld([beide[0]!], "iban")).toMatchObject({ lesung: { quelle: "qr" }, qr: true });
    expect(lesungZumFeld([l({ wert: null, nichtGelesen: true })], "iban")).toMatchObject({ lesung: { nichtGelesen: true }, qr: false });
    expect(lesungZumFeld(beide, "bic")).toBeNull();
    expect(lesungZumFeld([l({ feld: "pos_inhalt", position: 2 })], "pos_inhalt", 2)).not.toBeNull();
  });

  it("Fundstelle: Wortlaut über mehrere Textstücke, ohne Rücksicht auf Leerzeichen; anteilige Breite", () => {
    const stuecke = [
      { text: "Rechnung Nr.", x: 10, y: 100, breite: 60, hoehe: 12 },
      { text: " 2612", x: 72, y: 100, breite: 40, hoehe: 12 },
      { text: "01", x: 112, y: 100, breite: 20, hoehe: 12 },
      { text: "Datum 01.12.2026", x: 10, y: 120, breite: 160, hoehe: 12 },
    ];
    expect(fundstelleSuchen(stuecke, "261201")).toEqual([{ x: 72, y: 100, breite: 40, hoehe: 12 }, { x: 112, y: 100, breite: 20, hoehe: 12 }]);
    const [datum] = fundstelleSuchen(stuecke, "01.12.2026");
    expect([Math.round(datum!.x), datum!.y, Math.round(datum!.breite)]).toEqual([63, 120, 107]);
    expect(fundstelleSuchen(stuecke, "RECHNUNG  NR. 2612 01")).toHaveLength(3);
    expect(fundstelleSuchen(stuecke, "Offerte")).toEqual([]);
    expect(fundstelleSuchen(stuecke, "1")).toEqual([]);
  });
});
