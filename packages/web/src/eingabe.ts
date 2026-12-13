/**
 * Eingaben im Journal schnell und ohne Maus: Beträge und Daten so, wie man sie in der Schweiz tippt.
 * Beträge bleiben Zeichenketten mit zwei Nachkommastellen (nie Gleitkomma), wie in der API.
 */

/** "49" → "49.00", "1'234.5" → "1234.50", "12,30" → "12.30"; ungültig → null */
export function betragLesen(eingabe: string): string | null {
  const s = eingabe.trim().replace(/['’ ]/g, "").replace(",", ".");
  const m = /^(\d{1,17})(?:\.(\d{0,2}))?$/.exec(s);
  if (!m) return null;
  const franken = m[1]!.replace(/^0+(?=\d)/, "");
  const rappen = (m[2] ?? "").padEnd(2, "0");
  if (/^0+$/.test(franken) && rappen === "00") return null;
  return `${franken}.${rappen}`;
}

/** "1234.50" → "1'234.50" (Anzeige) */
export function betragAnzeigen(betrag: string): string {
  const [f, r = "00"] = betrag.split(".");
  return `${f!.replace(/\B(?=(\d{3})+(?!\d))/g, "'")}.${r}`;
}

/** Summe von Beträgen in Rappen (BigInt), zurück als Zeichenkette mit zwei Nachkommastellen */
export function summe(betraege: string[]): string {
  const rappen = betraege.reduce((s, b) => s + BigInt(b.replace(".", "")), 0n);
  const t = rappen.toString().padStart(3, "0");
  return `${t.slice(0, -2)}.${t.slice(-2)}`;
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Datum lesen: "1.3.2026", "01.03.26", "1.3." (Jahr aus dem Bezug), "1" (Monat und Jahr aus dem Bezug)
 * oder "2026-03-01". Bezug ist das zuletzt verwendete Datum (JJJJ-MM-TT). Ungültig → null.
 */
export function datumLesen(eingabe: string, bezug: string): string | null {
  const s = eingabe.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return gueltig(s);
  const [bj, bm] = bezug.split("-").map(Number) as [number, number];
  const m = /^(\d{1,2})(?:\.(\d{1,2})?(?:\.(\d{2}|\d{4})?)?)?$/.exec(s);
  if (!m) return null;
  const tag = Number(m[1]);
  const monat = m[2] ? Number(m[2]) : bm;
  let jahr = m[3] ? Number(m[3]) : bj;
  if (m[3]?.length === 2) jahr += 2000;
  return gueltig(`${jahr}-${pad(monat)}-${pad(tag)}`);
}

function gueltig(iso: string): string | null {
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

/** "2026-03-01" → "01.03.2026" */
export function datumAnzeigen(iso: string): string {
  const [j, m, t] = iso.slice(0, 10).split("-");
  return `${t}.${m}.${j}`;
}

/** Heute in der Schweiz als JJJJ-MM-TT */
export function heute(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(new Date());
}

/**
 * Kontobereich «von bis» (Sprint 9), gleich wie in der API: Kontonummern werden als Ziffernfolgen von links verglichen,
 * nicht als Zahlen. 10001 liegt in 1000 bis 1199, und «bis 1199» schliesst auch 11990 ein. Beide Grenzen gehören dazu.
 */
export function imKontobereich(nummer: string, von: string, bis: string): boolean {
  return nummer >= von && nummer.slice(0, bis.length) <= bis;
}

/** Unterschied zweier Beträge als Betrag ohne Vorzeichen, z. B. "108.10" und "100.00" ergibt "8.10" */
export function differenz(a: string, b: string): string {
  const rappen = (x: string) => BigInt(x.replace(".", ""));
  const d = rappen(a) - rappen(b);
  const r = d < 0n ? -d : d;
  return `${r / 100n}.${String(r % 100n).padStart(2, "0")}`;
}

/**
 * Kostenstellenbereich «von bis» (Sprint 12), gleich wie in der API: reine Zahlen werden als Zahlen verglichen
 * (90 liegt vor 100), sonst alphabetisch ohne Rücksicht auf Gross- und Kleinschreibung. Beide Grenzen gehören dazu.
 */
export function imKostenstellenbereich(nummer: string, von: string, bis: string): boolean {
  const zahl = (s: string) => /^\d+$/.test(s);
  if (zahl(von) && zahl(bis)) return zahl(nummer) && Number(nummer) >= Number(von) && Number(nummer) <= Number(bis);
  const [n, v, b] = [nummer.toUpperCase(), von.toUpperCase(), bis.toUpperCase()];
  return n >= v && n <= b;
}

/** Gilt am Tag (JJJJ-MM-TT)? Leere Grenzen heissen unbefristet. */
export function gueltigAm(x: { gueltigVon: string | null; gueltigBis: string | null }, tag: string): boolean {
  return (!x.gueltigVon || x.gueltigVon <= tag) && (!x.gueltigBis || x.gueltigBis >= tag);
}
