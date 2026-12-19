import { createHash, createPublicKey, verify, type KeyObject } from "node:crypto";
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
  if (f.buchungId) {
    const buchungId = f.buchungId;
    // Sprint 16: das PDF einer Lieferantenrechnung gehört schon zum Buchungsentwurf; verknüpft (Kette) wird es mit dem Freigeben
    q = q.where((eb) =>
      eb.or([
        eb("id", "in", eb.selectFrom("rebell.beleg_buchung").select("beleg_id").where("buchung_id", "=", buchungId)),
        eb("id", "in", eb.selectFrom("rebell.lieferantenrechnung").select("beleg_id").where("buchung_id", "=", buchungId).where("beleg_id", "is not", null).$castTo<{ beleg_id: string }>()),
      ]),
    );
  }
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
    .selectFrom("rebell.archiv_kette as g")
    .leftJoin("rebell.archiv_anker as a", (j) => j.onRef("a.mandant_id", "=", "g.mandant_id").onRef("a.nr", "=", "g.nr"))
    .select(["g.nr", "g.art", "g.inhalt", "g.pruefwert", "a.versiegelt_am", "a.nachgetragen"])
    .where("g.beleg_id", "=", belegId)
    .orderBy("g.nr")
    .execute();
  return r.map((g) => {
    const j = JSON.parse(g.inhalt) as { zeit: string; absender: { typ: string; id: string | null; name: string | null }; weg: string; buchung?: string; zweck?: string };
    return {
      nr: Number(g.nr), art: g.art, zeit: j.zeit, absender: j.absender, weg: j.weg, ...(j.buchung ? { buchung: j.buchung } : {}), ...(j.zweck ? { zweck: j.zweck } : {}),
      pruefwert: g.pruefwert, versiegeltAm: g.versiegelt_am ?? null, nachgetragen: g.nachgetragen ?? false,
    };
  });
}

// ---------------------------------------------------------------------------
// Siegel und Prüfung. Seit Sprint 6 wird jedes Glied sofort versiegelt (versiegelung.ts); die früheren
// Tagessiegel bleiben Glieder der Kette und werden weiter geprüft.
// ---------------------------------------------------------------------------
export const siegelText = (mandantId: string, nr: string | number, pruefwert: string, datum: string) =>
  `rebell-siegel|v1|${mandantId}|${nr}|${pruefwert}|${datum}`;

export const schluesselId = (oeffentlich: KeyObject) =>
  sha256Hex(oeffentlich.export({ type: "spki", format: "der" })).slice(0, 16);

export const gliedText = (mandantId: string, nr: string | number, pruefwert: string, versiegeltAm: string, nachgetragen: boolean) =>
  `rebell-glied|v1|${mandantId}|${nr}|${pruefwert}|${versiegeltAm}|${nachgetragen ? 1 : 0}`;

export const kettenPraefix = (mandantId: string) => `${mandantId}/kette/`;
export const gliedSchluessel = (mandantId: string, nr: string | number, pruefwert: string) =>
  `${kettenPraefix(mandantId)}${String(nr).padStart(12, "0")}-${pruefwert}.json`;

/** Signatur eines Glieds prüfen (Anker oder Objekt im Speicher) */
export const gliedSignaturGueltig = (oeffentlich: KeyObject | undefined, mandantId: string, nr: string | number, pruefwert: string, versiegeltAm: string, nachgetragen: boolean, signatur: string) =>
  !!oeffentlich && verify(null, Buffer.from(gliedText(mandantId, nr, pruefwert, versiegeltAm, nachgetragen)), oeffentlich, Buffer.from(signatur, "base64"));

export interface Pruefbericht {
  ok: boolean;
  glieder: number;
  pruefwert: string | null;
  befunde: { nr: number | null; befund: string }[];
  /** Tagessiegel aus der Zeit vor der sofortigen Versiegelung */
  siegel: { anzahl: number; letztes: string | null; letztesBisNr: number | null };
  /** Sofort versiegelte Glieder: Anzahl mit Siegel, davon nachgetragen, Zeitpunkt des letzten Siegels, im Speicher verglichen */
  versiegelung: { glieder: number; nachgetragen: number; letzteAm: string | null; imSpeicherGeprueft: number };
  belege: { geprueft: number; ohneInhalt: number };
}

/** Kette nachrechnen (Datenbank), Tagessiegel und das Siegel jedes Glieds prüfen (hier); den Vergleich mit dem Speicher macht archivVollPruefen. */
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
  // Jedes sichtbare Glied trägt sein Siegel: Anker vorhanden, Signatur gültig, Ablageort wie erwartet
  const glieder = await trx
    .selectFrom("rebell.archiv_kette as g")
    .leftJoin("rebell.archiv_anker as a", (j) => j.onRef("a.mandant_id", "=", "g.mandant_id").onRef("a.nr", "=", "g.nr"))
    .select(["g.nr", "g.pruefwert", "a.objekt", "a.signatur", "a.schluessel", "a.versiegelt_am", "a.nachgetragen"])
    .where("g.mandant_id", "=", k.mandantId)
    .orderBy("g.nr")
    .execute();
  const v = { glieder: 0, nachgetragen: 0, letzteAm: null as string | null, imSpeicherGeprueft: 0 };
  for (const g of glieder) {
    const nr = Number(g.nr);
    if (g.signatur === null || g.schluessel === null || g.versiegelt_am === null) {
      befunde.push({ nr, befund: "Glied ohne Siegel" });
      continue;
    }
    v.glieder++;
    if (g.nachgetragen) v.nachgetragen++;
    if (!v.letzteAm || g.versiegelt_am > v.letzteAm) v.letzteAm = g.versiegelt_am;
    if (!schluessel.has(g.schluessel)) befunde.push({ nr, befund: "Siegel mit unbekanntem Schlüssel" });
    else if (!gliedSignaturGueltig(schluessel.get(g.schluessel), k.mandantId, g.nr, g.pruefwert, g.versiegelt_am, !!g.nachgetragen, g.signatur)) befunde.push({ nr, befund: "Signatur des Glieds ungültig" });
    if (g.objekt !== gliedSchluessel(k.mandantId, g.nr, g.pruefwert)) befunde.push({ nr, befund: "Ablageort des Glieds stimmt nicht" });
  }
  befunde.sort((x, y) => (x.nr ?? 0) - (y.nr ?? 0));
  return {
    ok: befunde.length === 0,
    glieder: Number(kopf?.nr ?? 0),
    pruefwert: kopf?.pruefwert ?? null,
    befunde,
    siegel: { anzahl: siegel.length, letztes: letztes?.datum ?? null, letztesBisNr: letztes?.bisNr ?? null },
    versiegelung: v,
  };
}

/** Alle lesbaren Belege für die Inhaltsprüfung (Prüfwert und Ablage) */
export async function belegeFuerPruefung(trx: Trx, k: Kontext) {
  return trx.selectFrom("rebell.beleg").select(["id", "sha256", "groesse", "speicher_schluessel"]).where("mandant_id", "=", k.mandantId).execute();
}
