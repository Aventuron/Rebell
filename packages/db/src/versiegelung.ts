import { createPublicKey, sign, verify, type KeyObject } from "node:crypto";
import type pg from "pg";
import { Kysely, PostgresDialect, sql } from "kysely";
import { FachFehler } from "@rebell/domain";
import type { DB } from "./schema.js";
import type { Kontext, Trx } from "./rebell.js";
import { archivPruefen, belegeFuerPruefung, gliedSchluessel, gliedText, kettenPraefix, schluesselId, sha256Hex, sperrfrist, type Pruefbericht } from "./archiv.js";

/**
 * Sprint 6: sofortige Versiegelung. Jedes Glied der Prüfwert-Kette wird beim Eintrag signiert (Ed25519) und als
 * Objekt im Speicher mit Objektsperre abgelegt; der Anker in der Datenbank hält Signatur und Ablageort fest.
 * Die Datenbank schliesst keine Transaktion ab, die ein Glied ohne Anker hinterlassen würde (0014).
 */

/** Was die Versiegelung vom Objektspeicher braucht (erfüllt von Speicher in @rebell/api) */
export interface KettenSpeicher {
  ablegen(schluessel: string, inhalt: Buffer, medientyp: string, gesperrtBis: string): Promise<void>;
  lesen(schluessel: string): Promise<Buffer>;
  sperre(schluessel: string): Promise<{ modus: string | null; bis: string | null; abgelegtAm?: string | null }>;
  /** Alle Schlüssel unter einem Präfix (für die Prüfung auf Objekte, die die Datenbank nicht kennt) */
  auflisten(praefix: string): Promise<string[]>;
}

export interface Glied {
  nr: string | number;
  art: string;
  unternehmen_id: string | null;
  inhalt: string;
  vorher: string;
  pruefwert: string;
}

/** Inhalt des Objekts im Speicher: das Glied, wie es in der Datenbank steht, mit Siegel */
export interface GliedObjekt {
  v: 1;
  mandant: string;
  nr: number;
  art: string;
  unternehmen: string | null;
  inhalt: string;
  vorher: string;
  pruefwert: string;
  versiegeltAm: string;
  nachgetragen: boolean;
  schluessel: string;
  signatur: string;
}

const heuteCH = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });

export interface VersieglerOptionen {
  /** Verkürzte Sperrfrist (Testumgebung) */
  sperreTage?: number;
  jetzt?: () => Date;
}

export class Versiegler {
  readonly schluessel: string;
  readonly oeffentlich: string;
  /** Kennzahlen für den Alarm (seit Start des Prozesses) */
  readonly zaehler = { versiegelt: 0, fehler: 0 };

  constructor(
    private readonly privat: KeyObject,
    readonly speicher: KettenSpeicher,
    private readonly opt: VersieglerOptionen = {},
  ) {
    const pub = createPublicKey(privat);
    this.schluessel = schluesselId(pub);
    this.oeffentlich = pub.export({ type: "spki", format: "pem" }).toString();
  }

  /** Signiert ein Glied und legt es gesperrt ab. Liefert, was der Anker festhält. */
  async ablegen(mandantId: string, g: Glied, gesperrtBis: string, nachgetragen: boolean) {
    const versiegeltAm = (this.opt.jetzt?.() ?? new Date()).toISOString();
    const signatur = sign(null, Buffer.from(gliedText(mandantId, g.nr, g.pruefwert, versiegeltAm, nachgetragen)), this.privat).toString("base64");
    const objekt = gliedSchluessel(mandantId, g.nr, g.pruefwert);
    const inhalt: GliedObjekt = {
      v: 1, mandant: mandantId, nr: Number(g.nr), art: g.art, unternehmen: g.unternehmen_id, inhalt: g.inhalt, vorher: g.vorher,
      pruefwert: g.pruefwert, versiegeltAm, nachgetragen, schluessel: this.schluessel, signatur,
    };
    await this.speicher.ablegen(objekt, Buffer.from(JSON.stringify(inhalt)), "application/json", gesperrtBis);
    return { signatur, objekt, versiegeltAm };
  }

  private async frist(trx: Trx, unternehmenId: string | null): Promise<string> {
    const heute = heuteCH(this.opt.jetzt?.() ?? new Date());
    if (unternehmenId) return sperrfrist(trx, unternehmenId, heute, this.opt.sperreTage);
    if (this.opt.sperreTage !== undefined) return new Date(Date.parse(`${heute}T00:00:00Z`) + this.opt.sperreTage * 86_400_000).toISOString().slice(0, 10);
    return `${Number(heute.slice(0, 4)) + 10}-12-31`;
  }

  /** Versiegelt alle Glieder der laufenden Transaktion, die noch keinen Anker haben. */
  async versiegeln(trx: Trx, mandantId: string, glieder: Glied[]): Promise<void> {
    for (const g of glieder) {
      const bis = await this.frist(trx, g.unternehmen_id);
      const a = await this.ablegen(mandantId, g, bis, false);
      await sql`select rebell.archiv_anker_eintragen(${String(g.nr)}::bigint, ${this.schluessel}, ${this.oeffentlich}, ${a.signatur}, ${a.objekt}, ${bis}::date, ${a.versiegeltAm})`.execute(trx);
      this.zaehler.versiegelt++;
    }
  }

  /**
   * Einmaliges Nachtragen: Glieder aus der Zeit vor der sofortigen Versiegelung erhalten ihr Objekt und ihren Anker,
   * gekennzeichnet als nachgetragen. Läuft mit der Eigentümer-Rolle; ein zweiter Lauf ändert nichts.
   */
  async nachtragen(admin: pg.Pool): Promise<{ nachgetragen: number }> {
    const db = new Kysely<DB>({ dialect: new PostgresDialect({ pool: admin }) });
    let n = 0;
    for (;;) {
      const offen = await db
        .selectFrom("rebell.archiv_kette as k")
        .select(["k.mandant_id", "k.nr", "k.art", "k.unternehmen_id", "k.inhalt", "k.vorher", "k.pruefwert"])
        .where(({ not, exists, selectFrom }) =>
          not(exists(selectFrom("rebell.archiv_anker as a").select("a.nr").whereRef("a.mandant_id", "=", "k.mandant_id").whereRef("a.nr", "=", "k.nr"))))
        .orderBy("k.mandant_id")
        .orderBy("k.nr")
        .limit(200)
        .execute();
      if (!offen.length) return { nachgetragen: n };
      for (const g of offen) {
        await db.transaction().execute(async (trx) => {
          const bis = await this.frist(trx, g.unternehmen_id);
          const a = await this.ablegen(g.mandant_id, g, bis, true);
          await sql`select rebell.archiv_anker_nachtragen(${g.mandant_id}::uuid, ${g.nr}::bigint, ${this.schluessel}, ${this.oeffentlich}, ${a.signatur}, ${a.objekt}, ${bis}::date, ${a.versiegeltAm})`.execute(trx);
        });
        n++;
      }
    }
  }
}

/** Versiegelt die neuen Glieder der Transaktion (Aufruf am Ende jeder Handlung, siehe Rebell.als). */
export async function neueGliederVersiegeln(trx: Trx, k: Kontext, versiegler: Versiegler | undefined): Promise<void> {
  const glieder = (await sql<Glied>`select * from rebell.archiv_neue_glieder()`.execute(trx)).rows;
  if (!glieder.length) return;
  if (!versiegler) throw new FachFehler("versiegelung_fehler", "kein Siegelschlüssel oder Speicher eingerichtet");
  try {
    await versiegler.versiegeln(trx, k.mandantId, glieder);
  } catch (e) {
    versiegler.zaehler.fehler++;
    throw new FachFehler("versiegelung_fehler", (e as Error).message);
  }
}

// ---------------------------------------------------------------------------
// Prüfung gegen den Speicher
// ---------------------------------------------------------------------------
/** Erlaubte Abweichung zwischen unserer Uhr und der Uhr des Speichers */
export const ZEIT_TOLERANZ_MS = 5 * 60 * 1000;

async function inGruppen<T>(liste: T[], groesse: number, fn: (x: T) => Promise<void>) {
  for (let i = 0; i < liste.length; i += groesse) await Promise.all(liste.slice(i, i + groesse).map(fn));
}

/**
 * Vergleicht jedes versiegelte Glied mit seinem Objekt im Speicher (Inhalt, Signatur, Sperre) und meldet Objekte,
 * die die Datenbank nicht kennt. Wer nicht alle Unternehmen des Mandanten lesen darf, prüft nur seine Glieder.
 */
export async function ankerImSpeicherPruefen(trx: Trx, k: Kontext, speicher: KettenSpeicher) {
  const befunde: { nr: number | null; befund: string }[] = [];
  const glieder = await trx
    .selectFrom("rebell.archiv_kette as g")
    .innerJoin("rebell.archiv_anker as a", (j) => j.onRef("a.mandant_id", "=", "g.mandant_id").onRef("a.nr", "=", "g.nr"))
    .select(["g.nr", "g.art", "g.inhalt", "g.vorher", "g.pruefwert", "a.objekt", "a.signatur", "a.schluessel", "a.versiegelt_am", "a.nachgetragen", "a.gesperrt_bis"])
    .where("g.mandant_id", "=", k.mandantId)
    .orderBy("g.nr")
    .execute();
  const schluessel = new Map(
    (await trx.selectFrom("rebell.siegel_schluessel").select(["id", "oeffentlich"]).execute()).map((s) => [s.id, createPublicKey(s.oeffentlich)]),
  );
  await inGruppen(glieder, 16, async (g) => {
    const nr = Number(g.nr);
    const roh = await speicher.lesen(g.objekt).catch(() => null);
    if (!roh) {
      befunde.push({ nr, befund: "Glied fehlt im Speicher" });
      return;
    }
    let o: GliedObjekt;
    try {
      o = JSON.parse(roh.toString("utf8")) as GliedObjekt;
    } catch {
      befunde.push({ nr, befund: "Glied im Speicher ist nicht lesbar" });
      return;
    }
    if (o.mandant !== k.mandantId || o.nr !== nr || o.art !== g.art || o.inhalt !== g.inhalt || o.vorher !== g.vorher || o.pruefwert !== g.pruefwert) {
      befunde.push({ nr, befund: "Glied weicht vom Speicher ab" });
    } else if (o.signatur !== g.signatur || o.schluessel !== g.schluessel || o.versiegeltAm !== g.versiegelt_am || o.nachgetragen !== g.nachgetragen) {
      befunde.push({ nr, befund: "Siegel weicht vom Speicher ab" });
    } else {
      const key = schluessel.get(o.schluessel);
      if (!key || !verify(null, Buffer.from(gliedText(o.mandant, o.nr, o.pruefwert, o.versiegeltAm, o.nachgetragen)), key, Buffer.from(o.signatur, "base64"))) {
        befunde.push({ nr, befund: "Signatur im Speicher ungültig" });
      }
    }
    const s: Awaited<ReturnType<KettenSpeicher["sperre"]>> = await speicher.sperre(g.objekt).catch(() => ({ modus: null, bis: null }));
    if (s.modus !== "COMPLIANCE" || !s.bis || s.bis.slice(0, 10) < g.gesperrt_bis) befunde.push({ nr, befund: "Glied im Speicher ist nicht gesperrt" });
    // Zeitpunkt, den der Speicher selbst für die Ablage führt, muss beim Zeitpunkt des Siegels liegen (unabhängiger Zeitnachweis)
    if (s.abgelegtAm && Math.abs(Date.parse(s.abgelegtAm) - Date.parse(g.versiegelt_am)) > ZEIT_TOLERANZ_MS) {
      befunde.push({ nr, befund: "Zeitpunkt der Ablage im Speicher weicht vom Siegel ab" });
    }
  });
  // Objekte, die die Datenbank nicht kennt: nur beurteilbar, wenn alle Glieder des Mandanten sichtbar sind
  const kopf = await trx.selectFrom("rebell.archiv_kopf").select("nr").where("mandant_id", "=", k.mandantId).executeTakeFirst();
  const sichtbar = await trx.selectFrom("rebell.archiv_kette").select((eb) => eb.fn.countAll<string>().as("n")).where("mandant_id", "=", k.mandantId).executeTakeFirstOrThrow();
  if (kopf && Number(sichtbar.n) === Number(kopf.nr)) {
    const bekannt = new Set(glieder.map((g) => g.objekt));
    for (const s of await speicher.auflisten(kettenPraefix(k.mandantId))) {
      if (!bekannt.has(s)) befunde.push({ nr: Number(s.slice(kettenPraefix(k.mandantId).length).split("-")[0]) || null, befund: `Glied im Speicher ohne Eintrag in der Datenbank (${s.split("/").pop()})` });
    }
  }
  befunde.sort((x, y) => (x.nr ?? 0) - (y.nr ?? 0));
  return { geprueft: glieder.length, befunde };
}

/** Jeder Beleg im Speicher gegen seinen Prüfwert */
export async function belegeImSpeicherPruefen(trx: Trx, k: Kontext, speicher: Pick<KettenSpeicher, "lesen">) {
  const befunde: { nr: number | null; befund: string }[] = [];
  let geprueft = 0;
  let ohneInhalt = 0;
  for (const b of await belegeFuerPruefung(trx, k)) {
    const inhalt = await speicher.lesen(b.speicher_schluessel).catch(() => null);
    if (!inhalt) {
      ohneInhalt++;
      befunde.push({ nr: null, befund: `Beleg ${b.id}: Inhalt fehlt im Speicher` });
    } else if (sha256Hex(inhalt) !== b.sha256) {
      befunde.push({ nr: null, befund: `Beleg ${b.id}: Inhalt weicht vom Prüfwert ab` });
    }
    geprueft++;
  }
  return { geprueft, ohneInhalt, befunde };
}

/** Vollständige Prüfung: Kette, Siegel, Anker, Glieder und Belege im Speicher */
export async function archivVollPruefen(trx: Trx, k: Kontext, speicher: KettenSpeicher): Promise<Pruefbericht> {
  const bericht = await archivPruefen(trx, k);
  const anker = await ankerImSpeicherPruefen(trx, k, speicher);
  const belege = await belegeImSpeicherPruefen(trx, k, speicher);
  const befunde = [...bericht.befunde, ...anker.befunde, ...belege.befunde];
  return { ...bericht, ok: befunde.length === 0, befunde, versiegelung: { ...bericht.versiegelung, imSpeicherGeprueft: anker.geprueft }, belege: { geprueft: belege.geprueft, ohneInhalt: belege.ohneInhalt } };
}

export interface Nachtbericht {
  mandanten: number;
  glieder: number;
  befunde: { mandantId: string; nr: number | null; befund: string }[];
}

/** Nachtprüfung: alle Archive vollständig gegen den Speicher. Läuft mit der Eigentümer-Rolle (systemd-Timer). */
export async function archiveNachtsPruefen(admin: pg.Pool, speicher: KettenSpeicher): Promise<Nachtbericht> {
  const db = new Kysely<DB>({ dialect: new PostgresDialect({ pool: admin }) });
  const erg: Nachtbericht = { mandanten: 0, glieder: 0, befunde: [] };
  const mandanten = await db.selectFrom("rebell.archiv_kopf").select("mandant_id").orderBy("mandant_id").execute();
  for (const { mandant_id } of mandanten) {
    const bericht = await db.transaction().execute(async (trx) => {
      await sql`select set_config('rebell.mandant_id', ${mandant_id}, true)`.execute(trx);
      const k: Kontext = { mandantId: mandant_id, absenderTyp: "benutzer", absenderId: "nachtpruefung", lesen: ["*"], schreiben: [], inhaber: [], direktBuchen: false, weg: "api" };
      return archivVollPruefen(trx, k, speicher);
    });
    erg.mandanten++;
    erg.glieder += bericht.glieder;
    for (const b of bericht.befunde) erg.befunde.push({ mandantId: mandant_id, ...b });
  }
  return erg;
}
