import { FEHLER, FachFehler, ibanNormalisieren, imKontobereich, pruefeZahlungsbedingung, uidNormalisieren, type FehlerCode, type ZahlungsbedingungEingabe } from "@rebell/domain";
import { sql } from "kysely";
import { alsFachFehler, darfLesen, darfSchreiben, istInhaber, type Kontext, type Trx } from "./rebell.js";
import { kmuKontenrahmen } from "./vorlagen.js";

/**
 * F7 Geschäftspartner und Kostenstellen. Rechte und Regeln erzwingt die Datenbank (RLS, Trigger);
 * hier nur die Normalisierung (UID, IBAN) und gut lesbare Fehler vorab.
 */

// ---------------------------------------------------------------------------
// Kostenstellen
// ---------------------------------------------------------------------------
export async function kostenstellenListe(trx: Trx, k: Kontext, unternehmenId: string) {
  darfLesen(k, unternehmenId);
  return trx
    .selectFrom("rebell.kostenstelle")
    .select(["id", "nummer", "bezeichnung", "aktiv"])
    .where("unternehmen_id", "=", unternehmenId)
    .orderBy("nummer")
    .execute();
}

export async function kostenstelleAnlegen(trx: Trx, k: Kontext, unternehmenId: string, e: { nummer: string; bezeichnung: string }) {
  darfSchreiben(k, unternehmenId);
  return trx
    .insertInto("rebell.kostenstelle")
    .values({ mandant_id: k.mandantId, unternehmen_id: unternehmenId, nummer: e.nummer.trim(), bezeichnung: e.bezeichnung.trim() })
    .returning(["id", "nummer", "bezeichnung", "aktiv"])
    .executeTakeFirstOrThrow();
}

export async function kostenstelleAendern(trx: Trx, k: Kontext, unternehmenId: string, id: string, e: { bezeichnung?: string; aktiv?: boolean }) {
  darfSchreiben(k, unternehmenId);
  const set: { bezeichnung?: string; aktiv?: boolean } = {};
  if (e.bezeichnung !== undefined) set.bezeichnung = e.bezeichnung.trim();
  if (e.aktiv !== undefined) set.aktiv = e.aktiv;
  const q = Object.keys(set).length
    ? trx.updateTable("rebell.kostenstelle").set(set).where("id", "=", id).where("unternehmen_id", "=", unternehmenId).returning(["id", "nummer", "bezeichnung", "aktiv"])
    : trx.selectFrom("rebell.kostenstelle").select(["id", "nummer", "bezeichnung", "aktiv"]).where("id", "=", id).where("unternehmen_id", "=", unternehmenId);
  const r = await q.executeTakeFirst();
  if (!r) throw new FachFehler("nicht_gefunden", "Kostenstelle");
  return r;
}

// ---------------------------------------------------------------------------
// Kontenplan (Sprint 7): Konten anlegen, ändern, sperren, löschen. Nur der Inhaber des Unternehmens.
// Die Regeln (bebucht, gesperrt, Systemkonto) erzwingt die Datenbank (Migration 0015).
// ---------------------------------------------------------------------------
export type KontoArt = "aktiv" | "passiv" | "aufwand" | "ertrag";
export type KontoMwst = "ja" | "nein" | "optional";
/** pflicht: Kostenstelle beim Buchen Pflicht; nicht_erlaubt: Kostenstelle wird abgelehnt; optional: beides geht */
export type KontoKostenstelle = "pflicht" | "nicht_erlaubt" | "optional";
const KOSTENSTELLE: readonly string[] = ["pflicht", "nicht_erlaubt", "optional"];
function kostenstellePruefen(w: unknown): KontoKostenstelle {
  if (typeof w !== "string" || !KOSTENSTELLE.includes(w)) throw new FachFehler("ungueltige_eingabe", "kostenstelle: pflicht, nicht_erlaubt oder optional");
  return w as KontoKostenstelle;
}
export type Sammelkonto = "debitoren" | "kreditoren";

export interface KontoEingabe {
  nummer?: string;
  bezeichnung?: string;
  art?: KontoArt;
  gruppe?: string;
  /** ja: MWST-Code beim Buchen Pflicht; nein: MWST-Code nicht erlaubt; optional: beides geht */
  mwst?: KontoMwst;
  /** vorgeschlagener MWST-Code beim Erfassen */
  mwstCodeId?: string | null;
  /** pflicht, nicht_erlaubt oder optional */
  kostenstelle?: KontoKostenstelle;
  gesperrt?: boolean;
  /** Sammelkonto Debitoren (nur Aktivkonto) oder Kreditoren (nur Passivkonto); null entfernt das Kennzeichen. Nur unbebucht änderbar. */
  sammelkonto?: Sammelkonto | null;
  /** true: dieses Sammelkonto ist der Standard seiner Art und löst den bisherigen ab */
  sammelkontoStandard?: boolean;
}

/** Kontengruppen des KMU-Kontenrahmens je Art, in der Reihenfolge des Kontenrahmens */
export function kontengruppen(): { art: KontoArt; gruppe: string }[] {
  const gesehen = new Set<string>();
  const liste: { art: KontoArt; gruppe: string }[] = [];
  for (const kt of kmuKontenrahmen()) {
    const schluessel = `${kt.art}|${kt.gruppe}`;
    if (gesehen.has(schluessel)) continue;
    gesehen.add(schluessel);
    liste.push({ art: kt.art, gruppe: kt.gruppe });
  }
  return liste;
}

/** Art nach der ersten Ziffer der Kontonummer (Vorschlag beim Anlegen); 7 bis 9 lässt der Kontenrahmen offen */
export function artVorschlag(nummer: string): KontoArt | null {
  return ({ "1": "aktiv", "2": "passiv", "3": "ertrag", "4": "aufwand", "5": "aufwand", "6": "aufwand" } as Record<string, KontoArt>)[nummer[0] ?? ""] ?? null;
}

const KONTO_FELDER = ["id", "nummer", "bezeichnung", "art", "gruppe", "gesperrt", "sammelkonto", "sammelkonto_standard", "mwst_code_id", "kostenstelle", "mwst"] as const;

async function kontoLesen(trx: Trx, unternehmenId: string, nummer: string) {
  const r = await trx
    .selectFrom("rebell.konto")
    .select(KONTO_FELDER)
    .select(sql<boolean>`rebell.konto_bebucht(id)`.as("bebucht"))
    .select(sql<boolean>`rebell.konto_systemkonto(id)`.as("systemkonto"))
    .where("unternehmen_id", "=", unternehmenId)
    .where("nummer", "=", nummer)
    .executeTakeFirst();
  if (!r) throw new FachFehler("nicht_gefunden", `Konto ${nummer}`);
  return {
    id: r.id, nummer: r.nummer, bezeichnung: r.bezeichnung, art: r.art, gruppe: r.gruppe, gesperrt: r.gesperrt, sammelkonto: r.sammelkonto, sammelkontoStandard: r.sammelkonto_standard,
    mwst: r.mwst, mwstCodeId: r.mwst_code_id, kostenstelle: r.kostenstelle, bebucht: r.bebucht, systemkonto: r.systemkonto,
  };
}

function gruppePruefen(art: KontoArt, gruppe: string): void {
  if (!kontengruppen().some((g) => g.art === art && g.gruppe === gruppe)) {
    throw new FachFehler("ungueltige_eingabe", `Gruppe «${gruppe}» gibt es im KMU-Kontenrahmen für die Art ${art} nicht`);
  }
}

const nummerPruefen = (nummer: string): string => {
  const n = nummer.trim();
  if (!/^\d{3,6}$/.test(n)) throw new FachFehler("ungueltige_eingabe", "Kontonummer: 3 bis 6 Ziffern");
  return n;
};

const bezeichnungPruefen = (bezeichnung: string): string => {
  const b = bezeichnung.trim();
  if (!b || b.length > 120) throw new FachFehler("ungueltige_eingabe", "Bezeichnung: 1 bis 120 Zeichen");
  return b;
};

/** Debitoren nur an Aktivkonten, Kreditoren nur an Passivkonten; Standard nur an einem Sammelkonto */
function sammelkontoPruefen(art: KontoArt, sammelkonto: Sammelkonto | null, standard: boolean | undefined): void {
  if (sammelkonto === "debitoren" && art !== "aktiv") throw new FachFehler("ungueltige_eingabe", "Sammelkonto Debitoren: nur an einem Aktivkonto");
  if (sammelkonto === "kreditoren" && art !== "passiv") throw new FachFehler("ungueltige_eingabe", "Sammelkonto Kreditoren: nur an einem Passivkonto");
  if (standard && !sammelkonto) throw new FachFehler("ungueltige_eingabe", "Standard gibt es nur für ein Sammelkonto");
}

export async function kontoAnlegen(
  trx: Trx, k: Kontext, unternehmenId: string,
  e: {
    nummer: string; bezeichnung: string; art: KontoArt; gruppe: string; mwst?: KontoMwst; mwstCodeId?: string | null; kostenstelle?: KontoKostenstelle;
    sammelkonto?: Sammelkonto | null; sammelkontoStandard?: boolean;
  },
) {
  istInhaber(k, unternehmenId);
  const nummer = nummerPruefen(e.nummer);
  const bezeichnung = bezeichnungPruefen(e.bezeichnung);
  gruppePruefen(e.art, e.gruppe);
  const mwst = e.mwst ?? "optional";
  if (mwst === "nein" && e.mwstCodeId) throw new FachFehler("ungueltige_eingabe", "MWST «nein» und ein MWST-Code schliessen sich aus");
  sammelkontoPruefen(e.art, e.sammelkonto ?? null, e.sammelkontoStandard);
  const vergeben = await trx.selectFrom("rebell.konto").select("id").where("unternehmen_id", "=", unternehmenId).where("nummer", "=", nummer).executeTakeFirst();
  if (vergeben) throw new FachFehler("konto_nummer_vergeben", nummer);
  await trx
    .insertInto("rebell.konto")
    .values({
      mandant_id: k.mandantId, unternehmen_id: unternehmenId, nummer, bezeichnung: JSON.stringify({ de: bezeichnung }), art: e.art, gruppe: e.gruppe,
      mwst, mwst_code_id: e.mwstCodeId ?? null, ...(e.kostenstelle !== undefined ? { kostenstelle: kostenstellePruefen(e.kostenstelle) } : {}),
      sammelkonto: e.sammelkonto ?? null, sammelkonto_standard: !!e.sammelkonto && !!e.sammelkontoStandard,
    })
    .execute();
  return kontoLesen(trx, unternehmenId, nummer);
}

export async function kontoAendern(trx: Trx, k: Kontext, unternehmenId: string, nummer: string, e: KontoEingabe) {
  istInhaber(k, unternehmenId);
  const alt = await trx.selectFrom("rebell.konto").select(["id", "nummer", "bezeichnung", "art", "gruppe", "mwst", "mwst_code_id", "sammelkonto", "sammelkonto_standard"]).where("unternehmen_id", "=", unternehmenId).where("nummer", "=", nummer).executeTakeFirst();
  if (!alt) throw new FachFehler("nicht_gefunden", `Konto ${nummer}`);
  const set: {
    nummer?: string; bezeichnung?: string; art?: KontoArt; gruppe?: string; mwst?: KontoMwst; mwst_code_id?: string | null;
    kostenstelle?: KontoKostenstelle; gesperrt?: boolean; sammelkonto?: Sammelkonto | null; sammelkonto_standard?: boolean;
  } = {};
  if (e.nummer !== undefined && e.nummer.trim() !== alt.nummer) {
    set.nummer = nummerPruefen(e.nummer);
    const vergeben = await trx.selectFrom("rebell.konto").select("id").where("unternehmen_id", "=", unternehmenId).where("nummer", "=", set.nummer).executeTakeFirst();
    if (vergeben) throw new FachFehler("konto_nummer_vergeben", set.nummer);
  }
  if (e.bezeichnung !== undefined) set.bezeichnung = JSON.stringify({ ...(alt.bezeichnung as Record<string, string>), de: bezeichnungPruefen(e.bezeichnung) });
  if (e.art !== undefined && e.art !== alt.art) set.art = e.art;
  if (e.gruppe !== undefined && e.gruppe !== alt.gruppe) set.gruppe = e.gruppe;
  // Die Gruppe muss zur Art passen, sobald eines von beiden ändert
  if (set.art !== undefined || set.gruppe !== undefined) gruppePruefen(set.art ?? alt.art, set.gruppe ?? alt.gruppe ?? "");
  if (e.mwst !== undefined) set.mwst = e.mwst;
  if (e.mwstCodeId !== undefined) set.mwst_code_id = e.mwstCodeId;
  const mwst = set.mwst ?? alt.mwst;
  if (mwst === "nein") {
    if (e.mwstCodeId) throw new FachFehler("ungueltige_eingabe", "MWST «nein» und ein MWST-Code schliessen sich aus");
    // Wer auf «nein» stellt, braucht den vorgeschlagenen Code nicht mehr
    if (alt.mwst_code_id) set.mwst_code_id = null;
  }
  if (e.kostenstelle !== undefined) set.kostenstelle = kostenstellePruefen(e.kostenstelle);
  if (e.gesperrt !== undefined) set.gesperrt = e.gesperrt;
  if (e.sammelkonto !== undefined && e.sammelkonto !== alt.sammelkonto) set.sammelkonto = e.sammelkonto;
  if (e.sammelkontoStandard !== undefined && e.sammelkontoStandard !== alt.sammelkonto_standard) set.sammelkonto_standard = e.sammelkontoStandard;
  if (set.sammelkonto !== undefined || set.sammelkonto_standard !== undefined || set.art !== undefined) {
    const sk = set.sammelkonto !== undefined ? set.sammelkonto : alt.sammelkonto;
    sammelkontoPruefen(set.art ?? alt.art, sk, set.sammelkonto_standard);
  }
  if (!Object.keys(set).length) throw new FachFehler("ungueltige_eingabe", "nichts zu ändern");
  await trx.updateTable("rebell.konto").set(set).where("id", "=", alt.id).execute();
  return kontoLesen(trx, unternehmenId, set.nummer ?? alt.nummer);
}

/** Löscht ein Konto, das nie bebucht wurde (auch kein Entwurf), nicht gesperrt und kein Systemkonto ist */
export async function kontoLoeschen(trx: Trx, k: Kontext, unternehmenId: string, nummer: string): Promise<void> {
  istInhaber(k, unternehmenId);
  const r = await trx.deleteFrom("rebell.konto").where("unternehmen_id", "=", unternehmenId).where("nummer", "=", nummer).returning("id").executeTakeFirst();
  if (!r) throw new FachFehler("nicht_gefunden", `Konto ${nummer}`);
}

// ---------------------------------------------------------------------------
// Sammelaktion: mehrere Konten in einem Aufruf sperren, aktivieren, löschen oder ändern (Sprint 9)
// ---------------------------------------------------------------------------
export type SammelAktion = "sperren" | "aktivieren" | "loeschen" | "aendern";

export interface SammelaktionEingabe {
  aktion: SammelAktion;
  /** Kontonummern; oder stattdessen ein Bereich mit von und bis */
  nummern?: string[];
  von?: string;
  bis?: string;
  /** nur bei «aendern»: mindestens eines von beiden */
  mwst?: KontoMwst;
  kostenstelle?: KontoKostenstelle;
  /** true: nichts wird gespeichert; das Ergebnis zeigt, was geschehen würde (Rückfrage vor dem Löschen) */
  nurPruefen?: boolean;
}

export interface SammelaktionErgebnis {
  aktion: SammelAktion;
  nurPruefen: boolean;
  erledigt: { nummer: string; bezeichnung: string }[];
  uebersprungen: { nummer: string; bezeichnung: string | null; code: FehlerCode; meldung: string }[];
}

export const SAMMELAKTION_MAX = 500;

/**
 * Führt die Aktion je Konto einzeln aus. Was die Regeln erlauben, wird ausgeführt; jedes andere Konto bleibt, wie es ist,
 * und steht mit Fehlercode unter «uebersprungen». Ein Konto, das schon im gewünschten Zustand ist, gilt als «unveraendert».
 */
export async function kontenSammelaktion(trx: Trx, k: Kontext, unternehmenId: string, e: SammelaktionEingabe): Promise<SammelaktionErgebnis> {
  istInhaber(k, unternehmenId);
  const bereich = e.von !== undefined || e.bis !== undefined;
  if (bereich === (e.nummern !== undefined)) throw new FachFehler("ungueltige_eingabe", "Entweder nummern oder von und bis");
  if (e.aktion === "aendern" && e.mwst === undefined && e.kostenstelle === undefined) {
    throw new FachFehler("ungueltige_eingabe", "aendern: mwst, kostenstelle oder beides angeben");
  }
  if (e.aktion !== "aendern" && (e.mwst !== undefined || e.kostenstelle !== undefined)) {
    throw new FachFehler("ungueltige_eingabe", "mwst und kostenstelle nur bei der Aktion aendern");
  }
  const alle = await trx
    .selectFrom("rebell.konto")
    .select(["nummer", "bezeichnung", "gesperrt", "mwst", "kostenstelle"])
    .where("unternehmen_id", "=", unternehmenId)
    .orderBy("nummer")
    .execute();
  const konten = new Map(alle.map((kt) => [kt.nummer, kt]));
  let nummern: string[];
  if (bereich) {
    if (!/^\d{1,6}$/.test(e.von ?? "") || !/^\d{1,6}$/.test(e.bis ?? "")) throw new FachFehler("ungueltige_eingabe", "von und bis: je 1 bis 6 Ziffern");
    nummern = alle.filter((kt) => imKontobereich(kt.nummer, e.von!, e.bis!)).map((kt) => kt.nummer);
  } else {
    nummern = [...new Set(e.nummern!.map((n) => n.trim()))];
    if (nummern.length === 0) throw new FachFehler("ungueltige_eingabe", "Keine Kontonummer angegeben");
  }
  if (nummern.length > SAMMELAKTION_MAX) throw new FachFehler("ungueltige_eingabe", `Höchstens ${SAMMELAKTION_MAX} Konten je Aufruf`);

  const r: SammelaktionErgebnis = { aktion: e.aktion, nurPruefen: !!e.nurPruefen, erledigt: [], uebersprungen: [] };
  await sql`savepoint sammelaktion`.execute(trx);
  for (const nummer of nummern) {
    const kt = konten.get(nummer);
    const bezeichnung = kt ? ((kt.bezeichnung as Record<string, string>).de ?? "") : null;
    const ueberspringen = (code: FehlerCode) => r.uebersprungen.push({ nummer, bezeichnung, code, meldung: FEHLER[code].titel });
    if (!kt) {
      ueberspringen("nicht_gefunden");
      continue;
    }
    const schonSo =
      (e.aktion === "sperren" && kt.gesperrt) ||
      (e.aktion === "aktivieren" && !kt.gesperrt) ||
      (e.aktion === "aendern" && !kt.gesperrt && (e.mwst === undefined || e.mwst === kt.mwst) && (e.kostenstelle === undefined || e.kostenstelle === kt.kostenstelle));
    if (schonSo) {
      ueberspringen("unveraendert");
      continue;
    }
    await sql`savepoint sammelaktion_konto`.execute(trx);
    try {
      if (e.aktion === "loeschen") await kontoLoeschen(trx, k, unternehmenId, nummer);
      else if (e.aktion === "aendern") {
        await kontoAendern(trx, k, unternehmenId, nummer, {
          ...(e.mwst !== undefined ? { mwst: e.mwst } : {}),
          ...(e.kostenstelle !== undefined ? { kostenstelle: e.kostenstelle } : {}),
        });
      } else await kontoAendern(trx, k, unternehmenId, nummer, { gesperrt: e.aktion === "sperren" });
      await sql`release savepoint sammelaktion_konto`.execute(trx);
      r.erledigt.push({ nummer, bezeichnung: bezeichnung ?? "" });
    } catch (fehler) {
      await sql`rollback to savepoint sammelaktion_konto`.execute(trx);
      const f = alsFachFehler(fehler);
      if (!(f instanceof FachFehler)) throw fehler;
      ueberspringen(f.code);
    }
  }
  if (e.nurPruefen) await sql`rollback to savepoint sammelaktion`.execute(trx);
  else await sql`release savepoint sammelaktion`.execute(trx);
  return r;
}

// ---------------------------------------------------------------------------
// Geschäftspartner
// ---------------------------------------------------------------------------
export interface PartnerEingabe {
  name?: string;
  zusatz?: string | null;
  strasse?: string | null;
  plz?: string | null;
  ort?: string | null;
  land?: string;
  uid?: string | null;
  mwstNummer?: string | null;
  sprache?: "de" | "fr" | "it" | "en";
  kunde?: boolean;
  lieferant?: boolean;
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
}

export interface PartnerAusgabe {
  id: string;
  zentral: boolean;
  name: string;
  zusatz: string | null;
  strasse: string | null;
  plz: string | null;
  ort: string | null;
  land: string;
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
}

const leer = (s: string | null | undefined) => (s === undefined ? undefined : s === null || s.trim() === "" ? null : s.trim());

function stammdaten(e: PartnerEingabe) {
  const d: Record<string, unknown> = {};
  if (e.name !== undefined) d.name = e.name.trim();
  for (const [feld, spalte] of [["zusatz", "zusatz"], ["strasse", "strasse"], ["plz", "plz"], ["ort", "ort"], ["mwstNummer", "mwst_nummer"]] as const) {
    const w = leer(e[feld]);
    if (w !== undefined) d[spalte] = w;
  }
  if (e.land !== undefined) d.land = e.land.toUpperCase();
  if (e.sprache !== undefined) d.sprache = e.sprache;
  if (e.uid !== undefined) d.uid = leer(e.uid) ? uidNormalisieren(e.uid!) : null;
  return d;
}

async function partnerAbfrage(trx: Trx, unternehmenId: string) {
  return trx
    .selectFrom("rebell.geschaeftspartner as p")
    .innerJoin("rebell.geschaeftspartner_rolle as r", (j) => j.onRef("r.partner_id", "=", "p.id").on("r.unternehmen_id", "=", unternehmenId))
    .select((eb) => [
      "p.id", "p.unternehmen_id", "p.name", "p.zusatz", "p.strasse", "p.plz", "p.ort", "p.land", "p.uid", "p.mwst_nummer", "p.sprache",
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
    ]);
}

type PartnerZeile = Awaited<ReturnType<Awaited<ReturnType<typeof partnerAbfrage>>["executeTakeFirstOrThrow"]>>;
const ausgabe = (p: PartnerZeile): PartnerAusgabe => ({
  id: p.id, zentral: p.unternehmen_id === null, name: p.name, zusatz: p.zusatz, strasse: p.strasse, plz: p.plz, ort: p.ort, land: p.land,
  uid: p.uid, mwstNummer: p.mwst_nummer, sprache: p.sprache, kunde: p.kunde, lieferant: p.lieferant, aktiv: p.aktiv,
  zahlungsbedingungKundeId: p.zahlungsbedingung_kunde_id, zahlungsbedingungLieferantId: p.zahlungsbedingung_lieferant_id, mahnsperre: p.mahnsperre,
  sammelkontoKunde: p.sammelkonto_kunde ?? null, sammelkontoLieferant: p.sammelkonto_lieferant ?? null,
  iban: p.iban ?? null,
});

export async function partnerListe(
  trx: Trx, k: Kontext, unternehmenId: string,
  f: { suche?: string; rolle?: "kunde" | "lieferant"; nurAktive?: boolean } = {},
): Promise<PartnerAusgabe[]> {
  darfLesen(k, unternehmenId);
  let q = await partnerAbfrage(trx, unternehmenId);
  if (f.suche) {
    const s = `%${f.suche.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    q = q.where((eb) => eb.or([eb("p.name", "ilike", s), eb("p.ort", "ilike", s), eb("p.uid", "ilike", s)]));
  }
  if (f.rolle === "kunde") q = q.where("r.kunde", "=", true);
  if (f.rolle === "lieferant") q = q.where("r.lieferant", "=", true);
  if (f.nurAktive) q = q.where("r.aktiv", "=", true);
  return (await q.orderBy("p.name").limit(500).execute()).map(ausgabe);
}

export async function partnerLesen(trx: Trx, k: Kontext, unternehmenId: string, id: string): Promise<PartnerAusgabe> {
  darfLesen(k, unternehmenId);
  const p = await (await partnerAbfrage(trx, unternehmenId)).where("p.id", "=", id).executeTakeFirst();
  if (!p) throw new FachFehler("nicht_gefunden", "Geschäftspartner");
  return ausgabe(p);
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

/**
 * Legt einen Partner an (globaler Teil nach der Führung des Mandanten: zentral oder dezentral) mit seiner Rolle
 * im Unternehmen. Mit partnerId: ein zentral geführter Partner wird zusätzlich in diesem Unternehmen verwendet.
 */
export async function partnerAnlegen(
  trx: Trx, k: Kontext, unternehmenId: string,
  e: PartnerEingabe & { partnerId?: string; iban?: string | null },
): Promise<PartnerAusgabe> {
  darfSchreiben(k, unternehmenId);
  if (!e.kunde && !e.lieferant) throw new FachFehler("ungueltige_eingabe", "Kunde, Lieferant oder beides");
  let id = e.partnerId;
  if (!id) {
    if (!e.name?.trim()) throw new FachFehler("ungueltige_eingabe", "Name fehlt");
    const m = await trx.selectFrom("rebell.mandant").select("partner_fuehrung").where("id", "=", k.mandantId).executeTakeFirstOrThrow();
    const p = await trx
      .insertInto("rebell.geschaeftspartner")
      .values({ ...stammdaten(e), name: e.name.trim(), mandant_id: k.mandantId, unternehmen_id: m.partner_fuehrung === "zentral" ? null : unternehmenId } as never)
      .returning("id")
      .executeTakeFirstOrThrow();
    id = p.id;
  }
  await trx
    .insertInto("rebell.geschaeftspartner_rolle")
    .values({ mandant_id: k.mandantId, unternehmen_id: unternehmenId, partner_id: id, kunde: !!e.kunde, lieferant: !!e.lieferant, ...rolleF10(e), ...(await rolleSammelkonto(trx, unternehmenId, e)) })
    .execute();
  if (e.iban && !e.partnerId) await bankverbindungHinzufuegen(trx, k, unternehmenId, id, { iban: e.iban });
  return partnerLesen(trx, k, unternehmenId, id);
}

export async function partnerAendern(trx: Trx, k: Kontext, unternehmenId: string, id: string, e: PartnerEingabe): Promise<PartnerAusgabe> {
  darfSchreiben(k, unternehmenId);
  await partnerLesen(trx, k, unternehmenId, id);
  const d = stammdaten(e);
  if (Object.keys(d).length) await trx.updateTable("rebell.geschaeftspartner").set(d as never).where("id", "=", id).execute();
  const rolle: { kunde?: boolean; lieferant?: boolean; aktiv?: boolean } & ReturnType<typeof rolleF10> & Awaited<ReturnType<typeof rolleSammelkonto>> = {
    ...rolleF10(e),
    ...(await rolleSammelkonto(trx, unternehmenId, e)),
  };
  if (e.kunde !== undefined) rolle.kunde = e.kunde;
  if (e.lieferant !== undefined) rolle.lieferant = e.lieferant;
  if (e.aktiv !== undefined) rolle.aktiv = e.aktiv;
  if (Object.keys(rolle).length) {
    await trx.updateTable("rebell.geschaeftspartner_rolle").set(rolle).where("partner_id", "=", id).where("unternehmen_id", "=", unternehmenId).execute();
  }
  return partnerLesen(trx, k, unternehmenId, id);
}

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
  await partnerLesen(trx, k, unternehmenId, partnerId);
  return trx
    .selectFrom("rebell.bankverbindung")
    .select(["iban", "gueltig_ab as gueltigAb", "erstellt_am as erstelltAm"])
    .where("partner_id", "=", partnerId)
    .orderBy("gueltig_ab", "desc")
    .execute();
}

// ---------------------------------------------------------------------------
// Zahlungsbedingungen (F10)
// ---------------------------------------------------------------------------
export interface ZahlungsbedingungAusgabe {
  id: string;
  kuerzel: string;
  bezeichnung: string;
  tageNetto: number;
  skonto: { tage: number; prozent: string }[];
  vorauszahlung: boolean;
  raten: { nr: number; prozent: string; tage: number }[];
  aktiv: boolean;
}

async function zahlungsbedingungenLesen(trx: Trx, unternehmenId: string, id?: string): Promise<ZahlungsbedingungAusgabe[]> {
  let q = trx.selectFrom("rebell.zahlungsbedingung").selectAll().where("unternehmen_id", "=", unternehmenId);
  if (id) q = q.where("id", "=", id);
  const zb = await q.orderBy("kuerzel").execute();
  if (zb.length === 0) return [];
  const raten = await trx
    .selectFrom("rebell.zahlungsbedingung_rate")
    .select(["zahlungsbedingung_id", "nr", "prozent", "tage"])
    .where("zahlungsbedingung_id", "in", zb.map((z) => z.id))
    .orderBy("nr")
    .execute();
  return zb.map((z) => ({
    id: z.id,
    kuerzel: z.kuerzel,
    bezeichnung: z.bezeichnung,
    tageNetto: z.tage_netto,
    skonto: [
      ...(z.skonto1_tage !== null ? [{ tage: z.skonto1_tage, prozent: z.skonto1_prozent! }] : []),
      ...(z.skonto2_tage !== null ? [{ tage: z.skonto2_tage, prozent: z.skonto2_prozent! }] : []),
    ],
    vorauszahlung: z.vorauszahlung,
    raten: raten.filter((r) => r.zahlungsbedingung_id === z.id).map((r) => ({ nr: r.nr, prozent: r.prozent, tage: r.tage })),
    aktiv: z.aktiv,
  }));
}

export async function zahlungsbedingungenListe(trx: Trx, k: Kontext, unternehmenId: string) {
  darfLesen(k, unternehmenId);
  return zahlungsbedingungenLesen(trx, unternehmenId);
}

export async function zahlungsbedingungLesen(trx: Trx, k: Kontext, unternehmenId: string, id: string) {
  darfLesen(k, unternehmenId);
  const [z] = await zahlungsbedingungenLesen(trx, unternehmenId, id);
  if (!z) throw new FachFehler("nicht_gefunden", "Zahlungsbedingung");
  return z;
}

const spalten = (e: ZahlungsbedingungEingabe) => ({
  kuerzel: e.kuerzel.trim(),
  bezeichnung: e.bezeichnung.trim(),
  tage_netto: e.tageNetto,
  skonto1_tage: e.skonto?.[0]?.tage ?? null,
  skonto1_prozent: e.skonto?.[0]?.prozent ?? null,
  skonto2_tage: e.skonto?.[1]?.tage ?? null,
  skonto2_prozent: e.skonto?.[1]?.prozent ?? null,
  vorauszahlung: e.vorauszahlung ?? false,
});

async function ratenSchreiben(trx: Trx, k: Kontext, unternehmenId: string, id: string, raten: { prozent: string; tage: number }[]) {
  await trx.deleteFrom("rebell.zahlungsbedingung_rate").where("zahlungsbedingung_id", "=", id).execute();
  if (raten.length === 0) return;
  await trx
    .insertInto("rebell.zahlungsbedingung_rate")
    .values(raten.map((r, i) => ({ mandant_id: k.mandantId, unternehmen_id: unternehmenId, zahlungsbedingung_id: id, nr: i + 1, prozent: r.prozent, tage: r.tage })))
    .execute();
}

/** Legt eine Zahlungsbedingung an; die Raten werden in der Reihenfolge der Eingabe nummeriert. */
export async function zahlungsbedingungAnlegen(trx: Trx, k: Kontext, unternehmenId: string, e: ZahlungsbedingungEingabe) {
  darfSchreiben(k, unternehmenId);
  pruefeZahlungsbedingung(e);
  const z = await trx
    .insertInto("rebell.zahlungsbedingung")
    .values({ mandant_id: k.mandantId, unternehmen_id: unternehmenId, ...spalten(e) })
    .returning("id")
    .executeTakeFirstOrThrow();
  await ratenSchreiben(trx, k, unternehmenId, z.id, e.raten ?? []);
  return zahlungsbedingungLesen(trx, k, unternehmenId, z.id);
}

/**
 * Ändert eine Zahlungsbedingung. Angegebene Felder ersetzen die bisherigen (Skonto und Raten als Ganzes);
 * die Prüfung läuft über das Ergebnis. Gelöscht wird nie, nur deaktiviert.
 */
export async function zahlungsbedingungAendern(
  trx: Trx, k: Kontext, unternehmenId: string, id: string,
  e: Partial<ZahlungsbedingungEingabe> & { aktiv?: boolean },
) {
  darfSchreiben(k, unternehmenId);
  const alt = await zahlungsbedingungLesen(trx, k, unternehmenId, id);
  const neu: ZahlungsbedingungEingabe = {
    kuerzel: e.kuerzel ?? alt.kuerzel,
    bezeichnung: e.bezeichnung ?? alt.bezeichnung,
    tageNetto: e.tageNetto ?? alt.tageNetto,
    skonto: e.skonto ?? alt.skonto,
    vorauszahlung: e.vorauszahlung ?? alt.vorauszahlung,
    raten: e.raten ?? alt.raten,
  };
  pruefeZahlungsbedingung(neu);
  await trx
    .updateTable("rebell.zahlungsbedingung")
    .set({ ...spalten(neu), ...(e.aktiv !== undefined ? { aktiv: e.aktiv } : {}) })
    .where("id", "=", id)
    .where("unternehmen_id", "=", unternehmenId)
    .execute();
  if (e.raten) await ratenSchreiben(trx, k, unternehmenId, id, e.raten);
  return zahlungsbedingungLesen(trx, k, unternehmenId, id);
}
