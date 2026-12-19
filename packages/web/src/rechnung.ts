/**
 * Lieferantenrechnung prüfen (Sprint 16): Rechnen in der Kontierungszeile, Confidence je Feld, Fundstelle im PDF.
 * Beträge sind Zeichenketten mit zwei Nachkommastellen; gerechnet wird in Rappen (nie Gleitkomma).
 */
import type { RechnungLesung, RechnungZeile } from "./api.js";

/** "100", "1'234.5", "-12,30" → "100.00" …; leer oder ungültig → null (anders als im Journal sind 0 und negative Beträge erlaubt) */
export function rechnungBetragLesen(eingabe: string): string | null {
  const s = eingabe.trim().replace(/['’\s]/g, "").replace(",", ".");
  const m = /^(-?)(\d{1,13})(?:\.(\d{0,2}))?$/.exec(s);
  if (!m) return null;
  const rappen = BigInt(m[2]!) * 100n + BigInt((m[3] ?? "").padEnd(2, "0"));
  return ausRappen(m[1] && rappen !== 0n ? -rappen : rappen);
}

const inRappen = (b: string): bigint => {
  const neg = b.startsWith("-");
  const [f, r = ""] = b.replace("-", "").split(".");
  const w = BigInt(f || "0") * 100n + BigInt(r.padEnd(2, "0").slice(0, 2));
  return neg ? -w : w;
};
const ausRappen = (r: bigint): string => {
  const t = (r < 0n ? -r : r).toString().padStart(3, "0");
  return `${r < 0n ? "-" : ""}${t.slice(0, -2)}.${t.slice(-2)}`;
};
/** Satz "8.1" → Zehntausendstel (810) */
const satzTeile = (satz: string): bigint => {
  const [g, d = ""] = satz.split(".");
  return BigInt(g || "0") * 100n + BigInt(d.padEnd(2, "0").slice(0, 2));
};
/** kaufmännisch runden: a / b auf ganze Rappen */
const teilen = (a: bigint, b: bigint): bigint => {
  const neg = a < 0n;
  const q = ((neg ? -a : a) * 2n + b) / (b * 2n);
  return neg ? -q : q;
};

export const betraegeSumme = (betraege: readonly (string | null)[]): string => ausRappen(betraege.reduce((s, b) => s + (b ? inRappen(b) : 0n), 0n));

/**
 * Rechnet die Zeile nach einer Eingabe nach: aus Netto oder Brutto und dem Satz des MWST-Codes entsteht der Rest.
 * Ein von Hand gesetzter MWST-Betrag bleibt stehen (er gilt laut Rechnung); dann folgt Brutto aus Netto plus MWST.
 * satz null: Code ohne Steuerberechnung, MWST leer und Brutto gleich Netto.
 */
export function zeileRechnen(z: RechnungZeile, geaendert: "netto" | "brutto" | "mwst" | "mwstCode", satz: string | null): RechnungZeile {
  const s = satz === null ? null : satzTeile(satz);
  if (s === null || s === 0n) {
    const wert = geaendert === "brutto" ? z.brutto : (z.netto ?? z.brutto);
    return { ...z, netto: wert, brutto: wert, mwst: s === null ? null : wert === null ? null : "0.00" };
  }
  if (geaendert === "mwst") {
    if (z.netto === null || z.mwst === null) return z;
    return { ...z, brutto: ausRappen(inRappen(z.netto) + inRappen(z.mwst)) };
  }
  if (geaendert === "brutto" || (geaendert === "mwstCode" && z.netto === null)) {
    if (z.brutto === null) return { ...z, netto: null, mwst: null };
    const brutto = inRappen(z.brutto);
    const netto = teilen(brutto * 10000n, 10000n + s);
    return { ...z, netto: ausRappen(netto), mwst: ausRappen(brutto - netto) };
  }
  if (z.netto === null) return { ...z, brutto: null, mwst: null };
  const netto = inRappen(z.netto);
  const mwst = teilen(netto * s, 10000n);
  return { ...z, mwst: ausRappen(mwst), brutto: ausRappen(netto + mwst) };
}

export const CONFIDENCE_TEXT = { tief: "Tief", mittel: "Mittel", hoch: "Hoch", sehr_hoch: "Sehr hoch" } as const;
export type Confidence = keyof typeof CONFIDENCE_TEXT;

/**
 * Die Lesung, die zu einem Feld der Maske gehört: der Wert des Atomic-Agents (oder gerechnet), sonst der des QR-Codes.
 * `qr` sagt, ob der QR-Code denselben Wert trägt.
 */
export function lesungZumFeld(lesungen: readonly RechnungLesung[], feld: string, position: number | null = null): { lesung: RechnungLesung; qr: boolean } | null {
  const alle = lesungen.filter((l) => l.feld === feld && l.position === position && l.nr === 0);
  const qr = alle.find((l) => l.quelle === "qr" && l.wert !== null);
  const lesung = alle.find((l) => l.quelle !== "qr" && l.wert !== null) ?? qr ?? alle[0];
  return lesung ? { lesung, qr: qr !== undefined } : null;
}

export interface Textstueck {
  text: string;
  /** Lage auf der Seite in Bildpunkten der Anzeige */
  x: number;
  y: number;
  breite: number;
  hoehe: number;
}

const gleich = (s: string) => s.toLowerCase().replace(/[’`´]/g, "'").replace(/\s+/g, "");

/**
 * Sucht den Wortlaut in der Textlage einer PDF-Seite und liefert die Rechtecke der Fundstelle.
 * Leerzeichen und Zeilenwechsel zählen nicht (das PDF trennt Text anders als das Auge). Nicht gefunden: leere Liste.
 * Kommt der Wortlaut mehrmals vor, gilt die erste Stelle.
 */
export function fundstelleSuchen(stuecke: readonly Textstueck[], wortlaut: string): { x: number; y: number; breite: number; hoehe: number }[] {
  const nadel = gleich(wortlaut);
  if (nadel.length < 2) return [];
  let heu = "";
  const lage: { stueck: number; von: number; laenge: number }[] = [];
  stuecke.forEach((s, i) => {
    const t = gleich(s.text);
    if (!t) return;
    lage.push({ stueck: i, von: heu.length, laenge: t.length });
    heu += t;
  });
  const start = heu.indexOf(nadel);
  if (start < 0) return [];
  const ende = start + nadel.length;
  return lage
    .filter((l) => l.von < ende && l.von + l.laenge > start)
    .map((l) => {
      const s = stuecke[l.stueck]!;
      const a = Math.max(0, start - l.von) / l.laenge;
      const b = Math.min(l.laenge, ende - l.von) / l.laenge;
      return { x: s.x + s.breite * a, y: s.y, breite: s.breite * (b - a), hoehe: s.hoehe };
    });
}
