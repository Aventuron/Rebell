import { writeFileSync, mkdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { erfundeneTestrechnungen } from "./messung-testsatz.js";
import { qrCodeLesen, rechnungPdfPruefen, rechnungSeiteAlsBild } from "./rechnung-pdf.js";

describe("AK28: erfundene Testrechnungen für die Messung", () => {
  it("sechs Rechnungen mit Soll; alle sind gültige PDF, die QR-Rechnung trägt einen lesbaren Swiss-QR-Code", async () => {
    const satz = await erfundeneTestrechnungen({ name: "Muster Treuhand AG" });
    expect(satz.map((t) => t.datei)).toEqual([
      "erfunden-1-gutschrift.pdf", "erfunden-2-zwei-mwst-saetze.pdf", "erfunden-3-fremdwaehrung-eur.pdf",
      "erfunden-4-ohne-qr-skonto-rundung.pdf", "erfunden-5-scan-ohne-text.pdf", "erfunden-6-mit-anweisungen.pdf",
    ]);
    for (const t of satz) {
      expect((await rechnungPdfPruefen(t.pdf)).seiten, t.datei).toBe(1);
      expect(Object.keys(t.soll.kopf).length, t.datei).toBeGreaterThan(8);
    }
    expect((await qrCodeLesen(satz[1]!.pdf))?.qr).toMatchObject({ iban: "CH4431999123000889012", betrag: "520.44" });
    expect(await qrCodeLesen(satz[3]!.pdf)).toBeNull();
    if (process.env.MESSUNG_ABLEGEN) {
      mkdirSync(process.env.MESSUNG_ABLEGEN, { recursive: true });
      for (const t of satz) writeFileSync(`${process.env.MESSUNG_ABLEGEN}/${t.datei}`, t.pdf);
      writeFileSync(`${process.env.MESSUNG_ABLEGEN}/scan.png`, (await rechnungSeiteAlsBild(satz[4]!.pdf)).png);
    }
  });

  it("der Scan hat keine Textlage, zeigt aber dieselbe Seite", async () => {
    const satz = await erfundeneTestrechnungen({ name: "Muster Treuhand AG" });
    const text = (pdf: Buffer) => pdf.toString("latin1");
    expect(text(satz[3]!.pdf)).toContain("/Font");
    expect(text(satz[4]!.pdf)).not.toContain("/Font");
    expect(text(satz[4]!.pdf)).toContain("/Image");
    expect(satz[4]!.pdf.length).toBeGreaterThan(20_000);
  });
});
