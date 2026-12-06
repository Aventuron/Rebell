import { createHash, createPublicKey, sign, verify, type KeyObject } from "node:crypto";
import type pg from "pg";
import { sql } from "kysely";
import { FachFehler } from "@rebell/domain";
import { darfLesen, darfSchreiben, type Kontext, type Trx } from "./rebell.js";

/**
 * F9 Belegarchiv. Die Datenbank führt die Prüfwert-Kette selbst (Trigger, Funktionen in 0007_belegarchiv.sql);
 * hier nur Ablauf, Sperrfrist und Siegel. Der Inhalt eines Belegs liegt im Objektspeicher (siehe @rebell/api speicher.ts).
 */

export type Medientyp = "application/pdf" | "image/jpeg" | "image/png";
export const BELEG_HOECHSTENS = 20 * 1024 * 1024;

/** Dateityp aus den ersten Bytes (nicht aus der Angabe des Absenders) */
export function medientypErkennen(b: Uint8Array): Medientyp | null {
  const h = Buffer.from(b.subarray(0, 8));
  if (h.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff) return "image/jpeg";
  if (h.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  return null;
}

export const sha256Hex = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

export function belegPruefen(inhalt: Uint8Array): { medientyp: Medientyp; sha256: string; groesse: number } {
  if (inhalt.length === 0) throw new FachFehler("beleg_ungueltig", "leer");
  if (inhalt.length > BELEG_HOECHSTENS) throw new FachFehler("beleg_zu_gross");
  const medientyp = medientypErkennen(inhalt);
  if (!medientyp) throw new FachFehler("beleg_ungueltig", "nur PDF, JPEG oder PNG");
  return { medientyp, sha256: sha256Hex(inhalt), groesse: inhalt.length };
}

/** Ablage im Objektspeicher: pro Mandant und Unternehmen, Name aus dem Prüfwert (gleicher Inhalt, gleiches Objekt) */
export const speicherSchluessel = (mandantId: string, unternehmenId: string, sha256: string) => `${mandantId}/${unternehmenId}/${sha256}`;

const plusJahre = (iso: string, n: number) => `${Number(iso.slice(0, 4)) + n}${iso.slice(4)}`;
const plusTage = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * Sperrfrist nach OR Art. 958f: 10 Jahre ab Ende des Geschäftsjahres, in dem der Beleg eingeht
 * (ohne passendes Geschäftsjahr: ab 31.12.). Auf der Testumgebung kürzer (sperreTage, Entscheid Reto).
 */
export async function sperrfrist(trx: Trx, unternehmenId: string, heute: string, sperreTage?: number): Promise<string> {
  if (sperreTage !== undefined) return plusTage(heute, sperreTage);
  const gj = await trx
    .selectFrom("rebell.geschaeftsjahr")
    .select("ende")
    .where("unternehmen_id", "=", unternehmenId)
    .where("beginn", "<=", heute)
    .where("ende", ">=", heute)
    .executeTakeFirst();
  return plusJahre(gj?.ende ?? `${heute.slice(0, 4)}-12-31`, 10);
}

const BELEG_FELDER = ["id", "unternehmen_id", "dateiname", "medientyp", "groesse", "sha256", "gesperrt_bis", "kanal", "eingegangen_am"] as const;

export interface BelegAusgabe {
  id: string;
  unternehmenId: string;
  dateiname: string;
  medientyp: Medientyp;
  groesse: number;
  sha256: string;
  gesperrtBis: string;
  kanal: string;
  eingegangenAm: string;
  buchungen: string[];
}

type BelegZeile = { id: string; unternehmen_id: string; dateiname: string; medientyp: Medientyp; groesse: string; sha256: string; gesperrt_bis: string; kanal: string; eingegangen_am: Date };

async function ausgeben(trx: Trx, zeilen: BelegZeile[]): Promise<BelegAusgabe[]> {
  const ids = zeilen.map((z) => z.id);
  const links = ids.length
    ? await trx.selectFrom("rebell.beleg_buchung").select(["beleg_id", "buchung_id"]).where("beleg_id", "in", ids).orderBy("zeitpunkt").execute()
    : [];
  return zeilen.map((z) => ({
    id: z.id,
    unternehmenId: z.unternehmen_id,
    dateiname: z.dateiname,
    medientyp: z.medientyp,
    groesse: Number(z.groesse),
    sha256: z.sha256,
    gesperrtBis: z.gesperrt_bis,
    kanal: z.kanal,
    eingegangenAm: new Date(z.eingegangen_am).toISOString(),
    buchungen: links.filter((l) => l.beleg_id === z.id).map((l) => l.buchung_id),
  }));
}

/**
 * Schon vorhanden? Gleicher Idempotenz-Schlüssel: derselbe Beleg (mit anderem Inhalt: Konflikt).
 * Gleicher Inhalt im selben Unternehmen: der bestehende Beleg, nie ein zweites Exemplar.
 */
export async function belegVorhanden(trx: Trx, k: Kontext, unternehmenId: string, f: { sha256: string; idempotenzSchluessel?: string }) {
  darfSchreiben(k, unternehmenId);
  const basis = trx.selectFrom("rebell.beleg").select(BELEG_FELDER).where("unternehmen_id", "=", unternehmenId);
  if (f.idempotenzSchluessel) {
    const z = await basis.where("idempotenz_schluessel", "=", f.idempotenzSchluessel).executeTakeFirst();
    if (z && z.sha256 !== f.sha256) throw new FachFehler("idempotenz_konflikt");
    if (z) return (await ausgeben(trx, [z as BelegZeile]))[0]!;
  }
  const z = await basis.where("sha256", "=", f.sha256).executeTakeFirst();
  return z ? (await ausgeben(trx, [z as BelegZeile]))[0]! : null;
}

export interface BelegEingabe {
  unternehmenId: string;
  dateiname: string;
  medientyp: Medientyp;
  groesse: number;
  sha256: string;
  speicherSchluessel: string;
  gesperrtBis: string;
  idempotenzSchluessel?: string;
}

/** Trägt den Beleg ein, nachdem der Inhalt im Objektspeicher liegt. Die Kette erhält das Eingangsglied per Trigger. */
export async function belegEintragen(trx: Trx, k: Kontext, e: BelegEingabe): Promise<BelegAusgabe> {
  darfSchreiben(k, e.unternehmenId);
  const z = await trx
    .insertInto("rebell.beleg")
    .values({
      mandant_id: k.mandantId,
      unternehmen_id: e.unternehmenId,
      dateiname: e.dateiname.replace(/[\u0000-\u001f/\\]/g, "_").slice(0, 255) || "beleg",
      medientyp: e.medientyp,
      groesse: e.groesse,
      sha256: e.sha256,
      speicher_schluessel: e.speicherSchluessel,
      gesperrt_bis: e.gesperrtBis,
      idempotenz_schluessel: e.idempotenzSchluessel ?? null,
    })
    .returning(BELEG_FELDER)
    .executeTakeFirstOrThrow();
  return (await ausgeben(trx, [z as BelegZeile]))[0]!;
}

/** Angaben oder Inhalt eines Belegs abrufen: jeder Abruf wird zuerst ein Glied der Kette (AK2). */
export async function belegLesen(trx: Trx, k: Kontext, belegId: string, zweck: "angaben" | "inhalt") {
  await sql`select rebell.beleg_zugriff(${belegId}::uuid, ${zweck})`.execute(trx);
  const z = await trx.selectFrom("rebell.beleg").select([...BELEG_FELDER, "speicher_schluessel"]).where("id", "=", belegId).executeTakeFirstOrThrow();
  darfLesen(k, z.unternehmen_id);
  return { ...(await ausgeben(trx, [z as BelegZeile]))[0]!, speicherSchluessel: z.speicher_schluessel };
}

export async function belegeListe(trx: Trx, k: Kontext, unternehmenId: string, f: { buchungId?: string; anzahl?: number } = {}) {
  darfLesen(k, unternehmenId);
  let q = trx.selectFrom("rebell.beleg").select(BELEG_FELDER).where("unternehmen_id", "=", unternehmenId);
  if (f.buchungId) q = q.where("id", "in", trx.selectFrom("rebell.beleg_buchung").select("beleg_id").where("buchung_id", "=", f.buchungId));
  const zeilen = await q.orderBy("eingegangen_am", "desc").limit(Math.min(f.anzahl ?? 200, 500)).execute();
  return ausgeben(trx, zeilen as BelegZeile[]);
}

export async function belegVerknuepfen(trx: Trx, k: Kontext, unternehmenId: string, belegId: string, buchungId: string, aktion: "verknuepfen" | "loesen") {
  darfSchreiben(k, unternehmenId);
  await trx
    .insertInto("rebell.beleg_verknuepfung")
    .values({ mandant_id: k.mandantId, unternehmen_id: unternehmenId, beleg_id: belegId, buchung_id: buchungId, aktion })
    .execute();
}

/** Glieder der Kette zu einem Beleg (Eingang, Zugriffe, Verknüpfungen), soweit lesbar */
export async function belegVerlauf(trx: Trx, k: Kontext, belegId: string) {
  const b = await trx.selectFrom("rebell.beleg").select("unternehmen_id").where("id", "=", belegId).executeTakeFirst();
  if (!b) throw new FachFehler("nicht_gefunden", "Beleg");
  darfLesen(k, b.unternehmen_id);
  const r = await trx
    .selectFrom("rebell.archiv_kette")
    .select(["nr", "art", "inhalt", "pruefwert"])
    .where("beleg_id", "=", belegId)
    .orderBy("nr")
    .execute();
  return r.map((g) => {
    const j = JSON.parse(g.inhalt) as { zeit: string; absender: { typ: string; id: string | null; name: string | null }; weg: string; buchung?: string; zweck?: string };
    return { nr: Number(g.nr), art: g.art, zeit: j.zeit, absender: j.absender, weg: j.weg, ...(j.buchung ? { buchung: j.buchung } : {}), ...(j.zweck ? { zweck: j.zweck } : {}), pruefwert: g.pruefwert };
  });
}

// ---------------------------------------------------------------------------
// Siegel (AK4) und Prüfung (AK1)
// ---------------------------------------------------------------------------
export const siegelText = (mandantId: string, nr: string | number, pruefwert: string, datum: string) =>
  `rebell-siegel|v1|${mandantId}|${nr}|${pruefwert}|${datum}`;

export const schluesselId = (oeffentlich: KeyObject) =>
  sha256Hex(oeffentlich.export({ type: "spki", format: "der" })).slice(0, 16);

export interface SiegelErgebnis {
  mandanten: number;
  gesiegelt: number;
  unveraendert: number;
}

/**
 * Versiegelt die Kette jedes Mandanten (einmal pro Tag). Läuft mit der Eigentümer-Rolle (Versiegelungsdienst,
 * systemd-Timer); die Anwendung hat kein Recht dazu. Ein Siegel ist selbst ein Glied der Kette.
 */
export async function versiegeln(admin: pg.Pool, privat: KeyObject, datum: string): Promise<SiegelErgebnis> {
  const oeffentlich = createPublicKey(privat);
  const id = schluesselId(oeffentlich);
  const pem = oeffentlich.export({ type: "spki", format: "pem" }).toString();
  const c = await admin.connect();
  const erg: SiegelErgebnis = { mandanten: 0, gesiegelt: 0, unveraendert: 0 };
  try {
    await c.query("insert into rebell.siegel_schluessel (id, oeffentlich) values ($1, $2) on conflict (id) do nothing", [id, pem]);
    const mandanten = (await c.query<{ mandant_id: string }>("select mandant_id from rebell.archiv_kopf order by mandant_id")).rows;
    for (const { mandant_id } of mandanten) {
      erg.mandanten++;
      await c.query("begin");
      try {
        const kopf = (await c.query<{ nr: string; pruefwert: string }>("select nr, pruefwert from rebell.archiv_kopf where mandant_id = $1 for update", [mandant_id])).rows[0]!;
        const letztes = (await c.query<{ art: string; inhalt: string }>("select art, inhalt from rebell.archiv_kette where mandant_id = $1 and nr = $2", [mandant_id, kopf.nr])).rows[0];
        if (letztes?.art === "siegel" && JSON.parse(letztes.inhalt).datum === datum) {
          erg.unveraendert++;
          await c.query("commit");
          continue;
        }
        const signatur = sign(null, Buffer.from(siegelText(mandant_id, kopf.nr, kopf.pruefwert, datum)), privat).toString("base64");
        await c.query("select rebell.archiv_siegel_eintragen($1, $2, $3, $4, $5, $6)", [mandant_id, kopf.nr, kopf.pruefwert, datum, id, signatur]);
        await c.query("commit");
        erg.gesiegelt++;
      } catch (e) {
        await c.query("rollback");
        throw e;
      }
    }
  } finally {
    c.release();
  }
  return erg;
}

export interface Pruefbericht {
  ok: boolean;
  glieder: number;
  pruefwert: string | null;
  befunde: { nr: number | null; befund: string }[];
  siegel: { anzahl: number; letztes: string | null; letztesBisNr: number | null };
  belege: { geprueft: number; ohneInhalt: number };
}

/** Kette nachrechnen (Datenbank) und Siegel-Signaturen prüfen (hier); Belegbytes prüft der Aufrufer mit belegInhaltPruefen. */
export async function archivPruefen(trx: Trx, k: Kontext): Promise<Omit<Pruefbericht, "belege">> {
  if (!k.lesen.length) throw new FachFehler("keine_berechtigung", "archiv");
  const befunde = (await sql<{ nr: string | null; befund: string }>`select * from rebell.archiv_pruefen()`.execute(trx)).rows.map((b) => ({
    nr: b.nr === null ? null : Number(b.nr),
    befund: b.befund,
  }));
  const kopf = await trx.selectFrom("rebell.archiv_kopf").select(["nr", "pruefwert"]).where("mandant_id", "=", k.mandantId).executeTakeFirst();
  const schluessel = new Map(
    (await trx.selectFrom("rebell.siegel_schluessel").select(["id", "oeffentlich"]).execute()).map((s) => [s.id, createPublicKey(s.oeffentlich)]),
  );
  const siegel = await trx.selectFrom("rebell.archiv_kette").select(["nr", "inhalt"]).where("mandant_id", "=", k.mandantId).where("art", "=", "siegel").orderBy("nr").execute();
  let letztes: { datum: string; bisNr: number } | null = null;
  for (const s of siegel) {
    const j = JSON.parse(s.inhalt) as { bisNr: number; bisPruefwert: string; datum: string; schluessel: string; signatur: string };
    const key = schluessel.get(j.schluessel);
    const gueltig = key && verify(null, Buffer.from(siegelText(k.mandantId, j.bisNr, j.bisPruefwert, j.datum)), key, Buffer.from(j.signatur, "base64"));
    if (!gueltig) befunde.push({ nr: Number(s.nr), befund: key ? "Signatur des Siegels ungültig" : "Siegel mit unbekanntem Schlüssel" });
    letztes = { datum: j.datum, bisNr: j.bisNr };
  }
  return {
    ok: befunde.length === 0,
    glieder: Number(kopf?.nr ?? 0),
    pruefwert: kopf?.pruefwert ?? null,
    befunde,
    siegel: { anzahl: siegel.length, letztes: letztes?.datum ?? null, letztesBisNr: letztes?.bisNr ?? null },
  };
}

/** Alle lesbaren Belege für die Inhaltsprüfung (Prüfwert und Ablage) */
export async function belegeFuerPruefung(trx: Trx, k: Kontext) {
  return trx.selectFrom("rebell.beleg").select(["id", "sha256", "groesse", "speicher_schluessel"]).where("mandant_id", "=", k.mandantId).execute();
}
