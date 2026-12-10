import { describe, expect, it } from "vitest";
import { betragAnzeigen, betragLesen, datumAnzeigen, datumLesen, summe } from "./eingabe.js";

describe("Beträge", () => {
  it.each([
    ["49", "49.00"],
    ["49.5", "49.50"],
    ["12,30", "12.30"],
    ["1'234.50", "1234.50"],
    ["0.05", "0.05"],
    ["007", "7.00"],
  ])("%s → %s", (e, a) => expect(betragLesen(e)).toBe(a));

  it.each(["", "0", "0.00", "-5", "1.234", "abc", "1e3"])("%s ist ungültig", (e) => expect(betragLesen(e)).toBeNull());

  it("Anzeige mit Tausender-Hochkomma", () => {
    expect(betragAnzeigen("1234567.80")).toBe("1'234'567.80");
    expect(betragAnzeigen("49.00")).toBe("49.00");
  });

  it("Summe ohne Gleitkomma", () => {
    expect(summe(["0.10", "0.20"])).toBe("0.30");
    expect(summe(["49.00", "1234.55", "0.05"])).toBe("1283.60");
    expect(summe([])).toBe("0.00");
  });
});

describe("Daten", () => {
  const bezug = "2026-03-15";
  it.each([
    ["1.3.2026", "2026-03-01"],
    ["01.03.26", "2026-03-01"],
    ["5.4.", "2026-04-05"],
    ["5.4", "2026-04-05"],
    ["7", "2026-03-07"],
    ["2026-12-31", "2026-12-31"],
    ["29.2.2028", "2028-02-29"],
  ])("%s → %s", (e, a) => expect(datumLesen(e, bezug)).toBe(a));

  it.each(["31.4.2026", "29.2.2026", "x", "1.13.2026", ""])("%s ist ungültig", (e) => expect(datumLesen(e, bezug)).toBeNull());

  it("Anzeige TT.MM.JJJJ", () => expect(datumAnzeigen("2026-03-01")).toBe("01.03.2026"));
});
