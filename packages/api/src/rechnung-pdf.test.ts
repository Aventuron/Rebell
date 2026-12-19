import { describe, expect, it } from "vitest";
import { qrCodeLesen, rechnungPdfPruefen, RECHNUNG_SEITEN } from "./rechnung-pdf.js";
import { swissQrText, testRechnungPdf } from "./test-rechnung.js";

describe("PDF einer Lieferantenrechnung", () => {
  it("prüfen: Seitenzahl; kein PDF, beschädigt und zu viele Seiten werden abgelehnt", async () => {
    const pdf = await testRechnungPdf({ zeilen: ["Rechnung 1"], weitereSeiten: ["Seite 2"] });
    expect(await rechnungPdfPruefen(pdf)).toEqual({ seiten: 2 });
    await expect(rechnungPdfPruefen(Buffer.from("nur Text"))).rejects.toMatchObject({ code: "beleg_kein_pdf" });
    await expect(rechnungPdfPruefen(Buffer.from("%PDF-1.4\nkaputt\n%%EOF\n"))).rejects.toMatchObject({ code: "beleg_kein_pdf" });
    const lang = await testRechnungPdf({ zeilen: ["1"], weitereSeiten: Array.from({ length: RECHNUNG_SEITEN }, (_, i) => `Seite ${i + 2}`) });
    await expect(rechnungPdfPruefen(lang)).rejects.toMatchObject({ code: "beleg_kein_pdf", detail: expect.stringContaining("21 Seiten") });
  });

  it("AK10: liest den Swiss-QR-Code samt Swico-Angaben und nennt die Seite", async () => {
    const pdf = await testRechnungPdf({
      zeilen: ["Muster & Söhne AG", "Rechnung 2026-17"],
      weitereSeiten: ["Zahlteil"],
      qr: swissQrText({ rechnungsinformation: "//S1/10/2026-17/11/260115/30/109322551/32/8.1/40/0:30" }),
    });
    const r = await qrCodeLesen(pdf);
    expect(r?.seite).toBe(2);
    expect(r?.qr).toMatchObject({
      iban: "CH4431999123000889012", betrag: "1949.75", waehrung: "CHF", referenzart: "QRR", referenz: "210000000003139471430009017",
      empfaenger: { name: "Muster & Söhne AG", plz: "8000", ort: "Seldwyla" },
      rechnungsinformation: { rechnungsnummer: "2026-17", belegdatum: "2026-01-15", uid: "CHE-109.322.551", tageNetto: 30 },
    });
  });

  it("ohne QR-Code und mit fremdem QR-Code (kein Swiss QR): null", async () => {
    expect(await qrCodeLesen(await testRechnungPdf({ zeilen: ["Rechnung ohne Zahlteil"] }))).toBeNull();
    expect(await qrCodeLesen(await testRechnungPdf({ zeilen: ["Werbung"], qr: "https://example.com/aktion" }))).toBeNull();
  });
});
