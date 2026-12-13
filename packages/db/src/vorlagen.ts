import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Betragsart, MwstTyp } from "@rebell/domain";

/** «andere» wird wie eine GmbH behandelt (Entscheid Reto 10.12.2026). */
export const RECHTSFORMEN = ["einzelfirma", "gmbh", "ag", "andere"] as const;
export type Rechtsform = (typeof RECHTSFORMEN)[number];
export type KontenplanVorlage = "vollstaendig" | "schlank";

export interface VorlageKonto {
  nummer: string;
  bezeichnung: string;
  art: "aktiv" | "passiv" | "aufwand" | "ertrag";
  gruppe: string;
  schlank: boolean;
  rechtsform: "e" | "k" | "";
  sammelkonto: "debitoren" | "kreditoren" | null;
}

const DATEI = fileURLToPath(new URL("../vorlagen/kmu-kontenrahmen.txt", import.meta.url));

export function kmuKontenrahmen(): VorlageKonto[] {
  return readFileSync(DATEI, "utf8")
    .split("\n")
    .filter((z) => z.trim() && !z.startsWith("#"))
    .map((z) => {
      const [nummer, bezeichnung, art, gruppe, schlank, rechtsform, sammel] = z.split("|");
      return {
        nummer: nummer!,
        bezeichnung: bezeichnung!,
        art: art as VorlageKonto["art"],
        gruppe: gruppe!,
        schlank: schlank === "x",
        rechtsform: (rechtsform ?? "") as VorlageKonto["rechtsform"],
        sammelkonto: (sammel || null) as VorlageKonto["sammelkonto"],
      };
    });
}

/** Konten der Vorlage für eine Rechtsform; Einzelfirma (e) und Kapitalgesellschaften (k) unterscheiden sich im Eigenkapital. */
export function kontenFuer(rechtsform: Rechtsform, vorlage: KontenplanVorlage): VorlageKonto[] {
  const passend = (k: VorlageKonto) =>
    k.rechtsform === "" || (k.rechtsform === "e" ? rechtsform === "einzelfirma" : rechtsform !== "einzelfirma");
  return kmuKontenrahmen().filter((k) => passend(k) && (vorlage === "vollstaendig" || k.schlank));
}

export interface VorlageMwstCode {
  kuerzel: string;
  bezeichnung: string;
  /** Satz in Prozent */
  satz: string;
  typ: MwstTyp;
  betragsart: Betragsart;
  /** Hauptbuchkonten (Nummern): Umsatzsteuer-Codes haben nur das erste, Vorsteuer-Codes nur das zweite, Bezugsteuer beide */
  umsatzsteuerKonto: string | null;
  vorsteuerKonto: string | null;
  ziffer1: string | null;
  ziffer2: string | null;
  /** gesperrt angelegt (Saldosteuersatz, bis der Satz eingetragen ist) */
  gesperrt?: boolean;
}

/** Gültig von der Vorgabe: Die Sätze 8.1%, 2.6% und 3.8% gelten seit dem 1.1.2024. */
export const MWST_VORGABE_GUELTIG_VON = "2024-01-01";

/** konto: bei Umsatzsteuer und Bezugsteuer das Umsatzsteuerkonto, sonst das Vorsteuerkonto */
const c = (
  kuerzel: string, bezeichnung: string, satz: string, typ: MwstTyp, betragsart: Betragsart, konto: string,
  ziffer1: string | null = null, ziffer2: string | null = null, rest: Partial<VorlageMwstCode> = {},
): VorlageMwstCode => ({
  kuerzel, bezeichnung, satz, typ, betragsart, ziffer1, ziffer2,
  umsatzsteuerKonto: typ === "umsatzsteuer" || typ === "bezugsteuer" ? konto : null,
  vorsteuerKonto: typ === "vorsteuer" || typ === "andere" ? konto : null,
  ...rest,
});

/**
 * Vorgabe für die effektive Methode: Retos Tabelle vom 13.12.2026 (Sprint 11). Der Satz steht fest am Code;
 * ändert der Bund einen Satz, kommen neue Codes dazu. Betragsart: 0%-Codes und Bezugsteuer exklusive,
 * F1050/F1055 Steuerbetrag, alle übrigen inklusive.
 */
export const MWST_CODES_EFFEKTIV: VorlageMwstCode[] = [
  c("V0", "Von der Steuer befreite Leistungen, u.a. Exporte (220)", "0", "umsatzsteuer", "exklusive", "2200", "200", "220"),
  c("V0-E", "Leistungen im Ausland (221)", "0", "umsatzsteuer", "exklusive", "2200", "200", "221"),
  c("V0-N", "Nicht steuerbare Leistungen (230)", "0", "umsatzsteuer", "exklusive", "2200", "200", "230"),
  c("V81", "Verkauf und Dienstleistungen 8.1%", "8.1", "umsatzsteuer", "inklusive", "2200", "200", "303"),
  c("V26", "Verkauf und Dienstleistungen 2.6%", "2.6", "umsatzsteuer", "inklusive", "2200", "200", "313"),
  c("V38", "Verkauf und Dienstleistungen 3.8%", "3.8", "umsatzsteuer", "inklusive", "2200", "200", "343"),
  c("VS81", "Skonto Verkauf und Dienstleistungen 8.1%", "8.1", "umsatzsteuer", "inklusive", "2200", "235", "303"),
  c("VS26", "Skonto Verkauf und Dienstleistungen 2.6%", "2.6", "umsatzsteuer", "inklusive", "2200", "235", "313"),
  c("VS38", "Skonto Verkauf und Dienstleistungen 3.8%", "3.8", "umsatzsteuer", "inklusive", "2200", "235", "343"),
  c("B81", "Bezugsteuer 8.1%", "8.1", "bezugsteuer", "exklusive", "2200", "383", "405", { vorsteuerKonto: "1171" }),
  c("MD0", "Befreite Material- und Dienstleistungsaufwand", "0", "vorsteuer", "exklusive", "1170"),
  c("I0", "Befreite Investition und Betriebsaufwand", "0", "vorsteuer", "exklusive", "1170"),
  c("MD81", "Material- und Dienstleistungsaufwand 8.1%", "8.1", "vorsteuer", "inklusive", "1170", "400"),
  c("MD26", "Material- und Dienstleistungsaufwand 2.6%", "2.6", "vorsteuer", "inklusive", "1170", "400"),
  c("MD38", "Material- und Dienstleistungsaufwand 3.8%", "3.8", "vorsteuer", "inklusive", "1170", "400"),
  c("IB81", "Investition und Betriebsaufwand 8.1%", "8.1", "vorsteuer", "inklusive", "1171", "405"),
  c("IB26", "Investition und Betriebsaufwand 2.6%", "2.6", "vorsteuer", "inklusive", "1171", "405"),
  c("IB38", "Investition und Betriebsaufwand 3.8%", "3.8", "vorsteuer", "inklusive", "1171", "405"),
  c("K81-A", "Einlageentsteuerung 8.1% (410)", "8.1", "vorsteuer", "inklusive", "1171", "410"),
  c("K81-B", "Vorsteuerkorrekturen 8.1% (415)", "8.1", "vorsteuer", "inklusive", "1171", "415"),
  c("K81-C", "Vorsteuerkürzungen 8.1% (420)", "8.1", "vorsteuer", "inklusive", "1171", "420"),
  c("F1050", "Steueranrechnung gemäss Formular Nr. 1050", "100", "andere", "steuerbetrag", "1171", "470"),
  c("F1055", "Steueranrechnung gemäss Formular Nr. 1055", "100", "andere", "steuerbetrag", "1171", "471"),
  c("Z0-A", "Subventionen, Tourismusabgaben, Entsorgungs- und Wasserwerkbeiträge (Bst. a-c)", "0", "andere", "exklusive", "1171", "900"),
  c("Z0", "Spenden, Dividenden, Schadenersatz usw.", "0", "andere", "exklusive", "1171", "910"),
];

/**
 * Vorgabe für den Saldosteuersatz: S1 und S2 sind gesperrt, bis der Inhaber den bewilligten Satz einträgt.
 * Beim Buchen rechnet Rebell mit ihnen keine Steuer (Betragsart «ohne»): Der Umsatz bleibt brutto, die Steuer
 * entsteht mit der Abrechnung.
 */
export const MWST_CODES_SALDO: VorlageMwstCode[] = [
  c("S1", "Saldosteuersatz 1", "0", "umsatzsteuer", "ohne", "2200", "200", "323", { gesperrt: true }),
  c("S2", "Saldosteuersatz 2", "0", "umsatzsteuer", "ohne", "2200", "200", "333", { gesperrt: true }),
  c("B81", "Bezugsteuer 8.1%", "8.1", "bezugsteuer", "exklusive", "2200", "383"),
  c("V0", "Von der Steuer befreite Leistungen, u.a. Exporte (220)", "0", "umsatzsteuer", "exklusive", "2200", "200", "220"),
  c("V0-E", "Leistungen im Ausland (221)", "0", "umsatzsteuer", "exklusive", "2200", "200", "221"),
  c("V0-N", "Nicht steuerbare Leistungen (230)", "0", "umsatzsteuer", "exklusive", "2200", "200", "230"),
];

export function mwstVorgabe(methode: "keine" | "effektiv" | "saldo"): VorlageMwstCode[] {
  return methode === "effektiv" ? MWST_CODES_EFFEKTIV : methode === "saldo" ? MWST_CODES_SALDO : [];
}
