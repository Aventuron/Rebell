import { describe, expect, it } from "vitest";
import { FachFehler, pruefeZahlungsbedingung, type ZahlungsbedingungEingabe } from "./index.js";

const basis: ZahlungsbedingungEingabe = { kuerzel: "30N", bezeichnung: "30 Tage netto", tageNetto: 30 };
const fehlerVon = (e: ZahlungsbedingungEingabe) => {
  try {
    pruefeZahlungsbedingung(e);
    return null;
  } catch (f) {
    return f instanceof FachFehler ? f.code : "anderer";
  }
};

describe("F10: Zahlungsbedingungen (Prüfung vor dem Speichern; die Datenbank prüft dasselbe)", () => {
  it("lässt übliche Bedingungen zu", () => {
    expect(fehlerVon(basis)).toBeNull();
    expect(fehlerVon({ ...basis, skonto: [{ tage: 10, prozent: "2.00" }, { tage: 20, prozent: "1.00" }] })).toBeNull();
    expect(fehlerVon({ ...basis, tageNetto: 0, vorauszahlung: true })).toBeNull();
    expect(fehlerVon({ ...basis, tageNetto: 90, raten: [{ prozent: "33.33", tage: 30 }, { prozent: "33.33", tage: 60 }, { prozent: "33.34", tage: 90 }] })).toBeNull();
  });
  it("AK1: Raten müssen genau 100 % ergeben", () => {
    expect(fehlerVon({ ...basis, raten: [{ prozent: "50.00", tage: 30 }, { prozent: "49.99", tage: 60 }] })).toBe("zahlungsbedingung_ungueltig");
    expect(fehlerVon({ ...basis, raten: [{ prozent: "50.00", tage: 30 }, { prozent: "50.01", tage: 60 }] })).toBe("zahlungsbedingung_ungueltig");
  });
  it("Raten mit aufsteigender Fälligkeit, höchstens 12", () => {
    expect(fehlerVon({ ...basis, raten: [{ prozent: "50.00", tage: 60 }, { prozent: "50.00", tage: 30 }] })).toBe("zahlungsbedingung_ungueltig");
    expect(fehlerVon({ ...basis, raten: Array.from({ length: 13 }, (_, i) => ({ prozent: i === 0 ? "4.00" : "8.00", tage: i + 1 })) })).toBe("zahlungsbedingung_ungueltig");
  });
  it("AK2: Skonto Stufe 2 später als Stufe 1, Satz zwischen 0 und 100 %", () => {
    expect(fehlerVon({ ...basis, skonto: [{ tage: 20, prozent: "2.00" }, { tage: 10, prozent: "1.00" }] })).toBe("zahlungsbedingung_ungueltig");
    expect(fehlerVon({ ...basis, skonto: [{ tage: 10, prozent: "2.00" }, { tage: 10, prozent: "1.00" }] })).toBe("zahlungsbedingung_ungueltig");
    expect(fehlerVon({ ...basis, skonto: [{ tage: 10, prozent: "0.00" }] })).toBe("zahlungsbedingung_ungueltig");
    expect(fehlerVon({ ...basis, skonto: [{ tage: 10, prozent: "100.00" }] })).toBe("zahlungsbedingung_ungueltig");
    expect(fehlerVon({ ...basis, skonto: [{ tage: 10, prozent: "1.00" }, { tage: 20, prozent: "2.00" }] })).toBe("zahlungsbedingung_ungueltig");
  });
  it("Skonto innerhalb der Zahlungsfrist; Vorauszahlung sofort und ohne Skonto", () => {
    expect(fehlerVon({ ...basis, skonto: [{ tage: 40, prozent: "2.00" }] })).toBe("zahlungsbedingung_ungueltig");
    expect(fehlerVon({ ...basis, vorauszahlung: true })).toBe("zahlungsbedingung_ungueltig");
  });
});
