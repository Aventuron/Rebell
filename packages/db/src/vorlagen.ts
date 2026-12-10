import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { MwstArt } from "./schema.js";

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
  art: MwstArt;
  satzart: "normal" | "reduziert" | "beherbergung" | null;
  saldoSatzNr?: 1 | 2;
  ziffer: string | null;
  konto: string | null;
}

/**
 * MWST-Codes ohne Satz im Kürzel: der Satz kommt nach Datum aus der Satztabelle der ESTV.
 * Ziffern nach den Abrechnungsformularen der ESTV, Stand 01.24 (geprüft 6.12.2026);
 * die Zuordnung zu den Ziffern wird mit K6 (Sprint 6) vollständig geprüft.
 */
export const MWST_CODES_EFFEKTIV: VorlageMwstCode[] = [
  { kuerzel: "UN", bezeichnung: "Umsatzsteuer Normalsatz", art: "umsatzsteuer", satzart: "normal", ziffer: "303", konto: "2200" },
  { kuerzel: "UR", bezeichnung: "Umsatzsteuer reduzierter Satz", art: "umsatzsteuer", satzart: "reduziert", ziffer: "313", konto: "2200" },
  { kuerzel: "UB", bezeichnung: "Umsatzsteuer Beherbergung", art: "umsatzsteuer", satzart: "beherbergung", ziffer: "343", konto: "2200" },
  { kuerzel: "VN", bezeichnung: "Vorsteuer Material und Dienstleistungen, Normalsatz", art: "vorsteuer_material_dl", satzart: "normal", ziffer: "400", konto: "1170" },
  { kuerzel: "VR", bezeichnung: "Vorsteuer Material und Dienstleistungen, reduzierter Satz", art: "vorsteuer_material_dl", satzart: "reduziert", ziffer: "400", konto: "1170" },
  { kuerzel: "VB", bezeichnung: "Vorsteuer Material und Dienstleistungen, Beherbergung", art: "vorsteuer_material_dl", satzart: "beherbergung", ziffer: "400", konto: "1170" },
  { kuerzel: "IN", bezeichnung: "Vorsteuer Investitionen und übriger Betriebsaufwand, Normalsatz", art: "vorsteuer_investitionen", satzart: "normal", ziffer: "405", konto: "1171" },
  { kuerzel: "IR", bezeichnung: "Vorsteuer Investitionen und übriger Betriebsaufwand, reduzierter Satz", art: "vorsteuer_investitionen", satzart: "reduziert", ziffer: "405", konto: "1171" },
  { kuerzel: "BZ", bezeichnung: "Bezugsteuer Normalsatz", art: "bezugsteuer", satzart: "normal", ziffer: "383", konto: "2200" },
  { kuerzel: "PA", bezeichnung: "Privatanteil (Vorsteuerkorrektur)", art: "privatanteil", satzart: "normal", ziffer: "415", konto: "1170" },
  { kuerzel: "EV", bezeichnung: "Eigenverbrauch (Vorsteuerkorrektur)", art: "eigenverbrauch", satzart: "normal", ziffer: "415", konto: "1170" },
  { kuerzel: "EX", bezeichnung: "Von der Steuer befreite Leistungen (z. B. Export)", art: "steuerbefreit", satzart: null, ziffer: "220", konto: null },
  { kuerzel: "AU", bezeichnung: "Von der Steuer ausgenommene Leistungen", art: "ausgenommen", satzart: null, ziffer: "230", konto: null },
];

export const MWST_CODES_SALDO: VorlageMwstCode[] = [
  { kuerzel: "S1", bezeichnung: "Saldosteuersatz 1", art: "saldosteuer", satzart: null, saldoSatzNr: 1, ziffer: "323", konto: "2200" },
  { kuerzel: "S2", bezeichnung: "Saldosteuersatz 2", art: "saldosteuer", satzart: null, saldoSatzNr: 2, ziffer: "333", konto: "2200" },
  { kuerzel: "BZ", bezeichnung: "Bezugsteuer Normalsatz", art: "bezugsteuer", satzart: "normal", ziffer: "383", konto: "2200" },
  { kuerzel: "EX", bezeichnung: "Von der Steuer befreite Leistungen (z. B. Export)", art: "steuerbefreit", satzart: null, ziffer: "220", konto: null },
  { kuerzel: "AU", bezeichnung: "Von der Steuer ausgenommene Leistungen", art: "ausgenommen", satzart: null, ziffer: "230", konto: null },
];
