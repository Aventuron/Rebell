import PDFDocument from "pdfkit";
import type { KontoauszugZeile } from "@rebell/domain";
import { chf } from "./bericht-export.js";

/** Sprint 15: Kontoauszug als CSV und PDF (Konto, Zeitraum, Anfangssaldo, Zeilen mit laufendem Saldo, Umsatz, Endsaldo) */
export interface KontoauszugExport {
  unternehmen: string;
  konto: { nummer: string; bezeichnung: string };
  von: string;
  bis: string;
  saldovortrag: boolean;
  spalten: { mwst: boolean; kostenstelle: boolean };
  anfangssaldo: string;
  zeilen: KontoauszugZeile[];
  summeSoll: string;
  summeHaben: string;
  umsatz: string;
  endsaldo: string;
}

const datum = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const titel = (a: KontoauszugExport) => `Kontoauszug ${a.konto.nummer} ${a.konto.bezeichnung}`;
const untertitel = (a: KontoauszugExport) => `${a.unternehmen}, ${datum(a.von)} bis ${datum(a.bis)}`;
const anfangText = (a: KontoauszugExport) => (a.saldovortrag ? "Saldovortrag" : "Anfangssaldo");
const gegen = (z: KontoauszugZeile) => (z.gegenkonto ? `${z.gegenkonto.nummer} ${z.gegenkonto.bezeichnung}` : "diverse");
const kst = (z: KontoauszugZeile) => (z.kostenstelle ? `${z.kostenstelle.nummer} ${z.kostenstelle.bezeichnung}` : "");
const marke = (z: KontoauszugZeile) => (z.storniert ? "storniert" : z.storno ? "Storno" : "");

/** CSV mit Semikolon und BOM (öffnet in Excel mit Umlauten); Beträge mit Punkt, ohne Tausendertrennzeichen */
export function kontoauszugCsv(a: KontoauszugExport): Buffer {
  const feld = (s: string | null | undefined) => (s === undefined || s === null ? "" : /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const mitte = (mwst: string, kostenstelle: string) => [...(a.spalten.mwst ? [mwst] : []), ...(a.spalten.kostenstelle ? [kostenstelle] : [])];
  const kopf = ["Datum", "Beleg", "Text", "Gegenkonto", ...mitte("MWST", "Kostenstelle"), "Soll", "Haben", "Saldo", "Hinweis"];
  const zeilen: (string | null)[][] = [
    [a.von, "", anfangText(a), "", ...mitte("", ""), "", "", a.anfangssaldo, ""],
    ...a.zeilen.map((z) => [z.datum, z.belegnummer, z.text, gegen(z), ...mitte(z.mwstCode ?? "", kst(z)), z.soll, z.haben, z.saldo, marke(z)]),
    ["", "", "Umsatz im Zeitraum", "", ...mitte("", ""), a.summeSoll, a.summeHaben, a.umsatz, ""],
    [a.bis, "", "Endsaldo", "", ...mitte("", ""), "", "", a.endsaldo, ""],
  ];
  const text = [`${titel(a)} ${untertitel(a)}`, kopf.join(";"), ...zeilen.map((r) => r.map(feld).join(";"))].join("\r\n") + "\r\n";
  return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, "utf8")]);
}

/** PDF A4 hoch mit Helvetica; lange Texte und Gegenkonten werden umbrochen */
export function kontoauszugPdf(a: KontoauszugExport, erstellt: string): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margin: 40, info: { Title: `${titel(a)} ${untertitel(a)}`, Producer: "Rebell", Creator: "Rebell" } });
  const teile: Buffer[] = [];
  doc.on("data", (c: Buffer) => teile.push(c));
  const fertig = new Promise<Buffer>((ok) => doc.on("end", () => ok(Buffer.concat(teile))));

  const links = 40;
  const breite = doc.page.width - 80;
  const G = 7.5;
  // feste Breiten; Text und Gegenkonto teilen sich den Rest
  const fest = { datum: 46, beleg: 50, mwst: a.spalten.mwst ? 30 : 0, kst: a.spalten.kostenstelle ? 62 : 0, zahl: 60 };
  const rest = breite - fest.datum - fest.beleg - fest.mwst - fest.kst - 3 * fest.zahl;
  const bText = Math.round(rest * 0.55);
  const bGegen = rest - bText;
  const x = { datum: links, beleg: links + fest.datum, text: links + fest.datum + fest.beleg, gegen: 0, mwst: 0, kst: 0, soll: 0, haben: 0, saldo: 0 };
  x.gegen = x.text + bText;
  x.mwst = x.gegen + bGegen;
  x.kst = x.mwst + fest.mwst;
  x.soll = x.kst + fest.kst;
  x.haben = x.soll + fest.zahl;
  x.saldo = x.haben + fest.zahl;

  let seite = 1;
  const fuss = () => {
    const rand = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font("Helvetica").fontSize(7).fillColor("#666");
    doc.text(`Erstellt mit Rebell am ${erstellt}`, links, doc.page.height - 32, { width: breite / 2, lineBreak: false });
    doc.text(`Seite ${seite}`, links + breite / 2, doc.page.height - 32, { width: breite / 2, align: "right", lineBreak: false });
    doc.page.margins.bottom = rand;
    doc.fillColor("#000");
  };
  const kopf = () => {
    doc.font("Helvetica-Bold").fontSize(G);
    const y = doc.y;
    doc.text("Datum", x.datum, y, { lineBreak: false });
    doc.text("Beleg", x.beleg, y, { lineBreak: false });
    doc.text("Text", x.text, y, { lineBreak: false });
    doc.text("Gegenkonto", x.gegen, y, { lineBreak: false });
    if (a.spalten.mwst) doc.text("MWST", x.mwst, y, { lineBreak: false });
    if (a.spalten.kostenstelle) doc.text("Kostenstelle", x.kst, y, { lineBreak: false });
    for (const [t, xx] of [["Soll", x.soll], ["Haben", x.haben], ["Saldo", x.saldo]] as const) doc.text(t, xx, y, { width: fest.zahl, align: "right", lineBreak: false });
    doc.y = y + G + 3;
    doc.moveTo(links, doc.y).lineTo(links + breite, doc.y).lineWidth(0.5).stroke();
    doc.y += 3;
  };
  const platz = (hoehe: number) => {
    if (doc.y + hoehe > doc.page.height - 50) {
      fuss();
      doc.addPage();
      seite += 1;
      kopf();
    }
  };
  const summe = (datumText: string, text: string, soll: string, haben: string, saldo: string, linie: boolean) => {
    platz(G + 8);
    if (linie) {
      doc.moveTo(links, doc.y).lineTo(links + breite, doc.y).lineWidth(0.5).stroke();
      doc.y += 3;
    }
    doc.font("Helvetica-Bold").fontSize(G);
    const y = doc.y;
    doc.text(datumText, x.datum, y, { lineBreak: false });
    doc.text(text, x.beleg, y, { lineBreak: false });
    doc.text(soll, x.soll, y, { width: fest.zahl, align: "right", lineBreak: false });
    doc.text(haben, x.haben, y, { width: fest.zahl, align: "right", lineBreak: false });
    doc.text(saldo, x.saldo, y, { width: fest.zahl, align: "right", lineBreak: false });
    doc.y = y + G + 4;
  };

  doc.font("Helvetica-Bold").fontSize(14).text(titel(a), links, 40);
  doc.font("Helvetica").fontSize(10).text(untertitel(a));
  doc.fontSize(8).fillColor("#444").text("Nur gebuchte Buchungen. Saldo = Soll minus Haben.").fillColor("#000");
  doc.moveDown(0.8);
  kopf();
  summe(datum(a.von), anfangText(a), "", "", chf(a.anfangssaldo), false);

  for (const z of a.zeilen) {
    doc.font("Helvetica").fontSize(G);
    const text = marke(z) ? `${z.text} (${marke(z)})` : z.text;
    const hoehe = Math.max(
      doc.heightOfString(text, { width: bText - 6 }),
      doc.heightOfString(gegen(z), { width: bGegen - 6 }),
      a.spalten.kostenstelle ? doc.heightOfString(kst(z) || " ", { width: fest.kst - 4 }) : 0,
      G,
    );
    platz(hoehe + 3);
    doc.font("Helvetica").fontSize(G);
    const y = doc.y;
    doc.text(datum(z.datum), x.datum, y, { lineBreak: false });
    doc.text(z.belegnummer ?? "", x.beleg, y, { lineBreak: false });
    doc.text(text, x.text, y, { width: bText - 6 });
    doc.text(gegen(z), x.gegen, y, { width: bGegen - 6 });
    if (a.spalten.mwst) doc.text(z.mwstCode ?? "", x.mwst, y, { lineBreak: false });
    if (a.spalten.kostenstelle && kst(z)) doc.text(kst(z), x.kst, y, { width: fest.kst - 4 });
    doc.text(z.soll ? chf(z.soll) : "", x.soll, y, { width: fest.zahl, align: "right", lineBreak: false });
    doc.text(z.haben ? chf(z.haben) : "", x.haben, y, { width: fest.zahl, align: "right", lineBreak: false });
    doc.text(chf(z.saldo), x.saldo, y, { width: fest.zahl, align: "right", lineBreak: false });
    doc.y = y + hoehe + 3;
  }
  if (a.zeilen.length === 0) {
    doc.font("Helvetica-Oblique").fontSize(G).text("Keine Buchungen in diesem Zeitraum.", x.beleg, doc.y);
    doc.y += 3;
  }
  summe("", "Umsatz im Zeitraum", chf(a.summeSoll), chf(a.summeHaben), chf(a.umsatz), true);
  summe(datum(a.bis), "Endsaldo", "", "", chf(a.endsaldo), false);
  fuss();
  doc.end();
  return fertig;
}
