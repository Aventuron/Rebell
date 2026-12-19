/**
 * Erfundene Lieferantenrechnungen als PDF für Tests (Sprint 16). Keine echten Daten.
 * Die Seiten entstehen mit PDFKit; der QR-Code kommt aus zxing-wasm (Schreiber) und wird als Vektor gezeichnet.
 */
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import PDFDocument from "pdfkit";
import { rechnungSeiteAlsBild } from "./rechnung-pdf.js";

export interface TestQr {
  iban?: string;
  name?: string;
  strasse?: string;
  hausnummer?: string;
  plz?: string;
  ort?: string;
  betrag?: string;
  waehrung?: string;
  referenzart?: "QRR" | "SCOR" | "NON";
  referenz?: string;
  mitteilung?: string;
  rechnungsinformation?: string;
}

/** Inhalt eines Swiss-QR-Codes (SIX, Version 0200, strukturierte Adressen); Vorgabe: Beispiel aus den Richtlinien */
export function swissQrText(q: TestQr = {}): string {
  return [
    "SPC", "0200", "1", q.iban ?? "CH4431999123000889012",
    "S", q.name ?? "Muster & Söhne AG", q.strasse ?? "Musterstrasse", q.hausnummer ?? "123", q.plz ?? "8000", q.ort ?? "Seldwyla", "CH",
    "", "", "", "", "", "", "",
    q.betrag ?? "1949.75", q.waehrung ?? "CHF",
    "S", "Beispiel GmbH", "Bahnhofstrasse", "1", "3000", "Bern", "CH",
    q.referenzart ?? "QRR", q.referenz ?? (q.referenzart === "NON" ? "" : "210000000003139471430009017"), q.mitteilung ?? "",
    "EPD", q.rechnungsinformation ?? "",
  ].join("\n");
}

let schreiber: Promise<typeof import("zxing-wasm/writer")> | undefined;
async function qrPfad(text: string): Promise<{ pfad: string; groesse: number }> {
  schreiber ??= (async () => {
    const m = await import("zxing-wasm/writer");
    const wasm = await readFile(createRequire(import.meta.url).resolve("zxing-wasm/writer/zxing_writer.wasm"));
    m.prepareZXingModule({ overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer } });
    return m;
  })();
  const r = await (await schreiber).writeBarcode(text, { format: "QRCode", ecLevel: "M", withQuietZones: false, scale: 1 });
  if (r.error) throw new Error(r.error);
  const pfad = /<path d="([^"]+)"/.exec(r.svg)?.[1];
  const groesse = Number(/<svg width="(\d+)"/.exec(r.svg)?.[1]);
  if (!pfad || !groesse) throw new Error("QR-Code nicht erzeugt");
  return { pfad, groesse };
}

export interface TestRechnung {
  /** Textzeilen der ersten Seite */
  zeilen: readonly string[];
  /** Inhalt des QR-Codes (auf der letzten Seite unten) */
  qr?: string;
  /** Kennung im Feld «Subject» des PDF: daran erkennt der Ersatz für das Modell (drehbuchClient), was er antworten soll */
  szenario?: string;
  /** zusätzliche Seiten mit je einer Zeile Text */
  weitereSeiten?: readonly string[];
}

export async function testRechnungPdf(r: TestRechnung): Promise<Buffer> {
  const qr = r.qr ? await qrPfad(r.qr) : null;
  const doc = new PDFDocument({ size: "A4", margin: 50, info: { Title: "Testrechnung", ...(r.szenario ? { Subject: `szenario:${r.szenario}` } : {}), CreationDate: new Date("2026-01-01T00:00:00Z") } });
  const teile: Buffer[] = [];
  doc.on("data", (t: Buffer) => teile.push(t));
  const fertig = new Promise<void>((ok) => doc.on("end", ok));
  doc.fontSize(10);
  for (const z of r.zeilen) doc.text(z === "" ? " " : z);
  for (const s of r.weitereSeiten ?? []) doc.addPage().text(s);
  if (qr) {
    // 46 mm Kantenlänge wie im Zahlteil
    const kante = 130;
    doc.save().translate(60, 640).scale(kante / qr.groesse).path(qr.pfad).fill("#000000").restore();
  }
  doc.end();
  await fertig;
  return Buffer.concat(teile);
}

/** Dieselbe Rechnung als Scan: jede Seite nur noch ein Bild, keine Textlage */
export async function rechnungAlsScan(pdf: Uint8Array): Promise<Buffer> {
  const erste = await rechnungSeiteAlsBild(pdf, 1);
  const doc = new PDFDocument({ size: [erste.breite, erste.hoehe], margin: 0, autoFirstPage: false, info: { Title: "Testrechnung (Scan)", CreationDate: new Date("2026-01-01T00:00:00Z") } });
  const teile: Buffer[] = [];
  doc.on("data", (t: Buffer) => teile.push(t));
  const fertig = new Promise<void>((ok) => doc.on("end", ok));
  for (let s = 1; s <= erste.seiten; s++) {
    const bild = s === 1 ? erste : await rechnungSeiteAlsBild(pdf, s);
    doc.addPage({ size: [bild.breite, bild.hoehe], margin: 0 }).image(bild.png, 0, 0, { width: bild.breite, height: bild.hoehe });
  }
  doc.end();
  await fertig;
  return Buffer.concat(teile);
}

export type TestErgebnis = { schluessel?: string; position?: number; nr?: number; vorhanden?: boolean; wert?: string; wortlaut?: string; seite?: number; confidence?: string };
/** Antworten je Atomic-Agent, nach dessen Bezeichnung («Rechnungsnummer», «IBAN» …); "fehler": der Aufruf scheitert */
export type TestDrehbuch = Record<string, TestErgebnis[] | "fehler">;

/**
 * Ersatz für den Anthropic-Client in Oberflächentests: antwortet je Atomic-Agent nach dem Drehbuch des Szenarios,
 * das im PDF vermerkt ist (testRechnungPdf, Feld szenario). Kein Aufruf verlässt den Rechner.
 */
export function drehbuchClient(drehbuecher: Record<string, TestDrehbuch>, verzoegerungMs = 0) {
  return {
    messages: {
      create: async (params: { model: string; messages: { content: [{ source: { data: string } }, { text: string }] }[] }) => {
        const [dokument, aufgabe] = params.messages[0]!.content;
        const szenario = /\(szenario:([a-z0-9-]+)\)/.exec(Buffer.from(dokument.source.data, "base64").toString("latin1"))?.[1] ?? "";
        const feld = /^Dein Feld: (.+)$/m.exec(aufgabe.text)?.[1] ?? "";
        const d = drehbuecher[szenario]?.[feld] ?? [];
        if (verzoegerungMs) await new Promise((r) => setTimeout(r, verzoegerungMs));
        if (d === "fehler") throw Object.assign(new Error("overloaded"), { status: 529 });
        const ergebnisse = d.map((e) => ({ schluessel: "", position: 0, nr: 0, vorhanden: true, wert: "", wortlaut: e.wert ?? "", seite: 1, confidence: "hoch", begruendung: "Test", ...e }));
        return {
          id: "msg_test", type: "message", role: "assistant", model: params.model, content: [{ type: "text", text: JSON.stringify({ ergebnisse }) }], stop_reason: "end_turn",
          usage: { input_tokens: 40, output_tokens: 30, cache_read_input_tokens: 3000, cache_creation_input_tokens: 0 },
        };
      },
    },
  };
}
