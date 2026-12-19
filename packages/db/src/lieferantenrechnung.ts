import {
  Dezimal,
  FachFehler,
  betrag,
  betragLesen,
  datumLesen,
  empfaengerPasst,
  faelligAm,
  geltend,
  geltendeAlle,
  ibanNormalisieren,
  istBetrag,
  kontierungVorschlagen,
  lesungenPruefen,
  lieferantAbgleichen,
  lieferantVergleichen,
  mwstCodeVorschlagen,
  satzLesen,
  tageZwischen,
  zahlungsbedingungAbgleichen,
  type Abgleich,
  type Confidence,
  type GelesenerLieferant,
  type KontierungGrundlage,
  type KontierungVorschlag,
  type Lesung,
  type RechnungsFeld,
  type StammLieferant,
  type SwissQr,
  type ZahlungsbedingungWarnung,
} from "@rebell/domain";
import { sql } from "kysely";
import { mwstCodesListe, type MwstCodeAusgabe } from "./mwst.js";
import { partnerAendern, partnerAnzeigename, type PartnerEingabe } from "./partner.js";
import { buchungErfassen, darfLesen, darfSchreiben, type Kontext, type Trx, type ZeileDaten } from "./rebell.js";
import type { RechnungZeile } from "./schema.js";
import { zahlungsbedingungenListe } from "./stammdaten.js";

// ---------------------------------------------------------------------------
// Lieferantenrechnungen (Sprint 16: Kreditoren › Buchung erfassen). Eingangsliste, gelesene Werte, Abgleich mit den
// Lieferantenstammdaten, Maske und Buchungsentwurf. Hochladen, prüfen und erfassen dürfen Inhaber und Buchhalter
// (auch API-Schlüssel mit Rolle Buchhalter); Stammdaten aus einer Rechnung ändern nur Personen.
// Die Regeln (Status, doppelte Rechnungsnummer, Lesungen nur anfügen) erzwingt die Datenbank (Migration 0024).
// ---------------------------------------------------------------------------
export type RechnungStatus = "wird_gelesen" | "bereit" | "erfasst" | "verworfen" | "fehler";

export interface LesungAusgabe extends Lesung {
  agent: string | null;
  /** true: der Agent ist ausgefallen, das Feld wurde nicht gelesen */
  nichtGelesen: boolean;
}

/** Lesung, wie der lesende Dienst sie abliefert */
export interface LesungEingabe extends Lesung {
  agent: string;
  anweisungenVersion: string;
  modellAufrufId?: string | null;
  nichtGelesen?: boolean;
}

export type RechnungWarnung =
  | { art: "uid_weicht_ab" | "mwst_id_weicht_ab" | "iban_neu" | "iban_fremd" }
  | { art: "zahlungsbedingung"; grund: ZahlungsbedingungWarnung; wortlaut: string | null }
  | { art: "qr_widerspruch"; feld: RechnungsFeld; agent: string; qr: string }
  | { art: "fremdwaehrung"; waehrung: string }
  | { art: "empfaenger"; gelesen: string }
  | { art: "mwst_nummer_fehlt" }
  | { art: "summe"; zeilen: string; rechnung: string }
  | { art: "rechnungsnummer_doppelt"; rechnungId: string }
  | { art: "nicht_gelesen"; felder: string[] };

export interface RechnungAusgabe {
  id: string;
  unternehmenId: string;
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
}

export interface RechnungDetail extends RechnungAusgabe {
  /** alle Werte des letzten Leselaufs: Agents, QR-Code, gerechnet */
  lesungen: LesungAusgabe[];
  abgleich: (Abgleich & { kandidatenListe: { id: string; nummer: number; anzeigename: string; ort: string | null }[]; ibanFremdLieferant: string | null }) | null;
  warnungen: RechnungWarnung[];
  /** Vorschläge für die Kontierung: je MWST-Satz (Vorgabe) und je Rechnungsposition */
  zeilenJeSatz: RechnungZeile[];
  zeilenJePosition: RechnungZeile[];
}

const FELDER = [
  "r.id", "r.unternehmen_id", "r.status", "r.fehler", "r.lauf", "r.beleg_id", "r.lieferant_id", "r.typ", "r.rechnungsnummer", "r.rechnungsreferenz",
  "r.rechnungsdatum", "r.buchungsdatum", "r.waehrung", "r.netto", "r.brutto", "r.zahlungsbedingung_id", "r.faellig_am", "r.iban",
  "r.zahlungsreferenz", "r.kopftext", "r.zeilen", "r.qr", "r.buchung_id", "r.hochgeladen_von_name", "r.hochgeladen_am", "r.erfasst_am",
  "b.dateiname", "p.nummer as p_nummer", "p.name as p_name", "p.vorname as p_vorname", "p.art as p_art",
] as const;

function abfrage(trx: Trx, unternehmenId: string) {
  return trx
    .selectFrom("rebell.lieferantenrechnung as r")
    .leftJoin("rebell.beleg as b", "b.id", "r.beleg_id")
    .leftJoin("rebell.geschaeftspartner as p", "p.id", "r.lieferant_id")
    .select(FELDER)
    .where("r.unternehmen_id", "=", unternehmenId);
}
type Zeile = Awaited<ReturnType<ReturnType<typeof abfrage>["executeTakeFirstOrThrow"]>>;
const zeit = (d: Date | string | null) => (d === null ? null : new Date(d).toISOString());

const ausgabe = (z: Zeile): RechnungAusgabe => ({
  id: z.id, unternehmenId: z.unternehmen_id, status: z.status, fehler: z.fehler,
  beleg: z.beleg_id ? { id: z.beleg_id, dateiname: z.dateiname ?? "" } : null,
  lieferant: z.lieferant_id && z.p_nummer !== null ? { id: z.lieferant_id, nummer: z.p_nummer, anzeigename: partnerAnzeigename({ art: z.p_art!, name: z.p_name!, vorname: z.p_vorname }) } : null,
  typ: z.typ, rechnungsnummer: z.rechnungsnummer, rechnungsreferenz: z.rechnungsreferenz, rechnungsdatum: z.rechnungsdatum, buchungsdatum: z.buchungsdatum,
  waehrung: z.waehrung, netto: z.netto, brutto: z.brutto, zahlungsbedingungId: z.zahlungsbedingung_id, faelligAm: z.faellig_am, iban: z.iban,
  zahlungsreferenz: z.zahlungsreferenz, kopftext: z.kopftext, zeilen: z.zeilen, buchungId: z.buchung_id,
  hochgeladenVon: z.hochgeladen_von_name, hochgeladenAm: zeit(z.hochgeladen_am)!, erfasstAm: zeit(z.erfasst_am),
});

async function zeileLesen(trx: Trx, unternehmenId: string, id: string): Promise<Zeile> {
  const z = /^[0-9a-f-]{36}$/i.test(id) ? await abfrage(trx, unternehmenId).where("r.id", "=", id).executeTakeFirst() : undefined;
  if (!z) throw new FachFehler("nicht_gefunden", "Lieferantenrechnung");
  return z;
}

/** Schalter «Rechnungen durch KI auslesen» des Unternehmens */
export async function kiAuslesenAktiv(trx: Trx, k: Kontext, unternehmenId: string): Promise<boolean> {
  darfLesen(k, unternehmenId);
  const u = await trx.selectFrom("rebell.unternehmen").select("ki_auslesen_aktiv").where("id", "=", unternehmenId).executeTakeFirstOrThrow();
  return u.ki_auslesen_aktiv;
}

// ---------------------------------------------------------------------------
// Eingangsliste
// ---------------------------------------------------------------------------
export async function rechnungenListe(trx: Trx, k: Kontext, unternehmenId: string, f: { status?: RechnungStatus; mitVerworfenen?: boolean } = {}): Promise<RechnungAusgabe[]> {
  darfLesen(k, unternehmenId);
  let q = abfrage(trx, unternehmenId);
  if (f.status) q = q.where("r.status", "=", f.status);
  else if (!f.mitVerworfenen) q = q.where("r.status", "<>", "verworfen");
  return (await q.orderBy("r.hochgeladen_am", "desc").orderBy("r.id").limit(500).execute()).map(ausgabe);
}

/**
 * Legt den Eintrag der Eingangsliste an. Mit Beleg: steht dasselbe PDF schon in der Liste, kommt der bestehende
 * Eintrag zurück (`vorhanden`), es wird nicht doppelt gelesen. Ohne Beleg: leere Maske für die Erfassung von Hand.
 */
export async function rechnungAnlegen(
  trx: Trx, k: Kontext, unternehmenId: string, e: { belegId?: string | null; lesen?: boolean },
): Promise<{ rechnung: RechnungAusgabe; vorhanden: boolean }> {
  darfSchreiben(k, unternehmenId);
  if (e.belegId) {
    const bisher = await abfrage(trx, unternehmenId).where("r.beleg_id", "=", e.belegId).where("r.status", "<>", "verworfen").executeTakeFirst();
    if (bisher) return { rechnung: ausgabe(bisher), vorhanden: true };
  }
  const neu = await trx
    .insertInto("rebell.lieferantenrechnung")
    .values({
      mandant_id: k.mandantId, unternehmen_id: unternehmenId, beleg_id: e.belegId ?? null,
      status: e.belegId && e.lesen ? "wird_gelesen" : "bereit",
      lauf: e.belegId && e.lesen ? 1 : 0,
      ...(e.belegId ? {} : { buchungsdatum: new Date().toISOString().slice(0, 10), waehrung: "CHF" }),
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return { rechnung: ausgabe(await zeileLesen(trx, unternehmenId, neu.id)), vorhanden: false };
}

/** «Nochmals lesen»: beginnt einen neuen Leselauf; die bisherigen Lesungen bleiben gespeichert */
export async function rechnungLesenStarten(trx: Trx, k: Kontext, unternehmenId: string, id: string): Promise<{ rechnung: RechnungAusgabe; lauf: number }> {
  darfSchreiben(k, unternehmenId);
  const z = await zeileLesen(trx, unternehmenId, id);
  if (z.status === "wird_gelesen") throw new FachFehler("rechnung_wird_gelesen");
  if (z.status === "erfasst" || z.status === "verworfen") throw new FachFehler("rechnung_abgeschlossen", z.status);
  if (!z.beleg_id) throw new FachFehler("ungueltige_eingabe", "Rechnung ohne PDF");
  await trx.updateTable("rebell.lieferantenrechnung").set({ status: "wird_gelesen", fehler: null, lauf: z.lauf + 1 }).where("id", "=", id).execute();
  return { rechnung: ausgabe(await zeileLesen(trx, unternehmenId, id)), lauf: z.lauf + 1 };
}

/** Das Lesen ist gescheitert: Grund festhalten, die Rechnung bleibt in der Liste («Nochmals lesen») */
export async function rechnungLesenFehler(trx: Trx, k: Kontext, unternehmenId: string, id: string, grund: string): Promise<void> {
  darfSchreiben(k, unternehmenId);
  await trx
    .updateTable("rebell.lieferantenrechnung")
    .set({ status: "fehler", fehler: grund.trim().slice(0, 500) || "Fehler beim Lesen" })
    .where("id", "=", id).where("unternehmen_id", "=", unternehmenId).where("status", "=", "wird_gelesen")
    .execute();
}

// ---------------------------------------------------------------------------
// Stammdaten für den Abgleich
// ---------------------------------------------------------------------------
interface Lieferant extends StammLieferant {
  nummer: number;
  anzeigename: string;
  zahlungsbedingungId: string | null;
  mwstNummerText: string | null;
}

async function lieferantenLaden(trx: Trx, unternehmenId: string, nurId?: string): Promise<Lieferant[]> {
  let q = trx
    .selectFrom("rebell.geschaeftspartner as p")
    .innerJoin("rebell.geschaeftspartner_rolle as r", "r.partner_id", "p.id")
    .select(["p.id", "p.nummer", "p.art", "p.name", "p.vorname", "p.strasse", "p.hausnummer", "p.plz", "p.ort", "p.uid", "p.mwst_nummer", "r.zahlungsbedingung_lieferant_id"])
    .where("p.unternehmen_id", "=", unternehmenId);
  // gesucht wird nur unter aktiven Lieferanten; ein von der Person gewählter Partner wird immer geladen
  q = nurId ? q.where("p.id", "=", nurId) : q.where("r.lieferant", "=", true).where("r.aktiv", "=", true);
  const partner = await q.orderBy("p.nummer").execute();
  if (partner.length === 0) return [];
  const banken = await trx.selectFrom("rebell.bankverbindung").select(["partner_id", "iban"]).where("partner_id", "in", partner.map((p) => p.id)).execute();
  return partner.map((p) => ({
    id: p.id, nummer: p.nummer, anzeigename: partnerAnzeigename(p), name: p.name, strasse: p.strasse, hausnummer: p.hausnummer, plz: p.plz, ort: p.ort,
    uid: p.uid, mwstNummer: p.mwst_nummer, mwstNummerText: p.mwst_nummer, ibans: banken.filter((b) => b.partner_id === p.id).map((b) => b.iban),
    zahlungsbedingungId: p.zahlungsbedingung_lieferant_id,
  }));
}

const wert = (ls: readonly Lesung[], feld: RechnungsFeld, position: number | null = null, nr = 0) => geltend(ls, feld, position, nr)?.wert ?? null;

function gelesenerLieferant(ls: readonly Lesung[]): GelesenerLieferant {
  return {
    name: wert(ls, "lieferant_name"), strasse: wert(ls, "lieferant_strasse"), hausnummer: wert(ls, "lieferant_hausnummer"),
    plz: wert(ls, "lieferant_plz"), ort: wert(ls, "lieferant_ort"), uid: wert(ls, "uid"), mwstId: wert(ls, "mwst_id"), iban: wert(ls, "iban"),
  };
}

const geld = (s: string | null) => (s === null ? null : betragLesen(s));

function grundlage(ls: readonly Lesung[]): KontierungGrundlage {
  const saetze = geltendeAlle(ls, "mwst_satz").map((s) => ({
    satz: satzLesen(s.wert!),
    grundlage: geld(wert(ls, "mwst_grundlage", null, s.nr)),
    steuer: geld(wert(ls, "mwst_betrag", null, s.nr)),
  }));
  const positionen = [...new Set(ls.filter((x) => x.position !== null).map((x) => x.position!))].sort((a, b) => a - b);
  return {
    netto: geld(wert(ls, "nettobetrag")),
    brutto: geld(wert(ls, "bruttobetrag")),
    rundung: geld(wert(ls, "rundungsbetrag")),
    saetze: saetze.filter((s): s is { satz: string; grundlage: string | null; steuer: string | null } => s.satz !== null),
    positionen: positionen.map((p) => ({
      text: wert(ls, "pos_bezeichnung", p),
      satz: wert(ls, "pos_mwst_satz", p) ? satzLesen(wert(ls, "pos_mwst_satz", p)!) : null,
      netto: geld(wert(ls, "pos_nettobetrag", p)),
      mwst: geld(wert(ls, "pos_mwst_betrag", p)),
      brutto: geld(wert(ls, "pos_bruttobetrag", p)),
    })),
  };
}

function alsZeilen(v: KontierungVorschlag[], datum: string | null, codes: MwstCodeAusgabe[]): RechnungZeile[] {
  const fuerVorschlag = codes.map((c) => ({ code: c.code, typ: c.typ, satz: c.satz, gueltigVon: c.gueltigVon, gueltigBis: c.gueltigBis, aktiv: !c.gesperrt }));
  return v.map((z) => ({
    konto: null,
    text: z.text?.slice(0, 200) ?? null,
    netto: z.netto,
    mwstCode: datum ? mwstCodeVorschlagen(z.satz, datum, fuerVorschlag) : null,
    mwst: z.mwst,
    brutto: z.brutto,
    kostenstelle: null,
  }));
}

function tageNettoGelesen(ls: readonly Lesung[]): { tageNetto: number | null; skonto: { tage: number; prozent: string }[]; wortlaut: string | null } {
  const wortlaut = wert(ls, "zahlungsbedingung");
  const datum = wert(ls, "rechnungsdatum") ? datumLesen(wert(ls, "rechnungsdatum")!) : null;
  const faellig = wert(ls, "faellig_am") ? datumLesen(wert(ls, "faellig_am")!) : null;
  const tageText = wert(ls, "tage_netto");
  let tageNetto = tageText && /^\d{1,3}$/.test(tageText.trim()) ? Number(tageText.trim()) : null;
  // N4: «Zahlbar bis» mit Datum ergibt die Tage netto
  if (tageNetto === null && datum && faellig) tageNetto = tageZwischen(datum, faellig);
  const prozent = wert(ls, "skonto_prozent") ? satzLesen(wert(ls, "skonto_prozent")!) : null;
  const tage = wert(ls, "skonto_tage");
  const skonto = prozent && tage && /^\d{1,3}$/.test(tage.trim()) && !new Dezimal(prozent).isZero() ? [{ tage: Number(tage.trim()), prozent }] : [];
  return { tageNetto, skonto, wortlaut };
}

// ---------------------------------------------------------------------------
// Lesungen speichern (Abschluss eines Leselaufs)
// ---------------------------------------------------------------------------
/**
 * Speichert die Lesungen der Agents, ergänzt QR-Werte und gerechnete Werte, gleicht mit den Lieferantenstammdaten ab
 * und füllt die Maske vor. Danach ist die Rechnung «bereit zur Prüfung».
 */
export async function rechnungLesungenSpeichern(
  trx: Trx, k: Kontext, unternehmenId: string, id: string,
  e: { lauf: number; lesungen: readonly LesungEingabe[]; qr: SwissQr | null; qrSeite?: number | null },
): Promise<RechnungAusgabe> {
  darfSchreiben(k, unternehmenId);
  const z = await zeileLesen(trx, unternehmenId, id);
  if (z.status !== "wird_gelesen" || z.lauf !== e.lauf) throw new FachFehler("konflikt", "Leselauf");

  const lieferanten = await lieferantenLaden(trx, unternehmenId);
  const vorlaeufig = lesungenPruefen(e.lesungen, e.qr);
  const abgleich = lieferantAbgleichen(gelesenerLieferant(vorlaeufig), lieferanten);
  const lieferant = lieferanten.find((l) => l.id === abgleich.lieferantId) ?? null;
  const ls = lesungenPruefen(e.lesungen, e.qr, lieferant, e.qrSeite ?? null);

  const herkunft = new Map(e.lesungen.map((x) => [`${x.feld}|${x.position}|${x.nr}`, x]));
  if (ls.length) {
    await trx
      .insertInto("rebell.rechnung_lesung")
      .values(
        ls.map((x) => {
          const h = x.quelle === "agent" ? herkunft.get(`${x.feld}|${x.position}|${x.nr}`) : undefined;
          return {
            mandant_id: k.mandantId, unternehmen_id: unternehmenId, rechnung_id: id, lauf: e.lauf, feld: x.feld, position: x.position, nr: x.nr,
            wert: x.wert?.slice(0, 4000) ?? null, wortlaut: x.wortlaut?.slice(0, 4000) ?? null, seite: x.seite, quelle: x.quelle,
            agent: h?.agent ?? null, anweisungen_version: h?.anweisungenVersion ?? null,
            confidence_agent: x.confidenceAgent, confidence: x.confidence,
            // ausgefallener Agent: der Grund des lesenden Dienstes bleibt stehen
            grund: (h?.nichtGelesen ? (h.grund ?? x.grund) : x.grund)?.slice(0, 1000) ?? null,
            nicht_gelesen: h?.nichtGelesen ?? false, modell_aufruf_id: h?.modellAufrufId ?? null,
          };
        }),
      )
      .execute();
  }

  // Maske vorabfüllen
  const datum = wert(ls, "rechnungsdatum") ? datumLesen(wert(ls, "rechnungsdatum")!) : null;
  const heute = new Date().toISOString().slice(0, 10);
  const gelesen = tageNettoGelesen(ls);
  const bedingungen = (await zahlungsbedingungenListe(trx, k, unternehmenId)).filter((b) => b.aktiv && !b.vorauszahlung && b.raten.length === 0);
  const zb = zahlungsbedingungAbgleichen(gelesen, bedingungen, lieferant?.zahlungsbedingungId ?? null);
  const tage = bedingungen.find((b) => b.id === zb.zahlungsbedingungId)?.tageNetto ?? gelesen.tageNetto;
  const faellig = wert(ls, "faellig_am") ? datumLesen(wert(ls, "faellig_am")!) : datum && tage !== null ? faelligAm(datum, tage) : null;
  const nummer = wert(ls, "rechnungsnummer")?.trim().slice(0, 100) || null;
  const name = lieferant?.anzeigename ?? wert(ls, "lieferant_name");
  let iban: string | null = null;
  try {
    iban = wert(ls, "iban") ? ibanNormalisieren(wert(ls, "iban")!) : null;
  } catch {
    iban = null;
  }
  const g = grundlage(ls);
  const codes = await mwstCodesListe(trx, k, unternehmenId);
  await trx
    .updateTable("rebell.lieferantenrechnung")
    .set({
      status: "bereit",
      fehler: null,
      // eindeutig über UID, MWST-ID oder IBAN: vorabgefüllt; nur über Name und PLZ: Vorschlag, die Person bestätigt
      lieferant_id: abgleich.ergebnis === "eindeutig" ? abgleich.lieferantId : null,
      typ: wert(ls, "belegart") === "gutschrift" ? "gutschrift" : "rechnung",
      rechnungsnummer: nummer,
      rechnungsreferenz: wert(ls, "rechnungsreferenz")?.trim().slice(0, 200) || null,
      rechnungsdatum: datum,
      buchungsdatum: heute,
      waehrung: /^[A-Za-z]{3}$/.test(wert(ls, "waehrung")?.trim() ?? "") ? wert(ls, "waehrung")!.trim().toUpperCase() : null,
      netto: g.netto,
      brutto: g.brutto,
      zahlungsbedingung_id: zb.zahlungsbedingungId,
      faellig_am: faellig,
      iban,
      zahlungsreferenz: wert(ls, "zahlungsreferenz")?.replace(/\s/g, "").slice(0, 100) || null,
      kopftext: [name, nummer ? `Rechnung ${nummer}` : null].filter(Boolean).join(", ").slice(0, 200) || null,
      zeilen: JSON.stringify(alsZeilen(kontierungVorschlagen(g, "je_satz"), datum, codes)),
      qr: e.qr ? JSON.stringify({ ...e.qr, seite: e.qrSeite ?? null }) : null,
    })
    .where("id", "=", id)
    .execute();
  return ausgabe(await zeileLesen(trx, unternehmenId, id));
}

// ---------------------------------------------------------------------------
// Einzelne Rechnung: Maske, Lesungen, Abgleich, Warnungen
// ---------------------------------------------------------------------------
async function lesungenLaden(trx: Trx, id: string, lauf: number): Promise<LesungAusgabe[]> {
  const zeilen = await trx
    .selectFrom("rebell.rechnung_lesung")
    .select(["feld", "position", "nr", "wert", "wortlaut", "seite", "quelle", "agent", "confidence_agent", "confidence", "grund", "nicht_gelesen"])
    .where("rechnung_id", "=", id).where("lauf", "=", lauf)
    .orderBy("id")
    .execute();
  return zeilen.map((x) => ({
    feld: x.feld as RechnungsFeld, position: x.position, nr: x.nr, wert: x.wert, wortlaut: x.wortlaut, seite: x.seite, quelle: x.quelle,
    confidenceAgent: x.confidence_agent, confidence: x.confidence, grund: x.grund, agent: x.agent, nichtGelesen: x.nicht_gelesen,
  }));
}

const summeBrutto = (zeilen: readonly RechnungZeile[]) => betrag(zeilen.reduce((s, z) => s.plus(z.brutto && istBetrag(z.brutto) ? z.brutto : 0), new Dezimal(0)));

export async function rechnungLesen(trx: Trx, k: Kontext, unternehmenId: string, id: string): Promise<RechnungDetail> {
  darfLesen(k, unternehmenId);
  const z = await zeileLesen(trx, unternehmenId, id);
  const r = ausgabe(z);
  const gespeichert = await lesungenLaden(trx, id, z.lauf);
  const warnungen: RechnungWarnung[] = [];
  if (gespeichert.length === 0) return { ...r, lesungen: [], abgleich: null, warnungen, zeilenJeSatz: [], zeilenJePosition: [] };

  // Abgleich mit dem heutigen Stand der Stammdaten; hat die Person einen Lieferanten gewählt, gilt der Vergleich mit diesem
  const lieferanten = await lieferantenLaden(trx, unternehmenId);
  if (z.lieferant_id && !lieferanten.some((l) => l.id === z.lieferant_id)) lieferanten.push(...(await lieferantenLaden(trx, unternehmenId, z.lieferant_id)));
  const qr = (z.qr as (SwissQr & { seite?: number | null }) | null) ?? null;
  const agents = gespeichert.filter((x) => x.quelle === "agent");
  const g = gelesenerLieferant(lesungenPruefen(agents, qr));
  const gefunden = lieferantAbgleichen(g, lieferanten.filter((l) => l.id !== z.lieferant_id || true));
  const gewaehlt = lieferanten.find((l) => l.id === z.lieferant_id) ?? null;
  const abgleich: Abgleich = gewaehlt && gewaehlt.id !== gefunden.lieferantId
    ? { ergebnis: "eindeutig", ueber: null, lieferantId: gewaehlt.id, kandidaten: [gewaehlt.id], ...lieferantVergleichen(g, gewaehlt, lieferanten) }
    : gefunden;
  const stamm = gewaehlt ?? lieferanten.find((l) => l.id === abgleich.lieferantId && abgleich.ergebnis === "eindeutig") ?? null;

  // Confidence nach dem heutigen Stand (die beim Lesen gespeicherte bleibt in der Datenbank)
  const geprueft = lesungenPruefen(agents, qr, stamm, qr?.seite ?? null);
  const herkunft = new Map(agents.map((x) => [`${x.feld}|${x.position}|${x.nr}`, x]));
  const lesungen: LesungAusgabe[] = geprueft.map((x) => {
    const h = x.quelle === "agent" ? herkunft.get(`${x.feld}|${x.position}|${x.nr}`) : undefined;
    return { ...x, ...(h?.nichtGelesen ? { grund: h.grund ?? x.grund } : {}), agent: h?.agent ?? null, nichtGelesen: h?.nichtGelesen ?? false };
  });

  for (const w of abgleich.warnungen) warnungen.push({ art: w });
  for (const x of lesungen) {
    const q = x.quelle === "agent" && x.confidence === "tief" && x.wert !== null ? lesungen.find((y) => y.quelle === "qr" && y.feld === x.feld) : undefined;
    if (q?.wert && x.grund?.startsWith("QR-Code")) warnungen.push({ art: "qr_widerspruch", feld: x.feld, agent: x.wert!, qr: q.wert });
  }
  if (z.status !== "erfasst") {
    const bedingungen = (await zahlungsbedingungenListe(trx, k, unternehmenId)).filter((b) => b.aktiv && !b.vorauszahlung && b.raten.length === 0);
    const gelesen = tageNettoGelesen(lesungen);
    const zb = zahlungsbedingungAbgleichen(gelesen, bedingungen, stamm?.zahlungsbedingungId ?? null);
    if (zb.warnung) warnungen.push({ art: "zahlungsbedingung", grund: zb.warnung, wortlaut: gelesen.wortlaut });
  }
  if (z.waehrung && z.waehrung !== "CHF") warnungen.push({ art: "fremdwaehrung", waehrung: z.waehrung });
  const firma = await trx.selectFrom("rebell.unternehmen").select("name").where("id", "=", unternehmenId).executeTakeFirstOrThrow();
  const empfaenger = wert(lesungen, "rechnungsempfaenger");
  if (empfaenger && !empfaengerPasst(empfaenger, firma.name)) warnungen.push({ art: "empfaenger", gelesen: empfaenger });
  const mitSteuer = z.zeilen.some((x) => x.mwstCode && x.mwst && istBetrag(x.mwst) && !new Dezimal(x.mwst).isZero());
  if (mitSteuer && !g.uid && !g.mwstId && !stamm?.uid && !stamm?.mwstNummer) warnungen.push({ art: "mwst_nummer_fehlt" });
  if (z.brutto !== null && z.zeilen.length && z.status !== "erfasst" && summeBrutto(z.zeilen) !== z.brutto) warnungen.push({ art: "summe", zeilen: summeBrutto(z.zeilen), rechnung: z.brutto });
  if (z.status !== "erfasst" && z.lieferant_id && z.rechnungsnummer) {
    const doppelt = await trx
      .selectFrom("rebell.lieferantenrechnung")
      .select("id")
      .where("unternehmen_id", "=", unternehmenId).where("lieferant_id", "=", z.lieferant_id).where("status", "=", "erfasst").where("id", "<>", id)
      .where(sql<boolean>`lower(regexp_replace(rechnungsnummer, '\\s', '', 'g')) = lower(regexp_replace(${z.rechnungsnummer}, '\\s', '', 'g'))`)
      .executeTakeFirst();
    if (doppelt) warnungen.push({ art: "rechnungsnummer_doppelt", rechnungId: doppelt.id });
  }
  const ausgefallen = [...new Set(lesungen.filter((x) => x.nichtGelesen).map((x) => x.agent ?? x.feld))];
  if (ausgefallen.length) warnungen.push({ art: "nicht_gelesen", felder: ausgefallen });

  const codes = await mwstCodesListe(trx, k, unternehmenId);
  const grund = grundlage(lesungen);
  const name = (lid: string | null) => lieferanten.find((l) => l.id === lid);
  return {
    ...r,
    lesungen,
    abgleich: {
      ...abgleich,
      kandidatenListe: abgleich.kandidaten.map((kid) => name(kid)!).filter(Boolean).map((l) => ({ id: l.id, nummer: l.nummer, anzeigename: l.anzeigename, ort: l.ort })),
      ibanFremdLieferant: abgleich.ibanFremdLieferantId ? `${name(abgleich.ibanFremdLieferantId)?.nummer} ${name(abgleich.ibanFremdLieferantId)?.anzeigename}` : null,
    },
    warnungen,
    zeilenJeSatz: alsZeilen(kontierungVorschlagen(grund, "je_satz"), z.rechnungsdatum, codes),
    zeilenJePosition: grund.positionen.length ? alsZeilen(kontierungVorschlagen(grund, "je_position"), z.rechnungsdatum, codes) : [],
  };
}

// ---------------------------------------------------------------------------
// Maske ändern
// ---------------------------------------------------------------------------
export interface RechnungEingabe {
  lieferantId?: string | null;
  typ?: "rechnung" | "gutschrift";
  rechnungsnummer?: string | null;
  rechnungsreferenz?: string | null;
  rechnungsdatum?: string | null;
  buchungsdatum?: string | null;
  waehrung?: string | null;
  netto?: string | null;
  brutto?: string | null;
  zahlungsbedingungId?: string | null;
  iban?: string | null;
  zahlungsreferenz?: string | null;
  kopftext?: string | null;
  zeilen?: Partial<RechnungZeile>[];
}

const falsch = (was: string) => new FachFehler("ungueltige_eingabe", was);
const text = (w: string | null | undefined, feld: string, max: number): string | null | undefined => {
  if (w === undefined) return undefined;
  const t = w?.trim() ?? "";
  if (t.length > max) throw falsch(`${feld}: höchstens ${max} Zeichen`);
  return t === "" ? null : t;
};
const datumFeld = (w: string | null | undefined, feld: string): string | null | undefined => {
  if (w === undefined || w === null || w === "") return w === undefined ? undefined : null;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(w) ? datumLesen(w) : null;
  if (!d) throw falsch(`${feld}: Datum JJJJ-MM-TT`);
  return d;
};
const betragFeld = (w: string | null | undefined, feld: string): string | null | undefined => {
  if (w === undefined || w === null || w === "") return w === undefined ? undefined : null;
  if (!istBetrag(w)) throw new FachFehler("betrag_ungueltig", `${feld}: ${w}`);
  return w;
};

function zeilenPruefen(zeilen: Partial<RechnungZeile>[]): RechnungZeile[] {
  if (!Array.isArray(zeilen) || zeilen.length > 200) throw falsch("zeilen: höchstens 200");
  return zeilen.map((z, i) => ({
    konto: text(z.konto, `Zeile ${i + 1} Konto`, 20) ?? null,
    text: text(z.text, `Zeile ${i + 1} Text`, 200) ?? null,
    netto: betragFeld(z.netto, `Zeile ${i + 1} Netto`) ?? null,
    mwstCode: text(z.mwstCode, `Zeile ${i + 1} MWST-Code`, 20) ?? null,
    mwst: betragFeld(z.mwst, `Zeile ${i + 1} MWST`) ?? null,
    brutto: betragFeld(z.brutto, `Zeile ${i + 1} Brutto`) ?? null,
    kostenstelle: text(z.kostenstelle, `Zeile ${i + 1} Kostenstelle`, 20) ?? null,
  }));
}

/** Speichert die Werte der Maske (Zwischenstand). Die gelesenen Werte bleiben unberührt (AK7). */
export async function rechnungAendern(trx: Trx, k: Kontext, unternehmenId: string, id: string, e: RechnungEingabe): Promise<RechnungAusgabe> {
  darfSchreiben(k, unternehmenId);
  const z = await zeileLesen(trx, unternehmenId, id);
  if (z.status === "wird_gelesen") throw new FachFehler("rechnung_wird_gelesen");
  if (z.status === "erfasst" || z.status === "verworfen") throw new FachFehler("rechnung_abgeschlossen", z.status);
  const set: Record<string, unknown> = {};
  const setze = (spalte: string, w: unknown) => {
    if (w !== undefined) set[spalte] = w;
  };
  if (e.lieferantId !== undefined) {
    if (e.lieferantId !== null && (await lieferantenLaden(trx, unternehmenId, e.lieferantId)).length === 0) throw new FachFehler("nicht_gefunden", "Lieferant");
    set.lieferant_id = e.lieferantId;
  }
  if (e.typ !== undefined) {
    if (e.typ !== "rechnung" && e.typ !== "gutschrift") throw falsch("typ: rechnung oder gutschrift");
    set.typ = e.typ;
  }
  setze("rechnungsnummer", text(e.rechnungsnummer, "Rechnungsnummer", 100));
  setze("rechnungsreferenz", text(e.rechnungsreferenz, "Rechnungsreferenz", 200));
  setze("rechnungsdatum", datumFeld(e.rechnungsdatum, "Rechnungsdatum"));
  setze("buchungsdatum", datumFeld(e.buchungsdatum, "Buchungsdatum"));
  if (e.waehrung !== undefined) {
    const w = e.waehrung?.trim().toUpperCase() || null;
    if (w !== null && !/^[A-Z]{3}$/.test(w)) throw falsch("Währung: drei Buchstaben (z. B. CHF)");
    set.waehrung = w;
  }
  setze("netto", betragFeld(e.netto, "Netto"));
  setze("brutto", betragFeld(e.brutto, "Brutto"));
  if (e.zahlungsbedingungId !== undefined) set.zahlungsbedingung_id = e.zahlungsbedingungId;
  if (e.iban !== undefined) set.iban = e.iban?.trim() ? ibanNormalisieren(e.iban) : null;
  setze("zahlungsreferenz", text(e.zahlungsreferenz?.replace(/\s/g, ""), "IBAN-Referenz", 100));
  setze("kopftext", text(e.kopftext, "Kopftext", 200));
  if (e.zeilen !== undefined) set.zeilen = JSON.stringify(zeilenPruefen(e.zeilen));

  // «Fällig am»: aus Rechnungsdatum und Zahlungsbedingung, sobald eines von beiden ändert
  if (set.rechnungsdatum !== undefined || set.zahlungsbedingung_id !== undefined) {
    const datum = (set.rechnungsdatum as string | null | undefined) === undefined ? z.rechnungsdatum : (set.rechnungsdatum as string | null);
    const zbId = (set.zahlungsbedingung_id as string | null | undefined) === undefined ? z.zahlungsbedingung_id : (set.zahlungsbedingung_id as string | null);
    const zb = zbId ? (await zahlungsbedingungenListe(trx, k, unternehmenId)).find((b) => b.id === zbId) : undefined;
    if (zbId && !zb) throw new FachFehler("nicht_gefunden", "Zahlungsbedingung");
    set.faellig_am = datum && zb ? faelligAm(datum, zb.tageNetto) : null;
  }
  if (Object.keys(set).length) await trx.updateTable("rebell.lieferantenrechnung").set(set).where("id", "=", id).execute();
  return ausgabe(await zeileLesen(trx, unternehmenId, id));
}

// ---------------------------------------------------------------------------
// Erfassen: Rechnung und Buchungsentwurf
// ---------------------------------------------------------------------------
/**
 * Speichert die Rechnung und legt den Buchungsentwurf an: Soll Gegenkonto (Vorsteuer über den MWST-Code),
 * Haben Sammelkonto Kreditoren des Lieferanten, mit dem Lieferanten als Partner. Gutschrift: umgekehrt.
 * Gebucht wird wie jeder Entwurf mit «Freigeben»; dabei wird das PDF als Beleg mit der Buchung verknüpft (Migration 0024).
 */
export async function rechnungErfassen(trx: Trx, k: Kontext, unternehmenId: string, id: string, e: RechnungEingabe = {}): Promise<RechnungAusgabe> {
  darfSchreiben(k, unternehmenId);
  if (Object.keys(e).length) await rechnungAendern(trx, k, unternehmenId, id, e);
  const z = await zeileLesen(trx, unternehmenId, id);
  if (z.status === "wird_gelesen") throw new FachFehler("rechnung_wird_gelesen");
  if (z.status === "erfasst" || z.status === "verworfen") throw new FachFehler("rechnung_abgeschlossen", z.status);

  const firma = await trx.selectFrom("rebell.unternehmen").select(["kreditoren_aktiv", "kostenstellen_aktiv"]).where("id", "=", unternehmenId).executeTakeFirstOrThrow();
  if (!firma.kreditoren_aktiv) throw new FachFehler("nebenbuch_nicht_aktiv", "Kreditoren");
  if (z.waehrung !== null && z.waehrung !== "CHF") throw new FachFehler("rechnung_fremdwaehrung", z.waehrung);
  const fehlt = [
    z.lieferant_id ? null : "Lieferant", z.rechnungsnummer ? null : "Rechnungsnummer", z.rechnungsdatum ? null : "Rechnungsdatum",
    z.buchungsdatum ? null : "Buchungsdatum", z.zeilen.length ? null : "mindestens eine Kontierungszeile",
  ].filter(Boolean);
  if (fehlt.length) throw new FachFehler("rechnung_unvollstaendig", `Es fehlt: ${fehlt.join(", ")}`);

  const rolle = await trx
    .selectFrom("rebell.geschaeftspartner_rolle")
    .select(["sammelkonto_lieferant_id", "lieferant"])
    .where("partner_id", "=", z.lieferant_id!)
    .executeTakeFirst();
  if (!rolle?.lieferant) throw falsch("Der gewählte Geschäftspartner ist kein Lieferant");
  const sammelkonto =
    rolle.sammelkonto_lieferant_id ??
    (await trx.selectFrom("rebell.konto").select("id").where("unternehmen_id", "=", unternehmenId).where("sammelkonto", "=", "kreditoren").where("sammelkonto_standard", "=", true).executeTakeFirst())?.id;
  if (!sammelkonto) throw new FachFehler("sammelkonto_fehlt", "Kreditoren");

  const konten = new Map((await trx.selectFrom("rebell.konto").select(["id", "nummer"]).where("unternehmen_id", "=", unternehmenId).execute()).map((x) => [x.nummer, x.id]));
  const codes = new Map((await mwstCodesListe(trx, k, unternehmenId)).map((c) => [c.code, c]));
  const kostenstellen = new Map((await trx.selectFrom("rebell.kostenstelle").select(["id", "nummer"]).where("unternehmen_id", "=", unternehmenId).execute()).map((x) => [x.nummer, x.id]));

  const gutschrift = z.typ === "gutschrift";
  const zeilen: ZeileDaten[] = [];
  let total = new Dezimal(0);
  z.zeilen.forEach((m, i) => {
    const nr = `Zeile ${i + 1}`;
    if (!m.konto || m.netto === null || m.brutto === null) throw new FachFehler("rechnung_unvollstaendig", `${nr}: Gegenkonto, Netto und Brutto`);
    const kontoId = konten.get(m.konto);
    if (!kontoId) throw new FachFehler("nicht_gefunden", `${nr}: Konto ${m.konto}`);
    const code = m.mwstCode ? codes.get(m.mwstCode) : undefined;
    if (m.mwstCode && !code) throw new FachFehler("nicht_gefunden", `${nr}: MWST-Code ${m.mwstCode}`);
    const kostenstelleId = m.kostenstelle ? kostenstellen.get(m.kostenstelle) : undefined;
    if (m.kostenstelle && !kostenstelleId) throw new FachFehler("nicht_gefunden", `${nr}: Kostenstelle ${m.kostenstelle}`);
    const netto = new Dezimal(m.netto);
    const brutto = new Dezimal(m.brutto);
    const mwst = new Dezimal(m.mwst ?? 0);
    if (!netto.plus(mwst).equals(brutto)) throw falsch(`${nr}: Netto plus MWST ergibt nicht Brutto`);
    if (brutto.isZero()) throw new FachFehler("rechnung_unvollstaendig", `${nr}: Betrag`);
    const rechnetSteuer = code && code.betragsart !== "ohne" && code.betragsart !== "steuerbetrag";
    if (!rechnetSteuer && !mwst.isZero()) throw falsch(`${nr}: MWST-Betrag ohne passenden MWST-Code`);
    if (rechnetSteuer && (mwst.isNegative() !== brutto.isNegative()) && !mwst.isZero()) throw falsch(`${nr}: Vorzeichen des MWST-Betrags`);
    // Negative Zeile (z. B. Rabatt als eigene Position): auf der Gegenseite
    const negativ = brutto.isNegative();
    const seite = gutschrift !== negativ ? "H" : "S";
    zeilen.push({
      kontoId,
      seite,
      // erfasster Betrag nach der Betragsart des Codes; der MWST-Betrag der Rechnung überschreibt den gerechneten
      betrag: betrag((rechnetSteuer && code.betragsart === "exklusive" ? netto : brutto).abs()),
      ...(code ? { mwstCodeId: code.id } : {}),
      ...(rechnetSteuer ? { mwstBetrag: betrag(mwst.abs()) } : {}),
      text: m.text,
      ...(kostenstelleId ? { kostenstelleId } : {}),
    });
    total = total.plus(brutto);
  });
  if (total.isZero() || total.isNegative()) throw new FachFehler("rechnung_unvollstaendig", "Der Rechnungsbetrag ist null oder negativ (Gutschrift: Typ «Gutschrift» mit positiven Beträgen)");
  zeilen.push({ kontoId: sammelkonto, seite: gutschrift ? "S" : "H", betrag: betrag(total), geschaeftspartnerId: z.lieferant_id!, text: z.kopftext });

  const { buchung } = await buchungErfassen(trx, k, {
    unternehmenId, datum: z.buchungsdatum!, belegdatum: z.rechnungsdatum!, text: z.kopftext ?? "", zeilen,
    idempotenzSchluessel: `lieferantenrechnung-${id}-${z.lauf}-${Date.now()}`,
  });
  await trx
    .updateTable("rebell.lieferantenrechnung")
    .set({ status: "erfasst", buchung_id: buchung.id, waehrung: "CHF", brutto: z.brutto ?? betrag(total) })
    .where("id", "=", id)
    .execute();
  return ausgabe(await zeileLesen(trx, unternehmenId, id));
}

/** Nimmt die Rechnung aus der Eingangsliste; der Beleg bleibt im Archiv */
export async function rechnungVerwerfen(trx: Trx, k: Kontext, unternehmenId: string, id: string): Promise<RechnungAusgabe> {
  darfSchreiben(k, unternehmenId);
  const z = await zeileLesen(trx, unternehmenId, id);
  if (z.status === "erfasst") throw new FachFehler("rechnung_abgeschlossen", "erfasst");
  if (z.status === "wird_gelesen") throw new FachFehler("rechnung_wird_gelesen");
  if (z.status !== "verworfen") await trx.updateTable("rebell.lieferantenrechnung").set({ status: "verworfen" }).where("id", "=", id).execute();
  return ausgabe(await zeileLesen(trx, unternehmenId, id));
}

/**
 * «Stammdaten aktualisieren» (AK14): übernimmt nur die genannten Felder aus der Rechnung in die Stammdaten des
 * Lieferanten. Nur Personen; die Änderung steht im Änderungsprotokoll. Die IBAN gehört nicht dazu.
 */
export async function rechnungStammdatenUebernehmen(trx: Trx, k: Kontext, unternehmenId: string, id: string, felder: readonly string[]) {
  darfSchreiben(k, unternehmenId);
  if (k.absenderTyp !== "benutzer") throw new FachFehler("nur_mensch", "Stammdaten aus einer Rechnung ändern");
  const r = await rechnungLesen(trx, k, unternehmenId, id);
  if (!r.abgleich?.lieferantId || !r.lieferant || r.lieferant.id !== r.abgleich.lieferantId) throw falsch("Zuerst den Lieferanten bestätigen");
  const aenderung: PartnerEingabe = {};
  for (const feld of felder) {
    const a = r.abgleich.abweichungen.find((x) => x.feld === feld);
    if (!a) throw falsch(`${feld}: keine Abweichung zur Rechnung`);
    aenderung[a.feld] = a.neu;
  }
  if (Object.keys(aenderung).length === 0) throw falsch("Kein Feld gewählt");
  return partnerAendern(trx, k, unternehmenId, r.lieferant.id, { ...aenderung, dublettenBestaetigt: true });
}

export type { Confidence };
