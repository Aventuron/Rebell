import type { ColumnType, Generated } from "kysely";
import type { Rechtsform } from "./vorlagen.js";

type Standard<T> = ColumnType<T, T | undefined, T>;
type Zeitpunkt = ColumnType<Date, Date | string | undefined, Date | string>;
type Datum = ColumnType<string, string, string>;
/** numeric kommt als Zeichenkette zurück und wird als Zeichenkette geschrieben */
type Numeric = ColumnType<string, string, string>;

export interface Mandant {
  id: Generated<string>;
  name: string;
  status: Standard<"test" | "aktiv" | "gesperrt" | "gekuendigt">;
  erstellt_am: Zeitpunkt;
}

export interface Unternehmen {
  id: Generated<string>;
  mandant_id: string;
  name: string;
  /** false nach der Genehmigung einer Registrierung, bis Kontenplan und Geschäftsjahr gewählt sind (F11) */
  eingerichtet: Standard<boolean>;
  /** null nur bei Unternehmen aus Registrierungen ohne Rechtsform (vor Migration 0010) */
  rechtsform: Rechtsform | null;
  strasse: string | null;
  strasse_nr: string | null;
  plz: string | null;
  ort: string | null;
  land: string | null;
  uid: string | null;
  mwst_nummer: string | null;
  waehrung: Standard<string>;
  gj_beginn_monat: Standard<number>;
  mwst_methode: Standard<"keine" | "effektiv" | "saldo">;
  debitoren_aktiv: Standard<boolean>;
  kreditoren_aktiv: Standard<boolean>;
  kostenstellen_aktiv: Standard<boolean>;
  /** Sprint 16: Rechnungen dürfen zum Auslesen an die Anthropic API gehen (nur der Inhaber schaltet ein) */
  ki_auslesen_aktiv: Standard<boolean>;
  mwst_abrechnungsart: Standard<"vereinbart" | "vereinnahmt">;
  mwst_periodizitaet: Standard<"quartal" | "semester" | "jahr">;
  erstellt_am: Zeitpunkt;
}

export interface Benutzer {
  id: Generated<string>;
  mandant_id: string;
  /** Anzeigename «Vorname Name» (Kopfzeile, Protokoll) */
  name: string;
  /** getrennt seit Migration 0013; null bei älteren Konten, bis die Person ihr Profil speichert */
  vorname: string | null;
  nachname: string | null;
  email: string;
  typ: Standard<"mitarbeiter" | "treuhaender" | "revisor">;
  zwei_faktor: Standard<boolean>;
  auth_id: string | null;
  aktiv: Standard<boolean>;
  /** Darstellung der Oberfläche (Sprint 8): «system» folgt dem Gerät */
  ansicht: Standard<"system" | "hell" | "retro">;
  dichte: Standard<"uebersichtlich" | "kompakt">;
  erstellt_am: Zeitpunkt;
}

/** Offener Wechsel der E-Mail-Adresse (Sprint 5); der Token-Hash ist für die API nicht lesbar */
export interface EmailWechsel {
  benutzer_id: string;
  neue_email: string;
  gueltig_bis: Zeitpunkt;
  erstellt_am: Zeitpunkt;
}

/** Favorit im Menu, pro Benutzer (Sprint 4) */
export interface BenutzerFavorit {
  mandant_id: string;
  benutzer_id: string;
  punkt: string;
  erstellt_am: Zeitpunkt;
}

export type Rolle = "inhaber" | "buchhalter" | "lesend";

export interface Berechtigung {
  mandant_id: string;
  benutzer_id: string;
  unternehmen_id: string;
  rolle: Rolle;
  erstellt_am: Zeitpunkt;
}

export interface ApiSchluessel {
  id: Generated<string>;
  mandant_id: string;
  bezeichnung: string;
  praefix: string;
  hash: string;
  direkt_buchen: Standard<boolean>;
  agent_name: string | null;
  erstellt_von: string | null;
  erstellt_am: Zeitpunkt;
  widerrufen_am: Date | null;
}

export interface ApiSchluesselBerechtigung {
  mandant_id: string;
  api_schluessel_id: string;
  unternehmen_id: string;
  rolle: "buchhalter" | "lesend";
}

export interface MwstSatz {
  satzart: "normal" | "reduziert" | "beherbergung";
  gueltig_ab: Datum;
  prozent: Numeric;
  quelle: string;
}

export interface Konto {
  id: Generated<string>;
  mandant_id: string;
  unternehmen_id: string;
  nummer: string;
  bezeichnung: ColumnType<Record<string, string>, string, string>;
  art: "aktiv" | "passiv" | "aufwand" | "ertrag";
  gruppe: string | null;
  waehrung: Standard<string>;
  mwst_code_id: string | null;
  sammelkonto: "debitoren" | "kreditoren" | null;
  sammelkonto_standard: Standard<boolean>;
  kostenstelle: Standard<"pflicht" | "nicht_erlaubt" | "optional">;
  mwst: Standard<"ja" | "nein" | "optional">;
  gesperrt: Standard<boolean>;
  erstellt_am: Zeitpunkt;
}

export interface MwstCode {
  id: Generated<string>;
  mandant_id: string;
  unternehmen_id: string;
  kuerzel: string;
  bezeichnung: ColumnType<Record<string, string>, string, string>;
  satz: Numeric;
  typ: "umsatzsteuer" | "vorsteuer" | "bezugsteuer" | "andere";
  betragsart: "inklusive" | "exklusive" | "steuerbetrag" | "ohne";
  umsatzsteuer_konto_id: string | null;
  vorsteuer_konto_id: string | null;
  ziffer_1: string | null;
  ziffer_2: string | null;
  gueltig_von: ColumnType<string | null, string | null | undefined, string | null>;
  gueltig_bis: ColumnType<string | null, string | null | undefined, string | null>;
  gesperrt: Standard<boolean>;
}

export interface Geschaeftsjahr {
  id: Generated<string>;
  mandant_id: string;
  unternehmen_id: string;
  beginn: Datum;
  ende: Datum;
  status: Standard<"offen" | "abgeschlossen">;
}

export interface Periode {
  id: Generated<string>;
  mandant_id: string;
  unternehmen_id: string;
  geschaeftsjahr_id: string;
  beginn: Datum;
  ende: Datum;
  status: Standard<"offen" | "abgeschlossen">;
  abgeschlossen_am: Date | null;
}

export type Quelle = "oberflaeche" | "api" | "mcp" | "agent" | "import";

export interface Buchung {
  id: Generated<string>;
  mandant_id: string;
  unternehmen_id: string;
  datum: Datum;
  /** Standard: gleich dem Buchungsdatum (Trigger) */
  belegdatum: Standard<string>;
  steuerdatum: Standard<string>;
  belegnummer: ColumnType<string | null, never, never>;
  text: Standard<string>;
  status: Standard<"entwurf" | "gebucht" | "storniert">;
  storno_von: string | null;
  storniert_durch: string | null;
  idempotenz_schluessel: string | null;
  idempotenz_pruefwert: string | null;
  quelle: Standard<Quelle>;
  erfasst_von: string;
  erfasst_am: Zeitpunkt;
  gebucht_von: string | null;
  gebucht_am: Date | null;
}

export interface Buchungszeile {
  id: Generated<string>;
  mandant_id: string;
  unternehmen_id: string;
  buchung_id: string;
  zeile: number;
  konto_id: string;
  seite: "S" | "H";
  betrag: Numeric;
  mwst_code_id: string | null;
  mwst_betrag: Numeric | null;
  mwst_bezug_zeile: number | null;
  mwst_eingabe: Numeric | null;
  mwst_gerechnet: Numeric | null;
  text: string | null;
  kostenstelle_id: string | null;
  geschaeftspartner_id: string | null;
}

export interface Kostenstelle {
  id: Generated<string>;
  mandant_id: string;
  unternehmen_id: string;
  nummer: string;
  bezeichnung: string;
  aktiv: Standard<boolean>;
  gueltig_von: ColumnType<string | null, string | null | undefined, string | null>;
  gueltig_bis: ColumnType<string | null, string | null | undefined, string | null>;
  erstellt_am: Zeitpunkt;
}

export interface Geschaeftspartner {
  id: Generated<string>;
  mandant_id: string;
  unternehmen_id: string;
  /** von der Datenbank vergeben (fortlaufend je Unternehmen), nie änderbar */
  nummer: Generated<number>;
  art: Standard<"firma" | "privatperson">;
  anrede: "frau" | "herr" | null;
  vorname: string | null;
  name: string;
  zusatz: string | null;
  strasse: string | null;
  hausnummer: string | null;
  plz: string | null;
  ort: string | null;
  land: Standard<string>;
  email: string | null;
  telefon: string | null;
  website: string | null;
  bemerkung: string | null;
  uid: string | null;
  mwst_nummer: string | null;
  sprache: Standard<"de" | "fr" | "it" | "en">;
  erstellt_am: Zeitpunkt;
}

export interface Kontaktperson {
  id: Generated<string>;
  mandant_id: string;
  /** setzt die Datenbank aus dem Partner */
  unternehmen_id: Generated<string>;
  partner_id: string;
  anrede: "frau" | "herr" | null;
  vorname: string | null;
  name: string;
  funktion: string | null;
  email: string | null;
  telefon: string | null;
  erstellt_am: Zeitpunkt;
}

export interface GeschaeftspartnerRolle {
  id: Generated<string>;
  mandant_id: string;
  unternehmen_id: string;
  partner_id: string;
  kunde: Standard<boolean>;
  lieferant: Standard<boolean>;
  aktiv: Standard<boolean>;
  zahlungsbedingung_kunde_id: Standard<string | null>;
  zahlungsbedingung_lieferant_id: Standard<string | null>;
  mahnsperre: Standard<boolean>;
  sammelkonto_kunde_id: Standard<string | null>;
  sammelkonto_lieferant_id: Standard<string | null>;
  erstellt_am: Zeitpunkt;
}
export interface Zahlungsbedingung {
  id: Generated<string>;
  mandant_id: string;
  unternehmen_id: string;
  kuerzel: string;
  bezeichnung: string;
  tage_netto: number;
  skonto1_tage: Standard<number | null>;
  skonto1_prozent: Standard<string | null>;
  skonto2_tage: Standard<number | null>;
  skonto2_prozent: Standard<string | null>;
  vorauszahlung: Standard<boolean>;
  aktiv: Standard<boolean>;
  erstellt_am: Zeitpunkt;
}
export interface ZahlungsbedingungRate {
  id: Generated<string>;
  mandant_id: string;
  unternehmen_id: string;
  zahlungsbedingung_id: string;
  nr: number;
  prozent: string;
  tage: number;
}

export interface Bankverbindung {
  id: Generated<string>;
  mandant_id: string;
  unternehmen_id: ColumnType<string | null, undefined, never>;
  partner_id: string;
  iban: string;
  gueltig_ab: ColumnType<string, string | undefined, never>;
  /** Name der Person, die die IBAN erfasst hat (setzt die Datenbank; ältere Einträge: leer) */
  erfasst_von: ColumnType<string | null, undefined, never>;
  erstellt_am: Zeitpunkt;
}

export interface Aenderung {
  id: Generated<string>;
  mandant_id: string | null;
  unternehmen_id: string | null;
  tabelle: string;
  datensatz_id: string;
  bezug_id: string | null;
  aktion: "anlegen" | "aendern" | "loeschen";
  vorher: unknown;
  nachher: unknown;
  absender_typ: "benutzer" | "agent" | "api_schluessel" | "system";
  absender_id: string;
  absender_name: string | null;
  weg: string;
  zeitpunkt: Zeitpunkt;
}

export interface Beleg {
  id: Generated<string>;
  mandant_id: string;
  unternehmen_id: string;
  dateiname: string;
  medientyp: "application/pdf" | "image/jpeg" | "image/png";
  groesse: ColumnType<string, number | string, never>;
  sha256: string;
  speicher_schluessel: string;
  gesperrt_bis: Datum;
  kanal: Standard<string>;
  idempotenz_schluessel: string | null;
  absender_typ: Standard<string>;
  absender_id: Standard<string>;
  eingegangen_am: Zeitpunkt;
}

export interface BelegVerknuepfung {
  id: Generated<string>;
  mandant_id: string;
  unternehmen_id: string;
  beleg_id: string;
  buchung_id: string;
  aktion: "verknuepfen" | "loesen";
  zeitpunkt: Zeitpunkt;
}

export interface BelegBuchung {
  mandant_id: string;
  unternehmen_id: string;
  beleg_id: string;
  buchung_id: string;
  zeitpunkt: Date;
}

export interface ArchivKette {
  mandant_id: string;
  nr: ColumnType<string, never, never>;
  art: "beleg" | "zugriff" | "verknuepfen" | "loesen" | "siegel";
  unternehmen_id: string | null;
  beleg_id: string | null;
  bezug_id: string | null;
  inhalt: string;
  vorher: string;
  pruefwert: string;
  zeitpunkt: Date;
}

export interface ArchivKopf {
  mandant_id: string;
  nr: string;
  pruefwert: string;
}

export interface SiegelSchluessel {
  id: string;
  oeffentlich: string;
  algorithmus: Standard<string>;
  erstellt_am: Zeitpunkt;
}

export interface ArchivAnker {
  mandant_id: string;
  nr: string;
  schluessel: string;
  signatur: string;
  objekt: string;
  gesperrt_bis: Datum;
  versiegelt_am: string;
  nachgetragen: Standard<boolean>;
}

/** Kontierungszeile der Maske «Lieferantenrechnung», solange die Rechnung nicht erfasst ist */
export interface RechnungZeile {
  /** Kontonummer des Gegenkontos */
  konto: string | null;
  text: string | null;
  netto: string | null;
  /** Kürzel des MWST-Codes */
  mwstCode: string | null;
  mwst: string | null;
  brutto: string | null;
  /** Nummer der Kostenstelle */
  kostenstelle: string | null;
}

export interface Lieferantenrechnung {
  id: Generated<string>;
  mandant_id: string;
  unternehmen_id: string;
  beleg_id: string | null;
  status: Standard<"wird_gelesen" | "bereit" | "erfasst" | "verworfen" | "fehler">;
  fehler: Standard<string | null>;
  lauf: Standard<number>;
  lieferant_id: Standard<string | null>;
  typ: Standard<"rechnung" | "gutschrift">;
  rechnungsnummer: Standard<string | null>;
  rechnungsreferenz: Standard<string | null>;
  rechnungsdatum: ColumnType<string | null, string | null | undefined, string | null>;
  buchungsdatum: ColumnType<string | null, string | null | undefined, string | null>;
  waehrung: Standard<string | null>;
  netto: Standard<string | null>;
  brutto: Standard<string | null>;
  zahlungsbedingung_id: Standard<string | null>;
  faellig_am: ColumnType<string | null, string | null | undefined, string | null>;
  iban: Standard<string | null>;
  zahlungsreferenz: Standard<string | null>;
  kopftext: Standard<string | null>;
  zeilen: ColumnType<RechnungZeile[], string | undefined, string>;
  qr: ColumnType<unknown, string | null | undefined, string | null>;
  buchung_id: Standard<string | null>;
  hochgeladen_von: ColumnType<string, undefined, never>;
  hochgeladen_von_name: ColumnType<string | null, undefined, never>;
  hochgeladen_am: ColumnType<Date, undefined, never>;
  lesen_seit: ColumnType<Date | null, undefined, never>;
  erfasst_von: ColumnType<string | null, undefined, never>;
  erfasst_am: ColumnType<Date | null, undefined, never>;
}

export interface RechnungLesung {
  id: Generated<string>;
  mandant_id: string;
  unternehmen_id: string;
  rechnung_id: string;
  lauf: number;
  feld: string;
  position: number | null;
  nr: Standard<number>;
  wert: string | null;
  wortlaut: string | null;
  seite: number | null;
  quelle: "agent" | "qr" | "gerechnet";
  agent: string | null;
  anweisungen_version: string | null;
  confidence_agent: "tief" | "mittel" | "hoch" | "sehr_hoch" | null;
  confidence: "tief" | "mittel" | "hoch" | "sehr_hoch" | null;
  grund: string | null;
  nicht_gelesen: Standard<boolean>;
  modell_aufruf_id: string | null;
  erstellt_am: ColumnType<Date, undefined, never>;
}

export interface DB {
  "rebell.lieferantenrechnung": Lieferantenrechnung;
  "rebell.rechnung_lesung": RechnungLesung;
  "rebell.mandant": Mandant;
  "rebell.unternehmen": Unternehmen;
  "rebell.benutzer": Benutzer;
  "rebell.berechtigung": Berechtigung;
  "rebell.api_schluessel": ApiSchluessel;
  "rebell.api_schluessel_berechtigung": ApiSchluesselBerechtigung;
  "rebell.mwst_satz": MwstSatz;
  "rebell.konto": Konto;
  "rebell.mwst_code": MwstCode;
  "rebell.geschaeftsjahr": Geschaeftsjahr;
  "rebell.periode": Periode;
  "rebell.buchung": Buchung;
  "rebell.buchungszeile": Buchungszeile;
  "rebell.aenderung": Aenderung;
  "rebell.kostenstelle": Kostenstelle;
  "rebell.benutzer_favorit": BenutzerFavorit;
  "rebell.email_wechsel": EmailWechsel;
  "rebell.geschaeftspartner": Geschaeftspartner;
  "rebell.geschaeftspartner_rolle": GeschaeftspartnerRolle;
  "rebell.kontaktperson": Kontaktperson;
  "rebell.bankverbindung": Bankverbindung;
  "rebell.zahlungsbedingung": Zahlungsbedingung;
  "rebell.zahlungsbedingung_rate": ZahlungsbedingungRate;
  "rebell.beleg": Beleg;
  "rebell.beleg_verknuepfung": BelegVerknuepfung;
  "rebell.beleg_buchung": BelegBuchung;
  "rebell.archiv_kette": ArchivKette;
  "rebell.archiv_kopf": ArchivKopf;
  "rebell.siegel_schluessel": SiegelSchluessel;
  "rebell.archiv_anker": ArchivAnker;
}
