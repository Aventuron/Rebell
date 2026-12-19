import { describe, expect, it } from "vitest";
import { qrReferenzGueltig, scorReferenzGueltig, swicoS1Lesen, swissQrLesen } from "./index.js";

/** Muster nach den Implementation Guidelines QR-Rechnung von SIX (erfundene Angaben) */
const qr = (teile: Partial<Record<string, string>> = {}) =>
  [
    "SPC",
    "0200",
    "1",
    teile.iban ?? "CH4431999123000889012",
    teile.adrTyp ?? "S",
    "Muster Krankenkasse",
    teile.strasse ?? "Musterstrasse",
    teile.nr ?? "12a",
    teile.plz ?? "8000",
    teile.ort ?? "Seldwyla",
    "CH",
    "", "", "", "", "", "", "",
    teile.betrag ?? "1949.75",
    teile.waehrung ?? "CHF",
    "S",
    "Simon Muster",
    "Musterstrasse",
    "1",
    "8000",
    "Seldwyla",
    "CH",
    teile.refTyp ?? "QRR",
    teile.ref ?? "210000000003139471430009017",
    teile.mitteilung ?? "Auftrag vom 15.06.2020",
    "EPD",
    ...(teile.info !== undefined ? [teile.info] : []),
  ].join("\n");

describe("Sprint 16: Swiss-QR-Code der QR-Rechnung auswerten (AK10)", () => {
  it("liest IBAN, Betrag, Währung, Referenz und Zahlungsempfänger", () => {
    expect(swissQrLesen(qr())).toEqual({
      iban: "CH4431999123000889012",
      empfaenger: { name: "Muster Krankenkasse", strasse: "Musterstrasse", hausnummer: "12a", plz: "8000", ort: "Seldwyla", land: "CH" },
      betrag: "1949.75",
      waehrung: "CHF",
      referenzart: "QRR",
      referenz: "210000000003139471430009017",
      mitteilung: "Auftrag vom 15.06.2020",
      rechnungsinformation: null,
      hinweise: [],
    });
  });

  it("verträgt Windows-Zeilenenden und einen Code ohne Betrag", () => {
    const r = swissQrLesen(qr({ betrag: "" }).replaceAll("\n", "\r\n"));
    expect(r?.betrag).toBeNull();
    expect(r?.iban).toBe("CH4431999123000889012");
  });

  it("kombinierte Adresse (Typ K): Strasse mit Nummer und PLZ mit Ort werden getrennt", () => {
    const r = swissQrLesen(qr({ adrTyp: "K", strasse: "Neue Winterthurerstrasse 30a", nr: "8305 Dietlikon", plz: "", ort: "" }));
    expect(r?.empfaenger).toEqual({ name: "Muster Krankenkasse", strasse: "Neue Winterthurerstrasse", hausnummer: "30a", plz: "8305", ort: "Dietlikon", land: "CH" });
  });

  it("ist kein Swiss-QR-Code: null", () => {
    expect(swissQrLesen("https://example.org")).toBeNull();
    expect(swissQrLesen("SPC\n0200\n1")).toBeNull();
    expect(swissQrLesen("")).toBeNull();
  });

  it("meldet eine ungültige IBAN und eine falsche Referenz als Hinweis, statt sie stillschweigend zu übernehmen", () => {
    const r = swissQrLesen(qr({ iban: "CH4431999123000889013", ref: "210000000003139471430009018" }));
    expect(r?.iban).toBeNull();
    expect(r?.referenz).toBeNull();
    expect(r?.hinweise).toEqual(["iban_ungueltig", "referenz_ungueltig"]);
  });

  it("Creditor Reference (SCOR) und ohne Referenz (NON)", () => {
    const scor = swissQrLesen(qr({ iban: "CH5800791123000889012", refTyp: "SCOR", ref: "RF18539007547034" }));
    expect(scor?.referenzart).toBe("SCOR");
    expect(scor?.referenz).toBe("RF18539007547034");
    const non = swissQrLesen(qr({ iban: "CH5800791123000889012", refTyp: "NON", ref: "" }));
    expect(non?.referenzart).toBe("NON");
    expect(non?.referenz).toBeNull();
  });

  it("Prüfziffern der Referenzen", () => {
    expect(qrReferenzGueltig("210000000003139471430009017")).toBe(true);
    expect(qrReferenzGueltig("21 00000 00003 13947 14300 09017")).toBe(true);
    expect(qrReferenzGueltig("210000000003139471430009016")).toBe(false);
    expect(qrReferenzGueltig("2100000000031394714300090")).toBe(false);
    expect(scorReferenzGueltig("RF18 5390 0754 7034")).toBe(true);
    expect(scorReferenzGueltig("RF19539007547034")).toBe(false);
  });
});

describe("Sprint 16, N1: Swico-Rechnungsinformation (S1) im QR-Code", () => {
  it("liest Rechnungsnummer, Belegdatum, UID, MWST-Sätze und Konditionen", () => {
    expect(swicoS1Lesen("//S1/10/10201409/11/190512/20/1400.000-53/30/106017086/31/180508/32/7.7/40/2:10;0:30")).toEqual({
      rechnungsnummer: "10201409",
      belegdatum: "2019-05-12",
      kundenreferenz: "1400.000-53",
      uid: "CHE-106.017.086",
      mwstSaetze: [{ satz: "7.7", grundlage: null }],
      konditionen: [{ skontoProzent: "2", tage: 10 }, { skontoProzent: "0", tage: 30 }],
      tageNetto: 30,
    });
  });

  it("mehrere MWST-Sätze mit Bemessungsgrundlage; maskierte Schrägstriche", () => {
    const r = swicoS1Lesen("//S1/10/X.66711\\/8824/11/200712/30/105493567/32/8:400.19;2.5:553.39;7.7:400/40/0:30");
    expect(r?.rechnungsnummer).toBe("X.66711/8824");
    expect(r?.mwstSaetze).toEqual([
      { satz: "8", grundlage: "400.19" },
      { satz: "2.5", grundlage: "553.39" },
      { satz: "7.7", grundlage: "400.00" },
    ]);
  });

  it("fehlende, unbekannte und fehlerhafte Angaben bleiben leer", () => {
    expect(swicoS1Lesen("//S1/10/250201")).toEqual({
      rechnungsnummer: "250201", belegdatum: null, kundenreferenz: null, uid: null, mwstSaetze: [], konditionen: [], tageNetto: null,
    });
    const r = swicoS1Lesen("//S1/11/251340/30/106017087/99/egal");
    expect(r?.belegdatum).toBeNull();
    expect(r?.uid).toBeNull();
    expect(swicoS1Lesen("Freitext")).toBeNull();
    expect(swicoS1Lesen("")).toBeNull();
  });

  it("steht im QR-Code nach dem Trailer EPD", () => {
    const r = swissQrLesen(qr({ info: "//S1/10/250201/11/250203/30/106017086/32/8.1/40/0:30" }));
    expect(r?.rechnungsinformation?.rechnungsnummer).toBe("250201");
    expect(r?.rechnungsinformation?.belegdatum).toBe("2025-02-03");
    expect(r?.rechnungsinformation?.tageNetto).toBe(30);
  });
});
