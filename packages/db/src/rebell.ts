import { createHash } from "node:crypto";
import pg from "pg";
import { neueGliederVersiegeln, type Versiegler } from "./versiegelung.js";
import { Kysely, PostgresDialect, sql, type Transaction } from "kysely";
import { FachFehler, istFehlerCode, uidNormalisieren, pruefeAusgeglichen, pruefeBetraege, stornoZeilen, type SteuerZeile, type ZeileEingabe } from "@rebell/domain";
import type { DB, Quelle } from "./schema.js";
import { kontenFuer, RECHTSFORMEN, mwstVorgabe, type KontenplanVorlage, type Rechtsform } from "./vorlagen.js";
import { mwstVorgabeEinfuegen, steuerAufloesen } from "./mwst.js";

// Datum als Zeichenkette (keine Zeitzonen-Verschiebung), numeric und bigint als Zeichenkette (kein Gleitkomma)
pg.types.setTypeParser(1082, (v) => v);

export type Weg = "oberflaeche" | "api" | "mcp" | "agent" | "import";
export type Absender = { typ: "benutzer"; benutzerId: string } | { typ: "api_schluessel"; schluessel: string };

export interface Kontext {
  mandantId: string;
  absenderTyp: "benutzer" | "api_schluessel";
  absenderId: string;
  lesen: string[];
  schreiben: string[];
  inhaber: string[];
  direktBuchen: boolean;
  weg: Weg;
  /** Versiegelt die bisher entstandenen Glieder des Belegarchivs schon jetzt (sonst am Ende der Handlung) */
  versiegeln?: () => Promise<void>;
}

export type Trx = Transaction<DB>;

export function schluesselHash(schluessel: string): string {
  return createHash("sha256").update(schluessel).digest("hex");
}

/** Übersetzt Fehler der Datenbank in fachliche Fehler. */
export function alsFachFehler(e: unknown): unknown {
  if (e instanceof FachFehler) return e;
  const f = e as { code?: string; message?: string; detail?: string; hint?: string; constraint?: string };
  if (f.code === "P0001" && f.hint === "rebell" && f.message && istFehlerCode(f.message)) {
    return new FachFehler(f.message, f.detail || undefined);
  }
  if (f.code === "42501") return new FachFehler("keine_berechtigung", f.message);
  if (f.code === "23503" && f.constraint?.startsWith("buchungszeile_unternehmen_id_konto_id")) {
    return new FachFehler(f.message?.includes("delete") ? "konto_hat_bewegungen" : "konto_fremd");
  }
  if (f.code === "23503" && f.constraint?.startsWith("buchungszeile_unternehmen_id_mwst_code_id")) {
    return new FachFehler("mwst_code_fremd");
  }
  if (f.code === "23503" && (f.constraint === "buchungszeile_kostenstelle_fremd" || f.constraint === "buchungszeile_partner_fremd" || f.constraint?.startsWith("geschaeftspartner_rolle_") || f.constraint?.startsWith("bankverbindung_"))) {
    return new FachFehler("bezug_fremd", f.constraint);
  }
  if (f.code === "23505" && f.constraint === "lieferantenrechnung_nummer_eindeutig") return new FachFehler("rechnung_doppelt");
  if (f.code === "23505" && f.constraint === "lieferantenrechnung_beleg_eindeutig") return new FachFehler("doppelt", "Dieses PDF steht schon in der Eingangsliste");
  if (f.code === "23505" && f.constraint === "mwst_code_unternehmen_id_kuerzel_key") return new FachFehler("mwst_code_vergeben");
  if (f.code === "23505" && (f.constraint === "kostenstelle_nummer_eindeutig" || f.constraint === "zahlungsbedingung_kuerzel_eindeutig")) {
    return new FachFehler("doppelt", f.detail);
  }
  if (f.code === "23514" && f.constraint?.startsWith("zahlungsbedingung")) return new FachFehler("zahlungsbedingung_ungueltig", f.constraint);
  if (f.code === "22P02" || f.code === "22003" || f.code === "23514") return new FachFehler("ungueltige_eingabe", f.message);
  return e;
}

/**
 * Erfasste Zeile. Mit «mwstCodeId» ist «betrag» der erfasste Betrag (inklusive oder exklusive Steuer, je nach
 * Betragsart des Codes); «mwstBetrag» überschreibt den gerechneten Steuerbetrag. Die Steuerzeilen ergänzt Rebell.
 */
export interface ZeileDaten extends ZeileEingabe {
  mwstBetrag?: string | null;
}

export interface BuchungEingabe {
  unternehmenId: string;
  datum: string;
  /** F10: Belegdatum (Rechnungsdatum) und Steuerdatum; Standard: gleich dem Buchungsdatum */
  belegdatum?: string;
  steuerdatum?: string;
  text?: string;
  zeilen: ZeileDaten[];
  /** true: sofort buchen (nur wenn der Absender direkt buchen darf), sonst Entwurf */
  buchen?: boolean;
  idempotenzSchluessel?: string;
  quelle?: Quelle;
}

export interface BuchungAusgabe {
  id: string;
  unternehmenId: string;
  datum: string;
  belegdatum: string;
  steuerdatum: string;
  belegnummer: string | null;
  text: string;
  status: "entwurf" | "gebucht" | "storniert";
  stornoVon: string | null;
  storniertDurch: string | null;
  quelle: Quelle;
  erfasstVon: string;
  erfasstAm: string;
  gebuchtVon: string | null;
  gebuchtAm: string | null;
  zeilen: {
    zeile: number;
    kontoId: string;
    kontoNummer: string;
    seite: "S" | "H";
    betrag: string;
    mwstCodeId: string | null;
    /** Kürzel des MWST-Codes */
    mwstCode: string | null;
    /** gebuchter Steuerbetrag der Zeile (bei der Steuerzeile leer) */
    mwstBetrag: string | null;
    /** aus Code und Satz gerechneter Steuerbetrag; weicht vom gebuchten ab, wenn er überschrieben wurde */
    mwstGerechnet: string | null;
    /** erfasster Betrag, bevor die Steuer heraus- oder dazugerechnet wurde; damit lässt sich ein Entwurf wieder speichern */
    erfassterBetrag: string | null;
    /** Steuerzeile (von Rebell ergänzt): Nummer der Zeile, zu der sie gehört */
    mwstBezugZeile: number | null;
    text: string | null;
    kostenstelleId: string | null;
    geschaeftspartnerId: string | null;
  }[];
}

export class Rebell {
  readonly db: Kysely<DB>;

  /** Sofortige Versiegelung des Belegarchivs (Sprint 6); ohne sie scheitert jede Handlung, die ein Glied der Kette erzeugt */
  versiegler: Versiegler | undefined;

  constructor(readonly pool: pg.Pool, versiegler?: Versiegler) {
    this.db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
    this.versiegler = versiegler;
  }

  /** Führt eine Handlung in einer Transaktion mit dem Kontext des Absenders aus (Row-Level Security). */
  async als<T>(absender: Absender, weg: Weg, fn: (trx: Trx, k: Kontext) => Promise<T>): Promise<T> {
    try {
      return await this.db.transaction().execute(async (trx) => {
        const k = await kontextSetzen(trx, absender, weg);
        k.versiegeln = () => neueGliederVersiegeln(trx, k, this.versiegler);
        const ergebnis = await fn(trx, k);
        // Ganz oder gar nicht: neue Glieder der Prüfwert-Kette vor dem Abschluss signieren und gesperrt ablegen
        await k.versiegeln();
        return ergebnis;
      });
    } catch (e) {
      throw alsFachFehler(e);
    }
  }

  async ende(): Promise<void> {
    await this.db.destroy();
  }
}

async function kontextSetzen(trx: Trx, absender: Absender, weg: Weg): Promise<Kontext> {
  if (absender.typ === "benutzer") {
    const r = await sql<{ mandant_id: string; lesen: string[]; schreiben: string[]; inhaber: string[] }>`
      select * from rebell.kontext_benutzer(${absender.benutzerId}::uuid, ${weg})`.execute(trx);
    const z = r.rows[0]!;
    return {
      mandantId: z.mandant_id,
      absenderTyp: "benutzer",
      absenderId: absender.benutzerId,
      lesen: z.lesen,
      schreiben: z.schreiben,
      inhaber: z.inhaber,
      direktBuchen: true,
      weg,
    };
  }
  const r = await sql<{ mandant_id: string; api_schluessel_id: string; lesen: string[]; schreiben: string[]; direkt_buchen: boolean }>`
    select * from rebell.kontext_api_schluessel(${schluesselHash(absender.schluessel)}, ${weg})`.execute(trx);
  const z = r.rows[0]!;
  return {
    mandantId: z.mandant_id,
    absenderTyp: "api_schluessel",
    absenderId: z.api_schluessel_id,
    lesen: z.lesen,
    schreiben: z.schreiben,
    inhaber: [],
    direktBuchen: z.direkt_buchen,
    weg,
  };
}

// ---------------------------------------------------------------------------
// Berechtigungsprüfungen der Anwendung (zusätzlich zur Row-Level Security)
// ---------------------------------------------------------------------------
export function darfLesen(k: Kontext, unternehmenId: string): void {
  if (!k.lesen.includes(unternehmenId)) throw new FachFehler("keine_berechtigung", "lesen");
}
export function darfSchreiben(k: Kontext, unternehmenId: string): void {
  if (!k.schreiben.includes(unternehmenId)) throw new FachFehler("keine_berechtigung", "schreiben");
}
export function darfBuchen(k: Kontext, unternehmenId: string): void {
  darfSchreiben(k, unternehmenId);
  if (!k.direktBuchen) throw new FachFehler("keine_berechtigung", "Dieser Zugang darf nur Entwürfe erstellen");
}
export function istInhaber(k: Kontext, unternehmenId: string): void {
  if (!k.inhaber.includes(unternehmenId)) throw new FachFehler("keine_berechtigung", "nur Inhaber");
}

// ---------------------------------------------------------------------------
// Unternehmen, Kontenplan, MWST-Codes, Geschäftsjahr (F1, F2)
// ---------------------------------------------------------------------------
export interface UnternehmenEingabe {
  name: string;
  rechtsform: Rechtsform;
  kontenplan: KontenplanVorlage;
  mwstMethode?: "keine" | "effektiv" | "saldo";
  uid?: string | null;
  mwstNummer?: string | null;
  gjBeginnMonat?: number;
}

export async function unternehmenAnlegen(trx: Trx, k: Kontext, e: UnternehmenEingabe): Promise<string> {
  if (k.inhaber.length === 0) throw new FachFehler("keine_berechtigung", "nur Inhaber");
  const u = await trx
    .insertInto("rebell.unternehmen")
    .values({
      mandant_id: k.mandantId,
      name: e.name,
      rechtsform: e.rechtsform,
      mwst_methode: e.mwstMethode ?? "keine",
      uid: e.uid ?? null,
      mwst_nummer: e.mwstNummer ?? null,
      gj_beginn_monat: e.gjBeginnMonat ?? 1,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  k.lesen.push(u.id);
  k.schreiben.push(u.id);
  k.inhaber.push(u.id);
  await kontenplanEinrichten(trx, k, u.id, e.rechtsform, e.kontenplan, e.mwstMethode ?? "keine");
  return u.id;
}

/**
 * Richtet ein Unternehmen ein, das mit der Genehmigung einer Registrierung entstanden ist (F11):
 * Rechtsform (aus der Registrierung, hier noch änderbar), Kontenplan (vollständig oder schlank), MWST-Methode und das erste Geschäftsjahr. Nur einmal, nur Inhaber.
 */
export async function unternehmenEinrichten(
  trx: Trx,
  k: Kontext,
  unternehmenId: string,
  e: { rechtsform: Rechtsform; kontenplan: KontenplanVorlage; mwstMethode?: "keine" | "effektiv" | "saldo"; geschaeftsjahrBeginn: string },
): Promise<void> {
  istInhaber(k, unternehmenId);
  const u = await trx.selectFrom("rebell.unternehmen").select("eingerichtet").where("id", "=", unternehmenId).forUpdate().executeTakeFirst();
  if (!u) throw new FachFehler("nicht_gefunden", "Unternehmen");
  if (u.eingerichtet) throw new FachFehler("bereits_eingerichtet");
  const mwst = e.mwstMethode ?? "keine";
  const m = /^\d{4}-(\d{2})-01$/.exec(e.geschaeftsjahrBeginn);
  if (!m) throw new FachFehler("ungueltige_eingabe", "Geschäftsjahr beginnt am Ersten eines Monats");
  await trx.updateTable("rebell.unternehmen").set({ rechtsform: e.rechtsform, mwst_methode: mwst, gj_beginn_monat: Number(m[1]), eingerichtet: true }).where("id", "=", unternehmenId).execute();
  await kontenplanEinrichten(trx, k, unternehmenId, e.rechtsform, e.kontenplan, mwst);
  await geschaeftsjahrEroeffnen(trx, k, unternehmenId, e.geschaeftsjahrBeginn);
}

/** Felder, die «Unternehmen ändern» annimmt; Rechtsform und Adresse sind dieselben wie bei der Registrierung (Sprint 5). */
export interface UnternehmenAenderung {
  name?: string;
  rechtsform?: Rechtsform;
  strasse?: string;
  strasseNr?: string;
  plz?: string;
  ort?: string;
  land?: string;
  uid?: string | null;
  mwstNummer?: string | null;
  mwstMethode?: "keine" | "effektiv" | "saldo";
  /** true: die Kostenstellen-Regeln je Konto (pflicht, nicht_erlaubt) gelten beim Buchen */
  kostenstellenAktiv?: boolean;
  /** true: Nebenbuch Debitoren aktiv (Menugruppe sichtbar, Kunden erhalten ohne Angabe das Standard-Sammelkonto) */
  debitorenAktiv?: boolean;
  /** true: Nebenbuch Kreditoren aktiv (Menugruppe sichtbar, Lieferanten erhalten ohne Angabe das Standard-Sammelkonto) */
  kreditorenAktiv?: boolean;
  /** Sprint 16: true erlaubt, Lieferantenrechnungen zum Auslesen an die Anthropic API (USA) zu senden */
  kiAuslesenAktiv?: boolean;
}

const UNTERNEHMEN_FELDER = ["id", "name", "rechtsform", "strasse", "strasse_nr", "plz", "ort", "land", "uid", "mwst_nummer", "mwst_methode", "kostenstellen_aktiv", "debitoren_aktiv", "kreditoren_aktiv", "ki_auslesen_aktiv", "waehrung", "eingerichtet"] as const;

/**
 * Ändert Angaben des Unternehmens (nur Inhaber). Die MWST-Methode lässt sich nur wechseln, solange keine gebuchte
 * Zeile einen MWST-Code trägt; fehlende MWST-Codes der neuen Methode werden ergänzt.
 * Die Rechtsform ist jederzeit änderbar, auch nach Buchungen; am Kontenplan ändert sich dabei nichts (Entscheid Reto 12.12.2026).
 */
export async function unternehmenAendern(trx: Trx, k: Kontext, unternehmenId: string, e: UnternehmenAenderung) {
  istInhaber(k, unternehmenId);
  const pflicht = (wert: string, feld: string, max: number) => {
    const t = wert.trim();
    if (t.length < 1 || t.length > max) throw new FachFehler("ungueltige_eingabe", `${feld}: 1 bis ${max} Zeichen`);
    return t;
  };
  const set: {
    name?: string; rechtsform?: Rechtsform; strasse?: string; strasse_nr?: string; plz?: string; ort?: string; land?: string;
    uid?: string | null; mwst_nummer?: string | null; mwst_methode?: "keine" | "effektiv" | "saldo"; kostenstellen_aktiv?: boolean; debitoren_aktiv?: boolean; kreditoren_aktiv?: boolean; ki_auslesen_aktiv?: boolean;
  } = {};
  if (e.name !== undefined) set.name = pflicht(e.name, "Name", 200);
  if (e.strasse !== undefined) set.strasse = pflicht(e.strasse, "Strasse", 200);
  if (e.strasseNr !== undefined) set.strasse_nr = pflicht(e.strasseNr, "Strasse Nr.", 20);
  if (e.plz !== undefined) set.plz = pflicht(e.plz, "PLZ", 12);
  if (e.ort !== undefined) set.ort = pflicht(e.ort, "Ort", 100);
  if (e.land !== undefined) {
    if (!/^[A-Z]{2}$/.test(e.land)) throw new FachFehler("ungueltige_eingabe", "Land: zweistelliger Code nach ISO 3166-1");
    set.land = e.land;
  }
  if (e.uid !== undefined) set.uid = e.uid ? uidNormalisieren(e.uid) : null;
  if (e.mwstNummer !== undefined) set.mwst_nummer = e.mwstNummer || null;
  if (e.kostenstellenAktiv !== undefined) set.kostenstellen_aktiv = e.kostenstellenAktiv === true;
  if (e.debitorenAktiv !== undefined) set.debitoren_aktiv = e.debitorenAktiv === true;
  if (e.kreditorenAktiv !== undefined) set.kreditoren_aktiv = e.kreditorenAktiv === true;
  if (e.kiAuslesenAktiv !== undefined) set.ki_auslesen_aktiv = e.kiAuslesenAktiv === true;
  const alt = await trx.selectFrom("rebell.unternehmen").select(["mwst_methode", "rechtsform", "plz", "land"]).where("id", "=", unternehmenId).executeTakeFirstOrThrow();
  // wie bei der Registrierung: in der Schweiz hat die PLZ vier Ziffern (geprüft, sobald PLZ oder Land ändern)
  if ((set.plz !== undefined || set.land !== undefined) && (set.land ?? alt.land) === "CH") {
    const plz = set.plz ?? alt.plz;
    if (plz != null && !/^\d{4}$/.test(plz)) throw new FachFehler("ungueltige_eingabe", "PLZ: in der Schweiz vier Ziffern");
  }
  if (e.rechtsform !== undefined && e.rechtsform !== alt.rechtsform) {
    if (!RECHTSFORMEN.includes(e.rechtsform)) throw new FachFehler("ungueltige_eingabe", "Rechtsform");
    set.rechtsform = e.rechtsform;
  }
  if (e.mwstMethode !== undefined && e.mwstMethode !== alt.mwst_methode) {
    const benutzt = await trx
      .selectFrom("rebell.buchungszeile as z")
      .innerJoin("rebell.buchung as b", "b.id", "z.buchung_id")
      .select("z.id")
      .where("z.unternehmen_id", "=", unternehmenId)
      .where("b.status", "!=", "entwurf")
      .where("z.mwst_code_id", "is not", null)
      .limit(1)
      .executeTakeFirst();
    if (benutzt) throw new FachFehler("stammdaten_unveraenderbar", "MWST-Methode: es gibt bereits Buchungen mit MWST");
    set.mwst_methode = e.mwstMethode;
    // fehlende Codes der Vorgabe zur neuen Methode ergänzen (Stammdaten › Mehrwertsteuer)
    await mwstVorgabeEinfuegen(trx, k, unternehmenId, mwstVorgabe(e.mwstMethode));
  }
  if (Object.keys(set).length) await trx.updateTable("rebell.unternehmen").set(set).where("id", "=", unternehmenId).execute();
  return trx
    .selectFrom("rebell.unternehmen")
    .select(UNTERNEHMEN_FELDER)
    .where("id", "=", unternehmenId)
    .executeTakeFirstOrThrow();
}

/** Legt den Kontenplan aus der gewählten Vorlage und die MWST-Codes der Methode an. */
export async function kontenplanEinrichten(
  trx: Trx,
  k: Kontext,
  unternehmenId: string,
  rechtsform: Rechtsform,
  vorlage: KontenplanVorlage,
  mwstMethode: "keine" | "effektiv" | "saldo",
): Promise<void> {
  darfSchreiben(k, unternehmenId);
  const konten = kontenFuer(rechtsform, vorlage);
  const ids = new Map<string, string>();
  const angelegt = await trx
    .insertInto("rebell.konto")
    .values(
      konten.map((kt) => ({
        mandant_id: k.mandantId,
        unternehmen_id: unternehmenId,
        nummer: kt.nummer,
        bezeichnung: JSON.stringify({ de: kt.bezeichnung }),
        art: kt.art,
        gruppe: kt.gruppe,
        sammelkonto: kt.sammelkonto,
      })),
    )
    .returning(["id", "nummer"])
    .execute();
  for (const a of angelegt) ids.set(a.nummer, a.id);
  await mwstVorgabeEinfuegen(trx, k, unternehmenId, mwstVorgabe(mwstMethode));
}

/** Ergänzt Konten aus dem vollständigen Rahmen (z. B. nach Start mit der schlanken Auswahl). */
export async function kontenErgaenzen(trx: Trx, k: Kontext, unternehmenId: string, nummern: string[]): Promise<number> {
  darfSchreiben(k, unternehmenId);
  const u = await trx.selectFrom("rebell.unternehmen").select("rechtsform").where("id", "=", unternehmenId).executeTakeFirst();
  if (!u) throw new FachFehler("nicht_gefunden", "Unternehmen");
  if (!u.rechtsform) throw new FachFehler("nicht_eingerichtet");
  const vorhanden = new Set(
    (await trx.selectFrom("rebell.konto").select("nummer").where("unternehmen_id", "=", unternehmenId).execute()).map((r) => r.nummer),
  );
  const neu = kontenFuer(u.rechtsform, "vollstaendig").filter((kt) => nummern.includes(kt.nummer) && !vorhanden.has(kt.nummer));
  if (neu.length === 0) return 0;
  await trx
    .insertInto("rebell.konto")
    .values(
      neu.map((kt) => ({
        mandant_id: k.mandantId,
        unternehmen_id: unternehmenId,
        nummer: kt.nummer,
        bezeichnung: JSON.stringify({ de: kt.bezeichnung }),
        art: kt.art,
        gruppe: kt.gruppe,
        sammelkonto: kt.sammelkonto,
      })),
    )
    .execute();
  return neu.length;
}

/** Konten des vollständigen KMU-Kontenrahmens (für die Rechtsform), die im Unternehmen noch fehlen */
export async function kontenVorlageFehlend(trx: Trx, k: Kontext, unternehmenId: string) {
  darfLesen(k, unternehmenId);
  const u = await trx.selectFrom("rebell.unternehmen").select("rechtsform").where("id", "=", unternehmenId).executeTakeFirst();
  if (!u) throw new FachFehler("nicht_gefunden", "Unternehmen");
  if (!u.rechtsform) throw new FachFehler("nicht_eingerichtet");
  const vorhanden = new Set(
    (await trx.selectFrom("rebell.konto").select("nummer").where("unternehmen_id", "=", unternehmenId).execute()).map((r) => r.nummer),
  );
  return kontenFuer(u.rechtsform, "vollstaendig")
    .filter((kt) => !vorhanden.has(kt.nummer))
    .map((kt) => ({ nummer: kt.nummer, bezeichnung: kt.bezeichnung, art: kt.art, gruppe: kt.gruppe }));
}

function monatsEnde(jahr: number, monat: number): string {
  const d = new Date(Date.UTC(jahr, monat, 0));
  return d.toISOString().slice(0, 10);
}

/** Eröffnet ein Geschäftsjahr mit zwölf Monatsperioden. */
export async function geschaeftsjahrEroeffnen(trx: Trx, k: Kontext, unternehmenId: string, beginn: string): Promise<string> {
  darfSchreiben(k, unternehmenId);
  const m = /^(\d{4})-(\d{2})-01$/.exec(beginn);
  if (!m) throw new FachFehler("ungueltige_eingabe", "Geschäftsjahr beginnt am Ersten eines Monats");
  const jahr = Number(m[1]);
  const monat = Number(m[2]);
  const perioden: { beginn: string; ende: string }[] = [];
  for (let i = 0; i < 12; i++) {
    const j = jahr + Math.floor((monat - 1 + i) / 12);
    const mo = ((monat - 1 + i) % 12) + 1;
    perioden.push({ beginn: `${j}-${String(mo).padStart(2, "0")}-01`, ende: monatsEnde(j, mo) });
  }
  const gj = await trx
    .insertInto("rebell.geschaeftsjahr")
    .values({ mandant_id: k.mandantId, unternehmen_id: unternehmenId, beginn, ende: perioden[11]!.ende })
    .returning("id")
    .executeTakeFirstOrThrow();
  await trx
    .insertInto("rebell.periode")
    .values(perioden.map((p) => ({ mandant_id: k.mandantId, unternehmen_id: unternehmenId, geschaeftsjahr_id: gj.id, ...p })))
    .execute();
  return gj.id;
}

/** Periodenabschluss in Sprint 1: nur Inhaber (Fachfrage 3 an Reto offen). */
export async function periodeAbschliessen(trx: Trx, k: Kontext, unternehmenId: string, beginn: string): Promise<void> {
  istInhaber(k, unternehmenId);
  const r = await trx
    .updateTable("rebell.periode")
    .set({ status: "abgeschlossen" })
    .where("unternehmen_id", "=", unternehmenId)
    .where("beginn", "=", beginn)
    .executeTakeFirst();
  if (r.numUpdatedRows === 0n) throw new FachFehler("nicht_gefunden", "Periode");
}

// ---------------------------------------------------------------------------
// Buchen (F3)
// ---------------------------------------------------------------------------
function pruefwert(e: BuchungEingabe): string {
  const inhalt = {
    u: e.unternehmenId,
    d: e.datum,
    t: e.text ?? "",
    b: e.buchen ?? false,
    // Beleg- und Steuerdatum nur, wenn gesetzt: Prüfwerte älterer Buchungen bleiben gleich
    ...(e.belegdatum ? { bd: e.belegdatum } : {}),
    ...(e.steuerdatum ? { sd: e.steuerdatum } : {}),
    // Kostenstelle und Partner nur, wenn gesetzt: Prüfwerte älterer Buchungen bleiben gleich
    z: e.zeilen.map((z) => [
      z.kontoId, z.seite, z.betrag, z.mwstCodeId ?? null, z.mwstBetrag ?? null, z.text ?? null,
      ...(z.kostenstelleId || z.geschaeftspartnerId ? [z.kostenstelleId ?? null, z.geschaeftspartnerId ?? null] : []),
    ]),
  };
  return createHash("sha256").update(JSON.stringify(inhalt)).digest("hex");
}

async function zeilenSchreiben(trx: Trx, k: Kontext, unternehmenId: string, buchungId: string, zeilen: SteuerZeile[]) {
  if (zeilen.length === 0) return;
  await trx
    .insertInto("rebell.buchungszeile")
    .values(
      zeilen.map((z, i) => ({
        mandant_id: k.mandantId,
        unternehmen_id: unternehmenId,
        buchung_id: buchungId,
        zeile: i + 1,
        konto_id: z.kontoId,
        seite: z.seite,
        betrag: z.betrag,
        mwst_code_id: z.mwstCodeId ?? null,
        mwst_betrag: z.mwstBetrag ?? null,
        mwst_bezug_zeile: z.mwstBezugZeile ?? null,
        mwst_eingabe: z.mwstEingabe ?? null,
        mwst_gerechnet: z.mwstGerechnet ?? null,
        text: z.text ?? null,
        kostenstelle_id: z.kostenstelleId ?? null,
        geschaeftspartner_id: z.geschaeftspartnerId ?? null,
      })),
    )
    .execute();
}

/**
 * Erfasst eine Buchung als Entwurf oder bucht sie direkt.
 * Derselbe Idempotenz-Schlüssel mit demselben Inhalt liefert dieselbe Buchung, mit anderem Inhalt einen Fehler.
 */
export async function buchungErfassen(trx: Trx, k: Kontext, e: BuchungEingabe): Promise<{ buchung: BuchungAusgabe; wiederholt: boolean }> {
  if (e.buchen) darfBuchen(k, e.unternehmenId);
  else darfSchreiben(k, e.unternehmenId);
  const pw = pruefwert(e);
  if (e.idempotenzSchluessel) {
    const bisher = await trx
      .selectFrom("rebell.buchung")
      .select(["id", "idempotenz_pruefwert"])
      .where("unternehmen_id", "=", e.unternehmenId)
      .where("idempotenz_schluessel", "=", e.idempotenzSchluessel)
      .executeTakeFirst();
    if (bisher) {
      if (bisher.idempotenz_pruefwert !== pw) throw new FachFehler("idempotenz_konflikt", e.idempotenzSchluessel);
      return { buchung: await buchungLesen(trx, k, bisher.id), wiederholt: true };
    }
  }
  // Sprint 11: Steuer aus den MWST-Codes rechnen und die Steuerzeilen ergänzen
  const zeilen = await steuerAufloesen(trx, e.unternehmenId, e.zeilen, e.steuerdatum ?? e.datum);
  if (e.buchen) pruefeAusgeglichen(zeilen);
  else pruefeBetraege(zeilen);
  const b = await trx
    .insertInto("rebell.buchung")
    .values({
      mandant_id: k.mandantId,
      unternehmen_id: e.unternehmenId,
      datum: e.datum,
      ...(e.belegdatum ? { belegdatum: e.belegdatum } : {}),
      ...(e.steuerdatum ? { steuerdatum: e.steuerdatum } : {}),
      text: e.text ?? "",
      idempotenz_schluessel: e.idempotenzSchluessel ?? null,
      idempotenz_pruefwert: e.idempotenzSchluessel ? pw : null,
      quelle: e.quelle ?? (k.weg === "oberflaeche" ? "oberflaeche" : k.weg === "mcp" ? "mcp" : "api"),
      erfasst_von: k.absenderId,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await zeilenSchreiben(trx, k, e.unternehmenId, b.id, zeilen);
  if (e.buchen) await buchen(trx, k, b.id);
  return { buchung: await buchungLesen(trx, k, b.id), wiederholt: false };
}

async function buchen(trx: Trx, k: Kontext, id: string) {
  await trx.updateTable("rebell.buchung").set({ status: "gebucht", gebucht_von: k.absenderId }).where("id", "=", id).execute();
}

async function buchungKopf(trx: Trx, id: string) {
  const b = await trx.selectFrom("rebell.buchung").selectAll().where("id", "=", id).executeTakeFirst();
  if (!b) throw new FachFehler("nicht_gefunden", "Buchung");
  return b;
}

/**
 * Ändert einen Entwurf (Datum, Beleg- und Steuerdatum, Text, Zeilen). Folgten Beleg- oder Steuerdatum bisher dem
 * Buchungsdatum, folgen sie ihm auch nach einer Änderung, solange sie nicht ausdrücklich angegeben werden.
 */
export async function entwurfAendern(
  trx: Trx,
  k: Kontext,
  id: string,
  e: { datum?: string; belegdatum?: string; steuerdatum?: string; text?: string; zeilen?: ZeileDaten[] },
): Promise<BuchungAusgabe> {
  const b = await buchungKopf(trx, id);
  darfSchreiben(k, b.unternehmen_id);
  if (b.status !== "entwurf") throw new FachFehler("buchung_unveraenderbar", id);
  const set: { datum?: string; belegdatum?: string; steuerdatum?: string; text?: string } = {};
  if (e.datum !== undefined) {
    set.datum = e.datum;
    if (b.belegdatum === b.datum) set.belegdatum = e.datum;
    if (b.steuerdatum === b.datum) set.steuerdatum = e.datum;
  }
  if (e.belegdatum !== undefined) set.belegdatum = e.belegdatum;
  if (e.steuerdatum !== undefined) set.steuerdatum = e.steuerdatum;
  if (e.text !== undefined) set.text = e.text;
  if (Object.keys(set).length) await trx.updateTable("rebell.buchung").set(set).where("id", "=", id).execute();
  if (e.zeilen) {
    const zeilen = await steuerAufloesen(trx, b.unternehmen_id, e.zeilen, set.steuerdatum ?? b.steuerdatum);
    pruefeBetraege(zeilen);
    await trx.deleteFrom("rebell.buchungszeile").where("buchung_id", "=", id).execute();
    await zeilenSchreiben(trx, k, b.unternehmen_id, id, zeilen);
  }
  return buchungLesen(trx, k, id);
}

export async function entwurfLoeschen(trx: Trx, k: Kontext, id: string): Promise<void> {
  const b = await buchungKopf(trx, id);
  darfSchreiben(k, b.unternehmen_id);
  if (b.status !== "entwurf") throw new FachFehler("buchung_unveraenderbar", id);
  await trx.deleteFrom("rebell.buchung").where("id", "=", id).execute();
}

/** Bucht einen Entwurf: Soll gleich Haben, offene Periode, Belegnummer lückenlos. */
export async function buchungBuchen(trx: Trx, k: Kontext, id: string): Promise<BuchungAusgabe> {
  const b = await buchungKopf(trx, id);
  darfBuchen(k, b.unternehmen_id);
  if (b.status !== "entwurf") throw new FachFehler("buchung_unveraenderbar", "bereits gebucht");
  await buchen(trx, k, id);
  return buchungLesen(trx, k, id);
}

/**
 * Storno: Gegenbuchung mit vertauschten Seiten, standardmässig mit dem Datum der Originalbuchung
 * (Entscheid Reto, 6.12.2026). Ist dessen Periode abgeschlossen, muss ein Datum in einer offenen Periode genannt werden.
 */
export async function buchungStornieren(
  trx: Trx,
  k: Kontext,
  id: string,
  e: { datum?: string; text?: string; idempotenzSchluessel?: string } = {},
): Promise<BuchungAusgabe> {
  const original = await buchungKopf(trx, id);
  darfBuchen(k, original.unternehmen_id);
  if (e.idempotenzSchluessel) {
    const bisher = await trx
      .selectFrom("rebell.buchung")
      .select(["id", "storno_von"])
      .where("unternehmen_id", "=", original.unternehmen_id)
      .where("idempotenz_schluessel", "=", e.idempotenzSchluessel)
      .executeTakeFirst();
    if (bisher) {
      if (bisher.storno_von !== id) throw new FachFehler("idempotenz_konflikt", e.idempotenzSchluessel);
      return buchungLesen(trx, k, bisher.id);
    }
  }
  if (original.status !== "gebucht" || original.storno_von) throw new FachFehler("buchung_nicht_stornierbar", original.status);
  const alt = await trx.selectFrom("rebell.buchungszeile").selectAll().where("buchung_id", "=", id).orderBy("zeile").execute();
  const storno = await trx
    .insertInto("rebell.buchung")
    .values({
      mandant_id: k.mandantId,
      unternehmen_id: original.unternehmen_id,
      datum: e.datum ?? original.datum,
      // Belegdatum wie das Original; Steuerdatum folgt einem abweichenden Storno-Datum (Korrektur in dieser MWST-Periode)
      belegdatum: original.belegdatum,
      steuerdatum: e.datum ?? original.steuerdatum,
      text: e.text ?? `Storno Beleg ${original.belegnummer}: ${original.text}`.trim(),
      storno_von: id,
      idempotenz_schluessel: e.idempotenzSchluessel ?? null,
      quelle: k.weg === "mcp" ? "mcp" : k.weg === "oberflaeche" ? "oberflaeche" : "api",
      erfasst_von: k.absenderId,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await zeilenSchreiben(
    trx,
    k,
    original.unternehmen_id,
    storno.id,
    stornoZeilen(alt).map((z) => ({
      kontoId: z.konto_id,
      seite: z.seite,
      betrag: z.betrag,
      mwstCodeId: z.mwst_code_id,
      mwstBetrag: z.mwst_betrag,
      mwstBezugZeile: z.mwst_bezug_zeile,
      mwstEingabe: z.mwst_eingabe,
      mwstGerechnet: z.mwst_gerechnet,
      text: z.text,
      kostenstelleId: z.kostenstelle_id,
      geschaeftspartnerId: z.geschaeftspartner_id,
    })),
  );
  await buchen(trx, k, storno.id);
  await trx.updateTable("rebell.buchung").set({ status: "storniert", storniert_durch: storno.id }).where("id", "=", id).execute();
  return buchungLesen(trx, k, storno.id);
}

export async function buchungLesen(trx: Trx, k: Kontext, id: string): Promise<BuchungAusgabe> {
  const b = await buchungKopf(trx, id);
  darfLesen(k, b.unternehmen_id);
  const zeilen = await trx
    .selectFrom("rebell.buchungszeile as z")
    .innerJoin("rebell.konto as kt", "kt.id", "z.konto_id")
    .leftJoin("rebell.mwst_code as mc", "mc.id", "z.mwst_code_id")
    .select(["z.zeile", "z.konto_id", "kt.nummer", "z.seite", "z.betrag", "z.mwst_code_id", "mc.kuerzel as mwst_code", "z.mwst_betrag", "z.mwst_gerechnet", "z.mwst_eingabe", "z.mwst_bezug_zeile", "z.text", "z.kostenstelle_id", "z.geschaeftspartner_id"])
    .where("z.buchung_id", "=", id)
    .orderBy("z.zeile")
    .execute();
  return {
    id: b.id,
    unternehmenId: b.unternehmen_id,
    datum: b.datum,
    belegdatum: b.belegdatum,
    steuerdatum: b.steuerdatum,
    belegnummer: b.belegnummer,
    text: b.text,
    status: b.status,
    stornoVon: b.storno_von,
    storniertDurch: b.storniert_durch,
    quelle: b.quelle,
    erfasstVon: b.erfasst_von,
    erfasstAm: new Date(b.erfasst_am).toISOString(),
    gebuchtVon: b.gebucht_von,
    gebuchtAm: b.gebucht_am ? new Date(b.gebucht_am).toISOString() : null,
    zeilen: zeilen.map((z) => ({
      zeile: z.zeile,
      kontoId: z.konto_id,
      kontoNummer: z.nummer,
      seite: z.seite,
      betrag: z.betrag,
      mwstCodeId: z.mwst_code_id,
      mwstCode: z.mwst_code,
      mwstBetrag: z.mwst_betrag,
      mwstGerechnet: z.mwst_gerechnet,
      erfassterBetrag: z.mwst_eingabe,
      mwstBezugZeile: z.mwst_bezug_zeile,
      text: z.text,
      kostenstelleId: z.kostenstelle_id,
      geschaeftspartnerId: z.geschaeftspartner_id,
    })),
  };
}

export async function buchungenListe(
  trx: Trx,
  k: Kontext,
  unternehmenId: string,
  f: { status?: "entwurf" | "gebucht" | "storniert"; von?: string; bis?: string; nach?: string; anzahl?: number; mitZeilen?: boolean } = {},
) {
  darfLesen(k, unternehmenId);
  let q = trx
    .selectFrom("rebell.buchung")
    .select(["id", "datum", "belegdatum", "steuerdatum", "belegnummer", "text", "status", "quelle", "erfasst_am"])
    .where("unternehmen_id", "=", unternehmenId);
  if (f.status) q = q.where("status", "=", f.status);
  if (f.von) q = q.where("datum", ">=", f.von);
  if (f.bis) q = q.where("datum", "<=", f.bis);
  if (f.nach) q = q.where("id", ">", f.nach);
  const anzahl = Math.min(f.anzahl ?? 50, 200);
  const rows = await q.orderBy("id").limit(anzahl + 1).execute();
  const eintraege = rows.slice(0, anzahl);
  const weiter = rows.length > anzahl ? rows[anzahl - 1]!.id : null;
  if (!f.mitZeilen || eintraege.length === 0) return { eintraege, weiter };
  // Zeilen der ganzen Seite in einer Abfrage (für das Journal der Oberfläche)
  const zeilen = await trx
    .selectFrom("rebell.buchungszeile as z")
    .innerJoin("rebell.konto as kt", "kt.id", "z.konto_id")
    .leftJoin("rebell.mwst_code as mc", "mc.id", "z.mwst_code_id")
    .select(["z.buchung_id", "z.zeile", "z.konto_id", "kt.nummer", "z.seite", "z.betrag", "z.mwst_code_id", "mc.kuerzel as mwst_code", "z.mwst_betrag", "z.mwst_gerechnet", "z.mwst_eingabe", "z.mwst_bezug_zeile", "z.text", "z.kostenstelle_id", "z.geschaeftspartner_id"])
    .where("z.buchung_id", "in", eintraege.map((e) => e.id))
    .orderBy("z.buchung_id")
    .orderBy("z.zeile")
    .execute();
  return {
    eintraege: eintraege.map((e) => ({
      ...e,
      zeilen: zeilen
        .filter((z) => z.buchung_id === e.id)
        .map((z) => ({ zeile: z.zeile, kontoId: z.konto_id, kontoNummer: z.nummer, seite: z.seite, betrag: z.betrag, mwstCodeId: z.mwst_code_id, mwstCode: z.mwst_code, mwstBetrag: z.mwst_betrag, mwstGerechnet: z.mwst_gerechnet, erfassterBetrag: z.mwst_eingabe, mwstBezugZeile: z.mwst_bezug_zeile, text: z.text, kostenstelleId: z.kostenstelle_id, geschaeftspartnerId: z.geschaeftspartner_id })),
    })),
    weiter,
  };
}

// ---------------------------------------------------------------------------
// Änderungsprotokoll (F4)
// ---------------------------------------------------------------------------
export async function protokollBuchung(trx: Trx, k: Kontext, buchungId: string) {
  const b = await buchungKopf(trx, buchungId);
  darfLesen(k, b.unternehmen_id);
  const rows = await trx
    .selectFrom("rebell.aenderung")
    .selectAll()
    .where("bezug_id", "=", buchungId)
    .orderBy("id")
    .execute();
  return rows.map((r) => ({
    id: String(r.id),
    tabelle: r.tabelle,
    datensatzId: r.datensatz_id,
    aktion: r.aktion,
    vorher: r.vorher,
    nachher: r.nachher,
    absender: { typ: r.absender_typ, id: r.absender_id, name: r.absender_name },
    weg: r.weg,
    zeitpunkt: new Date(r.zeitpunkt).toISOString(),
  }));
}

// ---------------------------------------------------------------------------
// Konten
// ---------------------------------------------------------------------------
export async function kontenListe(trx: Trx, k: Kontext, unternehmenId: string) {
  darfLesen(k, unternehmenId);
  return trx
    .selectFrom("rebell.konto")
    .select(["id", "nummer", "bezeichnung", "art", "gruppe", "gesperrt", "sammelkonto", "sammelkonto_standard", "mwst_code_id", "kostenstelle", "mwst"])
    // bebucht: eine Buchungszeile nennt das Konto (auch Entwurf); systemkonto: Konto hinter aktivem MWST-Code
    .select(sql<boolean>`rebell.konto_bebucht(id)`.as("bebucht"))
    .select(sql<boolean>`rebell.konto_systemkonto(id)`.as("systemkonto"))
    .where("unternehmen_id", "=", unternehmenId)
    .orderBy("nummer")
    .execute();
}

export async function kontoSaldo(trx: Trx, k: Kontext, unternehmenId: string, nummer: string, bis?: string) {
  darfLesen(k, unternehmenId);
  const konto = await trx
    .selectFrom("rebell.konto")
    .select(["id", "nummer", "bezeichnung", "art"])
    .where("unternehmen_id", "=", unternehmenId)
    .where("nummer", "=", nummer)
    .executeTakeFirst();
  if (!konto) throw new FachFehler("nicht_gefunden", `Konto ${nummer}`);
  const r = await sql<{ soll: string; haben: string; saldo: string }>`
    select coalesce(sum(z.betrag) filter (where z.seite = 'S'), 0)::numeric(19,2)::text as soll,
           coalesce(sum(z.betrag) filter (where z.seite = 'H'), 0)::numeric(19,2)::text as haben,
           (coalesce(sum(z.betrag) filter (where z.seite = 'S'), 0)
            - coalesce(sum(z.betrag) filter (where z.seite = 'H'), 0))::numeric(19,2)::text as saldo
    from rebell.buchungszeile z join rebell.buchung b on b.id = z.buchung_id
    where z.konto_id = ${konto.id} and b.status in ('gebucht', 'storniert')
      and (${bis ?? null}::date is null or b.datum <= ${bis ?? null}::date)
  `.execute(trx);
  const { soll, haben, saldo } = r.rows[0]!;
  return { konto, soll, haben, saldo };
}
