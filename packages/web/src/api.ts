/**
 * Einziger Zugang der Oberfläche zum Server (F6 AK3): nur die öffentliche API unter /v1
 * (REST wie in /v1/openapi.json beschrieben, Anmeldung unter /v1/auth). Keine anderen Aufrufe.
 * Die Sitzung läuft über das Cookie von Better Auth, dieselbe Anmeldung wie für MCP.
 */

import type { Ansicht, Dichte } from "./darstellung.js";

export type Status = "entwurf" | "gebucht" | "storniert";
export type Seite = "S" | "H";

export interface Unternehmen {
  id: string;
  name: string;
  uid?: string | null;
  mwst_nummer?: string | null;
  rechtsform: string | null;
  /** false: nach der Registrierung noch nicht eingerichtet (F11) */
  eingerichtet?: boolean;
  /** true: der angemeldete Benutzer ist Inhaber dieses Unternehmens (sieht die Einstellungen im Menu) */
  inhaber?: boolean;
  /** true: der angemeldete Benutzer darf in diesem Unternehmen ändern (Inhaber, Buchhalter); Lesende sehen keine Aktionen */
  schreiben?: boolean;
  mwst_methode: string;
  /** true: die Kostenstellen-Regeln je Konto gelten beim Buchen */
  kostenstellen_aktiv?: boolean;
  debitoren_aktiv?: boolean;
  kreditoren_aktiv?: boolean;
  /** Sprint 16: Rechnungen dürfen zum Auslesen an die Anthropic API gehen */
  ki_auslesen_aktiv?: boolean;
  /** false: auf dem Server ist kein Modell angebunden (Betrieb), Rebell liest nur den QR-Code */
  ki_modell_angebunden?: boolean;
  waehrung: string;
  strasse?: string | null;
  strasse_nr?: string | null;
  plz?: string | null;
  ort?: string | null;
  land?: string | null;
}

/** Rechtsformen zur Auswahl; «Andere» behandelt Rebell wie eine GmbH */
export interface Profil {
  vorname: string;
  name: string;
  email: string;
  /** neue Adresse, die noch auf die Bestätigung wartet */
  emailNeu: string | null;
  /** Darstellung (Sprint 8): «system» folgt dem Gerät */
  ansicht: Ansicht;
  dichte: Dichte;
}

export const RECHTSFORMEN = [
  { wert: "einzelfirma", name: "Einzelfirma" },
  { wert: "gmbh", name: "GmbH" },
  { wert: "ag", name: "AG" },
  { wert: "andere", name: "Andere" },
] as const;

export interface RegistrierungEingabe {
  vorname: string;
  name: string;
  email: string;
  passwort: string;
  unternehmen: string;
  rechtsform: string;
  strasse: string;
  strasseNr: string;
  plz: string;
  ort: string;
  land: string;
}

export interface RegistrierungOffen extends Omit<RegistrierungEingabe, "passwort" | "rechtsform"> {
  rechtsform: string | null;
  id: string;
  erstelltAm: string;
  bestaetigtAm: string;
}

export type RegistrierungStand = "email_unbestaetigt" | "wartet_auf_genehmigung";

export interface Konto {
  id: string;
  nummer: string;
  bezeichnung: string | { de?: string };
  art: string;
  gruppe: string | null;
  gesperrt: boolean;
  sammelkonto: string | null;
  /** Standard-Sammelkonto seiner Art: weder sperr- noch löschbar; gilt für Kunden und Lieferanten ohne eigene Angabe */
  sammelkonto_standard?: boolean;
  kostenstelle?: KontoKostenstelle;
  /** ja: MWST-Code beim Buchen Pflicht; nein: nicht erlaubt; optional: beides geht */
  mwst?: KontoMwst;
  mwst_code_id?: string | null;
  /** eine Buchungszeile nennt das Konto (auch im Entwurf): Nummer und Art fest, nicht löschbar */
  bebucht?: boolean;
  /** Konto hinter einem aktiven MWST-Code: weder sperren noch löschen */
  systemkonto?: boolean;
}

export type KontoArt = "aktiv" | "passiv" | "aufwand" | "ertrag";
export type KontoMwst = "ja" | "nein" | "optional";
export type KontoKostenstelle = "pflicht" | "nicht_erlaubt" | "optional";
export interface KontoEingabe {
  nummer?: string;
  bezeichnung?: string;
  art?: KontoArt;
  gruppe?: string;
  mwst?: KontoMwst;
  mwstCodeId?: string | null;
  kostenstelle?: KontoKostenstelle;
  gesperrt?: boolean;
  sammelkonto?: Sammelkonto | null;
  sammelkontoStandard?: boolean;
}
export type Sammelkonto = "debitoren" | "kreditoren";
export type SammelAktion = "sperren" | "aktivieren" | "loeschen" | "aendern";
export interface SammelaktionEingabe {
  aktion: SammelAktion;
  nummern: string[];
  mwst?: KontoMwst;
  kostenstelle?: KontoKostenstelle;
  /** true: nichts speichern, nur zeigen, was geschehen würde */
  nurPruefen?: boolean;
}
export interface SammelaktionErgebnis {
  aktion: SammelAktion;
  nurPruefen: boolean;
  erledigt: { nummer: string; bezeichnung: string }[];
  uebersprungen: { nummer: string; bezeichnung: string | null; code: string; meldung: string }[];
}
export interface Kontengruppe { art: KontoArt; gruppe: string }
export interface VorlageKonto { nummer: string; bezeichnung: string; art: KontoArt; gruppe: string }
export type MwstTyp = "umsatzsteuer" | "vorsteuer" | "bezugsteuer" | "andere";
export type Betragsart = "inklusive" | "exklusive" | "steuerbetrag" | "ohne";
/** Steuercode der Stammdaten › Mehrwertsteuer (Sprint 11); Konten als Kontonummern */
export interface MwstCode {
  id: string;
  code: string;
  bezeichnung: string;
  satz: string;
  typ: MwstTyp;
  betragsart: Betragsart;
  umsatzsteuerKonto: string | null;
  vorsteuerKonto: string | null;
  ziffer1: string | null;
  ziffer2: string | null;
  gueltigVon: string | null;
  gueltigBis: string | null;
  gesperrt: boolean;
  verwendet: boolean;
}
export type MwstCodeEingabe = Partial<Omit<MwstCode, "id" | "verwendet">>;
export type MwstSammelAktion = "sperren" | "aktivieren" | "loeschen";
export interface MwstSammelaktionErgebnis {
  aktion: MwstSammelAktion;
  nurPruefen: boolean;
  erledigt: { code: string; bezeichnung: string }[];
  uebersprungen: { code: string; bezeichnung: string | null; fehler: string; meldung: string }[];
}
/** «So wird gebucht»: alle Zeilen samt den Steuerzeilen, die Rebell ergänzt */
export interface SteuerVorschau {
  zeilen: (Zeile & { zeile: number; kontoNummer: string; kontoBezeichnung: string })[];
  summeSoll: string;
  summeHaben: string;
}

export interface Kostenstelle {
  id: string;
  nummer: string;
  bezeichnung: string;
  aktiv: boolean;
  gueltigVon: string | null;
  gueltigBis: string | null;
  bebucht: boolean;
}
/** Geschäftspartner (Sprint 13): gehört genau einem Unternehmen; die Nummer vergibt Rebell */
export type PartnerArt = "firma" | "privatperson";
export type Anrede = "frau" | "herr";
export interface Kontaktperson {
  id: string;
  anrede: Anrede | null;
  vorname: string | null;
  name: string;
  funktion: string | null;
  email: string | null;
  telefon: string | null;
}
export type KontaktpersonEingabe = Partial<Omit<Kontaktperson, "id">>;
export interface Partner {
  id: string;
  nummer: number;
  art: PartnerArt;
  name: string;
  anzeigename: string;
  anrede: Anrede | null;
  vorname: string | null;
  zusatz: string | null;
  strasse: string | null;
  hausnummer: string | null;
  plz: string | null;
  ort: string | null;
  land: string;
  email: string | null;
  telefon: string | null;
  website: string | null;
  bemerkung: string | null;
  uid: string | null;
  mwstNummer: string | null;
  sprache: string;
  kunde: boolean;
  lieferant: boolean;
  zahlungsbedingungKundeId: string | null;
  zahlungsbedingungLieferantId: string | null;
  mahnsperre: boolean;
  sammelkontoKunde: string | null;
  sammelkontoLieferant: string | null;
  aktiv: boolean;
  iban: string | null;
  bebucht: boolean;
  kontaktpersonen?: Kontaktperson[];
}
export type PartnerEingabe = Partial<Omit<Partner, "id" | "nummer" | "anzeigename" | "iban" | "bebucht" | "kontaktpersonen">> & { dublettenBestaetigt?: boolean };
export interface PartnerTreffer {
  id: string;
  nummer: number;
  anzeigename: string;
  ort: string | null;
  kunde: boolean;
  lieferant: boolean;
  aktiv: boolean;
}
export interface Bankverbindung {
  id: string;
  iban: string;
  gueltigAb: string;
  erstelltAm: string;
  erfasstVon: string | null;
  stand: "gueltig" | "kuenftig" | "abgeloest";
}
export interface PartnerSammelaktionErgebnis {
  aktion: "sperren" | "aktivieren" | "aendern";
  nurPruefen: boolean;
  erledigt: { nummer: number; anzeigename: string }[];
  uebersprungen: { nummer: number; anzeigename: string | null; code: string; meldung: string }[];
}
export interface Zahlungsbedingung {
  id: string;
  kuerzel: string;
  bezeichnung: string;
  aktiv: boolean;
}

export type KostenstelleEingabe = Partial<Omit<Kostenstelle, "id" | "bebucht">>;
export type KostenstellenSammelAktion = "aendern" | "sperren" | "aktivieren" | "loeschen";
export interface KostenstellenSammelaktionErgebnis {
  aktion: KostenstellenSammelAktion;
  nurPruefen: boolean;
  erledigt: { nummer: string; bezeichnung: string }[];
  uebersprungen: { nummer: string; bezeichnung: string | null; code: string; meldung: string }[];
}

export interface Zeile {
  zeile?: number;
  kontoId: string;
  kontoNummer?: string;
  seite: Seite;
  betrag: string;
  mwstCodeId?: string | null;
  /** beim Erfassen: überschreibt den gerechneten Steuerbetrag; in der Antwort: gebuchter Steuerbetrag */
  mwstBetrag?: string | null;
  /** nur in Antworten (Sprint 11) */
  mwstCode?: string | null;
  mwstGerechnet?: string | null;
  erfassterBetrag?: string | null;
  mwstBezugZeile?: number | null;
  text?: string | null;
  kostenstelleId?: string | null;
  geschaeftspartnerId?: string | null;
}

export interface Buchung {
  id: string;
  unternehmenId: string;
  datum: string;
  belegnummer: string | null;
  text: string;
  status: Status;
  stornoVon: string | null;
  storniertDurch: string | null;
  quelle: string;
  erfasstAm: string;
  gebuchtAm: string | null;
  zeilen: Zeile[];
}

export interface Journalzeile {
  id: string;
  datum: string;
  belegnummer: string | null;
  text: string;
  status: Status;
  quelle: string;
  erfasst_am: string;
  zeilen: Zeile[];
}

export interface Protokolleintrag {
  id: string;
  tabelle: string;
  aktion: string;
  absender: { typ: string; id: string | null; name: string | null };
  weg: string;
  zeitpunkt: string;
}

export interface Sitzung {
  user: { id: string; name: string; email: string; twoFactorEnabled?: boolean | null };
}

/** Fehler der API (Problem Details, RFC 9457) mit fachlichem Code */
// F8 Berichte
export interface BerichtKonto { nummer: string; bezeichnung: string; betrag: string }
export interface BerichtGruppe { gruppe: string; betrag: string; konten: BerichtKonto[] }
export interface BerichtPosition { position: string; betrag: string; gruppen: BerichtGruppe[] }
export interface BerichtAbschnitt { abschnitt: string; betrag: string; positionen: BerichtPosition[] }
export interface Bilanz {
  unternehmen: string;
  stichtag: string;
  geschaeftsjahrBeginn: string;
  aktiven: BerichtAbschnitt[];
  passiven: BerichtAbschnitt[];
  summeAktiven: string;
  summePassiven: string;
  gewinnLaufend: string;
  gewinnVorjahre: string;
  nichtZugeordnet: BerichtKonto[];
}
export interface Erfolgsrechnung { unternehmen: string; von: string; bis: string; positionen: BerichtPosition[]; ergebnis: string; nichtZugeordnet: BerichtKonto[] }
export interface Saldenliste {
  unternehmen: string;
  von: string | null;
  bis: string;
  zeilen: { nummer: string; bezeichnung: string; art: string; soll: string; haben: string; saldo: string }[];
  summeSoll: string;
  summeHaben: string;
  summeSaldo: string;
}
// K8 Datenübernahme aus Banana
export type UebernahmeAktion = "gleich" | "anlegen" | "sammelkonto" | "zuordnen" | "weglassen";
export type UebernahmeEntscheid = { aktion: "anlegen"; gruppe?: string } | { aktion: "zuordnen"; ziel: string } | { aktion: "weglassen" };
export interface UebernahmeZuordnung {
  quelle: { nummer: string; bezeichnung: string; klasse: number; gruppe: string; waehrung: string; eroeffnung: string; saldo: string };
  aktion: UebernahmeAktion;
  ziel: string | null;
  art: string;
  gruppe: string | null;
  rueckfrage: string | null;
}
export interface UebernahmeVorschau {
  format: string;
  konten: UebernahmeZuordnung[];
  vortrag: { zeilen: { nummer: string; seite: "S" | "H"; betrag: string }[]; summeSoll: string; summeHaben: string; differenz: string };
  rueckfragen: number;
  gruppen: { gruppe: string; art: string }[];
}
export interface UebernahmeErgebnis {
  buchung: { id: string; belegnummer: string | null } | null;
  angelegt: string[];
  abstimmung: { nummer: string; quellKonten: string[]; quelle: string; rebell: string; differenz: string }[];
  wiederholt: boolean;
}
// F9 Belegarchiv
export interface Beleg {
  id: string;
  unternehmenId: string;
  dateiname: string;
  medientyp: string;
  groesse: number;
  sha256: string;
  gesperrtBis: string;
  kanal: string;
  eingegangenAm: string;
  buchungen: string[];
  bereitsVorhanden?: boolean;
  verlauf?: { nr: number; art: string; zeit: string; weg: string; zweck?: string; buchung?: string; versiegeltAm: string | null; nachgetragen: boolean; absender: { typ: string; id: string | null; name: string | null } }[];
}
export interface Pruefbericht {
  ok: boolean;
  glieder: number;
  pruefwert: string | null;
  befunde: { nr: number | null; befund: string }[];
  siegel: { anzahl: number; letztes: string | null; letztesBisNr: number | null };
  versiegelung: { glieder: number; nachgetragen: number; letzteAm: string | null; imSpeicherGeprueft: number };
  belege: { geprueft: number; ohneInhalt: number };
}

export type BerichtArt = "bilanz" | "erfolgsrechnung" | "saldenliste";

/** Sprint 15: Kontoauszug eines Kontos; Saldo = Soll minus Haben */
export interface KontoauszugZeile {
  buchungId: string;
  datum: string;
  belegnummer: string | null;
  text: string;
  /** null: die Gegenseite der Buchung nennt mehrere Konten («diverse») */
  gegenkonto: { nummer: string; bezeichnung: string } | null;
  mwstCode: string | null;
  kostenstelle: { nummer: string; bezeichnung: string } | null;
  soll: string | null;
  haben: string | null;
  saldo: string;
  storniert: boolean;
  storno: boolean;
}
export interface Kontoauszug {
  unternehmen: string;
  konto: { nummer: string; bezeichnung: string; art: string; gesperrt: boolean };
  von: string;
  bis: string;
  saldovortrag: boolean;
  spalten: { mwst: boolean; kostenstelle: boolean };
  anfangssaldo: string;
  zeilen: KontoauszugZeile[];
  summeSoll: string;
  summeHaben: string;
  umsatz: string;
  endsaldo: string;
}

/** Lieferantenrechnungen (Sprint 16: Kreditoren › Buchung erfassen) */
export type RechnungStatus = "wird_gelesen" | "bereit" | "erfasst" | "verworfen" | "fehler";
export interface RechnungZeile {
  konto: string | null;
  text: string | null;
  netto: string | null;
  mwstCode: string | null;
  mwst: string | null;
  brutto: string | null;
  kostenstelle: string | null;
}
export interface RechnungMaske {
  lieferantId?: string | null;
  typ?: "rechnung" | "gutschrift";
  rechnungsnummer?: string | null;
  rechnungsreferenz?: string | null;
  rechnungsdatum?: string | null;
  buchungsdatum?: string | null;
  zahlungsbedingungId?: string | null;
  iban?: string | null;
  zahlungsreferenz?: string | null;
  kopftext?: string | null;
  zeilen?: RechnungZeile[];
}
export interface Rechnung {
  id: string;
  status: RechnungStatus;
  fehler: string | null;
  beleg: { id: string; dateiname: string } | null;
  lieferant: { id: string; nummer: number; anzeigename: string } | null;
  typ: "rechnung" | "gutschrift";
  rechnungsnummer: string | null;
  rechnungsreferenz: string | null;
  rechnungsdatum: string | null;
  buchungsdatum: string | null;
  waehrung: string | null;
  netto: string | null;
  brutto: string | null;
  zahlungsbedingungId: string | null;
  faelligAm: string | null;
  iban: string | null;
  zahlungsreferenz: string | null;
  kopftext: string | null;
  zeilen: RechnungZeile[];
  buchungId: string | null;
  hochgeladenVon: string | null;
  hochgeladenAm: string;
  erfasstAm: string | null;
  bereitsVorhanden?: boolean;
}
export interface RechnungLesung {
  feld: string;
  position: number | null;
  nr: number;
  wert: string | null;
  wortlaut: string | null;
  seite: number | null;
  quelle: "agent" | "qr" | "gerechnet";
  agent: string | null;
  confidenceAgent: "tief" | "mittel" | "hoch" | null;
  confidence: "tief" | "mittel" | "hoch" | "sehr_hoch" | null;
  grund: string | null;
  nichtGelesen: boolean;
}
export interface RechnungAbgleich {
  ergebnis: "eindeutig" | "vermutet" | "mehrere" | "keiner";
  ueber: "uid" | "iban" | "name_plz" | null;
  lieferantId: string | null;
  kandidatenListe: { id: string; nummer: number; anzeigename: string; ort: string | null }[];
  abweichungen: { feld: string; alt: string | null; neu: string }[];
  iban: "bekannt" | "neu" | "fremd" | "keine";
  ibanFremdLieferant: string | null;
}
export interface RechnungWarnung {
  art: string;
  grund?: string;
  wortlaut?: string | null;
  feld?: string;
  agent?: string;
  qr?: string;
  waehrung?: string;
  gelesen?: string;
  zeilen?: string;
  rechnung?: string;
  rechnungId?: string;
  felder?: string[];
}
export interface RechnungDetail extends Rechnung {
  lesungen: RechnungLesung[];
  abgleich: RechnungAbgleich | null;
  warnungen: RechnungWarnung[];
  zeilenJeSatz: RechnungZeile[];
  zeilenJePosition: RechnungZeile[];
}

export class ApiFehler extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** partner_dublette: die Geschäftspartner mit gleichem Namen und Ort */
    readonly treffer?: PartnerTreffer[],
  ) {
    super(message);
  }
}

async function aufruf<T>(methode: string, pfad: string, body?: unknown, idempotent = false): Promise<T> {
  const headers: Record<string, string> = { accept: "application/json" };
  const roh = body instanceof Blob;
  if (body !== undefined) headers["content-type"] = roh ? body.type || "application/octet-stream" : "application/json";
  if (idempotent) headers["idempotency-key"] = crypto.randomUUID();
  const r = await fetch(pfad, { method: methode, headers, credentials: "same-origin", body: body === undefined ? undefined : roh ? body : JSON.stringify(body) });
  if (r.status === 204) return undefined as T;
  const j = await r.json().catch(() => null);
  if (!r.ok) {
    const code = j?.code ?? "fehler";
    const text = [j?.title ?? j?.message ?? `Fehler ${r.status}`, j?.detail].filter(Boolean).join(": ");
    throw new ApiFehler(r.status, code, text, Array.isArray(j?.treffer) ? j.treffer : undefined);
  }
  return j as T;
}

const berichtPfad = (uid: string, art: BerichtArt, f: Record<string, string>) => `${u(uid)}/berichte/${art}?${new URLSearchParams(f)}`;

const u = (id: string) => `/v1/unternehmen/${encodeURIComponent(id)}`;

export const api = {
  // Anmeldung (Better Auth unter /v1/auth)
  sitzung: () => aufruf<Sitzung | null>("GET", "/v1/auth/get-session"),
  anmelden: (email: string, password: string) =>
    aufruf<{ twoFactorRedirect?: boolean }>("POST", "/v1/auth/sign-in/email", { email, password }),
  codeBestaetigen: (code: string) => aufruf<unknown>("POST", "/v1/auth/two-factor/verify-totp", { code }),
  abmelden: () => aufruf<unknown>("POST", "/v1/auth/sign-out", {}),
  zweiFaktorEinschalten: (password: string) =>
    aufruf<{ totpURI: string; backupCodes: string[] }>("POST", "/v1/auth/two-factor/enable", { password }),
  zweiFaktorAusschalten: (password: string) => aufruf<unknown>("POST", "/v1/auth/two-factor/disable", { password }),

  // Passwort vergessen (Better Auth): Link per E-Mail, dann neues Passwort mit dem Token aus dem Link
  passwortVergessen: (email: string) => aufruf<unknown>("POST", "/v1/auth/request-password-reset", { email }),
  passwortNeu: (token: string, newPassword: string) => aufruf<unknown>("POST", "/v1/auth/reset-password", { token, newPassword }),

  // Registrieren mit Genehmigung (F11)
  registrieren: (e: RegistrierungEingabe) => aufruf<unknown>("POST", "/v1/registrierungen", e),
  emailBestaetigen: (token: string) => aufruf<unknown>("POST", "/v1/registrierungen/bestaetigen", { token }),
  bestaetigungNeu: (email: string) => aufruf<unknown>("POST", "/v1/registrierungen/bestaetigung-neu", { email }),
  registrierungStand: (email: string, passwort: string) =>
    aufruf<{ status: RegistrierungStand }>("POST", "/v1/registrierungen/stand", { email, passwort }),
  adminIch: () => aufruf<{ superAdmin: boolean; zweiFaktor: boolean }>("GET", "/v1/admin/ich"),
  adminRegistrierungen: () => aufruf<RegistrierungOffen[]>("GET", "/v1/admin/registrierungen"),
  registrierungGenehmigen: (id: string) => aufruf<unknown>("POST", `/v1/admin/registrierungen/${encodeURIComponent(id)}/genehmigen`, {}),
  registrierungAblehnen: (id: string, begruendung: string) =>
    aufruf<unknown>("POST", `/v1/admin/registrierungen/${encodeURIComponent(id)}/ablehnen`, begruendung.trim() ? { begruendung: begruendung.trim() } : {}),
  unternehmenEinrichten: (uid: string, b: { rechtsform: string; kontenplan: string; mwstMethode: string; geschaeftsjahrBeginn: string }) =>
    aufruf<void>("POST", `${u(uid)}/einrichten`, b, true),

  // REST /v1
  unternehmen: () => aufruf<Unternehmen[]>("GET", "/v1/unternehmen"),
  // Favoriten im Menu, pro Benutzer (Sprint 4)
  favoriten: () => aufruf<string[]>("GET", "/v1/favoriten"),
  favoritSetzen: (punkt: string, an: boolean) => aufruf<string[]>(an ? "PUT" : "DELETE", `/v1/favoriten/${encodeURIComponent(punkt)}`),
  unternehmenAendern: (
    uid: string,
    b: { name?: string; rechtsform?: string; strasse?: string; strasseNr?: string; plz?: string; ort?: string; land?: string; uid?: string | null; mwstNummer?: string | null; kostenstellenAktiv?: boolean; debitorenAktiv?: boolean; kreditorenAktiv?: boolean; kiAuslesenAktiv?: boolean; mwstMethode?: string },
  ) => aufruf<Unternehmen>("PATCH", u(uid), b, true),
  // Profil der angemeldeten Person (Sprint 5)
  profil: () => aufruf<Profil>("GET", "/v1/profil"),
  profilAendern: (b: { vorname?: string; name?: string; ansicht?: Ansicht; dichte?: Dichte }) => aufruf<Profil>("PUT", "/v1/profil", b),
  emailAendern: (b: { email: string; passwort: string }) => aufruf<{ status: string; email: string }>("POST", "/v1/profil/email", b),
  emailWechselBestaetigen: (token: string) => aufruf<{ status: string; email: string }>("POST", "/v1/profil/email/bestaetigen", { token }),
  konten: (uid: string) => aufruf<Konto[]>("GET", `${u(uid)}/konten`),
  // Kontenplan (Sprint 7)
  kontengruppen: () => aufruf<Kontengruppe[]>("GET", "/v1/kontengruppen"),
  mwstCodes: (uid: string) => aufruf<MwstCode[]>("GET", `${u(uid)}/mwst-codes`),
  // Stammdaten › Mehrwertsteuer (Sprint 11)
  mwstCodeAnlegen: (uid: string, b: MwstCodeEingabe) => aufruf<MwstCode>("POST", `${u(uid)}/mwst-codes`, b, true),
  mwstCodeAendern: (uid: string, code: string, b: MwstCodeEingabe) => aufruf<MwstCode>("PATCH", `${u(uid)}/mwst-codes/${encodeURIComponent(code)}`, b, true),
  mwstCodesSammelaktion: (uid: string, b: { aktion: MwstSammelAktion; codes: string[]; nurPruefen?: boolean }) =>
    aufruf<MwstSammelaktionErgebnis>("POST", `${u(uid)}/mwst-codes/sammelaktion`, b, true),
  mwstCodesErgaenzen: (uid: string) => aufruf<{ angelegt: string[] }>("POST", `${u(uid)}/mwst-codes/ergaenzen`),
  steuerVorschau: (uid: string, b: { datum: string; zeilen: Zeile[] }) => aufruf<SteuerVorschau>("POST", `${u(uid)}/buchungen/vorschau`, b),
  kontoAnlegen: (uid: string, b: KontoEingabe) => aufruf<unknown>("POST", `${u(uid)}/konten`, b, true),
  kontoAendern: (uid: string, nummer: string, b: KontoEingabe) => aufruf<unknown>("PATCH", `${u(uid)}/konten/${encodeURIComponent(nummer)}`, b, true),
  kontenSammelaktion: (uid: string, b: SammelaktionEingabe) => aufruf<SammelaktionErgebnis>("POST", `${u(uid)}/konten/sammelaktion`, b, true),
  kontoLoeschen: (uid: string, nummer: string) => aufruf<void>("DELETE", `${u(uid)}/konten/${encodeURIComponent(nummer)}`),
  kontenVorlage: (uid: string) => aufruf<VorlageKonto[]>("GET", `${u(uid)}/konten/vorlage`),
  kontenErgaenzen: (uid: string, nummern: string[]) => aufruf<{ ergaenzt: number }>("POST", `${u(uid)}/konten/ergaenzen`, { nummern }, true),
  partner: (uid: string) => aufruf<Partner[]>("GET", `${u(uid)}/geschaeftspartner`),
  partnerLesen: (uid: string, nummer: number) => aufruf<Partner>("GET", `${u(uid)}/geschaeftspartner/${nummer}`),
  partnerAnlegen: (uid: string, b: PartnerEingabe) => aufruf<Partner>("POST", `${u(uid)}/geschaeftspartner`, b, true),
  partnerAendern: (uid: string, nummer: number, b: PartnerEingabe) => aufruf<Partner>("PATCH", `${u(uid)}/geschaeftspartner/${nummer}`, b, true),
  partnerSammelaktion: (uid: string, b: { aktion: "sperren" | "aktivieren"; nummern: number[] }) => aufruf<PartnerSammelaktionErgebnis>("POST", `${u(uid)}/geschaeftspartner/sammelaktion`, b, true),
  kontaktpersonAnlegen: (uid: string, nummer: number, b: KontaktpersonEingabe) => aufruf<Kontaktperson>("POST", `${u(uid)}/geschaeftspartner/${nummer}/kontaktpersonen`, b, true),
  kontaktpersonAendern: (uid: string, nummer: number, id: string, b: KontaktpersonEingabe) => aufruf<Kontaktperson>("PATCH", `${u(uid)}/geschaeftspartner/${nummer}/kontaktpersonen/${id}`, b, true),
  kontaktpersonEntfernen: (uid: string, nummer: number, id: string) => aufruf<void>("DELETE", `${u(uid)}/geschaeftspartner/${nummer}/kontaktpersonen/${id}`, undefined, true),
  bankverbindungen: (uid: string, nummer: number) => aufruf<Bankverbindung[]>("GET", `${u(uid)}/geschaeftspartner/${nummer}/bankverbindungen`),
  bankverbindungAnlegen: (uid: string, nummer: number, b: { iban: string; gueltigAb?: string }) => aufruf<Bankverbindung[]>("POST", `${u(uid)}/geschaeftspartner/${nummer}/bankverbindungen`, b, true),
  zahlungsbedingungen: (uid: string) => aufruf<Zahlungsbedingung[]>("GET", `${u(uid)}/zahlungsbedingungen`),
  kostenstellen: (uid: string) => aufruf<Kostenstelle[]>("GET", `${u(uid)}/kostenstellen`),
  kostenstelleAnlegen: (uid: string, b: KostenstelleEingabe) => aufruf<Kostenstelle>("POST", `${u(uid)}/kostenstellen`, b, true),
  kostenstelleAendern: (uid: string, nummer: string, b: KostenstelleEingabe) => aufruf<Kostenstelle>("PATCH", `${u(uid)}/kostenstellen/${encodeURIComponent(nummer)}`, b, true),
  kostenstellenSammelaktion: (
    uid: string,
    b: { aktion: KostenstellenSammelAktion; nummern: string[]; gueltigVon?: string | null; gueltigBis?: string | null; nurPruefen?: boolean },
  ) => aufruf<KostenstellenSammelaktionErgebnis>("POST", `${u(uid)}/kostenstellen/sammelaktion`, b, true),
  journal: (uid: string, f: { status?: Status; nach?: string } = {}) => {
    const q = new URLSearchParams({ anzahl: "200", mitZeilen: "true" });
    if (f.status) q.set("status", f.status);
    if (f.nach) q.set("nach", f.nach);
    return aufruf<{ eintraege: Journalzeile[]; weiter: string | null }>("GET", `${u(uid)}/buchungen?${q}`);
  },
  buchung: (uid: string, id: string) => aufruf<Buchung>("GET", `${u(uid)}/buchungen/${encodeURIComponent(id)}`),
  protokoll: (uid: string, id: string) => aufruf<Protokolleintrag[]>("GET", `${u(uid)}/buchungen/${encodeURIComponent(id)}/protokoll`),
  erfassen: (uid: string, b: { datum: string; text: string; zeilen: Zeile[] }) => aufruf<Buchung>("POST", `${u(uid)}/buchungen`, b, true),
  aendern: (uid: string, id: string, b: { datum?: string; text?: string; zeilen?: Zeile[] }) =>
    aufruf<Buchung>("PATCH", `${u(uid)}/buchungen/${encodeURIComponent(id)}`, b, true),
  loeschen: (uid: string, id: string) => aufruf<void>("DELETE", `${u(uid)}/buchungen/${encodeURIComponent(id)}`),
  freigeben: (uid: string, id: string) => aufruf<Buchung>("POST", `${u(uid)}/buchungen/${encodeURIComponent(id)}/buchen`, undefined, true),
  stornieren: (uid: string, id: string, b: { datum?: string; text?: string }) =>
    aufruf<Buchung>("POST", `${u(uid)}/buchungen/${encodeURIComponent(id)}/stornieren`, b, true),

  // F8 Berichte; Export als Link (gleiche Anmeldung über das Sitzungs-Cookie)
  bilanz: (uid: string, stichtag: string) => aufruf<Bilanz>("GET", berichtPfad(uid, "bilanz", { stichtag })),
  erfolgsrechnung: (uid: string, von: string, bis: string) => aufruf<Erfolgsrechnung>("GET", berichtPfad(uid, "erfolgsrechnung", { von, bis })),
  saldenliste: (uid: string, bis: string, von?: string) => aufruf<Saldenliste>("GET", berichtPfad(uid, "saldenliste", { bis, ...(von ? { von } : {}) })),
  // F9 Belegarchiv; Inhalt als Link (Abruf steht in der Prüfwert-Kette)
  belege: (uid: string, buchungId?: string) => aufruf<Beleg[]>("GET", `${u(uid)}/belege${buchungId ? `?buchungId=${encodeURIComponent(buchungId)}` : ""}`),
  beleg: (uid: string, id: string) => aufruf<Beleg>("GET", `${u(uid)}/belege/${encodeURIComponent(id)}`),
  belegHochladen: (uid: string, datei: File) => aufruf<Beleg>("POST", `${u(uid)}/belege?dateiname=${encodeURIComponent(datei.name)}`, datei, true),
  belegVerknuepfen: (uid: string, id: string, buchungId: string) =>
    aufruf<void>("PUT", `${u(uid)}/belege/${encodeURIComponent(id)}/buchungen/${encodeURIComponent(buchungId)}`),
  belegLoesen: (uid: string, id: string, buchungId: string) =>
    aufruf<void>("DELETE", `${u(uid)}/belege/${encodeURIComponent(id)}/buchungen/${encodeURIComponent(buchungId)}`),
  belegInhaltLink: (uid: string, id: string) => `${u(uid)}/belege/${encodeURIComponent(id)}/inhalt`,
  // Sprint 16: Lieferantenrechnungen
  rechnungen: (uid: string) => aufruf<Rechnung[]>("GET", `${u(uid)}/lieferantenrechnungen`),
  rechnung: (uid: string, id: string) => aufruf<RechnungDetail>("GET", `${u(uid)}/lieferantenrechnungen/${encodeURIComponent(id)}`),
  rechnungHochladen: (uid: string, datei: File) => aufruf<Rechnung>("POST", `${u(uid)}/lieferantenrechnungen?dateiname=${encodeURIComponent(datei.name)}`, datei, true),
  rechnungOhnePdf: (uid: string) => aufruf<Rechnung>("POST", `${u(uid)}/lieferantenrechnungen`, {}, true),
  rechnungAendern: (uid: string, id: string, b: RechnungMaske) => aufruf<Rechnung>("PATCH", `${u(uid)}/lieferantenrechnungen/${encodeURIComponent(id)}`, b, true),
  rechnungErfassen: (uid: string, id: string, b: RechnungMaske) => aufruf<Rechnung>("POST", `${u(uid)}/lieferantenrechnungen/${encodeURIComponent(id)}/erfassen`, b, true),
  rechnungNochmalsLesen: (uid: string, id: string) => aufruf<Rechnung>("POST", `${u(uid)}/lieferantenrechnungen/${encodeURIComponent(id)}/nochmals-lesen`, undefined, true),
  rechnungVerwerfen: (uid: string, id: string) => aufruf<Rechnung>("POST", `${u(uid)}/lieferantenrechnungen/${encodeURIComponent(id)}/verwerfen`, undefined, true),
  rechnungStammdaten: (uid: string, id: string, felder: string[]) => aufruf<RechnungDetail>("POST", `${u(uid)}/lieferantenrechnungen/${encodeURIComponent(id)}/stammdaten`, { felder }, true),
  archivPruefen: () => aufruf<Pruefbericht>("GET", "/v1/archiv/pruefung?inhalte=true"),
  // K8 Datenübernahme aus Banana (Export als Excel oder Text, Base64)
  uebernahmeVorschau: (uid: string, inhaltBase64: string, entscheide: Record<string, UebernahmeEntscheid>) =>
    aufruf<UebernahmeVorschau>("POST", `${u(uid)}/uebernahme/vorschau`, { inhaltBase64, entscheide }),
  uebernehmen: (uid: string, b: { inhaltBase64: string; beginn: string; entscheide: Record<string, UebernahmeEntscheid> }) =>
    aufruf<UebernahmeErgebnis>("POST", `${u(uid)}/uebernahme`, b, true),
  geschaeftsjahrEroeffnen: (uid: string, beginn: string) => aufruf<{ id: string }>("POST", `${u(uid)}/geschaeftsjahre`, { beginn }, true),
  kontoauszug: (uid: string, konto: string, bis: string, von?: string) => aufruf<Kontoauszug>("GET", `${u(uid)}/berichte/kontoauszug?${new URLSearchParams({ konto, bis, ...(von ? { von } : {}) })}`),
  kontoauszugExport: (uid: string, f: Record<string, string>, format: "csv" | "pdf") => `${u(uid)}/berichte/kontoauszug?${new URLSearchParams({ ...f, format })}`,
  exportLink: (uid: string, art: BerichtArt, f: Record<string, string>, format: "csv" | "pdf", detail: boolean) =>
    berichtPfad(uid, art, { ...f, format, detail: String(detail) }),
};

/** Kontobezeichnung ist mehrsprachig gespeichert; die Oberfläche zeigt Deutsch. */
export const kontoText = (k: Konto) => (typeof k.bezeichnung === "string" ? k.bezeichnung : (k.bezeichnung.de ?? ""));
