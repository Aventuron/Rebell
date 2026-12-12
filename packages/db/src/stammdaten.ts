import { FachFehler, ibanNormalisieren, pruefeZahlungsbedingung, uidNormalisieren, type ZahlungsbedingungEingabe } from "@rebell/domain";
import { sql } from "kysely";
import { darfLesen, darfSchreiben, istInhaber, type Kontext, type Trx } from "./rebell.js";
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

export interface KontoEingabe {
  nummer?: string;
  bezeichnung?: string;
  art?: KontoArt;
  gruppe?: string;
  /** ja: MWST-Code beim Buchen Pflicht; nein: MWST-Code nicht erlaubt; optional: beides geht */
  mwst?: KontoMwst;
  /** vorgeschlagener MWST-Code beim Erfassen */
  mwstCodeId?: string | null;
  kostenstellePflicht?: boolean;
  gesperrt?: boolean;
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

const KONTO_FELDER = ["id", "nummer", "bezeichnung", "art", "gruppe", "gesperrt", "sammelkonto", "mwst_code_id", "kostenstelle_pflicht", "mwst"] as const;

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
    id: r.id, nummer: r.nummer, bezeichnung: r.bezeichnung, art: r.art, gruppe: r.gruppe, gesperrt: r.gesperrt, sammelkonto: r.sammelkonto,
    mwst: r.mwst, mwstCodeId: r.mwst_code_id, kostenstellePflicht: r.kostenstelle_pflicht, bebucht: r.bebucht, systemkonto: r.systemkonto,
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

export async function kontoAnlegen(
  trx: Trx, k: Kontext, unternehmenId: string,
  e: { nummer: string; bezeichnung: string; art: KontoArt; gruppe: string; mwst?: KontoMwst; mwstCodeId?: string | null; kostenstellePflicht?: boolean },
) {
  istInhaber(k, unternehmenId);
  const nummer = nummerPruefen(e.nummer);
  const bezeichnung = bezeichnungPruefen(e.bezeichnung);
  gruppePruefen(e.art, e.gruppe);
  const mwst = e.mwst ?? "optional";
  if (mwst === "nein" && e.mwstCodeId) throw new FachFehler("ungueltige_eingabe", "MWST «nein» und ein MWST-Code schliessen sich aus");
  const vergeben = await trx.selectFrom("rebell.konto").select("id").where("unternehmen_id", "=", unternehmenId).where("nummer", "=", nummer).executeTakeFirst();
  if (vergeben) throw new FachFehler("konto_nummer_vergeben", nummer);
  await trx
    .insertInto("rebell.konto")
    .values({
      mandant_id: k.mandantId, unternehmen_id: unternehmenId, nummer, bezeichnung: JSON.stringify({ de: bezeichnung }), art: e.art, gruppe: e.gruppe,
      mwst, mwst_code_id: e.mwstCodeId ?? null, kostenstelle_pflicht: e.kostenstellePflicht ?? false,
    })
    .execute();
  return kontoLesen(trx, unternehmenId, nummer);
}

export async function kontoAendern(trx: Trx, k: Kontext, unternehmenId: string, nummer: string, e: KontoEingabe) {
  istInhaber(k, unternehmenId);
  const alt = await trx.selectFrom("rebell.konto").select(["id", "nummer", "bezeichnung", "art", "gruppe", "mwst", "mwst_code_id"]).where("unternehmen_id", "=", unternehmenId).where("nummer", "=", nummer).executeTakeFirst();
  if (!alt) throw new FachFehler("nicht_gefunden", `Konto ${nummer}`);
  const set: {
    nummer?: string; bezeichnung?: string; art?: KontoArt; gruppe?: string; mwst?: KontoMwst; mwst_code_id?: string | null;
    kostenstelle_pflicht?: boolean; gesperrt?: boolean;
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
  if (e.kostenstellePflicht !== undefined) set.kostenstelle_pflicht = e.kostenstellePflicht;
  if (e.gesperrt !== undefined) set.gesperrt = e.gesperrt;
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
    .values({ mandant_id: k.mandantId, unternehmen_id: unternehmenId, partner_id: id, kunde: !!e.kunde, lieferant: !!e.lieferant, ...rolleF10(e) })
    .execute();
  if (e.iban && !e.partnerId) await bankverbindungHinzufuegen(trx, k, unternehmenId, id, { iban: e.iban });
  return partnerLesen(trx, k, unternehmenId, id);
}

export async function partnerAendern(trx: Trx, k: Kontext, unternehmenId: string, id: string, e: PartnerEingabe): Promise<PartnerAusgabe> {
  darfSchreiben(k, unternehmenId);
  await partnerLesen(trx, k, unternehmenId, id);
  const d = stammdaten(e);
  if (Object.keys(d).length) await trx.updateTable("rebell.geschaeftspartner").set(d as never).where("id", "=", id).execute();
  const rolle: { kunde?: boolean; lieferant?: boolean; aktiv?: boolean } & ReturnType<typeof rolleF10> = rolleF10(e);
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
