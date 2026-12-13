import { FachFehler } from "./fehler.js";

/**
 * Prüfungen für Stammdaten (F7). Die Datenbank prüft dasselbe noch einmal (rebell.uid_gueltig, rebell.iban_gueltig).
 * UID nach UID-Register (BFS): CHE-123.456.789, Prüfziffer Modulo 11 mit den Gewichten 5 4 3 2 7 6 5 4.
 * IBAN nach ISO 13616: Modulo 97; Schweiz und Liechtenstein mit 21 Zeichen.
 */
const GEWICHTE = [5, 4, 3, 2, 7, 6, 5, 4];

export function uidPruefziffer(acht: string): number | null {
  const s = GEWICHTE.reduce((a, g, i) => a + g * Number(acht[i]), 0);
  const p = 11 - (s % 11);
  if (p === 10) return null; // diese Nummern vergibt das Register nicht
  return p === 11 ? 0 : p;
}

/** "CHE116281710", "che-116.281.710 MWST" → "CHE-116.281.710"; ungültig → FachFehler uid_ungueltig */
export function uidNormalisieren(eingabe: string): string {
  const ziffern = eingabe.toUpperCase().replace(/\s*(MWST|TVA|IVA|HR|RC|RI)$/, "").replace(/^CHE/, "").replace(/[\s.-]/g, "");
  if (!/^\d{9}$/.test(ziffern) || !/^CHE/i.test(eingabe.trim())) throw new FachFehler("uid_ungueltig", eingabe);
  if (uidPruefziffer(ziffern.slice(0, 8)) !== Number(ziffern[8])) throw new FachFehler("uid_ungueltig", `${eingabe}: Prüfziffer`);
  return `CHE-${ziffern.slice(0, 3)}.${ziffern.slice(3, 6)}.${ziffern.slice(6)}`;
}

/** "CH93 0076 2011 6238 5295 7" → "CH9300762011623852957"; ungültig → FachFehler iban_ungueltig */
export function ibanNormalisieren(eingabe: string): string {
  const s = eingabe.toUpperCase().replace(/\s/g, "");
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) throw new FachFehler("iban_ungueltig", eingabe);
  if ((s.startsWith("CH") || s.startsWith("LI")) && s.length !== 21) throw new FachFehler("iban_ungueltig", `${eingabe}: Länge`);
  const umgestellt = s.slice(4) + s.slice(0, 4);
  let rest = 0;
  for (const c of umgestellt) {
    const n = c >= "A" ? String(c.charCodeAt(0) - 55) : c;
    for (const d of n) rest = (rest * 10 + Number(d)) % 97;
  }
  if (rest !== 1) throw new FachFehler("iban_ungueltig", `${eingabe}: Prüfziffer`);
  return s;
}

/**
 * Kontobereich «von bis» (Sprint 9): Kontonummern werden als Ziffernfolgen von links verglichen, nicht als Zahlen.
 * So liegt 10001 im Bereich 1000 bis 1199, und «bis 1199» schliesst auch 11990 ein. Beide Grenzen gehören dazu.
 */
export function imKontobereich(nummer: string, von: string, bis: string): boolean {
  return nummer >= von && nummer.slice(0, bis.length) <= bis;
}

/**
 * Kostenstellenbereich «von bis» (Sprint 12): Sind Nummer und beide Grenzen reine Zahlen, wird als Zahl verglichen
 * (90 liegt vor 100). Sonst alphabetisch ohne Rücksicht auf Gross- und Kleinschreibung. Beide Grenzen gehören dazu.
 */
export function imKostenstellenbereich(nummer: string, von: string, bis: string): boolean {
  const zahl = (s: string) => /^\d+$/.test(s);
  if (zahl(von) && zahl(bis)) return zahl(nummer) && Number(nummer) >= Number(von) && Number(nummer) <= Number(bis);
  const [n, v, b] = [nummer.toUpperCase(), von.toUpperCase(), bis.toUpperCase()];
  return n >= v && n <= b;
}
