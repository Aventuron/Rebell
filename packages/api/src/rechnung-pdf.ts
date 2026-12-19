import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createCanvas } from "@napi-rs/canvas";
import { FachFehler, swissQrLesen, type SwissQr } from "@rebell/domain";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";

/**
 * PDF einer Lieferantenrechnung prüfen und den Swiss-QR-Code lesen (Sprint 16).
 * PDF.js (pdfjs-dist) rendert die Seiten auf eine Zeichenfläche (@napi-rs/canvas), zxing-wasm liest den QR-Code.
 * Den Inhalt des Codes wertet die Fachlogik aus (swissQrLesen), ohne Bibliothek.
 */
export const RECHNUNG_HOECHSTENS = 10 * 1024 * 1024;
export const RECHNUNG_SEITEN = 20;

let zxingBereit: Promise<void> | undefined;
/** Das WebAssembly-Modul liegt im Paket; ohne diese Vorgabe würde es aus dem Internet geladen */
function zxing(): Promise<void> {
  zxingBereit ??= (async () => {
    const pfad = createRequire(import.meta.url).resolve("zxing-wasm/reader/zxing_reader.wasm");
    const wasm = await readFile(pfad);
    prepareZXingModule({ overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer } });
  })();
  return zxingBereit;
}

async function oeffnen(inhalt: Uint8Array) {
  try {
    // PDF.js übernimmt den Puffer: eine Kopie, damit der Aufrufer seinen behält
    return await getDocument({ data: new Uint8Array(inhalt), verbosity: 0, useSystemFonts: false }).promise;
  } catch (e) {
    const name = (e as { name?: string }).name;
    if (name === "PasswordException") throw new FachFehler("beleg_kein_pdf", "Das PDF ist mit einem Passwort geschützt");
    throw new FachFehler("beleg_kein_pdf", "Die Datei lässt sich nicht als PDF öffnen");
  }
}

/** Prüft Grösse, Lesbarkeit und Seitenzahl; liefert die Anzahl Seiten */
export async function rechnungPdfPruefen(inhalt: Uint8Array): Promise<{ seiten: number }> {
  if (inhalt.byteLength > RECHNUNG_HOECHSTENS) throw new FachFehler("beleg_kein_pdf", "Das PDF ist grösser als 10 MB");
  if (Buffer.from(inhalt.subarray(0, 5)).toString("latin1") !== "%PDF-") throw new FachFehler("beleg_kein_pdf", "Die Datei ist kein PDF");
  const doc = await oeffnen(inhalt);
  try {
    if (doc.numPages > RECHNUNG_SEITEN) throw new FachFehler("beleg_kein_pdf", `Das PDF hat ${doc.numPages} Seiten (höchstens ${RECHNUNG_SEITEN})`);
    return { seiten: doc.numPages };
  } finally {
    await doc.loadingTask.destroy();
  }
}

/**
 * Sucht auf jeder Seite einen Swiss-QR-Code (von hinten: der Zahlteil steht meist auf der letzten Seite).
 * null, wenn keiner gefunden wird; ein Fehler beim Rendern einer Seite gilt als «nicht gefunden».
 */
export async function qrCodeLesen(inhalt: Uint8Array): Promise<{ qr: SwissQr; seite: number } | null> {
  await zxing();
  const doc = await oeffnen(inhalt);
  try {
    for (let s = doc.numPages; s >= 1; s--) {
      const seite = await doc.getPage(s);
      // 2: rund 144 dpi, reicht für gedruckte Codes; 3 für klein oder unscharf gescannte
      for (const massstab of [2, 3]) {
        try {
          const sicht = seite.getViewport({ scale: massstab });
          const flaeche = createCanvas(Math.ceil(sicht.width), Math.ceil(sicht.height));
          const ctx = flaeche.getContext("2d");
          await seite.render({ canvasContext: ctx as unknown as CanvasRenderingContext2D, viewport: sicht, canvas: flaeche as unknown as HTMLCanvasElement }).promise;
          const bild = ctx.getImageData(0, 0, flaeche.width, flaeche.height);
          const codes = await readBarcodes(bild as unknown as ImageData, { formats: ["QRCode"], tryHarder: true });
          for (const c of codes) {
            const qr = swissQrLesen(c.text);
            if (qr) return { qr, seite: s };
          }
        } catch {
          // diese Seite in diesem Massstab nicht lesbar: weiter
        }
      }
      seite.cleanup();
    }
    return null;
  } finally {
    await doc.loadingTask.destroy();
  }
}

/** Eine Seite als PNG (für Tests und die Messung: Rechnung als Scan ohne Textlage) */
export async function rechnungSeiteAlsBild(inhalt: Uint8Array, seitenNr = 1, massstab = 2): Promise<{ png: Buffer; breite: number; hoehe: number; seiten: number }> {
  const doc = await oeffnen(inhalt);
  try {
    const seite = await doc.getPage(seitenNr);
    const sicht = seite.getViewport({ scale: massstab });
    const flaeche = createCanvas(Math.ceil(sicht.width), Math.ceil(sicht.height));
    const ctx = flaeche.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, flaeche.width, flaeche.height);
    await seite.render({ canvasContext: ctx as unknown as CanvasRenderingContext2D, viewport: sicht, canvas: flaeche as unknown as HTMLCanvasElement }).promise;
    return { png: flaeche.toBuffer("image/png"), breite: sicht.width / massstab, hoehe: sicht.height / massstab, seiten: doc.numPages };
  } finally {
    await doc.loadingTask.destroy();
  }
}
