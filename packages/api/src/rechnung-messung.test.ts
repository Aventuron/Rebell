import { describe, expect, it } from "vitest";
import { messberichtText, rechnungMessen, type GemesseneLesung, type RechnungSoll } from "./rechnung-messung.js";

const l = (feld: string, wert: string | null, mehr: Partial<GemesseneLesung> = {}): GemesseneLesung => ({
  feld, position: null, nr: 0, wert, quelle: "agent", agent: feld, confidence: "hoch", nichtGelesen: false, ...mehr,
});

describe("AK28: Messung der Atomic-Agents", () => {
  const soll: RechnungSoll = {
    kopf: {
      rechnungsnummer: "R-2026-501",
      bruttobetrag: "1216.20",
      iban: ["CH3500790016931234567", "CH5700781612345678901"],
      bic: null,
      rechnungsinhalt: { enthaelt: "kopierpapier" },
      lieferant_name: "Papeterie Zumstein AG",
    },
    positionen: [{ pos_bezeichnung: "Kopierpapier A4", pos_nettobetrag: "90.00" }, { pos_bezeichnung: "Toner schwarz", pos_nettobetrag: "110.00" }],
  };

  it("richtig: ohne Rücksicht auf Gross- und Kleinschreibung, Leerzeichen und Tausenderzeichen; Mehrfachwerte ohne Reihenfolge", () => {
    const e = rechnungMessen("a.pdf", soll, [
      l("rechnungsnummer", "r-2026-501"),
      l("bruttobetrag", "1'216.2"),
      l("iban", "CH57 0078 1612 3456 7890 1", { nr: 1 }),
      l("iban", "CH3500790016931234567", { nr: 2 }),
      l("bic", null),
      l("rechnungsinhalt", "Büromaterial: Kopierpapier und Toner"),
      l("lieferant_name", "Papeterie  Zumstein AG"),
      l("position_wortlaut", "…", { position: 1, agent: "positionen_abgrenzen" }),
      l("position_wortlaut", "…", { position: 2, agent: "positionen_abgrenzen" }),
      l("pos_bezeichnung", "Kopierpapier A4", { position: 1 }),
      l("pos_bezeichnung", "Toner schwarz", { position: 2 }),
      l("pos_nettobetrag", "90.00", { position: 1 }),
      l("pos_nettobetrag", "110.00", { position: 2 }),
    ]);
    expect(e.map((x) => x.urteil)).toEqual(Array(11).fill("richtig"));
    expect(e.find((x) => x.feld === "position_wortlaut")).toMatchObject({ agent: "positionen_abgrenzen", soll: "2 Positionen", ist: "2 Positionen" });
  });

  it("falsch, fehlt (nicht gefunden), zuviel (erfunden) und nicht gelesen (Agent ausgefallen) sind getrennt", () => {
    const e = rechnungMessen("a.pdf", soll, [
      l("rechnungsnummer", "R-2026-510"),
      l("bruttobetrag", null),
      l("iban", "CH3500790016931234567", { nr: 1 }),
      l("bic", "POFICHBEXXX"),
      l("lieferant_name", null, { nichtGelesen: true }),
      l("pos_bezeichnung", "Kopierpapier A4", { position: 1 }),
    ]);
    const urteil = (feld: string, position: number | null = null) => e.find((x) => x.feld === feld && x.position === position)?.urteil;
    expect(urteil("rechnungsnummer")).toBe("falsch");
    expect(urteil("bruttobetrag")).toBe("fehlt");
    expect(urteil("iban")).toBe("falsch");
    expect(urteil("bic")).toBe("zuviel");
    expect(urteil("lieferant_name")).toBe("nicht_gelesen");
    // der zuständige Agent hat gar nichts geliefert
    expect(urteil("rechnungsinhalt")).toBe("nicht_gelesen");
    expect(urteil("position_wortlaut")).toBe("falsch");
    expect(urteil("pos_bezeichnung", 2)).toBe("fehlt");
  });

  it("Werte des QR-Codes und gerechnete Werte zählen nicht: gemessen wird der Agent", () => {
    const e = rechnungMessen("a.pdf", { kopf: { iban: ["CH3500790016931234567"] }, positionen: [] }, [
      l("iban", "CH3500790016931234567", { quelle: "qr", agent: null }),
      l("iban", "CH0000000000000000000", { nr: 1 }),
    ]);
    expect(e.find((x) => x.feld === "iban")?.urteil).toBe("falsch");
  });

  it("ohne Angabe zu den Positionen werden Abgrenzen und Positionsfelder nicht gemessen", () => {
    expect(rechnungMessen("a.pdf", { kopf: { waehrung: "CHF" } }, [l("waehrung", "CHF"), l("position_wortlaut", "x", { position: 1 })]).map((x) => x.feld)).toEqual(["waehrung"]);
  });

  it("Bericht: Trefferquote je Atomic-Agent, Verlässlichkeit je Confidence und die Abweichungen im Einzelnen", () => {
    const e = [
      ...rechnungMessen("a.pdf", { kopf: { rechnungsnummer: "1", waehrung: "CHF" }, positionen: [] }, [l("rechnungsnummer", "1", { confidence: "sehr_hoch" }), l("waehrung", "EUR", { confidence: "mittel" })]),
      ...rechnungMessen("b.pdf", { kopf: { rechnungsnummer: "2", waehrung: "CHF" }, positionen: [] }, [l("rechnungsnummer", "3"), l("waehrung", "CHF")]),
    ];
    const text = messberichtText(e, { titel: "Messung Test", modell: "claude-haiku-5-5", anweisungen: "s16-1" });
    expect(text).toContain("| rechnungsnummer | 2 | 1 | 1 | 0 | 0 | 0 | 50 % |");
    expect(text).toContain("| waehrung | 2 | 1 | 1 | 0 | 0 | 0 | 50 % |");
    expect(text).toContain("| Gesamt | 6 | 4 | 2 | 0 | 0 | 0 | 67 % |");
    expect(text).toContain("| Sehr hoch | 1 | 1 | 100 % |");
    expect(text).toContain("| b.pdf | rechnungsnummer |  | 2 | 3 | falsch | Hoch |");
    expect(text).toContain("2 Rechnungen");
  });
});
