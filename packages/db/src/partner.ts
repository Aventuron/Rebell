import { FEHLER, FachFehler, ibanNormalisieren, uidNormalisieren, type FehlerCode } from "@rebell/domain";
import { sql } from "kysely";
import { alsFachFehler, darfLesen, darfSchreiben, type Kontext, type Trx } from "./rebell.js";

// ---------------------------------------------------------------------------
// Geschäftspartner (F7; Sprint 13: Stammdaten › Geschäftspartner). Pflegen dürfen Inhaber und Buchhalter;
// API-Schlüssel legen an und ändern, sperren und Sammelaktionen sind Personen vorbehalten.
// Jeder Partner gehört genau einem Unternehmen. Die Regeln (Nummer, gesperrt, UID eindeutig, kein Löschen)
// erzwingt die Datenbank (Migration 0023); hier die Normalisierung und gut lesbare Fehler vorab.
// ---------------------------------------------------------------------------
export type PartnerArt = "firma" | "privatperson";
export type Anrede = "frau" | "herr";
export type PartnerSprache = "de" | "fr" | "it" | "en";

export interface PartnerEingabe {
  art?: PartnerArt;
  /** Firma: Firmenname; Privatperson: Nachname */
  name?: string;
  /** nur bei Privatpersonen */
  anrede?: Anrede | null;
  vorname?: string | null;
  zusatz?: string | null;
  strasse?: string | null;
  hausnummer?: string | null;
  plz?: string | null;
  ort?: string | null;
  land?: string;
  email?: string | null;
  telefon?: string | null;
  website?: string | null;
  bemerkung?: string | null;
  uid?: string | null;
  mwstNummer?: string | null;
  sprache?: PartnerSprache;
  kunde?: boolean;
  lieferant?: boolean;
  /** false sperrt den Partner, true aktiviert ihn (nur Personen, nicht API-Schlüssel) */
  aktiv?: boolean;
  /** F10: Zahlungsbedingungen dieses Unternehmens (null entfernt) und Mahnsperre */
  zahlungsbedingungKundeId?: string | null;
  zahlungsbedingungLieferantId?: string | null;
  mahnsperre?: boolean;
  /**
   * Sprint 9: Kontonummer des Sammelkontos Debitoren (für den Kunden) und Kreditoren (für den Lieferanten).
   * Ohne Angabe oder mit null gilt das Standard-Sammelkonto der Art.
   */
  sammelkontoKunde?: string | null;
  sammelkontoLieferant?: string | null;
  /** true: trotz Partner mit gleichem Namen und Ort speichern (sonst partner_dublette mit den Treffern) */
  dublettenBestaetigt?: boolean;
}

export interface KontaktpersonEingabe {
  anrede?: Anrede | null;
  vorname?: string | null;
  name?: string;
  funktion?: string | null;
  email?: string | null;
  telefon?: string | null;
}
export interface KontaktpersonAusgabe {
  id: string;
  anrede: Anrede | null;
  vorname: string | null;
  name: string;
  funktion: string | null;
  email: string | null;
  telefon: string | null;
}

export interface PartnerAusgabe {
  id: string;
  /** fortlaufende Nummer im Unternehmen, von Rebell vergeben, nie änderbar */
  nummer: number;
  art: PartnerArt;
  anrede: Anrede | null;
  vorname: string | null;
  name: string;
  /** Firma: Name; Privatperson: «Name Vorname» */
  anzeigename: string;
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
  aktiv: boolean;
  zahlungsbedingungKundeId: string | null;
  zahlungsbedingungLieferantId: string | null;
  mahnsperre: boolean;
  /** Kontonummer des hinterlegten Sammelkontos; null, wenn die Rolle fehlt oder das Unternehmen kein Sammelkonto der Art hat */
  sammelkontoKunde: string | null;
  sammelkontoLieferant: string | null;
  /** aktuell gültige IBAN (neuester Eintrag mit «gültig ab» bis heute) */
  iban: string | null;
  /** eine Buchungszeile nennt den Partner (auch im Entwurf und storniert) */
  bebucht: boolean;
  /** nur beim Lesen eines einzelnen Partners */
  kontaktpersonen?: KontaktpersonAusgabe[];
}

/** Treffer der Dublettenprüfung (gleicher Name und Ort) */
export interface PartnerTreffer {
  id: string;
  nummer: number;
  anzeigename: string;
  strasse: string | null;
  hausnummer: string | null;
  plz: string | null;
  ort: string | null;
  kunde: boolean;
  lieferant: boolean;
  aktiv: boolean;
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const leer = (s: string | null | undefined) => (s === undefined ? undefined : s === null || s.trim() === "" ? null : s.trim());
const falsch = (was: string) => new FachFehler("ungueltige_eingabe", was);
export const partnerAnzeigename = (p: { art: string; name: string; vorname: string | null }) => (p.art === "privatperson" && p.vorname ? `${p.name} ${p.vorname}` : p.name);

function email(w: string | null | undefined): string | null | undefined {
  const e = leer(w);
  if (e && (e.length > 254 || !EMAIL.test(e))) throw falsch("E-Mail-Adresse ungültig");
  return e;
}

const TEXTFELDER = [
  ["zusatz", "zusatz", 200], ["strasse", "strasse", 200], ["hausnummer", "hausnummer", 20], ["plz", "plz", 20], ["ort", "ort", 100],
  ["mwstNummer", "mwst_nummer", 50], ["telefon", "telefon", 50], ["website", "website", 200], ["bemerkung", "bemerkung", 2000], ["vorname", "vorname", 100],
] as const;

function stammdaten(e: PartnerEingabe) {
  const d: Record<string, unknown> = {};
  if (e.art !== undefined) {
    if (e.art !== "firma" && e.art !== "privatperson") throw falsch("art: firma oder privatperson");
    d.art = e.art;
  }
  if (e.name !== undefined) {
    if (!e.name.trim() || e.name.trim().length > 200) throw falsch("Name: 1 bis 200 Zeichen");
    d.name = e.name.trim();
  }
  for (const [feld, spalte, max] of TEXTFELDER) {
    const w = leer(e[feld]);
    if (w === undefined) continue;
    if (w && w.length > max) throw falsch(`${feld}: höchstens ${max} Zeichen`);
    d[spalte] = w;
  }
  if (e.anrede !== undefined) {
    if (e.anrede !== null && e.anrede !== "frau" && e.anrede !== "herr") throw falsch("anrede: frau, herr oder leer");
    d.anrede = e.anrede;
  }
  const mail = email(e.email);
  if (mail !== undefined) d.email = mail;
  if (e.land !== undefined) {
    if (!/^[A-Za-z]{2}$/.test(e.land)) throw falsch("Land: Ländercode mit zwei Buchstaben (z. B. CH)");
    d.land = e.land.toUpperCase();
  }
  if (e.sprache !== undefined) d.sprache = e.sprache;
  if (e.uid !== undefined) d.uid = leer(e.uid) ? uidNormalisieren(e.uid!) : null;
  return d;
}

function partnerAbfrage(trx: Trx, unternehmenId: string) {
  return trx
    .selectFrom("rebell.geschaeftspartner as p")
    .innerJoin("rebell.geschaeftspartner_rolle as r", (j) => j.onRef("r.partner_id", "=", "p.id").on("r.unternehmen_id", "=", unternehmenId))
    .where("p.unternehmen_id", "=", unternehmenId)
    .select((eb) => [
      "p.id", "p.nummer", "p.art", "p.anrede", "p.vorname", "p.name", "p.zusatz", "p.strasse", "p.hausnummer", "p.plz", "p.ort", "p.land",
      "p.email", "p.telefon", "p.website", "p.bemerkung", "p.uid", "p.mwst_nummer", "p.sprache",
      "r.kunde", "r.lieferant", "r.aktiv", "r.zahlungsbedingung_kunde_id", "r.zahlungsbedingung_lieferant_id", "r.mahnsperre",
      eb.selectFrom("rebell.konto as sk").select("sk.nummer").whereRef("sk.id", "=", "r.sammelkonto_kunde_id").as("sammelkonto_kunde"),
      eb.selectFrom("rebell.konto as sl").select("sl.nummer").whereRef("sl.id", "=", "r.sammelkonto_lieferant_id").as("sammelkonto_lieferant"),
      eb
        .selectFrom("rebell.bankverbindung as b")
        .select("b.iban")
        .whereRef("b.partner_id", "=", "p.id")
        .where("b.gueltig_ab", "<=", new Date().toISOString().slice(0, 10))
        .orderBy("b.gueltig_ab", "desc")
        .orderBy("b.erstellt_am", "desc")
        .limit(1)
        .as("iban"),
    ])
    .select(sql<boolean>`rebell.partner_bebucht(p.id)`.as("bebucht"));
}

type PartnerZeile = Awaited<ReturnType<ReturnType<typeof partnerAbfrage>["executeTakeFirstOrThrow"]>>;
const ausgabe = (p: PartnerZeile): PartnerAusgabe => ({
  id: p.id, nummer: p.nummer, art: p.art, anrede: p.anrede, vorname: p.vorname, name: p.name, anzeigename: partnerAnzeigename(p),
  zusatz: p.zusatz, strasse: p.strasse, hausnummer: p.hausnummer, plz: p.plz, ort: p.ort, land: p.land,
  email: p.email, telefon: p.telefon, website: p.website, bemerkung: p.bemerkung,
  uid: p.uid, mwstNummer: p.mwst_nummer, sprache: p.sprache, kunde: p.kunde, lieferant: p.lieferant, aktiv: p.aktiv,
  zahlungsbedingungKundeId: p.zahlungsbedingung_kunde_id, zahlungsbedingungLieferantId: p.zahlungsbedingung_lieferant_id, mahnsperre: p.mahnsperre,
  sammelkontoKunde: p.sammelkonto_kunde ?? null, sammelkontoLieferant: p.sammelkonto_lieferant ?? null,
  iban: p.iban ?? null, bebucht: p.bebucht,
});

export const PARTNER_LISTE_MAX = 2000;

export async function partnerListe(
  trx: Trx, k: Kontext, unternehmenId: string,
  f: { suche?: string; rolle?: "kunde" | "lieferant"; nurAktive?: boolean } = {},
): Promise<PartnerAusgabe[]> {
  darfLesen(k, unternehmenId);
  let q = partnerAbfrage(trx, unternehmenId);
  if (f.suche?.trim()) {
    const roh = f.suche.trim();
    const s = `%${roh.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    q = q.where((eb) =>
      eb.or([
        eb("p.name", "ilike", s), eb("p.vorname", "ilike", s), eb("p.ort", "ilike", s), eb("p.uid", "ilike", s), eb("p.email", "ilike", s),
        eb(sql<string>`p.nummer::text`, "like", s),
        eb(sql<string>`p.name || ' ' || coalesce(p.vorname, '')`, "ilike", s),
        eb(sql<string>`coalesce(p.vorname, '') || ' ' || p.name`, "ilike", s),
      ]),
    );
  }
  if (f.rolle === "kunde") q = q.where("r.kunde", "=", true);
  if (f.rolle === "lieferant") q = q.where("r.lieferant", "=", true);
  if (f.nurAktive) q = q.where("r.aktiv", "=", true);
  return (await q.orderBy("p.nummer").limit(PARTNER_LISTE_MAX).execute()).map(ausgabe);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** kennung: id (UUID) oder Partnernummer */
export async function partnerLesen(trx: Trx, k: Kontext, unternehmenId: string, kennung: string | number): Promise<PartnerAusgabe> {
  darfLesen(k, unternehmenId);
  const q = partnerAbfrage(trx, unternehmenId);
  const text = String(kennung);
  if (!UUID.test(text) && !/^\d{1,9}$/.test(text)) throw new FachFehler("nicht_gefunden", "Geschäftspartner");
  const p = await (UUID.test(text) ? q.where("p.id", "=", text) : q.where("p.nummer", "=", Number(text))).executeTakeFirst();
  if (!p) throw new FachFehler("nicht_gefunden", "Geschäftspartner");
  return { ...ausgabe(p), kontaktpersonen: await kontaktpersonenVon(trx, p.id) };
}

/** Sprint 9: Kontonummer des Sammelkontos in die Kennung übersetzen; null lässt die Datenbank den Standard setzen */
async function rolleSammelkonto(trx: Trx, unternehmenId: string, e: PartnerEingabe) {
  const r: { sammelkonto_kunde_id?: string | null; sammelkonto_lieferant_id?: string | null } = {};
  for (const [feld, spalte] of [["sammelkontoKunde", "sammelkonto_kunde_id"], ["sammelkontoLieferant", "sammelkonto_lieferant_id"]] as const) {
    const nummer = e[feld];
    if (nummer === undefined) continue;
    if (nummer === null) {
      r[spalte] = null;
      continue;
    }
    const kt = await trx.selectFrom("rebell.konto").select("id").where("unternehmen_id", "=", unternehmenId).where("nummer", "=", nummer.trim()).executeTakeFirst();
    if (!kt) throw new FachFehler("ungueltige_eingabe", `Sammelkonto ${nummer} gibt es in diesem Unternehmen nicht`);
    r[spalte] = kt.id;
  }
  return r;
}

function rolleF10(e: PartnerEingabe) {
  const r: { zahlungsbedingung_kunde_id?: string | null; zahlungsbedingung_lieferant_id?: string | null; mahnsperre?: boolean } = {};
  if (e.zahlungsbedingungKundeId !== undefined) r.zahlungsbedingung_kunde_id = e.zahlungsbedingungKundeId;
  if (e.zahlungsbedingungLieferantId !== undefined) r.zahlungsbedingung_lieferant_id = e.zahlungsbedingungLieferantId;
  if (e.mahnsperre !== undefined) r.mahnsperre = e.mahnsperre;
  return r;
}

/** Schweizer und Liechtensteiner Postleitzahlen haben vier Ziffern */
function plzPruefen(land: string, plz: string | null): void {
  if (plz && (land === "CH" || land === "LI") && !/^\d{4}$/.test(plz)) throw falsch("PLZ: vier Ziffern (Schweiz und Liechtenstein)");
}

const norm = (s: string | null | undefined) => (s ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/** Partner des Unternehmens mit gleichem Namen (bei Privatpersonen Name und Vorname) und gleichem Ort; gesperrte zählen mit */
export async function partnerDubletten(
  trx: Trx, k: Kontext, unternehmenId: string,
  w: { name: string; vorname?: string | null; ort?: string | null }, ohneId?: string,
): Promise<PartnerTreffer[]> {
  darfLesen(k, unternehmenId);
  const gleich = (spalte: "p.name" | "p.vorname" | "p.ort", wert: string) => sql<boolean>`lower(regexp_replace(btrim(coalesce(${sql.ref(spalte)}, '')), '\\s+', ' ', 'g')) = ${wert}`;
  let q = partnerAbfrage(trx, unternehmenId).where(gleich("p.name", norm(w.name))).where(gleich("p.vorname", norm(w.vorname))).where(gleich("p.ort", norm(w.ort)));
  if (ohneId) q = q.where("p.id", "<>", ohneId);
  return (await q.orderBy("p.nummer").limit(20).execute()).map((p) => ({
    id: p.id, nummer: p.nummer, anzeigename: partnerAnzeigename(p), strasse: p.strasse, hausnummer: p.hausnummer, plz: p.plz, ort: p.ort,
    kunde: p.kunde, lieferant: p.lieferant, aktiv: p.aktiv,
  }));
}

async function dublettenPruefen(trx: Trx, k: Kontext, unternehmenId: string, w: { name: string; vorname?: string | null; ort?: string | null }, ohneId?: string) {
  const treffer = await partnerDubletten(trx, k, unternehmenId, w, ohneId);
  if (treffer.length) throw new FachFehler("partner_dublette", treffer.map((t) => `${t.nummer} ${t.anzeigename}`).join(", "), treffer);
}

/** Nur Personen sperren, aktivieren und führen Sammelaktionen aus; API-Schlüssel legen an und ändern */
function nurPerson(k: Kontext, was: string): void {
  if (k.absenderTyp !== "benutzer") throw new FachFehler("keine_berechtigung", `${was}: nur angemeldete Personen, nicht API-Schlüssel`);
}

/** Legt einen Partner mit seiner Rolle im Unternehmen an. Die Nummer vergibt die Datenbank. */
export async function partnerAnlegen(trx: Trx, k: Kontext, unternehmenId: string, e: PartnerEingabe & { iban?: string | null }): Promise<PartnerAusgabe> {
  darfSchreiben(k, unternehmenId);
  if (!e.kunde && !e.lieferant) throw falsch("Kunde, Lieferant oder beides");
  if (!e.name?.trim()) throw falsch("Name fehlt");
  if (e.aktiv === false) nurPerson(k, "Sperren");
  const d = stammdaten(e);
  const art = (d.art as PartnerArt | undefined) ?? "firma";
  if (art === "firma" && (d.vorname || d.anrede)) throw falsch("Anrede und Vorname nur bei Privatpersonen");
  plzPruefen((d.land as string | undefined) ?? "CH", (d.plz as string | null | undefined) ?? null);
  if (!e.dublettenBestaetigt) await dublettenPruefen(trx, k, unternehmenId, { name: d.name as string, vorname: d.vorname as string | null, ort: d.ort as string | null });
  const p = await trx
    .insertInto("rebell.geschaeftspartner")
    .values({ ...d, mandant_id: k.mandantId, unternehmen_id: unternehmenId } as never)
    .returning("id")
    .executeTakeFirstOrThrow();
  await trx
    .insertInto("rebell.geschaeftspartner_rolle")
    .values({ mandant_id: k.mandantId, unternehmen_id: unternehmenId, partner_id: p.id, kunde: !!e.kunde, lieferant: !!e.lieferant, ...rolleF10(e), ...(await rolleSammelkonto(trx, unternehmenId, e)) })
    .execute();
  if (e.iban) await bankverbindungHinzufuegen(trx, k, unternehmenId, p.id, { iban: e.iban });
  if (e.aktiv === false) await trx.updateTable("rebell.geschaeftspartner_rolle").set({ aktiv: false }).where("partner_id", "=", p.id).execute();
  return partnerLesen(trx, k, unternehmenId, p.id);
}

/**
 * Ändert einen Partner; nur die angegebenen Felder. Gesperrt: nur «aktiv: true» ist erlaubt (partner_gesperrt);
 * zusammen mit weiteren Feldern wird zuerst aktiviert. «aktiv: false» sperrt nach den übrigen Änderungen.
 */
export async function partnerAendern(trx: Trx, k: Kontext, unternehmenId: string, kennung: string | number, e: PartnerEingabe): Promise<PartnerAusgabe> {
  darfSchreiben(k, unternehmenId);
  const alt = await partnerLesen(trx, k, unternehmenId, kennung);
  const id = alt.id;
  if (e.aktiv !== undefined && e.aktiv !== alt.aktiv) nurPerson(k, e.aktiv ? "Aktivieren" : "Sperren");
  const d = stammdaten(e);
  const art = (d.art as PartnerArt | undefined) ?? alt.art;
  if (art === "firma") {
    if (d.vorname || d.anrede) throw falsch("Anrede und Vorname nur bei Privatpersonen");
    if (alt.art !== "firma") Object.assign(d, { vorname: null, anrede: null });
  }
  const neu = {
    name: (d.name as string | undefined) ?? alt.name,
    vorname: d.vorname !== undefined ? (d.vorname as string | null) : alt.vorname,
    ort: d.ort !== undefined ? (d.ort as string | null) : alt.ort,
    land: (d.land as string | undefined) ?? alt.land,
    plz: d.plz !== undefined ? (d.plz as string | null) : alt.plz,
  };
  if (d.plz !== undefined || d.land !== undefined) plzPruefen(neu.land, neu.plz);
  const nameGeaendert = norm(neu.name) !== norm(alt.name) || norm(neu.vorname) !== norm(alt.vorname) || norm(neu.ort) !== norm(alt.ort);
  if (nameGeaendert && !e.dublettenBestaetigt) await dublettenPruefen(trx, k, unternehmenId, neu, id);

  const rolleSetzen = (r: object) => trx.updateTable("rebell.geschaeftspartner_rolle").set(r).where("partner_id", "=", id).where("unternehmen_id", "=", unternehmenId).execute();
  if (e.aktiv === true && !alt.aktiv) await rolleSetzen({ aktiv: true });
  if (Object.keys(d).length) await trx.updateTable("rebell.geschaeftspartner").set(d as never).where("id", "=", id).execute();
  const rolle: { kunde?: boolean; lieferant?: boolean } & ReturnType<typeof rolleF10> & Awaited<ReturnType<typeof rolleSammelkonto>> = {
    ...rolleF10(e),
    ...(await rolleSammelkonto(trx, unternehmenId, e)),
  };
  if (e.kunde !== undefined) rolle.kunde = e.kunde;
  if (e.lieferant !== undefined) rolle.lieferant = e.lieferant;
  if ((rolle.kunde ?? alt.kunde) === false && (rolle.lieferant ?? alt.lieferant) === false) throw falsch("Kunde, Lieferant oder beides");
  if (Object.keys(rolle).length) await rolleSetzen(rolle);
  if (e.aktiv === false && alt.aktiv) await rolleSetzen({ aktiv: false });
  return partnerLesen(trx, k, unternehmenId, id);
}

// ---------------------------------------------------------------------------
// Bankverbindungen
// ---------------------------------------------------------------------------
/** Neue IBAN ab einem Datum; frühere bleiben erhalten (nie überschrieben). Nur ein Mensch (Datenbank: nur_mensch). */
export async function bankverbindungHinzufuegen(trx: Trx, k: Kontext, unternehmenId: string, partnerId: string, e: { iban: string; gueltigAb?: string }) {
  darfSchreiben(k, unternehmenId);
  const iban = ibanNormalisieren(e.iban);
  await trx
    .insertInto("rebell.bankverbindung")
    .values({ mandant_id: k.mandantId, partner_id: partnerId, iban, ...(e.gueltigAb ? { gueltig_ab: e.gueltigAb } : {}) })
    .execute();
}

export async function bankverbindungen(trx: Trx, k: Kontext, unternehmenId: string, partnerId: string) {
  const p = await partnerLesen(trx, k, unternehmenId, partnerId);
  const alle = await trx
    .selectFrom("rebell.bankverbindung")
    .select(["id", "iban", "gueltig_ab as gueltigAb", "erstellt_am as erstelltAm", "erfasst_von as erfasstVon"])
    .where("partner_id", "=", p.id)
    .orderBy("gueltig_ab", "desc")
    .orderBy("erstellt_am", "desc")
    .execute();
  // «gueltig»: die neueste mit «Gültig ab» bis heute; ältere sind abgelöst, spätere gelten erst künftig
  const heute = new Date().toISOString().slice(0, 10);
  const gueltig = alle.find((b) => b.gueltigAb <= heute)?.id;
  return alle.map((b) => ({ ...b, stand: (b.id === gueltig ? "gueltig" : b.gueltigAb > heute ? "kuenftig" : "abgeloest") as "gueltig" | "kuenftig" | "abgeloest" }));
}

// ---------------------------------------------------------------------------
// Kontaktpersonen
// ---------------------------------------------------------------------------
async function kontaktpersonenVon(trx: Trx, partnerId: string): Promise<KontaktpersonAusgabe[]> {
  return trx
    .selectFrom("rebell.kontaktperson")
    .select(["id", "anrede", "vorname", "name", "funktion", "email", "telefon"])
    .where("partner_id", "=", partnerId)
    .orderBy("erstellt_am")
    .orderBy("id")
    .execute();
}

function kontaktDaten(e: KontaktpersonEingabe) {
  const d: Record<string, unknown> = {};
  if (e.name !== undefined) {
    if (!e.name.trim() || e.name.trim().length > 100) throw falsch("Name: 1 bis 100 Zeichen");
    d.name = e.name.trim();
  }
  for (const feld of ["vorname", "funktion"] as const) {
    const w = leer(e[feld]);
    if (w === undefined) continue;
    if (w && w.length > 100) throw falsch(`${feld}: höchstens 100 Zeichen`);
    d[feld] = w;
  }
  const tel = leer(e.telefon);
  if (tel !== undefined) {
    if (tel && tel.length > 50) throw falsch("telefon: höchstens 50 Zeichen");
    d.telefon = tel;
  }
  if (e.anrede !== undefined) {
    if (e.anrede !== null && e.anrede !== "frau" && e.anrede !== "herr") throw falsch("anrede: frau, herr oder leer");
    d.anrede = e.anrede;
  }
  const mail = email(e.email);
  if (mail !== undefined) d.email = mail;
  return d;
}

export async function kontaktpersonen(trx: Trx, k: Kontext, unternehmenId: string, partner: string | number): Promise<KontaktpersonAusgabe[]> {
  return (await partnerLesen(trx, k, unternehmenId, partner)).kontaktpersonen!;
}

export async function kontaktpersonAnlegen(trx: Trx, k: Kontext, unternehmenId: string, partner: string | number, e: KontaktpersonEingabe): Promise<KontaktpersonAusgabe> {
  darfSchreiben(k, unternehmenId);
  const p = await partnerLesen(trx, k, unternehmenId, partner);
  if (!e.name?.trim()) throw falsch("Name fehlt");
  const r = await trx.insertInto("rebell.kontaktperson").values({ ...kontaktDaten(e), mandant_id: k.mandantId, partner_id: p.id } as never).returning("id").executeTakeFirstOrThrow();
  return (await kontaktpersonenVon(trx, p.id)).find((x) => x.id === r.id)!;
}

async function kontaktperson(trx: Trx, k: Kontext, unternehmenId: string, partner: string | number, id: string) {
  const p = await partnerLesen(trx, k, unternehmenId, partner);
  const kp = p.kontaktpersonen!.find((x) => x.id === id);
  if (!kp) throw new FachFehler("nicht_gefunden", "Kontaktperson");
  return { p, kp };
}

export async function kontaktpersonAendern(trx: Trx, k: Kontext, unternehmenId: string, partner: string | number, id: string, e: KontaktpersonEingabe): Promise<KontaktpersonAusgabe> {
  darfSchreiben(k, unternehmenId);
  const { p } = await kontaktperson(trx, k, unternehmenId, partner, id);
  const d = kontaktDaten(e);
  if (Object.keys(d).length === 0) throw falsch("Nichts zu ändern angegeben");
  await trx.updateTable("rebell.kontaktperson").set(d as never).where("id", "=", id).execute();
  return (await kontaktpersonenVon(trx, p.id)).find((x) => x.id === id)!;
}

export async function kontaktpersonEntfernen(trx: Trx, k: Kontext, unternehmenId: string, partner: string | number, id: string): Promise<void> {
  darfSchreiben(k, unternehmenId);
  await kontaktperson(trx, k, unternehmenId, partner, id);
  await trx.deleteFrom("rebell.kontaktperson").where("id", "=", id).execute();
}

// ---------------------------------------------------------------------------
// Sammelaktion: sperren, aktivieren, ändern (Ändern mehrerer Partner nur über API und MCP, nicht auf der Seite)
// ---------------------------------------------------------------------------
export type PartnerSammelAktion = "aendern" | "sperren" | "aktivieren";
export interface PartnerSammelaktionEingabe {
  aktion: PartnerSammelAktion;
  /** Partnernummern; oder stattdessen ein Bereich mit von und bis (beide gehören dazu) */
  nummern?: number[];
  von?: number;
  bis?: number;
  /** nur bei «aendern», mindestens eines. Angaben als Kunde gelten nur für Kunden, Angaben als Lieferant nur für Lieferanten */
  zahlungsbedingungKundeId?: string | null;
  zahlungsbedingungLieferantId?: string | null;
  sammelkontoKunde?: string;
  sammelkontoLieferant?: string;
  mahnsperre?: boolean;
  sprache?: PartnerSprache;
  /** true: nichts wird gespeichert; das Ergebnis zeigt, was geschehen würde */
  nurPruefen?: boolean;
}
export interface PartnerSammelaktionErgebnis {
  aktion: PartnerSammelAktion;
  nurPruefen: boolean;
  erledigt: { nummer: number; anzeigename: string }[];
  uebersprungen: { nummer: number; anzeigename: string | null; code: FehlerCode; meldung: string }[];
}
export const PARTNER_SAMMELAKTION_MAX = 500;
const AENDERN_FELDER = ["zahlungsbedingungKundeId", "zahlungsbedingungLieferantId", "sammelkontoKunde", "sammelkontoLieferant", "mahnsperre", "sprache"] as const;

/**
 * Führt die Aktion je Partner einzeln aus. Was die Regeln erlauben, wird ausgeführt; jeder andere bleibt, wie er ist,
 * und steht mit Fehlercode unter «uebersprungen». Schon im gewünschten Zustand gilt als «unveraendert».
 */
export async function partnerSammelaktion(trx: Trx, k: Kontext, unternehmenId: string, e: PartnerSammelaktionEingabe): Promise<PartnerSammelaktionErgebnis> {
  darfSchreiben(k, unternehmenId);
  nurPerson(k, "Sammelaktion");
  const bereich = e.von !== undefined || e.bis !== undefined;
  if (bereich === (e.nummern !== undefined)) throw falsch("Entweder nummern oder von und bis");
  const felder = AENDERN_FELDER.filter((f) => e[f] !== undefined);
  if (e.aktion === "aendern" && felder.length === 0) throw falsch(`aendern: mindestens eines von ${AENDERN_FELDER.join(", ")}`);
  if (e.aktion !== "aendern" && felder.length > 0) throw falsch(`${felder.join(", ")} nur bei der Aktion aendern`);
  const alle = await partnerListe(trx, k, unternehmenId);
  const nachNummer = new Map(alle.map((p) => [p.nummer, p]));
  let nummern: number[];
  if (bereich) {
    if (!Number.isInteger(e.von) || !Number.isInteger(e.bis)) throw falsch("von und bis: je eine Partnernummer");
    nummern = alle.filter((p) => p.nummer >= e.von! && p.nummer <= e.bis!).map((p) => p.nummer);
  } else {
    nummern = [...new Set(e.nummern!)];
    if (nummern.length === 0) throw falsch("Kein Geschäftspartner angegeben");
  }
  if (nummern.length > PARTNER_SAMMELAKTION_MAX) throw falsch(`Höchstens ${PARTNER_SAMMELAKTION_MAX} Geschäftspartner je Aufruf`);

  const r: PartnerSammelaktionErgebnis = { aktion: e.aktion, nurPruefen: !!e.nurPruefen, erledigt: [], uebersprungen: [] };
  await sql`savepoint partner_sammelaktion`.execute(trx);
  for (const nummer of nummern) {
    const p = nachNummer.get(nummer);
    const ueberspringen = (code: FehlerCode) => r.uebersprungen.push({ nummer, anzeigename: p?.anzeigename ?? null, code, meldung: FEHLER[code].titel });
    if (!p) {
      ueberspringen("nicht_gefunden");
      continue;
    }
    let aenderung: PartnerEingabe = {};
    if (e.aktion === "aendern") {
      // nur, was zur Rolle passt und sich wirklich ändert
      if (p.kunde && e.zahlungsbedingungKundeId !== undefined && e.zahlungsbedingungKundeId !== p.zahlungsbedingungKundeId) aenderung.zahlungsbedingungKundeId = e.zahlungsbedingungKundeId;
      if (p.lieferant && e.zahlungsbedingungLieferantId !== undefined && e.zahlungsbedingungLieferantId !== p.zahlungsbedingungLieferantId) aenderung.zahlungsbedingungLieferantId = e.zahlungsbedingungLieferantId;
      if (p.kunde && e.sammelkontoKunde !== undefined && e.sammelkontoKunde !== p.sammelkontoKunde) aenderung.sammelkontoKunde = e.sammelkontoKunde;
      if (p.lieferant && e.sammelkontoLieferant !== undefined && e.sammelkontoLieferant !== p.sammelkontoLieferant) aenderung.sammelkontoLieferant = e.sammelkontoLieferant;
      if (e.mahnsperre !== undefined && e.mahnsperre !== p.mahnsperre) aenderung.mahnsperre = e.mahnsperre;
      if (e.sprache !== undefined && e.sprache !== p.sprache) aenderung.sprache = e.sprache;
      if (!p.aktiv) {
        ueberspringen("partner_gesperrt");
        continue;
      }
    } else {
      aenderung = { aktiv: e.aktion === "aktivieren" };
    }
    const schonSo = e.aktion === "aendern" ? Object.keys(aenderung).length === 0 : p.aktiv === aenderung.aktiv;
    if (schonSo) {
      ueberspringen("unveraendert");
      continue;
    }
    await sql`savepoint partner_sammelaktion_einer`.execute(trx);
    try {
      await partnerAendern(trx, k, unternehmenId, p.id, aenderung);
      await sql`release savepoint partner_sammelaktion_einer`.execute(trx);
      r.erledigt.push({ nummer, anzeigename: p.anzeigename });
    } catch (fehler) {
      await sql`rollback to savepoint partner_sammelaktion_einer`.execute(trx);
      const f = alsFachFehler(fehler);
      if (!(f instanceof FachFehler)) throw fehler;
      ueberspringen(f.code);
    }
  }
  if (e.nurPruefen) await sql`rollback to savepoint partner_sammelaktion`.execute(trx);
  else await sql`release savepoint partner_sammelaktion`.execute(trx);
  return r;
}
