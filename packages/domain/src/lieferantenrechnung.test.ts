import { describe, expect, it } from "vitest";
import {
  betragLesen,
  empfaengerPasst,
  datumLesen,
  faelligAm,
  geltend,
  geltendeAlle,
  kontierungVorschlagen,
  lesungenPruefen,
  lieferantAbgleichen,
  mwstCodeVorschlagen,
  satzLesen,
  swissQrLesen,
  tageZwischen,
  zahlungsbedingungAbgleichen,
  type Confidence,
  type Lesung,
  type RechnungsFeld,
  type StammLieferant,
  type SwissQr,
} from "./index.js";

const l = (feld: RechnungsFeld, wert: string | null, mehr: Partial<Lesung> = {}): Lesung => ({
  feld,
  position: null,
  nr: 0,
  wert,
  wortlaut: wert,
  seite: 1,
  quelle: "agent",
  confidenceAgent: "hoch",
  confidence: null,
  grund: null,
  ...mehr,
});
const von = (ls: Lesung[], feld: RechnungsFeld, quelle: Lesung["quelle"] = "agent", position: number | null = null, nr = 0) =>
  ls.find((x) => x.feld === feld && x.quelle === quelle && x.position === position && x.nr === nr);
const conf = (ls: Lesung[], feld: RechnungsFeld, position: number | null = null, nr = 0): Confidence | null | undefined =>
  von(ls, feld, "agent", position, nr)?.confidence;

const qrCode = (teile: { iban?: string; betrag?: string; waehrung?: string; ref?: string; info?: string } = {}): SwissQr =>
  swissQrLesen(
    ["SPC", "0200", "1", teile.iban ?? "CH4431999123000889012", "S", "Muster AG", "Musterstrasse", "12", "8000", "Seldwyla", "CH",
      "", "", "", "", "", "", "", teile.betrag ?? "108.10", teile.waehrung ?? "CHF", "", "", "", "", "", "", "",
      "QRR", teile.ref ?? "210000000003139471430009017", "", "EPD", teile.info ?? ""].join("\n"),
  )!;

describe("Sprint 16: gelesene Werte in feste Form bringen", () => {
  it("Beträge", () => {
    expect(betragLesen("1'234.50")).toBe("1234.50");
    expect(betragLesen("CHF 1’234.5")).toBe("1234.50");
    expect(betragLesen("1.234,50")).toBe("1234.50");
    expect(betragLesen("1 234,50 Fr.")).toBe("1234.50");
    expect(betragLesen("-0.02")).toBe("-0.02");
    expect(betragLesen("108.–")).toBe("108.00");
    expect(betragLesen("12")).toBe("12.00");
    expect(betragLesen("zwölf")).toBeNull();
    expect(betragLesen("")).toBeNull();
  });
  it("Datum", () => {
    expect(datumLesen("2025-02-03")).toBe("2025-02-03");
    expect(datumLesen("03.02.2025")).toBe("2025-02-03");
    expect(datumLesen("3.2.25")).toBe("2025-02-03");
    expect(datumLesen("03/02/2025")).toBe("2025-02-03");
    expect(datumLesen("31.02.2025")).toBeNull();
    expect(datumLesen("Februar")).toBeNull();
  });
  it("MWST-Satz", () => {
    expect(satzLesen("8.1%")).toBe("8.1");
    expect(satzLesen("8,10 %")).toBe("8.1");
    expect(satzLesen("0")).toBe("0");
    expect(satzLesen("2.60")).toBe("2.6");
    expect(satzLesen("normal")).toBeNull();
  });
});

describe("Sprint 16, AK9: Confidence nach den harten Prüfungen", () => {
  it("«Sehr hoch» vergibt nie der Agent allein", () => {
    const r = lesungenPruefen([l("lieferant_name", "Muster AG", { confidenceAgent: "sehr_hoch" })], null);
    expect(conf(r, "lieferant_name")).toBe("hoch");
    expect(von(r, "lieferant_name")?.confidenceAgent).toBe("sehr_hoch");
    expect(von(r, "lieferant_name")?.grund).toMatch(/Bestätigung/);
  });

  it("«nicht vorhanden» und ohne Einschätzung bleiben ohne Confidence bzw. übernehmen die des Agents", () => {
    const r = lesungenPruefen([l("bic", null, { confidenceAgent: "mittel" }), l("lieferant_ort", "Seldwyla", { confidenceAgent: "tief" })], null);
    expect(conf(r, "bic")).toBe("mittel");
    expect(conf(r, "lieferant_ort")).toBe("tief");
  });

  it("QR-Code bestätigt: IBAN, Referenz, Betrag, Währung werden «Sehr hoch», die QR-Werte sind als Quelle QR gespeichert", () => {
    const r = lesungenPruefen(
      [l("iban", "CH4431999123000889012"), l("zahlungsreferenz", "21 00000 00003 13947 14300 09017"), l("bruttobetrag", "108.10"), l("waehrung", "CHF")],
      qrCode(),
    );
    for (const f of ["iban", "zahlungsreferenz", "bruttobetrag", "waehrung"] as const) {
      expect(conf(r, f)).toBe("sehr_hoch");
      expect(von(r, f, "qr")?.confidence).toBe("sehr_hoch");
    }
    expect(von(r, "iban", "qr")?.wert).toBe("CH4431999123000889012");
    expect(von(r, "zahlungsreferenz", "qr")?.wert).toBe("210000000003139471430009017");
  });

  it("QR-Code widerspricht: Wert des Agents wird «Tief» und bleibt gespeichert; es gilt der QR-Code (AK10)", () => {
    const r = lesungenPruefen([l("iban", "CH9300762011623852957"), l("bruttobetrag", "180.10"), l("waehrung", "EUR")], qrCode());
    expect(conf(r, "iban")).toBe("tief");
    expect(von(r, "iban")?.wert).toBe("CH9300762011623852957");
    expect(von(r, "iban")?.grund).toMatch(/QR-Code/);
    expect(geltend(r, "iban")?.wert).toBe("CH4431999123000889012");
    expect(geltend(r, "bruttobetrag")?.wert).toBe("108.10");
    expect(geltend(r, "bruttobetrag")?.quelle).toBe("qr");
    expect(geltend(r, "waehrung")?.wert).toBe("CHF");
  });

  it("mehrere IBAN: die des QR-Codes wird bestätigt, die andere bleibt wie geschätzt", () => {
    const r = lesungenPruefen([l("iban", "CH9300762011623852957"), l("iban", "CH4431999123000889012", { nr: 1 })], qrCode());
    expect(conf(r, "iban", null, 0)).toBe("hoch");
    expect(conf(r, "iban", null, 1)).toBe("sehr_hoch");
    expect(geltendeAlle(r, "iban").map((x) => x.wert)).toEqual(["CH4431999123000889012", "CH9300762011623852957"]);
  });

  it("N1: Rechnungsnummer, Datum und UID aus der Rechnungsinformation des QR-Codes stützen oder korrigieren", () => {
    const qr = qrCode({ info: "//S1/10/250201/11/250203/30/106017086/32/8.1/40/0:30" });
    const r = lesungenPruefen([l("rechnungsnummer", "250201"), l("rechnungsdatum", "2025-02-04"), l("uid", "CHE-106.017.086")], qr);
    expect(conf(r, "rechnungsnummer")).toBe("sehr_hoch");
    expect(conf(r, "rechnungsdatum")).toBe("tief");
    expect(conf(r, "uid")).toBe("sehr_hoch");
    // für diese Felder gilt weiterhin der Agent; der QR-Wert steht daneben
    expect(geltend(r, "rechnungsdatum")?.wert).toBe("2025-02-04");
    expect(von(r, "rechnungsdatum", "qr")?.wert).toBe("2025-02-03");
  });

  it("N1: findet der Agent keine Rechnungsnummer, gilt die aus dem QR-Code", () => {
    const qr = qrCode({ info: "//S1/10/250201" });
    const r = lesungenPruefen([l("rechnungsnummer", null)], qr);
    expect(geltend(r, "rechnungsnummer")?.wert).toBe("250201");
    expect(geltend(r, "rechnungsnummer")?.quelle).toBe("qr");
  });

  it("Prüfziffer falsch: IBAN und UID werden «Tief»", () => {
    const r = lesungenPruefen([l("iban", "CH9300762011623852958"), l("uid", "CHE-106.017.087"), l("mwst_id", "CHE-106.017.086 MWST")], null);
    expect(conf(r, "iban")).toBe("tief");
    expect(von(r, "iban")?.grund).toMatch(/Prüfziffer/);
    expect(conf(r, "uid")).toBe("tief");
    expect(conf(r, "mwst_id")).toBe("hoch");
  });

  it("gültige Prüfziffer allein macht noch nicht «Sehr hoch»; mit Übereinstimmung in den Stammdaten schon", () => {
    const ls = [l("iban", "CH9300762011623852957"), l("uid", "CHE-106.017.086", { confidenceAgent: "mittel" }), l("mwst_id", "CHE-106.017.086 MWST", { confidenceAgent: "mittel" })];
    const ohne = lesungenPruefen(ls, null);
    expect(conf(ohne, "iban")).toBe("hoch");
    // Festlegung 2: gleiche Nummer aus zwei Agents stützt
    expect(conf(ohne, "uid")).toBe("hoch");
    expect(conf(ohne, "mwst_id")).toBe("hoch");
    const mit = lesungenPruefen(ls, null, { uid: "CHE-106.017.086", mwstNummer: null, ibans: ["CH9300762011623852957"] });
    expect(conf(mit, "iban")).toBe("sehr_hoch");
    expect(conf(mit, "uid")).toBe("sehr_hoch");
    expect(conf(mit, "mwst_id")).toBe("sehr_hoch");
  });

  it("Rechnung geht auf (Netto plus Steuer gleich Brutto): «Sehr hoch»", () => {
    const r = lesungenPruefen(
      [l("nettobetrag", "100.00", { confidenceAgent: "mittel" }), l("mwst_satz", "8.1"), l("mwst_betrag", "8.10"), l("bruttobetrag", "108.10")],
      null,
    );
    expect(conf(r, "nettobetrag")).toBe("sehr_hoch");
    expect(conf(r, "mwst_betrag")).toBe("sehr_hoch");
    expect(conf(r, "bruttobetrag")).toBe("sehr_hoch");
    expect(conf(r, "mwst_satz")).toBe("hoch");
  });

  it("N2: der Rundungsbetrag gehört zur Rechnung", () => {
    const basis = [l("nettobetrag", "100.00"), l("mwst_betrag", "8.10"), l("bruttobetrag", "108.08")];
    expect(conf(lesungenPruefen(basis, null), "nettobetrag")).toBe("tief");
    const r = lesungenPruefen([...basis, l("rundungsbetrag", "-0.02")], null);
    expect(conf(r, "nettobetrag")).toBe("sehr_hoch");
    expect(conf(r, "rundungsbetrag")).toBe("sehr_hoch");
  });

  it("zwei MWST-Sätze; Rechnung ohne MWST (Netto gleich Brutto)", () => {
    const zwei = lesungenPruefen(
      [l("nettobetrag", "300.00"), l("mwst_betrag", "8.10"), l("mwst_betrag", "5.20", { nr: 1 }), l("bruttobetrag", "313.30")],
      null,
    );
    expect(conf(zwei, "mwst_betrag", null, 1)).toBe("sehr_hoch");
    const ohne = lesungenPruefen([l("nettobetrag", "50.00"), l("bruttobetrag", "50.00")], null);
    expect(conf(ohne, "bruttobetrag")).toBe("sehr_hoch");
  });

  it("Rechnung geht nicht auf: Netto und Steuer «Tief»; ein vom QR-Code bestätigtes Brutto bleibt «Sehr hoch»", () => {
    const ls = [l("nettobetrag", "100.00"), l("mwst_betrag", "8.10"), l("bruttobetrag", "118.10")];
    const ohneQr = lesungenPruefen(ls, null);
    expect(conf(ohneQr, "nettobetrag")).toBe("tief");
    expect(conf(ohneQr, "mwst_betrag")).toBe("tief");
    expect(conf(ohneQr, "bruttobetrag")).toBe("tief");
    expect(von(ohneQr, "nettobetrag")?.grund).toMatch(/Brutto/);
    const mitQr = lesungenPruefen(ls, qrCode({ betrag: "118.10" }));
    expect(conf(mitQr, "bruttobetrag")).toBe("sehr_hoch");
    expect(conf(mitQr, "nettobetrag")).toBe("tief");
  });

  it("fehlt ein Teil der Rechnung, wird nichts bestätigt und nichts abgewertet", () => {
    const r = lesungenPruefen([l("nettobetrag", "100.00"), l("mwst_betrag", "8.10"), l("bruttobetrag", null)], null);
    expect(conf(r, "nettobetrag")).toBe("hoch");
  });

  it("Summe der Positionen gleich Total: Positionsbeträge «Sehr hoch», sonst «Tief»", () => {
    const pos = (n1: string, n2: string) => [
      l("nettobetrag", "300.00"),
      l("pos_nettobetrag", n1, { position: 1 }),
      l("pos_nettobetrag", n2, { position: 2 }),
    ];
    const ok = lesungenPruefen(pos("100.00", "200.00"), null);
    expect(conf(ok, "pos_nettobetrag", 1)).toBe("sehr_hoch");
    expect(conf(ok, "pos_nettobetrag", 2)).toBe("sehr_hoch");
    const falsch = lesungenPruefen(pos("100.00", "210.00"), null);
    expect(conf(falsch, "pos_nettobetrag", 1)).toBe("tief");
    expect(von(falsch, "pos_nettobetrag", "agent", 2)?.grund).toMatch(/Summe der Positionen/);
    // fehlt ein Positionsbetrag, lässt sich nichts prüfen
    const lueckenhaft = lesungenPruefen([l("nettobetrag", "300.00"), l("pos_nettobetrag", "100.00", { position: 1 }), l("pos_nettobetrag", null, { position: 2 })], null);
    expect(conf(lueckenhaft, "pos_nettobetrag", 1)).toBe("hoch");
  });

  it("Positionen brutto gegen das Rechnungstotal brutto", () => {
    const r = lesungenPruefen(
      [l("bruttobetrag", "108.10"), l("pos_bruttobetrag", "54.05", { position: 1 }), l("pos_bruttobetrag", "54.05", { position: 2 })],
      null,
    );
    expect(conf(r, "pos_bruttobetrag", 2)).toBe("sehr_hoch");
  });

  it("gerechnete Werte, die nicht auf der Rechnung stehen: höchstens «Mittel», Quelle «gerechnet»", () => {
    const r = lesungenPruefen(
      [l("pos_nettobetrag", "100.00", { position: 1 }), l("pos_mwst_satz", "8.1", { position: 1 }), l("pos_bruttobetrag", null, { position: 1 }), l("pos_mwst_betrag", null, { position: 1 })],
      null,
    );
    const brutto = von(r, "pos_bruttobetrag", "gerechnet", 1);
    expect(brutto?.wert).toBe("108.10");
    expect(brutto?.confidence).toBe("mittel");
    expect(brutto?.wortlaut).toBeNull();
    expect(von(r, "pos_mwst_betrag", "gerechnet", 1)?.wert).toBe("8.10");
    expect(geltend(r, "pos_bruttobetrag", 1)?.wert).toBe("108.10");
    // steht der Wert auf der Rechnung, wird nichts gerechnet
    const steht = lesungenPruefen([l("pos_nettobetrag", "100.00", { position: 1 }), l("pos_mwst_satz", "8.1", { position: 1 }), l("pos_bruttobetrag", "108.10", { position: 1 })], null);
    expect(von(steht, "pos_bruttobetrag", "gerechnet", 1)).toBeUndefined();
  });

  it("ändert die übergebenen Lesungen nicht (AK7: gelesene Werte bleiben)", () => {
    const ls = [l("iban", "CH9300762011623852958")];
    lesungenPruefen(ls, null);
    expect(ls[0]?.confidence).toBeNull();
  });
});

const stamm = (mehr: Partial<StammLieferant> & { id: string }): StammLieferant => ({
  name: "Muster AG", strasse: "Musterstrasse", hausnummer: "12", plz: "8000", ort: "Seldwyla",
  uid: null, mwstNummer: null, ibans: [], ...mehr,
});
const gelesen = (mehr: Partial<Parameters<typeof lieferantAbgleichen>[0]> = {}) => ({
  name: "Muster AG", strasse: "Musterstrasse", hausnummer: "12", plz: "8000", ort: "Seldwyla",
  uid: null, mwstId: null, iban: null, ...mehr,
});

describe("Sprint 16, AK12: Abgleich mit den Lieferantenstammdaten", () => {
  const a = stamm({ id: "a", uid: "CHE-106.017.086", ibans: ["CH9300762011623852957"] });
  const b = stamm({ id: "b", name: "Andere GmbH", plz: "3000", ort: "Bern", ibans: ["CH4431999123000889012"] });

  it("genau ein Lieferant, alles stimmt", () => {
    expect(lieferantAbgleichen(gelesen({ uid: "CHE-106.017.086", iban: "CH9300762011623852957" }), [a, b])).toEqual({
      ergebnis: "eindeutig", ueber: "uid", lieferantId: "a", kandidaten: ["a"], abweichungen: [], iban: "bekannt", ibanFremdLieferantId: null, warnungen: [],
    });
  });

  it("über die MWST-ID gefunden, auch wenn die Stammdaten nur die UID kennen (gleiche Nummer)", () => {
    const r = lieferantAbgleichen(gelesen({ mwstId: "CHE-106.017.086 MWST" }), [a, b]);
    expect(r.ergebnis).toBe("eindeutig");
    expect(r.ueber).toBe("uid");
    expect(r.iban).toBe("keine");
  });

  it("eindeutig über die UID, Adresse weicht ab: Vorschlag «Stammdaten aktualisieren» je Feld", () => {
    const r = lieferantAbgleichen(gelesen({ uid: "CHE-106.017.086", name: "Muster Holding AG", strasse: "Neue Gasse", hausnummer: "3", plz: "8001", ort: "Zürich" }), [a]);
    expect(r.ergebnis).toBe("eindeutig");
    expect(r.abweichungen).toEqual([
      { feld: "name", alt: "Muster AG", neu: "Muster Holding AG" },
      { feld: "strasse", alt: "Musterstrasse", neu: "Neue Gasse" },
      { feld: "hausnummer", alt: "12", neu: "3" },
      { feld: "plz", alt: "8000", neu: "8001" },
      { feld: "ort", alt: "Seldwyla", neu: "Zürich" },
    ]);
  });

  it("Schreibweise ist keine Abweichung; fehlende Werte der Rechnung auch nicht; dieselbe Nummer als UID und MWST-ID auch nicht", () => {
    const r = lieferantAbgleichen(gelesen({ uid: "CHE-106.017.086", name: "MUSTER  AG", strasse: "Musterstr.", hausnummer: null, mwstId: "CHE-106.017.086 MWST" }), [a]);
    expect(r.abweichungen).toEqual([]);
  });

  it("leere Stammdaten werden ergänzt: UID fehlt beim über die IBAN gefundenen Lieferanten", () => {
    const ohneUid = stamm({ id: "o", ibans: ["CH9300762011623852957"] });
    const r = lieferantAbgleichen(gelesen({ uid: "CHE-106.017.086", mwstId: "CHE-116.281.710 MWST", iban: "CH9300762011623852957" }), [ohneUid]);
    expect(r.abweichungen).toEqual([
      { feld: "mwstNummer", alt: null, neu: "CHE-116.281.710 MWST" },
      { feld: "uid", alt: null, neu: "CHE-106.017.086" },
    ]);
  });

  it("über die IBAN gefunden; die UID der Rechnung weicht von den Stammdaten ab: Warnung, kein Überschreiben", () => {
    const r = lieferantAbgleichen(gelesen({ uid: "CHE-116.281.710", iban: "CH9300762011623852957" }), [a, b]);
    expect(r.ergebnis).toBe("eindeutig");
    expect(r.ueber).toBe("iban");
    expect(r.lieferantId).toBe("a");
    expect(r.warnungen).toEqual(["uid_weicht_ab"]);
    expect(r.abweichungen).toEqual([]);
  });

  it("nur über Name und PLZ: vermutet, die Person bestätigt", () => {
    const r = lieferantAbgleichen(gelesen({ name: "muster ag" }), [a, b]);
    expect(r.ergebnis).toBe("vermutet");
    expect(r.ueber).toBe("name_plz");
    expect(r.lieferantId).toBe("a");
  });

  it("mehrere Treffer: Auswahl durch die Person", () => {
    const a2 = stamm({ id: "a2" });
    const r = lieferantAbgleichen(gelesen(), [a, a2, b]);
    expect(r.ergebnis).toBe("mehrere");
    expect(r.lieferantId).toBeNull();
    expect(r.kandidaten).toEqual(["a", "a2"]);
  });

  it("kein Treffer", () => {
    const r = lieferantAbgleichen(gelesen({ name: "Unbekannt AG", uid: "CHE-116.281.710", iban: "CH5604835012345678009" }), [a, b]);
    expect(r).toEqual({ ergebnis: "keiner", ueber: null, lieferantId: null, kandidaten: [], abweichungen: [], iban: "neu", ibanFremdLieferantId: null, warnungen: [] });
  });

  it("IBAN der Rechnung fehlt beim erkannten Lieferanten: Betrugswarnung", () => {
    const r = lieferantAbgleichen(gelesen({ uid: "CHE-106.017.086", iban: "CH5604835012345678009" }), [a, b]);
    expect(r.iban).toBe("neu");
    expect(r.warnungen).toEqual(["iban_neu"]);
  });

  it("IBAN gehört zu einem anderen Lieferanten: Warnung mit beiden", () => {
    const r = lieferantAbgleichen(gelesen({ uid: "CHE-106.017.086", iban: "CH4431999123000889012" }), [a, b]);
    expect(r.lieferantId).toBe("a");
    expect(r.iban).toBe("fremd");
    expect(r.ibanFremdLieferantId).toBe("b");
    expect(r.warnungen).toEqual(["iban_fremd"]);
  });

  it("MWST-ID der Rechnung weicht von den Stammdaten ab: Warnung", () => {
    const c = stamm({ id: "c", mwstNummer: "CHE-116.281.710 MWST", ibans: ["CH9300762011623852957"] });
    const r = lieferantAbgleichen(gelesen({ mwstId: "CHE-106.017.086 MWST", iban: "CH9300762011623852957" }), [c]);
    expect(r.ueber).toBe("iban");
    expect(r.warnungen).toEqual(["mwst_id_weicht_ab"]);
  });
});

describe("Sprint 16, N3: Rechnungsempfänger", () => {
  it("das eigene Unternehmen, auch mit Zusatz und anderer Schreibweise", () => {
    expect(empfaengerPasst("ProcessOne AG", "ProcessOne AG")).toBe(true);
    expect(empfaengerPasst("PROCESSONE AG, Buchhaltung, Neue Winterthurerstr. 30a", "ProcessOne AG")).toBe(true);
    // Lieferanten lassen die Rechtsform oft weg
    expect(empfaengerPasst("ProcessOne, 8050 Zürich", "ProcessOne AG")).toBe(true);
    expect(empfaengerPasst("Muster Gartenbau", "Muster Gartenbau GmbH")).toBe(true);
  });
  it("ein anderes Unternehmen oder eine Person «c/o»: passt nicht", () => {
    expect(empfaengerPasst("Alpaca Finance GmbH", "ProcessOne AG")).toBe(false);
    // ohne Rechtsform muss der Name für sich stehen
    expect(empfaengerPasst("Alpaca Finance GmbH, Dietlikon", "Alpaca AG")).toBe(false);
    expect(empfaengerPasst("Alpaca, Neue Winterthurerstrasse 30a", "Alpaca AG")).toBe(true);
    expect(empfaengerPasst("Reto Muster c/o ProcessOne AG", "ProcessOne AG")).toBe(false);
    expect(empfaengerPasst("ProcessOne AG c/o Treuhand Muster", "ProcessOne AG")).toBe(true);
  });
});

describe("Sprint 16: Zahlungsbedingung der Rechnung (N4) und Fälligkeit", () => {
  const b30 = { id: "30", tageNetto: 30, skonto: [] };
  const b10 = { id: "10", tageNetto: 10, skonto: [] };
  const b30s = { id: "30s", tageNetto: 30, skonto: [{ tage: 10, prozent: "2.00" }] };

  it("Tage zwischen Rechnungsdatum und «Zahlbar bis»; Fälligkeit aus Tagen", () => {
    expect(tageZwischen("2025-02-03", "2025-03-05")).toBe(30);
    expect(tageZwischen("2025-12-20", "2026-01-19")).toBe(30);
    expect(tageZwischen("2025-02-03", "2025-02-01")).toBeNull();
    expect(faelligAm("2025-02-03", 30)).toBe("2025-03-05");
    expect(faelligAm("2024-02-28", 2)).toBe("2024-03-01");
  });

  it("entspricht der Bedingung des Lieferanten", () => {
    expect(zahlungsbedingungAbgleichen({ tageNetto: 30 }, [b10, b30, b30s], "30")).toEqual({ zahlungsbedingungId: "30", warnung: null });
  });
  it("entspricht einer anderen Bedingung der Stammdaten: abgefüllt wird die der Rechnung, mit Warnung", () => {
    expect(zahlungsbedingungAbgleichen({ tageNetto: 10 }, [b10, b30], "30")).toEqual({ zahlungsbedingungId: "10", warnung: "weicht_vom_lieferanten_ab" });
  });
  it("gibt es nicht in den Stammdaten: abgefüllt wird die des Lieferanten, mit Warnung", () => {
    expect(zahlungsbedingungAbgleichen({ tageNetto: 45 }, [b10, b30], "30")).toEqual({ zahlungsbedingungId: "30", warnung: "nicht_in_stammdaten" });
  });
  it("Skonto: gelesenes Skonto wählt die Bedingung mit Skonto, ohne Skonto die ohne", () => {
    expect(zahlungsbedingungAbgleichen({ tageNetto: 30, skonto: [{ tage: 10, prozent: "2" }] }, [b30, b30s], null).zahlungsbedingungId).toBe("30s");
    expect(zahlungsbedingungAbgleichen({ tageNetto: 30 }, [b30s, b30], null).zahlungsbedingungId).toBe("30");
  });
  it("nichts gelesen: die des Lieferanten, ohne Warnung; ohne Lieferant leer", () => {
    expect(zahlungsbedingungAbgleichen({ tageNetto: null }, [b30], "30")).toEqual({ zahlungsbedingungId: "30", warnung: null });
    expect(zahlungsbedingungAbgleichen({ tageNetto: null }, [b30], null)).toEqual({ zahlungsbedingungId: null, warnung: null });
    expect(zahlungsbedingungAbgleichen({ tageNetto: 30 }, [b30], null)).toEqual({ zahlungsbedingungId: "30", warnung: null });
  });
});

describe("Sprint 16, AK18: Vorschlag der Kontierungszeilen", () => {
  it("ein MWST-Satz: eine Zeile", () => {
    expect(
      kontierungVorschlagen({ netto: "100.00", brutto: "108.10", rundung: null, saetze: [{ satz: "8.1", grundlage: null, steuer: "8.10" }], positionen: [] }, "je_satz"),
    ).toEqual([{ text: null, satz: "8.1", netto: "100.00", mwst: "8.10", brutto: "108.10" }]);
  });

  it("je MWST-Satz eine Zeile", () => {
    expect(
      kontierungVorschlagen(
        { netto: "300.00", brutto: "313.30", rundung: null, saetze: [{ satz: "8.1", grundlage: "100.00", steuer: "8.10" }, { satz: "2.6", grundlage: "200.00", steuer: null }], positionen: [] },
        "je_satz",
      ),
    ).toEqual([
      { text: null, satz: "8.1", netto: "100.00", mwst: "8.10", brutto: "108.10" },
      { text: null, satz: "2.6", netto: "200.00", mwst: "5.20", brutto: "205.20" },
    ]);
  });

  it("N2: die Rundung geht in den Nettobetrag, damit die Buchung auf den Zahlbetrag aufgeht", () => {
    expect(
      kontierungVorschlagen({ netto: "100.00", brutto: "108.08", rundung: "-0.02", saetze: [{ satz: "8.1", grundlage: null, steuer: "8.10" }], positionen: [] }, "je_satz"),
    ).toEqual([{ text: null, satz: "8.1", netto: "99.98", mwst: "8.10", brutto: "108.08" }]);
  });

  it("ohne MWST: eine Zeile ohne Satz; nur Brutto bekannt", () => {
    expect(kontierungVorschlagen({ netto: null, brutto: "50.00", rundung: null, saetze: [], positionen: [] }, "je_satz")).toEqual([
      { text: null, satz: null, netto: "50.00", mwst: "0.00", brutto: "50.00" },
    ]);
  });

  it("Steuer nicht gelesen: aus Brutto und Netto; nichts bekannt: leere Zeile", () => {
    expect(kontierungVorschlagen({ netto: "100.00", brutto: "108.10", rundung: null, saetze: [{ satz: "8.1", grundlage: null, steuer: null }], positionen: [] }, "je_satz")).toEqual([
      { text: null, satz: "8.1", netto: "100.00", mwst: "8.10", brutto: "108.10" },
    ]);
    expect(kontierungVorschlagen({ netto: null, brutto: null, rundung: null, saetze: [], positionen: [] }, "je_satz")).toEqual([
      { text: null, satz: null, netto: null, mwst: null, brutto: null },
    ]);
  });

  it("Rechnungspositionen als Zeilen; fehlende Beträge werden gerechnet", () => {
    expect(
      kontierungVorschlagen(
        {
          netto: "150.00", brutto: "161.45", rundung: null, saetze: [],
          positionen: [
            { text: "Beratung", satz: "8.1", netto: "100.00", mwst: null, brutto: null },
            { text: "Buch", satz: "2.6", netto: null, mwst: null, brutto: "51.30" },
            { text: "Porto", satz: null, netto: "2.05", mwst: null, brutto: null },
          ],
        },
        "je_position",
      ),
    ).toEqual([
      { text: "Beratung", satz: "8.1", netto: "100.00", mwst: "8.10", brutto: "108.10" },
      { text: "Buch", satz: "2.6", netto: "50.00", mwst: "1.30", brutto: "51.30" },
      { text: "Porto", satz: null, netto: "2.05", mwst: "0.00", brutto: "2.05" },
    ]);
  });

  it("ohne Positionen bleibt es bei den Zeilen je Satz", () => {
    expect(kontierungVorschlagen({ netto: "10.00", brutto: "10.00", rundung: null, saetze: [], positionen: [] }, "je_position")).toHaveLength(1);
  });
});

describe("Sprint 16: MWST-Code aus dem gelesenen Satz vorschlagen", () => {
  const codes = [
    { code: "VM81", typ: "vorsteuer" as const, satz: "8.10", gueltigVon: "2024-01-01", gueltigBis: null, aktiv: true },
    { code: "VI81", typ: "vorsteuer" as const, satz: "8.10", gueltigVon: "2024-01-01", gueltigBis: null, aktiv: true },
    { code: "VM77", typ: "vorsteuer" as const, satz: "7.70", gueltigVon: null, gueltigBis: "2023-12-31", aktiv: true },
    { code: "VM26", typ: "vorsteuer" as const, satz: "2.60", gueltigVon: "2024-01-01", gueltigBis: null, aktiv: true },
    { code: "U81", typ: "umsatzsteuer" as const, satz: "8.10", gueltigVon: null, gueltigBis: null, aktiv: true },
    { code: "VM38", typ: "vorsteuer" as const, satz: "3.80", gueltigVon: null, gueltigBis: null, aktiv: false },
  ];
  it("genau ein Vorsteuer-Code mit dem Satz, gültig am Rechnungsdatum", () => {
    expect(mwstCodeVorschlagen("2.6", "2025-02-03", codes)).toBe("VM26");
    expect(mwstCodeVorschlagen("7.7", "2023-06-01", codes)).toBe("VM77");
    expect(mwstCodeVorschlagen("7.7", "2025-02-03", codes)).toBeNull();
  });
  it("mehrere passende: der am Gegenkonto hinterlegte, sonst leer", () => {
    expect(mwstCodeVorschlagen("8.1", "2025-02-03", codes)).toBeNull();
    expect(mwstCodeVorschlagen("8.1", "2025-02-03", codes, "VI81")).toBe("VI81");
  });
  it("gesperrte Codes, andere Typen und kein Satz", () => {
    expect(mwstCodeVorschlagen("3.8", "2025-02-03", codes)).toBeNull();
    expect(mwstCodeVorschlagen(null, "2025-02-03", codes)).toBeNull();
  });
});
