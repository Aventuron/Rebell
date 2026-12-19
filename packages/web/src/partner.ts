/**
 * Hilfen für die Seite Stammdaten › Geschäftspartner (Sprint 13): Länderauswahl, Anzeige der IBAN, Suche in der Liste.
 */

/** Ländercodes ISO 3166-1 alpha-2: zuerst die Schweiz und ihre Nachbarn, danach alphabetisch nach Code */
export const LAENDER: readonly string[] = [
  ..."CH LI DE AT FR IT".split(" "),
  ...(
    "AD AE AF AG AI AL AM AO AQ AR AS AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CI CK CL CM CN CO CR CU CV CW CX CY CZ " +
    "DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS " +
    "JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ " +
    "NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ " +
    "TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW"
  ).split(" "),
];

let namen: Intl.DisplayNames | undefined;
/** Name des Landes auf Deutsch (Schweizer Schreibweise); unbekannte Codes bleiben, wie sie sind */
export function landName(code: string): string {
  try {
    namen ??= new Intl.DisplayNames(["de-CH"], { type: "region" });
    return namen.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/** IBAN in Vierergruppen, wie sie auf Rechnungen steht */
export const ibanAnzeigen = (iban: string) => iban.replace(/\s+/g, "").replace(/(.{4})(?=.)/g, "$1 ");

/** Suche in der Liste: Nummer, Name, Vorname, Ort, UID oder E-Mail enthalten den Suchtext (Gross-/Kleinschreibung egal) */
export function partnerSuche(p: { nummer: number; anzeigename: string; name: string; vorname: string | null; ort: string | null; uid: string | null; email: string | null }, suche: string): boolean {
  const s = suche.trim().toLowerCase();
  if (!s) return true;
  return [String(p.nummer), p.anzeigename, p.name, p.vorname, p.ort, p.uid, p.email].some((t) => t?.toLowerCase().includes(s));
}
