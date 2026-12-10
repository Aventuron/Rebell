import { FachFehler, ibanNormalisieren, pruefeZahlungsbedingung, uidNormalisieren, type ZahlungsbedingungEingabe } from "@rebell/domain";
import { darfLesen, darfSchreiben, type Kontext, type Trx } from "./rebell.js";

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
// Konto-Einstellungen (Pflicht-Kostenstelle, Sperre)
// ---------------------------------------------------------------------------
export async function kontoEinstellen(
  trx: Trx, k: Kontext, unternehmenId: string, nummer: string,
  e: { kostenstellePflicht?: boolean; mwstPflicht?: boolean; gesperrt?: boolean },
) {
  darfSchreiben(k, unternehmenId);
  const set: { kostenstelle_pflicht?: boolean; mwst_pflicht?: boolean; gesperrt?: boolean } = {};
  if (e.kostenstellePflicht !== undefined) set.kostenstelle_pflicht = e.kostenstellePflicht;
  if (e.mwstPflicht !== undefined) set.mwst_pflicht = e.mwstPflicht;
  if (e.gesperrt !== undefined) set.gesperrt = e.gesperrt;
  if (!Object.keys(set).length) throw new FachFehler("ungueltige_eingabe", "nichts zu ändern");
  const r = await trx
    .updateTable("rebell.konto")
    .set(set)
    .where("unternehmen_id", "=", unternehmenId)
    .where("nummer", "=", nummer)
    .returning(["id", "nummer", "bezeichnung", "art", "gesperrt", "kostenstelle_pflicht", "mwst_pflicht"])
    .executeTakeFirst();
  if (!r) throw new FachFehler("nicht_gefunden", `Konto ${nummer}`);
  return { id: r.id, nummer: r.nummer, bezeichnung: r.bezeichnung, art: r.art, gesperrt: r.gesperrt, kostenstellePflicht: r.kostenstelle_pflicht, mwstPflicht: r.mwst_pflicht };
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
