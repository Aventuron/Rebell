import { describe, expect, it } from "vitest";
import { LAENDER, ibanAnzeigen, landName, partnerSuche } from "./partner.js";

describe("Geschäftspartner: Hilfen der Seite", () => {
  it("Länder: Schweiz und Nachbarn zuerst, jeder Code einmal, Namen in Schweizer Schreibweise", () => {
    expect(LAENDER.slice(0, 6)).toEqual(["CH", "LI", "DE", "AT", "FR", "IT"]);
    expect(new Set(LAENDER).size).toBe(LAENDER.length);
    expect(LAENDER.every((l) => /^[A-Z]{2}$/.test(l))).toBe(true);
    expect(landName("CH")).toBe("Schweiz");
    expect(landName("li")).toBe("Liechtenstein");
  });

  it("IBAN in Vierergruppen", () => {
    expect(ibanAnzeigen("CH9300762011623852957")).toBe("CH93 0076 2011 6238 5295 7");
    expect(ibanAnzeigen("DE89 3704 0044 0532 0130 00")).toBe("DE89 3704 0044 0532 0130 00");
  });

  it("AK1: Suche findet Nummer, Name, Vorname, Ort, UID und E-Mail", () => {
    const p = { nummer: 1004, anzeigename: "Meier Anna", name: "Meier", vorname: "Anna", ort: "Zürich", uid: "CHE-112.318.907", email: "anna@meier.example" };
    for (const s of ["", "1004", "meier", "ANNA", "zür", "112.318", "meier.example", " meier anna "]) expect(partnerSuche(p, s), s).toBe(true);
    for (const s of ["1005", "Basel", "keller"]) expect(partnerSuche(p, s), s).toBe(false);
    expect(partnerSuche({ ...p, vorname: null, ort: null, uid: null, email: null }, "zür")).toBe(false);
  });
});
