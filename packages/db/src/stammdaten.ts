import { FachFehler, ibanNormalisieren, uidNormalisieren } from "@rebell/domain";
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
export async function kontoEinstellen(trx: Trx, k: Kontext, unternehmenId: string, nummer: string, e: { kostenstellePflicht?: boolean; gesperrt?: boolean }) {
  darfSchreiben(k, unternehmenId);
  const set: { kostenstelle_pflicht?: boolean; gesperrt?: boolean } = {};
  if (e.kostenstellePflicht !== undefined) set.kostenstelle_pflicht = e.kostenstellePflicht;
  if (e.gesperrt !== undefined) set.gesperrt = e.gesperrt;
  if (!Object.keys(set).length) throw new FachFehler("ungueltige_eingabe", "nichts zu ändern");
  const r = await trx
    .updateTable("rebell.konto")
    .set(set)
    .where("unternehmen_id", "=", unternehmenId)
    .where("nummer", "=", nummer)
    .returning(["id", "nummer", "bezeichnung", "art", "gesperrt", "kostenstelle_pflicht"])
    .executeTakeFirst();
  if (!r) throw new FachFehler("nicht_gefunden", `Konto ${nummer}`);
  return { id: r.id, nummer: r.nummer, bezeichnung: r.bezeichnung, art: r.art, gesperrt: r.gesperrt, kostenstellePflicht: r.kostenstelle_pflicht };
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
      "r.kunde", "r.lieferant", "r.aktiv",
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
  uid: p.uid, mwstNummer: p.mwst_nummer, sprache: p.sprache, kunde: p.kunde, lieferant: p.lieferant, aktiv: p.aktiv, iban: p.iban ?? null,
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
    .values({ mandant_id: k.mandantId, unternehmen_id: unternehmenId, partner_id: id, kunde: !!e.kunde, lieferant: !!e.lieferant })
    .execute();
  if (e.iban && !e.partnerId) await bankverbindungHinzufuegen(trx, k, unternehmenId, id, { iban: e.iban });
  return partnerLesen(trx, k, unternehmenId, id);
}

export async function partnerAendern(trx: Trx, k: Kontext, unternehmenId: string, id: string, e: PartnerEingabe): Promise<PartnerAusgabe> {
  darfSchreiben(k, unternehmenId);
  await partnerLesen(trx, k, unternehmenId, id);
  const d = stammdaten(e);
  if (Object.keys(d).length) await trx.updateTable("rebell.geschaeftspartner").set(d as never).where("id", "=", id).execute();
  const rolle: { kunde?: boolean; lieferant?: boolean; aktiv?: boolean } = {};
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
