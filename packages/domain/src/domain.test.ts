import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { betrag, mwstProBelegUndSatz, pruefeAusgeglichen, stornoZeilen, summe, FachFehler, ibanNormalisieren, uidNormalisieren, uidPruefziffer, type ZeileEingabe } from "./index.js";

const rappen = fc.bigInt({ min: 1n, max: 10_000_000_00n }).map((r) => betrag((Number(r) / 100).toFixed(2)));

describe("Beträge", () => {
  it("rechnet ohne Gleitkommafehler", () => {
    expect(summe(["0.10", "0.20"])).toBe("0.30");
    expect(summe(["1234567890123.45", "0.55"])).toBe("1234567890124.00");
  });
  it("rundet kaufmännisch auf den Rappen", () => {
    expect(betrag("2.345")).toBe("2.35");
    expect(betrag("-2.345")).toBe("-2.35");
  });
});

describe("F3: Soll gleich Haben (Prüfung vor dem Buchen)", () => {
  it("lässt ausgeglichene Buchungen mit beliebig vielen Zeilen zu (10 000 Zufallsfälle)", () => {
    fc.assert(
      fc.property(fc.array(rappen, { minLength: 1, maxLength: 8 }), (betraege) => {
        const zeilen: ZeileEingabe[] = betraege.map((b, i) => ({ kontoId: `k${i}`, seite: "S", betrag: b }));
        zeilen.push({ kontoId: "gegen", seite: "H", betrag: summe(betraege) });
        expect(() => pruefeAusgeglichen(zeilen)).not.toThrow();
        expect(() => pruefeAusgeglichen(stornoZeilen(zeilen))).not.toThrow();
      }),
      { numRuns: 10_000 },
    );
  });
  it("weist jede unausgeglichene Buchung zurück (10 000 Zufallsfälle)", () => {
    fc.assert(
      fc.property(rappen, rappen, (a, b) => {
        fc.pre(a !== b);
        const zeilen: ZeileEingabe[] = [
          { kontoId: "1", seite: "S", betrag: a },
          { kontoId: "2", seite: "H", betrag: b },
        ];
        expect(() => pruefeAusgeglichen(zeilen)).toThrowError(FachFehler);
      }),
      { numRuns: 10_000 },
    );
  });
  it("verlangt mindestens zwei Zeilen und positive Beträge", () => {
    expect(() => pruefeAusgeglichen([{ kontoId: "1", seite: "S", betrag: "1.00" }])).toThrow(/zu_wenig_zeilen/);
    expect(() =>
      pruefeAusgeglichen([
        { kontoId: "1", seite: "S", betrag: "0.00" },
        { kontoId: "2", seite: "H", betrag: "0.00" },
      ]),
    ).toThrow(/betrag_ungueltig/);
    expect(() =>
      pruefeAusgeglichen([
        { kontoId: "1", seite: "S", betrag: "1.5" },
        { kontoId: "2", seite: "H", betrag: "1.5" },
      ]),
    ).toThrow(/betrag_ungueltig/);
  });
});

describe("MWST-Rundung pro Beleg und Steuersatz (Entscheid Reto, 6.12.2026)", () => {
  it("summiert Positionen gleichen Satzes vor dem Runden", () => {
    // Drei Positionen à 10.05 exkl. zu 8.1 %: pro Position gerundet 3 x 0.81 = 2.43, pro Satz 30.15 x 8.1 % = 2.44
    const [r] = mwstProBelegUndSatz(
      [
        { satz: "8.1", betrag: "10.05" },
        { satz: "8.1", betrag: "10.05" },
        { satz: "8.10", betrag: "10.05" },
      ],
      false,
    );
    expect(r).toEqual({ satz: "8.1", basis: "30.15", steuer: "2.44" });
  });
  it("rechnet die Steuer aus Bruttobeträgen heraus", () => {
    const ergebnis = mwstProBelegUndSatz(
      [
        { satz: "8.1", betrag: "108.10" },
        { satz: "2.6", betrag: "102.60" },
      ],
      true,
    );
    expect(ergebnis).toEqual([
      { satz: "8.1", basis: "100.00", steuer: "8.10" },
      { satz: "2.6", basis: "100.00", steuer: "2.60" },
    ]);
  });
});

describe("F7 Stammdaten: UID und IBAN", () => {
  it.each([
    ["CHE-116.281.710", "CHE-116.281.710"],
    ["che116281710", "CHE-116.281.710"],
    ["CHE-101.654.423 MWST", "CHE-101.654.423"],
  ])("UID %s → %s", (e, a) => expect(uidNormalisieren(e)).toBe(a));

  it.each(["CHE-116.281.711", "CHE-116.281.71", "116.281.710", "CHE-ABC.281.710", ""])("UID %s ist ungültig", (e) =>
    expect(() => uidNormalisieren(e)).toThrow(/uid_ungueltig/),
  );

  it("UID: Prüfziffer 10 gibt es nicht", () => {
    // 8 Ziffern mit Rest 1 bei Modulo 11 ergeben Prüfziffer 10
    let acht = "";
    for (let i = 0; i < 100_000_000 && !acht; i += 7919) {
      const s = String(i).padStart(8, "0");
      if (uidPruefziffer(s) === null) acht = s;
    }
    expect(acht).not.toBe("");
    expect(() => uidNormalisieren(`CHE${acht}0`)).toThrow(/uid_ungueltig/);
  });

  it.each([
    ["CH93 0076 2011 6238 5295 7", "CH9300762011623852957"],
    ["ch9300762011623852957", "CH9300762011623852957"],
    ["DE89 3704 0044 0532 0130 00", "DE89370400440532013000"],
    ["LI21 0881 0000 2324 013A A", "LI21088100002324013AA"],
  ])("IBAN %s → %s", (e, a) => expect(ibanNormalisieren(e)).toBe(a));

  it.each(["CH93 0076 2011 6238 5295 8", "CH93 0076 2011 6238 5295", "XX00", "DE89 3704 0044 0532 0130 01"])("IBAN %s ist ungültig", (e) =>
    expect(() => ibanNormalisieren(e)).toThrow(/iban_ungueltig/),
  );
});
