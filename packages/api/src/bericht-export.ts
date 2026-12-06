import PDFDocument from "pdfkit";
import type { BerichtAbschnitt, BerichtPosition } from "@rebell/domain";

/** F8: Berichte als Zeilen (für CSV und PDF), in der Gliederung nach OR oder mit Detail nach Kontengruppen */

export interface Zeile {
  /** 0 Titel/Abschnitt, 1 Position, 2 Gruppe, 3 Konto, 9 Summe */
  ebene: 0 | 1 | 2 | 3 | 9;
  nummer?: string;
  text: string;
  betrag?: string;
  /** nur Saldenliste */
  soll?: string;
  haben?: string;
}

export interface Bericht {
  titel: string;
  untertitel: string;
  art: "saldenliste" | "bilanz" | "erfolgsrechnung";
  zeilen: Zeile[];
}

function positionen(ps: BerichtPosition[], detail: boolean): Zeile[] {
  return ps.flatMap((p) => [
    { ebene: 1 as const, text: p.position, betrag: p.betrag },
    ...(detail
      ? p.gruppen.flatMap((g) => [
          { ebene: 2 as const, text: g.gruppe, betrag: g.betrag },
          ...g.konten.map((k) => ({ ebene: 3 as const, nummer: k.nummer, text: k.bezeichnung, betrag: k.betrag })),
        ])
      : []),
  ]);
}

const abschnitte = (as: BerichtAbschnitt[], detail: boolean): Zeile[] =>
  as.flatMap((a) => [{ ebene: 0 as const, text: a.abschnitt, betrag: a.betrag }, ...positionen(a.positionen, detail)]);

export function bilanzZeilen(
  b: { unternehmen: string; stichtag: string; aktiven: BerichtAbschnitt[]; passiven: BerichtAbschnitt[]; summeAktiven: string; summePassiven: string },
  detail: boolean,
): Bericht {
  return {
    titel: `Bilanz ${b.unternehmen}`,
    untertitel: `per ${datum(b.stichtag)}`,
    art: "bilanz",
    zeilen: [
      { ebene: 0, text: "AKTIVEN" },
      ...abschnitte(b.aktiven, detail),
      { ebene: 9, text: "Total Aktiven", betrag: b.summeAktiven },
      { ebene: 0, text: "PASSIVEN" },
      ...abschnitte(b.passiven, detail),
      { ebene: 9, text: "Total Passiven", betrag: b.summePassiven },
    ],
  };
}

export function erZeilen(e: { unternehmen: string; von: string; bis: string; positionen: BerichtPosition[]; ergebnis: string }, detail: boolean): Bericht {
  return {
    titel: `Erfolgsrechnung ${e.unternehmen}`,
    untertitel: `${datum(e.von)} bis ${datum(e.bis)} (Ertrag positiv, Aufwand negativ)`,
    art: "erfolgsrechnung",
    zeilen: [
      ...positionen(e.positionen, detail),
      { ebene: 9, text: Number(e.ergebnis) >= 0 ? "Jahresgewinn" : "Jahresverlust", betrag: e.ergebnis },
    ],
  };
}

export function saldenlisteZeilen(s: {
  unternehmen: string;
  von: string | null;
  bis: string;
  zeilen: { nummer: string; bezeichnung: string; soll: string; haben: string; saldo: string }[];
  summeSoll: string;
  summeHaben: string;
  summeSaldo: string;
}): Bericht {
  return {
    titel: `Saldenliste ${s.unternehmen}`,
    untertitel: s.von ? `${datum(s.von)} bis ${datum(s.bis)}` : `bis ${datum(s.bis)}`,
    art: "saldenliste",
    zeilen: [
      ...s.zeilen.map((z) => ({ ebene: 3 as const, nummer: z.nummer, text: z.bezeichnung, soll: z.soll, haben: z.haben, betrag: z.saldo })),
      { ebene: 9, text: "Total", soll: s.summeSoll, haben: s.summeHaben, betrag: s.summeSaldo },
    ],
  };
}

const datum = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

/** Schweizer Darstellung: 1'234.50, negativ mit Minus */
export function chf(b: string | undefined): string {
  if (b === undefined) return "";
  const neg = b.startsWith("-");
  const [g, r = "00"] = (neg ? b.slice(1) : b).split(".");
  return `${neg ? "-" : ""}${g!.replace(/\B(?=(\d{3})+(?!\d))/g, "'")}.${r.padEnd(2, "0")}`;
}

const EBENE = ["Abschnitt", "Position", "Gruppe", "Konto"];

/** CSV mit Semikolon und BOM (öffnet in Excel mit Umlauten); Beträge mit Punkt, ohne Tausendertrennzeichen */
export function alsCsv(b: Bericht): Buffer {
  const feld = (s: string | undefined) => (s === undefined ? "" : /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const kopf = b.art === "saldenliste" ? ["Konto", "Bezeichnung", "Soll", "Haben", "Saldo"] : ["Ebene", "Konto", "Bezeichnung", "Betrag CHF"];
  const zeilen = b.zeilen.map((z) =>
    b.art === "saldenliste"
      ? [z.nummer, z.text, z.soll, z.haben, z.betrag]
      : [z.ebene === 9 ? "Total" : EBENE[z.ebene], z.nummer, z.text, z.betrag],
  );
  const text = [`${b.titel} ${b.untertitel}`, kopf.join(";"), ...zeilen.map((r) => r.map(feld).join(";"))].join("\r\n") + "\r\n";
  return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, "utf8")]);
}

/** PDF A4 hoch mit Helvetica (eingebaute Schrift, keine Einbettung nötig) */
export function alsPdf(b: Bericht, erstellt: string): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margin: 50, info: { Title: `${b.titel} ${b.untertitel}`, Producer: "Rebell", Creator: "Rebell" } });
  const teile: Buffer[] = [];
  doc.on("data", (c: Buffer) => teile.push(c));
  const fertig = new Promise<Buffer>((ok) => doc.on("end", () => ok(Buffer.concat(teile))));

  const links = 50;
  const breite = doc.page.width - 100;
  const rechts = links + breite;
  const fuss = () => {
    // unterhalb des Rands schreiben, ohne dass pdfkit eine neue Seite beginnt
    const rand = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font("Helvetica").fontSize(7).fillColor("#666");
    doc.text(`Erstellt mit Rebell am ${erstellt}`, links, doc.page.height - 40, { width: breite, lineBreak: false });
    doc.page.margins.bottom = rand;
    doc.fillColor("#000");
  };

  doc.font("Helvetica-Bold").fontSize(14).text(b.titel, links, 50);
  doc.font("Helvetica").fontSize(10).text(b.untertitel);
  doc.moveDown(1);

  const saldenliste = b.art === "saldenliste";
  const spalten = saldenliste ? [rechts - 230, rechts - 150, rechts - 70] : [];
  if (saldenliste) {
    doc.font("Helvetica-Bold").fontSize(8);
    const y = doc.y;
    doc.text("Konto", links, y, { lineBreak: false });
    for (const [i, t] of ["Soll", "Haben", "Saldo"].entries()) doc.text(t, spalten[i]!, y, { width: 70, align: "right", lineBreak: false });
    doc.y = y + 12;
  }

  for (const z of b.zeilen) {
    if (doc.y > doc.page.height - 70) {
      fuss();
      doc.addPage();
    }
    const fett = z.ebene === 0 || z.ebene === 9;
    const groesse = z.ebene === 3 ? 8 : 9;
    const einzug = saldenliste ? 0 : [0, 10, 20, 30, 0][z.ebene === 9 ? 4 : z.ebene]!;
    if (z.ebene === 0 && !saldenliste) doc.moveDown(0.4);
    if (z.ebene === 9) {
      doc.moveTo(links, doc.y).lineTo(rechts, doc.y).lineWidth(0.5).stroke();
      doc.y += 3;
    }
    doc.font(fett ? "Helvetica-Bold" : z.ebene === 2 ? "Helvetica-Oblique" : "Helvetica").fontSize(groesse);
    const y = doc.y;
    const text = z.nummer ? `${z.nummer}  ${z.text}` : z.text;
    if (saldenliste) {
      doc.text(text, links, y, { width: spalten[0]! - links - 10, lineBreak: false, ellipsis: true });
      for (const [i, w] of [z.soll, z.haben, z.betrag].entries()) doc.text(chf(w), spalten[i]!, y, { width: 70, align: "right", lineBreak: false });
      doc.y = y + groesse + 4;
    } else {
      doc.text(text, links + einzug, y, { width: breite - einzug - 100 });
      const unten = doc.y;
      if (z.betrag !== undefined) doc.text(chf(z.betrag), rechts - 100, y, { width: 100, align: "right", lineBreak: false });
      doc.y = Math.max(unten, y + groesse + 2) + 2;
    }
  }
  fuss();
  doc.end();
  return fertig;
}
