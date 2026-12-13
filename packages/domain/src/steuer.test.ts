/**
 * Sprint 11 «Mehrwertsteuer»: Steuer aus dem MWST-Code rechnen (Tabelle «So wird gebucht» im Vorschlag).
 */
import { describe, expect, it } from "vitest";
import { steuerzeilenRechnen, satzAnzeigen, type SteuerCode, type SteuerEingabe, type SteuerZeile } from "./steuer.js";

const code = (kuerzel: string, satz: string, typ: SteuerCode["typ"], betragsart: SteuerCode["betragsart"], kontoId: string | null, gegenkontoId: string | null = null): SteuerCode =>
  ({ id: kuerzel, kuerzel, satz, typ, betragsart, kontoId, gegenkontoId });
const CODES = new Map(
  [
    code("IB81", "8.10", "vorsteuer", "inklusive", "1171"),
    code("V81", "8.10", "umsatzsteuer", "inklusive", "2200"),
    code("VS81", "8.10", "umsatzsteuer", "inklusive", "2200"),
    code("X81", "8.10", "vorsteuer", "exklusive", "1170"),
    code("B81", "8.10", "bezugsteuer", "exklusive", "2200", "1171"),
    code("B81-O", "8.10", "bezugsteuer", "exklusive", "2200"),
    code("F1050", "100.00", "andere", "steuerbetrag", "1171"),
    code("V0", "0.00", "umsatzsteuer", "exklusive", "2200"),
    code("S1", "6.20", "umsatzsteuer", "ohne", "2200"),
  ].map((c) => [c.id, c]),
);
const z = (kontoId: string, seite: "S" | "H", betrag: string, mwstCodeId?: string, mwstBetrag?: string): SteuerEingabe =>
  ({ kontoId, seite, betrag, ...(mwstCodeId ? { mwstCodeId } : {}), ...(mwstBetrag ? { mwstBetrag } : {}) });
const kurz = (zeilen: SteuerZeile[]) => zeilen.map((x) => `${x.seite} ${x.kontoId} ${x.betrag}`);
const summe = (zeilen: SteuerZeile[], seite: "S" | "H") => zeilen.filter((x) => x.seite === seite).reduce((s, x) => s + Math.round(Number(x.betrag) * 100), 0);

describe("Steuer aus dem MWST-Code", () => {
  it("inklusive, Vorsteuer: 108.10 wird 100.00 und 8.10 auf dem Vorsteuerkonto", () => {
    const r = steuerzeilenRechnen([z("6500", "S", "108.10", "IB81"), z("1020", "H", "108.10")], CODES);
    expect(kurz(r)).toEqual(["S 6500 100.00", "H 1020 108.10", "S 1171 8.10"]);
    expect(r[0]).toMatchObject({ mwstBetrag: "8.10", mwstGerechnet: "8.10", mwstEingabe: "108.10" });
    expect(r[2]).toMatchObject({ mwstCodeId: "IB81", mwstBezugZeile: 1, text: "Steuer IB81 8.1%" });
  });

  it("inklusive, Umsatzsteuer: Steuer im Haben des Umsatzsteuerkontos", () => {
    const r = steuerzeilenRechnen([z("1020", "S", "1081.00"), z("3400", "H", "1081.00", "V81")], CODES);
    expect(kurz(r)).toEqual(["S 1020 1081.00", "H 3400 1000.00", "H 2200 81.00"]);
    expect(r[2]!.mwstBezugZeile).toBe(2);
  });

  it("Skonto: die Steuerzeile steht auf der Seite der Zeile mit dem Code", () => {
    const r = steuerzeilenRechnen([z("3800", "S", "21.62", "VS81"), z("1100", "H", "21.62")], CODES);
    expect(kurz(r)).toEqual(["S 3800 20.00", "H 1100 21.62", "S 2200 1.62"]);
  });

  it("exklusive: die Steuer kommt dazu", () => {
    const r = steuerzeilenRechnen([z("4200", "S", "100.00", "X81"), z("2000", "H", "108.10")], CODES);
    expect(kurz(r)).toEqual(["S 4200 100.00", "H 2000 108.10", "S 1170 8.10"]);
    expect(summe(r, "S")).toBe(summe(r, "H"));
  });

  it("Bezugsteuer mit Vorsteuerkonto: geschuldete Steuer im Haben, Vorsteuer im Soll, Aufwand unverändert", () => {
    const r = steuerzeilenRechnen([z("4400", "S", "1000.00", "B81"), z("2000", "H", "1000.00")], CODES);
    expect(kurz(r)).toEqual(["S 4400 1000.00", "H 2000 1000.00", "H 2200 81.00", "S 1171 81.00"]);
    expect(r[2]!.text).toBe("Bezugsteuer B81 8.1%");
    expect(r[3]!.text).toBe("Vorsteuer auf Bezugsteuer B81 8.1%");
    expect(summe(r, "S")).toBe(summe(r, "H"));
  });

  it("Bezugsteuer ohne Vorsteuerkonto: die Steuer erhöht den Aufwand", () => {
    const r = steuerzeilenRechnen([z("4400", "S", "1000.00", "B81-O"), z("2000", "H", "1000.00")], CODES);
    expect(kurz(r)).toEqual(["S 4400 1081.00", "H 2000 1000.00", "H 2200 81.00"]);
    expect(r[0]).toMatchObject({ mwstBetrag: "81.00", mwstEingabe: "1000.00" });
  });

  it("Steuerbetrag: die Zeile lautet auf das Konto des Codes, der ganze Betrag ist Steuer, keine Steuerzeile", () => {
    const r = steuerzeilenRechnen([z("1171", "S", "250.00", "F1050"), z("2210", "H", "250.00")], CODES);
    expect(kurz(r)).toEqual(["S 1171 250.00", "H 2210 250.00"]);
    expect(r[0]).toMatchObject({ mwstBetrag: "250.00", mwstGerechnet: "250.00" });
    expect(() => steuerzeilenRechnen([z("6500", "S", "250.00", "F1050")], CODES)).toThrow(/mwst_konto_falsch/);
  });

  it("Satz 0%: keine Steuerzeile, Steuerbetrag 0.00", () => {
    const r = steuerzeilenRechnen([z("1100", "S", "500.00"), z("3400", "H", "500.00", "V0")], CODES);
    expect(kurz(r)).toEqual(["S 1100 500.00", "H 3400 500.00"]);
    expect(r[1]).toMatchObject({ mwstBetrag: "0.00", mwstGerechnet: "0.00" });
  });

  it("ohne (Saldosteuersatz): nichts wird gerechnet", () => {
    const r = steuerzeilenRechnen([z("1020", "S", "500.00"), z("3400", "H", "500.00", "S1")], CODES);
    expect(kurz(r)).toEqual(["S 1020 500.00", "H 3400 500.00"]);
    expect(r[1]!.mwstBetrag).toBeNull();
    expect(() => steuerzeilenRechnen([z("3400", "H", "500.00", "S1", "30.00")], CODES)).toThrow(/ungueltige_eingabe/);
  });

  it("überschriebener Steuerbetrag: gebucht wird der erfasste, der gerechnete bleibt sichtbar", () => {
    const r = steuerzeilenRechnen([z("6500", "S", "108.10", "IB81", "8.15"), z("1020", "H", "108.10")], CODES);
    expect(kurz(r)).toEqual(["S 6500 99.95", "H 1020 108.10", "S 1171 8.15"]);
    expect(r[0]).toMatchObject({ mwstBetrag: "8.15", mwstGerechnet: "8.10" });
    expect(() => steuerzeilenRechnen([z("6500", "S", "5.00", "IB81", "5.00")], CODES)).toThrow(/betrag_ungueltig/);
    expect(() => steuerzeilenRechnen([z("6500", "S", "5.00", undefined, "1.00")], CODES)).toThrow(/ungueltige_eingabe/);
  });

  it("je Code und Seite einmal gerechnet: summieren, einmal runden, eine Steuerzeile", () => {
    // 3 x 0.99 inklusive 8.1%: einzeln je 0.07 (= 0.21), auf der Summe 2.97 gerundet 0.22
    const r = steuerzeilenRechnen([z("6500", "S", "0.99", "IB81"), z("6510", "S", "0.99", "IB81"), z("6570", "S", "0.99", "IB81"), z("1020", "H", "2.97")], CODES);
    expect(r.map((x) => x.mwstGerechnet ?? null)).toEqual(["0.07", "0.07", "0.08", null, null]);
    expect(kurz(r)).toEqual(["S 6500 0.92", "S 6510 0.92", "S 6570 0.91", "H 1020 2.97", "S 1171 0.22"]);
    expect(summe(r, "S")).toBe(summe(r, "H"));
  });

  it("Zeilen ohne Code bleiben unverändert; unbekannter Code wird abgelehnt", () => {
    const zeilen = [z("1020", "S", "10.00"), z("1000", "H", "10.00")];
    expect(steuerzeilenRechnen(zeilen, CODES)).toEqual(zeilen);
    expect(() => steuerzeilenRechnen([z("1020", "S", "10.00", "FREMD")], CODES)).toThrow(/mwst_code_fremd/);
  });

  it("Satz ohne überflüssige Nullen", () => {
    expect([satzAnzeigen("8.10"), satzAnzeigen("100.00"), satzAnzeigen("0.00"), satzAnzeigen("2.60")]).toEqual(["8.1", "100", "0", "2.6"]);
  });
});
