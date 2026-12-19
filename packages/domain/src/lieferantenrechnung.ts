import { Dezimal, betrag, type Betrag } from "./betrag.js";
import type { SwissQr } from "./qr-rechnung.js";
import { ibanNormalisieren, uidNormalisieren } from "./stammdaten.js";
import type { MwstTyp } from "./steuer.js";

/**
 * Lieferantenrechnung auslesen (Sprint 16). Die Atomic-Agents liefern je Feld eine Lesung; hier stehen die harten
 * Prüfungen des Haupt-Agents (Stufe 2), der Abgleich mit den Lieferantenstammdaten und der Vorschlag der
 * Kontierungszeilen. Alles reine Funktionen: kein Modell, keine Datenbank.
 */
export const CONFIDENCE = ["tief", "mittel", "hoch", "sehr_hoch"] as const;
export type Confidence = (typeof CONFIDENCE)[number];

/** Felder auf Kopfebene. Mehrfachwerte (IBAN, MWST-Sätze) tragen eine laufende Nummer `nr`. */
export const KOPF_FELDER = [
  "lieferant_name", "lieferant_strasse", "lieferant_hausnummer", "lieferant_plz", "lieferant_ort",
  "rechnungsnummer", "rechnungsreferenz", "uid", "mwst_id", "rechnungsdatum", "waehrung",
  "nettobetrag", "bruttobetrag", "rundungsbetrag",
  "mwst_satz", "mwst_grundlage", "mwst_betrag",
  "zahlungsbedingung", "faellig_am", "tage_netto", "skonto_prozent", "skonto_tage",
  "iban", "bic", "zahlungsreferenz", "zahlungsempfaenger",
  "rechnungsinhalt", "belegart", "rechnungsempfaenger", "position_wortlaut",
] as const;
/** Felder je Rechnungsposition */
export const POSITIONS_FELDER = [
  "pos_artikelnummer", "pos_bezeichnung", "pos_anzahl", "pos_mengeneinheit", "pos_preis_exkl", "pos_preis_inkl",
  "pos_mwst_satz", "pos_nettobetrag", "pos_bruttobetrag", "pos_mwst_betrag", "pos_inhalt",
] as const;
export type RechnungsFeld = (typeof KOPF_FELDER)[number] | (typeof POSITIONS_FELDER)[number];

export type LesungQuelle = "agent" | "qr" | "gerechnet";

export interface Lesung {
  feld: RechnungsFeld;
  /** 1 bis n bei Positionsfeldern, sonst null */
  position: number | null;
  /** laufende Nummer bei Mehrfachwerten, sonst 0 */
  nr: number;
  /** null: «nicht vorhanden» */
  wert: string | null;
  /** Wortlaut auf der Rechnung (Fundstelle) */
  wortlaut: string | null;
  seite: number | null;
  quelle: LesungQuelle;
  /** Einschätzung des Agents */
  confidenceAgent: Confidence | null;
  /** nach den Prüfungen */
  confidence: Confidence | null;
  /** Grund der Korrektur */
  grund: string | null;
}

// ---------------------------------------------------------------------------
// Feste Form der Werte
// ---------------------------------------------------------------------------
/** "CHF 1'234.50", "1.234,50", "108.–" → "1234.50"; nicht lesbar → null */
export function betragLesen(text: string): Betrag | null {
  let s = text.replace(/[\s'’`]/g, "").replace(/(CHF|EUR|USD|GBP|Fr\.?|SFr\.?|€|\$)/gi, "").replace(/[–—]/g, "-");
  s = s.replace(/\.-+$/, ".00").replace(/-+$/, "");
  if (!/^-?[\d.,]+$/.test(s) || !/\d/.test(s)) return null;
  const komma = s.lastIndexOf(",");
  const punkt = s.lastIndexOf(".");
  if (komma > punkt) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  if ((s.match(/\./g) ?? []).length > 1) {
    const letzter = s.lastIndexOf(".");
    s = s.slice(0, letzter).replace(/\./g, "") + s.slice(letzter);
  }
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return betrag(s);
}

/** "03.02.2025", "3.2.25", "03/02/2025", "2025-02-03" → "2025-02-03" (Tag vor Monat); ungültig → null */
export function datumLesen(text: string): string | null {
  const t = text.trim();
  let j: string, m: string, d: string;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  const ch = /^(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})$/.exec(t);
  if (iso) [, j, m, d] = iso as unknown as [string, string, string, string];
  else if (ch) {
    d = ch[1]!;
    m = ch[2]!;
    j = ch[3]!.length === 2 ? `20${ch[3]}` : ch[3]!;
  } else return null;
  const wert = `${j}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const datum = new Date(`${wert}T00:00:00Z`);
  return !Number.isNaN(datum.getTime()) && datum.toISOString().slice(0, 10) === wert ? wert : null;
}

/** "8.1%", "8,10 %" → "8.1" */
export function satzLesen(text: string): string | null {
  const s = text.replace(/[\s%]/g, "").replace(",", ".");
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(s)) return null;
  return new Dezimal(s).toString();
}

export function tageZwischen(von: string, bis: string): number | null {
  const a = Date.parse(`${von}T00:00:00Z`);
  const b = Date.parse(`${bis}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) return null;
  return Math.round((b - a) / 86_400_000);
}

export function faelligAm(rechnungsdatum: string, tageNetto: number): string {
  const d = new Date(`${rechnungsdatum}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + tageNetto);
  return d.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Haupt-Agent, Stufe 2: harte Prüfungen und Confidence
// ---------------------------------------------------------------------------
/** Felder, bei denen der QR-Code vor dem Agent gilt */
const QR_GILT: readonly RechnungsFeld[] = ["iban", "zahlungsreferenz", "bruttobetrag", "waehrung"];
const REIHENFOLGE_QR: readonly LesungQuelle[] = ["qr", "agent", "gerechnet"];
const REIHENFOLGE: readonly LesungQuelle[] = ["agent", "qr", "gerechnet"];

/** Der Wert, der für ein Feld gilt: bei IBAN, Referenz, Betrag und Währung der QR-Code, sonst der Agent */
export function geltend(lesungen: readonly Lesung[], feld: RechnungsFeld, position: number | null = null, nr = 0): Lesung | undefined {
  if (nr === 0 && position === null && (feld === "iban")) return geltendeAlle(lesungen, feld)[0];
  for (const quelle of QR_GILT.includes(feld) ? REIHENFOLGE_QR : REIHENFOLGE) {
    const treffer = lesungen.find((x) => x.feld === feld && x.position === position && x.nr === nr && x.quelle === quelle && x.wert !== null);
    if (treffer) return treffer;
  }
  return undefined;
}

/** Alle geltenden Werte eines Mehrfachfeldes, ohne Doppelte, in der Reihenfolge der Geltung */
export function geltendeAlle(lesungen: readonly Lesung[], feld: RechnungsFeld, position: number | null = null): Lesung[] {
  const aus: Lesung[] = [];
  for (const quelle of QR_GILT.includes(feld) ? REIHENFOLGE_QR : REIHENFOLGE) {
    for (const x of lesungen.filter((y) => y.feld === feld && y.position === position && y.quelle === quelle && y.wert !== null).sort((a, b) => a.nr - b.nr)) {
      if (!aus.some((y) => y.wert === x.wert)) aus.push(x);
    }
  }
  return aus;
}

const ziffernUid = (s: string | null | undefined): string | null => {
  if (!s) return null;
  try {
    return uidNormalisieren(s.replace(/\s*(MWST|TVA|IVA|VAT)\s*$/i, "")).replace(/\D/g, "");
  } catch {
    return null;
  }
};
const ibanOderNull = (s: string | null | undefined): string | null => {
  if (!s) return null;
  try {
    return ibanNormalisieren(s);
  } catch {
    return null;
  }
};
const kompakt = (s: string) => s.replace(/\s/g, "").toUpperCase();

export interface StammFuerPruefung {
  uid: string | null;
  mwstNummer: string | null;
  ibans: readonly string[];
}

/**
 * Prüft die Lesungen der Agents, ergänzt die Werte aus dem QR-Code und gerechnete Werte und setzt die Confidence.
 * Die übergebenen Lesungen bleiben unverändert; das Ergebnis ist eine neue Liste.
 * `stamm`: der erkannte Lieferant, sobald der Abgleich ihn kennt.
 */
export function lesungenPruefen(eingabe: readonly Lesung[], qr: SwissQr | null, stamm: StammFuerPruefung | null = null, qrSeite: number | null = null): Lesung[] {
  const ls: Lesung[] = eingabe
    .filter((x) => x.quelle === "agent")
    .map((x) => {
      const zuHoch = x.confidenceAgent === "sehr_hoch";
      return { ...x, confidence: zuHoch ? "hoch" : x.confidenceAgent, grund: zuHoch ? "«Sehr hoch» nur mit Bestätigung durch eine Prüfung" : null };
    });
  /** durch den QR-Code bestätigt: eine andere Prüfung wertet nicht mehr ab */
  const bestaetigt = new Set<Lesung>();
  const agent = (feld: RechnungsFeld, position: number | null = null) =>
    ls.filter((x) => x.feld === feld && x.position === position && x.quelle === "agent" && x.wert !== null);
  const hoch = (x: Lesung, grund: string) => {
    x.confidence = "sehr_hoch";
    x.grund = grund;
  };
  const tief = (x: Lesung, grund: string) => {
    if (bestaetigt.has(x)) return;
    x.confidence = "tief";
    x.grund = grund;
  };

  // 1. Prüfziffern
  for (const x of agent("iban")) if (!ibanOderNull(x.wert)) tief(x, "Prüfziffer der IBAN stimmt nicht");
  for (const f of ["uid", "mwst_id"] as const) for (const x of agent(f)) if (!ziffernUid(x.wert)) tief(x, "Prüfziffer der UID stimmt nicht");

  // 2. QR-Code: Werte als eigene Lesungen, Vergleich mit den Agents
  const qrLesungen: Lesung[] = [];
  const ausQr = (feld: RechnungsFeld, wert: string | null | undefined, gleich: (agentWert: string, qrWert: string) => boolean, mehrfach = false) => {
    if (!wert) return;
    qrLesungen.push({ feld, position: null, nr: 0, wert, wortlaut: null, seite: qrSeite, quelle: "qr", confidenceAgent: null, confidence: "sehr_hoch", grund: "aus dem QR-Code gelesen" });
    const kandidaten = agent(feld);
    const treffer = kandidaten.filter((x) => gleich(x.wert!, wert));
    for (const x of treffer) {
      hoch(x, "stimmt mit dem QR-Code überein");
      bestaetigt.add(x);
    }
    if (treffer.length === 0 || !mehrfach) for (const x of kandidaten) if (!treffer.includes(x)) tief(x, `QR-Code sagt ${wert}`);
  };
  if (qr) {
    ausQr("iban", qr.iban, (a, q) => kompakt(a) === q, true);
    ausQr("zahlungsreferenz", qr.referenz, (a, q) => kompakt(a) === q);
    ausQr("bruttobetrag", qr.betrag, (a, q) => betragLesen(a) === q);
    ausQr("waehrung", qr.waehrung, (a, q) => kompakt(a) === q);
    ausQr("zahlungsempfaenger", qr.empfaenger.name, () => true);
    const s1 = qr.rechnungsinformation;
    if (s1) {
      ausQr("rechnungsnummer", s1.rechnungsnummer, (a, q) => kompakt(a) === kompakt(q));
      ausQr("rechnungsdatum", s1.belegdatum, (a, q) => datumLesen(a) === q);
      ausQr("uid", s1.uid, (a, q) => ziffernUid(a) === ziffernUid(q));
      if (s1.tageNetto !== null) ausQr("tage_netto", String(s1.tageNetto), (a, q) => a.trim() === q);
    }
  }

  // 3. UID und MWST-ID aus zwei Agents: gleiche Nummer stützt (Festlegung 2)
  const uid = agent("uid")[0];
  const mwstId = agent("mwst_id")[0];
  const uidZ = ziffernUid(uid?.wert);
  if (uid && mwstId && uidZ && uidZ === ziffernUid(mwstId.wert)) {
    for (const x of [uid, mwstId]) {
      if (x.confidence === "tief" || x.confidence === "mittel" || x.confidence === null) {
        x.confidence = "hoch";
        x.grund = "UID und MWST-ID stimmen überein";
      }
    }
  }

  // 4. Stammdaten des erkannten Lieferanten: gültige Prüfziffer und Übereinstimmung
  if (stamm) {
    const stammUid = [ziffernUid(stamm.uid), ziffernUid(stamm.mwstNummer)].filter(Boolean);
    for (const f of ["uid", "mwst_id"] as const) {
      for (const x of agent(f)) {
        const z = ziffernUid(x.wert);
        if (z && stammUid.includes(z)) hoch(x, "Prüfziffer gültig und gleich wie in den Stammdaten");
      }
    }
    for (const x of agent("iban")) {
      const i = ibanOderNull(x.wert);
      if (i && stamm.ibans.includes(i) && x.confidence !== "tief") hoch(x, "Prüfziffer gültig und gleich wie in den Stammdaten");
    }
  }

  // 5. Rechnung: Netto plus Steuer plus Rundung gleich Brutto
  const zahl = (x: Lesung | undefined) => (x?.wert ? betragLesen(x.wert) : null);
  const netto = agent("nettobetrag")[0];
  const bruttoAgent = agent("bruttobetrag")[0];
  const bruttoWert = qr?.betrag ?? zahl(bruttoAgent);
  const steuern = agent("mwst_betrag");
  const rundung = agent("rundungsbetrag")[0];
  const nettoWert = zahl(netto);
  if (nettoWert !== null && bruttoWert !== null && steuern.every((x) => zahl(x) !== null)) {
    const summe = steuern.reduce((s, x) => s.plus(zahl(x)!), new Dezimal(nettoWert)).plus(zahl(rundung) ?? 0);
    const teile = [netto!, ...steuern, ...(rundung ? [rundung] : [])];
    if (summe.equals(bruttoWert)) {
      for (const x of teile) hoch(x, "Netto plus Steuer ergibt Brutto");
      if (bruttoAgent && zahl(bruttoAgent) === bruttoWert) hoch(bruttoAgent, bestaetigt.has(bruttoAgent) ? bruttoAgent.grund! : "Netto plus Steuer ergibt Brutto");
    } else {
      const grund = `Netto plus Steuer ergibt ${betrag(summe)}, nicht Brutto ${bruttoWert}`;
      for (const x of teile) tief(x, grund);
      // steht das Brutto im QR-Code, liegt der Fehler bei Netto oder Steuer (oder der Agent ist schon korrigiert)
      if (bruttoAgent && !qr?.betrag) tief(bruttoAgent, grund);
    }
  }

  // 6. Summe der Positionen gegen das Total
  const positionen = [...new Set(ls.filter((x) => x.position !== null).map((x) => x.position!))].sort((a, b) => a - b);
  const summePruefen = (feld: RechnungsFeld, total: Betrag | null, name: string): boolean => {
    if (total === null || positionen.length === 0) return false;
    const werte = positionen.map((p) => ls.find((x) => x.feld === feld && x.position === p && x.quelle === "agent"));
    if (werte.some((x) => !x || zahl(x) === null)) return false;
    const summe = werte.reduce((s, x) => s.plus(zahl(x)!), new Dezimal(0));
    const mitRundung = summe.plus(zahl(rundung) ?? 0);
    if (summe.equals(total) || mitRundung.equals(total)) {
      for (const x of werte) hoch(x!, `Summe der Positionen ergibt ${name}`);
      return true;
    }
    for (const x of werte) tief(x!, `Summe der Positionen ergibt ${betrag(summe)}, nicht ${name} ${total}`);
    return true;
  };
  summePruefen("pos_nettobetrag", nettoWert, "Netto");
  summePruefen("pos_bruttobetrag", bruttoWert, "Brutto");

  // 7. Gerechnete Werte je Position (stehen nicht auf der Rechnung)
  const gerechnet: Lesung[] = [];
  for (const p of positionen) {
    const wert = (feld: RechnungsFeld) => ls.find((x) => x.feld === feld && x.position === p && x.wert !== null)?.wert ?? null;
    const satzText = wert("pos_mwst_satz");
    const satz = satzText ? satzLesen(satzText) : null;
    if (satz === null) continue;
    const n = wert("pos_nettobetrag") ? betragLesen(wert("pos_nettobetrag")!) : null;
    const b = wert("pos_bruttobetrag") ? betragLesen(wert("pos_bruttobetrag")!) : null;
    const neu = (feld: RechnungsFeld, w: Betrag, grund: string) => {
      if (wert(feld) !== null) return;
      gerechnet.push({ feld, position: p, nr: 0, wert: w, wortlaut: null, seite: null, quelle: "gerechnet", confidenceAgent: null, confidence: "mittel", grund });
    };
    if (n !== null) {
      const steuer = betrag(new Dezimal(n).times(satz).dividedBy(100));
      neu("pos_mwst_betrag", steuer, `gerechnet: ${satz} % von ${n}`);
      neu("pos_bruttobetrag", betrag(new Dezimal(n).plus(steuer)), "gerechnet: Netto plus Steuer");
    } else if (b !== null) {
      const nettoGerechnet = betrag(new Dezimal(b).times(100).dividedBy(new Dezimal(100).plus(satz)));
      neu("pos_nettobetrag", nettoGerechnet, `gerechnet: Brutto ohne ${satz} %`);
      neu("pos_mwst_betrag", betrag(new Dezimal(b).minus(nettoGerechnet)), "gerechnet: Brutto minus Netto");
    }
  }

  return [...ls, ...qrLesungen, ...gerechnet];
}

// ---------------------------------------------------------------------------
// Abgleich mit den Lieferantenstammdaten (Programm, kein Modell)
// ---------------------------------------------------------------------------
export interface StammLieferant extends StammFuerPruefung {
  id: string;
  name: string;
  strasse: string | null;
  hausnummer: string | null;
  plz: string | null;
  ort: string | null;
}

export interface GelesenerLieferant {
  name: string | null;
  strasse: string | null;
  hausnummer: string | null;
  plz: string | null;
  ort: string | null;
  uid: string | null;
  mwstId: string | null;
  /** die geltende IBAN der Rechnung */
  iban: string | null;
}

export type StammFeld = "name" | "strasse" | "hausnummer" | "plz" | "ort" | "uid" | "mwstNummer";
export type AbgleichWarnung = "uid_weicht_ab" | "mwst_id_weicht_ab" | "iban_neu" | "iban_fremd";

export interface Abgleich {
  /** eindeutig: über UID, MWST-ID oder IBAN; vermutet: nur über Name und PLZ */
  ergebnis: "eindeutig" | "vermutet" | "mehrere" | "keiner";
  ueber: "uid" | "iban" | "name_plz" | null;
  lieferantId: string | null;
  kandidaten: string[];
  /** Vorschlag «Stammdaten aktualisieren»: je Feld alt und neu */
  abweichungen: { feld: StammFeld; alt: string | null; neu: string }[];
  /** bekannt: beim Lieferanten hinterlegt; neu: nirgends; fremd: bei einem anderen Lieferanten; keine: Rechnung ohne IBAN */
  iban: "bekannt" | "neu" | "fremd" | "keine";
  ibanFremdLieferantId: string | null;
  warnungen: AbgleichWarnung[];
}

const schreibweise = (s: string | null | undefined): string =>
  (s ?? "").toLowerCase().replace(/str\.(?=\s|$)/g, "strasse").replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();

export function lieferantAbgleichen(g: GelesenerLieferant, lieferanten: readonly StammLieferant[]): Abgleich {
  const gUid = ziffernUid(g.uid);
  const gMwst = ziffernUid(g.mwstId);
  const gIban = ibanOderNull(g.iban);
  const nummern = [gUid, gMwst].filter((x): x is string => x !== null);

  let ueber: Abgleich["ueber"] = null;
  let treffer: StammLieferant[] = [];
  if (nummern.length) {
    treffer = lieferanten.filter((l) => [ziffernUid(l.uid), ziffernUid(l.mwstNummer)].some((z) => z !== null && nummern.includes(z)));
    if (treffer.length) ueber = "uid";
  }
  if (!treffer.length && gIban) {
    treffer = lieferanten.filter((l) => l.ibans.includes(gIban));
    if (treffer.length) ueber = "iban";
  }
  if (!treffer.length && g.name && g.plz) {
    treffer = lieferanten.filter((l) => schreibweise(l.name) === schreibweise(g.name) && schreibweise(l.plz) === schreibweise(g.plz));
    if (treffer.length) ueber = "name_plz";
  }

  const l = treffer.length === 1 ? treffer[0]! : null;
  return {
    ergebnis: treffer.length === 0 ? "keiner" : treffer.length > 1 ? "mehrere" : ueber === "name_plz" ? "vermutet" : "eindeutig",
    ueber,
    lieferantId: l?.id ?? null,
    kandidaten: treffer.map((x) => x.id),
    ...lieferantVergleichen(g, l, lieferanten),
  };
}

/**
 * Vergleicht die gelesenen Angaben mit einem bestimmten Lieferanten (dem erkannten oder dem von der Person gewählten):
 * Abweichungen für «Stammdaten aktualisieren», Stand der IBAN und Warnungen. Ohne Lieferant nur der Stand der IBAN.
 */
export function lieferantVergleichen(
  g: GelesenerLieferant, l: StammLieferant | null, lieferanten: readonly StammLieferant[],
): Pick<Abgleich, "abweichungen" | "iban" | "ibanFremdLieferantId" | "warnungen"> {
  const gUid = ziffernUid(g.uid);
  const gMwst = ziffernUid(g.mwstId);
  const gIban = ibanOderNull(g.iban);
  const abgleich: Pick<Abgleich, "abweichungen" | "iban" | "ibanFremdLieferantId" | "warnungen"> = { abweichungen: [], iban: "keine", ibanFremdLieferantId: null, warnungen: [] };
  if (gIban) {
    if (l?.ibans.includes(gIban)) abgleich.iban = "bekannt";
    else {
      const fremd = lieferanten.find((x) => x.id !== l?.id && x.ibans.includes(gIban));
      if (fremd && l) {
        abgleich.iban = "fremd";
        abgleich.ibanFremdLieferantId = fremd.id;
        abgleich.warnungen.push("iban_fremd");
      } else {
        abgleich.iban = "neu";
        if (l) abgleich.warnungen.push("iban_neu");
      }
    }
  }
  if (!l) return abgleich;

  for (const feld of ["name", "strasse", "hausnummer", "plz", "ort"] as const) {
    const neu = g[feld]?.trim();
    if (neu && schreibweise(neu) !== schreibweise(l[feld])) abgleich.abweichungen.push({ feld, alt: l[feld], neu });
  }
  const nummer = (feld: "uid" | "mwstNummer", gelesenWert: string | null, gelesenZiffern: string | null, warnung: AbgleichWarnung) => {
    if (!gelesenWert || !gelesenZiffern) return;
    const alt = ziffernUid(l[feld]);
    // dieselbe Nummer steht schon im anderen Feld (UID und MWST-Nummer sind meist gleich): nichts vorzuschlagen
    if (alt === null && ziffernUid(feld === "uid" ? l.mwstNummer : l.uid) === gelesenZiffern) return;
    if (alt === null) abgleich.abweichungen.push({ feld, alt: l[feld], neu: gelesenWert.trim() });
    else if (alt !== gelesenZiffern) abgleich.warnungen.unshift(warnung);
  };
  nummer("mwstNummer", g.mwstId, gMwst, "mwst_id_weicht_ab");
  nummer("uid", g.uid, gUid, "uid_weicht_ab");
  return abgleich;
}

/** N3: Passt der gelesene Rechnungsempfänger zum eigenen Unternehmen? (Name kommt im Empfänger vor; «c/o» zählt nicht) */
export function empfaengerPasst(empfaenger: string, unternehmenName: string): boolean {
  const e = schreibweise(empfaenger);
  const u = schreibweise(unternehmenName);
  if (!u) return false;
  let stelle = e.indexOf(u);
  if (stelle === -1) {
    // Die Rechtsform am Schluss lassen Lieferanten oft weg. Dann muss der Name für sich stehen (Ende, Komma, Zeilenwechsel
    // oder Ziffer danach), damit «Alpaca Finance GmbH» nicht als «Alpaca AG» durchgeht.
    const kurz = u.replace(/ (ag|gmbh|sa|s[aà]rl|sagl|kig|kmg|genossenschaft|verein|stiftung)$/, "");
    if (kurz === u) return false;
    const roh = empfaenger.toLowerCase().replace(/[ \t]+/g, " ");
    const muster = new RegExp(`(^|[^a-zäöüéèà0-9])${kurz.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} ?($|[,;\n\r]|\\d)`);
    const treffer = muster.exec(roh);
    if (!treffer) return false;
    stelle = schreibweise(roh.slice(0, treffer.index + treffer[1]!.length)).length;
  }
  const co = e.search(/\bc\/o\b|\bp\.?\s?a\.?\b|\bz\.?\s?hd?\b/);
  return co === -1 || stelle < co;
}

// ---------------------------------------------------------------------------
// Zahlungsbedingung der Rechnung gegen die Stammdaten
// ---------------------------------------------------------------------------
export interface StammZahlungsbedingung {
  id: string;
  tageNetto: number;
  skonto: readonly { tage: number; prozent: string }[];
}
export type ZahlungsbedingungWarnung = "weicht_vom_lieferanten_ab" | "nicht_in_stammdaten";

export function zahlungsbedingungAbgleichen(
  gelesen: { tageNetto: number | null; skonto?: readonly { tage: number; prozent: string }[] },
  bedingungen: readonly StammZahlungsbedingung[],
  lieferantBedingungId: string | null,
): { zahlungsbedingungId: string | null; warnung: ZahlungsbedingungWarnung | null } {
  if (gelesen.tageNetto === null) return { zahlungsbedingungId: lieferantBedingungId, warnung: null };
  const skonto = gelesen.skonto ?? [];
  const gleichesSkonto = (b: StammZahlungsbedingung) =>
    b.skonto.length === skonto.length && b.skonto.every((s, i) => s.tage === skonto[i]!.tage && new Dezimal(s.prozent).equals(skonto[i]!.prozent));
  const passend = bedingungen.filter((b) => b.tageNetto === gelesen.tageNetto);
  const wahl =
    passend.find((b) => b.id === lieferantBedingungId && gleichesSkonto(b)) ??
    passend.find(gleichesSkonto) ??
    passend.find((b) => b.id === lieferantBedingungId) ??
    passend[0];
  if (!wahl) return { zahlungsbedingungId: lieferantBedingungId, warnung: "nicht_in_stammdaten" };
  return { zahlungsbedingungId: wahl.id, warnung: lieferantBedingungId !== null && wahl.id !== lieferantBedingungId ? "weicht_vom_lieferanten_ab" : null };
}

// ---------------------------------------------------------------------------
// Vorschlag der Kontierungszeilen
// ---------------------------------------------------------------------------
export interface KontierungVorschlag {
  text: string | null;
  /** MWST-Satz in Prozent, null: ohne MWST */
  satz: string | null;
  netto: Betrag | null;
  mwst: Betrag | null;
  brutto: Betrag | null;
}

export interface KontierungGrundlage {
  netto: Betrag | null;
  brutto: Betrag | null;
  /** N2: geht in den Nettobetrag der ersten Zeile */
  rundung: Betrag | null;
  saetze: readonly { satz: string; grundlage: Betrag | null; steuer: Betrag | null }[];
  positionen: readonly { text: string | null; satz: string | null; netto: Betrag | null; mwst: Betrag | null; brutto: Betrag | null }[];
}

/** Vorgabe: eine Zeile je MWST-Satz; wahlweise je Rechnungsposition eine Zeile (AK18) */
export function kontierungVorschlagen(g: KontierungGrundlage, modus: "je_satz" | "je_position"): KontierungVorschlag[] {
  const prozent = (basis: Betrag, satz: string) => betrag(new Dezimal(basis).times(satz).dividedBy(100));
  if (modus === "je_position" && g.positionen.length) {
    return g.positionen.map((p) => {
      const satz = p.satz && !new Dezimal(p.satz).isZero() ? p.satz : null;
      let { netto, mwst, brutto } = p;
      if (netto === null && brutto !== null) netto = satz ? betrag(new Dezimal(brutto).times(100).dividedBy(new Dezimal(100).plus(satz))) : mwst !== null ? betrag(new Dezimal(brutto).minus(mwst)) : brutto;
      if (netto !== null && mwst === null) mwst = brutto !== null ? betrag(new Dezimal(brutto).minus(netto)) : satz ? prozent(netto, satz) : "0.00";
      if (netto !== null && mwst !== null && brutto === null) brutto = betrag(new Dezimal(netto).plus(mwst));
      return { text: p.text, satz, netto, mwst, brutto };
    });
  }

  const rundung = new Dezimal(g.rundung ?? 0);
  const saetze = g.saetze.filter((s) => !new Dezimal(s.satz).isZero() || g.saetze.length > 1);
  if (saetze.length === 0) {
    const netto = g.netto !== null ? betrag(rundung.plus(g.netto)) : g.brutto;
    if (netto === null) return [{ text: null, satz: null, netto: null, mwst: null, brutto: null }];
    const brutto = g.brutto ?? netto;
    return [{ text: null, satz: null, netto, mwst: betrag(new Dezimal(brutto).minus(netto)), brutto }];
  }
  return saetze.map((s, i) => {
    const satz = new Dezimal(s.satz).isZero() ? null : s.satz;
    const basis = s.grundlage ?? (saetze.length === 1 ? g.netto : null);
    if (basis === null) return { text: null, satz, netto: null, mwst: s.steuer, brutto: null };
    const steuer =
      s.steuer ??
      (saetze.length === 1 && g.brutto !== null ? betrag(new Dezimal(g.brutto).minus(basis).minus(rundung)) : satz ? prozent(basis, satz) : "0.00");
    const netto = i === 0 ? betrag(rundung.plus(basis)) : basis;
    return { text: null, satz, netto, mwst: steuer, brutto: betrag(new Dezimal(netto).plus(steuer)) };
  });
}

// ---------------------------------------------------------------------------
// MWST-Code aus dem gelesenen Satz
// ---------------------------------------------------------------------------
export interface CodeFuerVorschlag {
  code: string;
  typ: MwstTyp;
  satz: string;
  gueltigVon: string | null;
  gueltigBis: string | null;
  aktiv: boolean;
}

/** Vorsteuer-Code mit diesem Satz, gültig am Rechnungsdatum; bei mehreren der am Gegenkonto hinterlegte, sonst leer */
export function mwstCodeVorschlagen(satz: string | null, datum: string, codes: readonly CodeFuerVorschlag[], codeAmKonto: string | null = null): string | null {
  if (satz === null) return null;
  const passend = codes.filter(
    (c) => c.aktiv && c.typ === "vorsteuer" && new Dezimal(c.satz).equals(satz) && (c.gueltigVon === null || c.gueltigVon <= datum) && (c.gueltigBis === null || c.gueltigBis >= datum),
  );
  if (passend.length === 1) return passend[0]!.code;
  return passend.find((c) => c.code === codeAmKonto)?.code ?? null;
}
