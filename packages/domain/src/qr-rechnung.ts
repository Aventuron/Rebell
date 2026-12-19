import { betrag, type Betrag } from "./betrag.js";
import { ibanNormalisieren, uidNormalisieren } from "./stammdaten.js";

/**
 * Swiss-QR-Code der QR-Rechnung (Sprint 16). Aufbau nach den «Schweizer Implementation Guidelines QR-Rechnung»
 * von SIX: feste Zeilen, getrennt durch Zeilenumbruch. Die Rechnungsinformation folgt der Swico-Syntax S1.
 * Gelesen wird der Text des Codes; das Bild wertet der Dienst aus (zxing-wasm).
 */
export interface QrAdresse {
  name: string | null;
  strasse: string | null;
  hausnummer: string | null;
  plz: string | null;
  ort: string | null;
  land: string | null;
}

export interface SwicoS1 {
  rechnungsnummer: string | null;
  /** ISO-Datum */
  belegdatum: string | null;
  kundenreferenz: string | null;
  /** CHE-123.456.789 */
  uid: string | null;
  mwstSaetze: { satz: string; grundlage: Betrag | null }[];
  konditionen: { skontoProzent: string; tage: number }[];
  /** Zahlungsfrist ohne Skonto (Kondition «0:Tage»), sonst die längste Frist */
  tageNetto: number | null;
}

export type QrHinweis = "iban_ungueltig" | "referenz_ungueltig" | "betrag_ungueltig";

export interface SwissQr {
  iban: string | null;
  empfaenger: QrAdresse;
  betrag: Betrag | null;
  waehrung: string | null;
  referenzart: "QRR" | "SCOR" | "NON";
  referenz: string | null;
  mitteilung: string | null;
  rechnungsinformation: SwicoS1 | null;
  /** Angaben, die im Code stehen, aber die Prüfung nicht bestehen; sie werden nicht übernommen */
  hinweise: QrHinweis[];
}

const leer = (s: string | undefined): string | null => {
  const t = (s ?? "").trim();
  return t === "" ? null : t;
};

/** Referenz der QR-Rechnung: 27 Ziffern, Prüfziffer Modulo 10 rekursiv */
export function qrReferenzGueltig(eingabe: string): boolean {
  const s = eingabe.replace(/\s/g, "");
  if (!/^\d{27}$/.test(s)) return false;
  const tabelle = [0, 9, 4, 6, 8, 2, 7, 1, 3, 5];
  let uebertrag = 0;
  for (const z of s.slice(0, 26)) uebertrag = tabelle[(uebertrag + Number(z)) % 10]!;
  return (10 - uebertrag) % 10 === Number(s[26]);
}

/** Creditor Reference nach ISO 11649: RF, zwei Prüfziffern, bis 21 Zeichen; Modulo 97 */
export function scorReferenzGueltig(eingabe: string): boolean {
  const s = eingabe.toUpperCase().replace(/\s/g, "");
  if (!/^RF\d{2}[A-Z0-9]{1,21}$/.test(s)) return false;
  let rest = 0;
  for (const c of s.slice(4) + s.slice(0, 4)) {
    const n = c >= "A" ? String(c.charCodeAt(0) - 55) : c;
    for (const d of n) rest = (rest * 10 + Number(d)) % 97;
  }
  return rest === 1;
}

function adresse(typ: string, z: (string | undefined)[]): QrAdresse {
  const [name, a1, a2, plz, ort, land] = z;
  if (typ.trim() !== "K") {
    return { name: leer(name), strasse: leer(a1), hausnummer: leer(a2), plz: leer(plz), ort: leer(ort), land: leer(land) };
  }
  // kombinierte Adresse: Zeile 1 «Strasse Nummer», Zeile 2 «PLZ Ort»
  const s = /^(.*?)\s+(\d+\s?[a-zA-Z]?)$/.exec((a1 ?? "").trim());
  const o = /^(\d{4,5})\s+(.+)$/.exec((a2 ?? "").trim());
  return {
    name: leer(name),
    strasse: s ? leer(s[1]) : leer(a1),
    hausnummer: s ? leer(s[2]) : null,
    plz: o ? o[1]! : null,
    ort: o ? leer(o[2]) : leer(a2),
    land: leer(land),
  };
}

/** Text eines QR-Codes auswerten; null, wenn es kein Swiss-QR-Code ist */
export function swissQrLesen(text: string): SwissQr | null {
  const z = text.replace(/\r\n?/g, "\n").split("\n");
  if (z[0]?.trim() !== "SPC" || !/^02\d\d$/.test(z[1]?.trim() ?? "") || z.length < 30) return null;
  const hinweise: QrHinweis[] = [];

  let iban: string | null = null;
  try {
    iban = ibanNormalisieren(z[3] ?? "");
  } catch {
    hinweise.push("iban_ungueltig");
  }

  const art = z[27]?.trim();
  const referenzart = art === "QRR" || art === "SCOR" ? art : "NON";
  let referenz = leer(z[28])?.replace(/\s/g, "") ?? null;
  if (referenzart === "NON") referenz = null;
  else if (!referenz || !(referenzart === "QRR" ? qrReferenzGueltig(referenz) : scorReferenzGueltig(referenz))) {
    referenz = null;
    hinweise.push("referenz_ungueltig");
  }

  let b: Betrag | null = null;
  const roh = leer(z[18]);
  if (roh !== null) {
    if (/^\d{1,9}(\.\d{1,2})?$/.test(roh)) b = betrag(roh);
    else hinweise.push("betrag_ungueltig");
  }

  return {
    iban,
    empfaenger: adresse(z[4] ?? "", z.slice(5, 11)),
    betrag: b,
    waehrung: leer(z[19])?.toUpperCase() ?? null,
    referenzart,
    referenz,
    mitteilung: leer(z[29]),
    rechnungsinformation: swicoS1Lesen(z[31] ?? ""),
    hinweise,
  };
}

function datumJJMMTT(s: string): string | null {
  if (!/^\d{6}$/.test(s)) return null;
  const iso = `20${s.slice(0, 2)}-${s.slice(2, 4)}-${s.slice(4, 6)}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

/** Rechnungsinformation nach Swico-Syntax S1 («//S1/10/…/11/…»); null, wenn der Text nicht so beginnt */
export function swicoS1Lesen(text: string): SwicoS1 | null {
  const t = text.trim();
  if (!t.startsWith("//S1/")) return null;
  // «\/» und «\\» sind maskiert: an unmaskierten Schrägstrichen trennen
  const teile: string[] = [];
  let aktuell = "";
  const rest = t.slice(5);
  for (let i = 0; i < rest.length; i++) {
    const c = rest[i]!;
    if (c === "\\" && i + 1 < rest.length) aktuell += rest[++i];
    else if (c === "/") {
      teile.push(aktuell);
      aktuell = "";
    } else aktuell += c;
  }
  teile.push(aktuell);

  const s1: SwicoS1 = { rechnungsnummer: null, belegdatum: null, kundenreferenz: null, uid: null, mwstSaetze: [], konditionen: [], tageNetto: null };
  for (let i = 0; i + 1 < teile.length; i += 2) {
    const wert = teile[i + 1]!.trim();
    switch (teile[i]) {
      case "10":
        s1.rechnungsnummer = leer(wert);
        break;
      case "11":
        s1.belegdatum = datumJJMMTT(wert);
        break;
      case "20":
        s1.kundenreferenz = leer(wert);
        break;
      case "30":
        try {
          s1.uid = uidNormalisieren(`CHE${wert}`);
        } catch {
          s1.uid = null;
        }
        break;
      case "32":
        for (const eintrag of wert.split(";")) {
          const [satz, grundlage] = eintrag.split(":");
          if (!satz || !/^\d{1,2}(\.\d{1,2})?$/.test(satz)) continue;
          s1.mwstSaetze.push({ satz, grundlage: grundlage && /^-?\d+(\.\d{1,2})?$/.test(grundlage) ? betrag(grundlage) : null });
        }
        break;
      case "40":
        for (const eintrag of wert.split(";")) {
          const [prozent, tage] = eintrag.split(":");
          if (!prozent || !tage || !/^\d{1,2}(\.\d{1,2})?$/.test(prozent) || !/^\d{1,3}$/.test(tage)) continue;
          s1.konditionen.push({ skontoProzent: prozent, tage: Number(tage) });
        }
        break;
      default:
        break;
    }
  }
  const netto = s1.konditionen.find((k) => Number(k.skontoProzent) === 0);
  s1.tageNetto = netto ? netto.tage : s1.konditionen.length ? Math.max(...s1.konditionen.map((k) => k.tage)) : null;
  return s1;
}
