import type pg from "pg";
import { sql } from "kysely";
import { FachFehler } from "@rebell/domain";
import { alsFachFehler, type Kontext, type Trx } from "./rebell.js";

/**
 * Profil der angemeldeten Person (Sprint 5): Vorname, Name und E-Mail-Adresse aus der Registrierung.
 * Die E-Mail-Adresse wechselt erst, wenn die neue Adresse über den Link in der E-Mail bestätigt ist.
 */
export interface Profil {
  vorname: string;
  name: string;
  email: string;
  /** neue Adresse, die noch auf die Bestätigung wartet; sonst null */
  emailNeu: string | null;
  /** Ansicht der Oberfläche (Sprint 8): «system» folgt dem Gerät (hell → Hell, dunkel → Retro) */
  ansicht: Ansicht;
  /** Dichte der Seiten: übersichtlich oder kompakt */
  dichte: Dichte;
}

export const ANSICHTEN = ["system", "hell", "retro"] as const;
export type Ansicht = (typeof ANSICHTEN)[number];
export const DICHTEN = ["uebersichtlich", "kompakt"] as const;
export type Dichte = (typeof DICHTEN)[number];

function nurBenutzer(k: Kontext) {
  if (k.absenderTyp !== "benutzer") throw new FachFehler("keine_berechtigung", "Ein Profil gibt es nur für angemeldete Benutzer");
}

/**
 * Liest das eigene Profil. Konten, die vor Sprint 5 ohne Registrierung entstanden sind, haben nur einen Anzeigenamen;
 * er wird als Vorschlag am ersten Leerzeichen geteilt und erst beim Speichern getrennt abgelegt.
 */
export async function profilLesen(trx: Trx, k: Kontext): Promise<Profil> {
  nurBenutzer(k);
  const b = await trx.selectFrom("rebell.benutzer").select(["name", "vorname", "nachname", "email", "ansicht", "dichte"]).where("id", "=", k.absenderId).executeTakeFirstOrThrow();
  const w = await trx.selectFrom("rebell.email_wechsel").select("neue_email").where("benutzer_id", "=", k.absenderId).where("gueltig_bis", ">", sql<Date>`now()`).executeTakeFirst();
  const rest = { email: b.email, emailNeu: w?.neue_email ?? null, ansicht: b.ansicht, dichte: b.dichte };
  if (b.vorname !== null && b.nachname !== null) return { vorname: b.vorname, name: b.nachname, ...rest };
  const anzeige = b.name.trim();
  const i = anzeige.indexOf(" ");
  return i < 0 ? { vorname: "", name: anzeige, ...rest } : { vorname: anzeige.slice(0, i), name: anzeige.slice(i + 1).trim(), ...rest };
}

/**
 * Ändert das eigene Profil: Vorname und Name (nur zusammen; der Anzeigename in Kopfzeile und Protokoll folgt)
 * und, seit Sprint 8, Ansicht und Dichte der Oberfläche. Was fehlt, bleibt, wie es ist.
 */
export async function profilAendern(trx: Trx, k: Kontext, e: { vorname?: string; name?: string; ansicht?: Ansicht; dichte?: Dichte }): Promise<Profil> {
  nurBenutzer(k);
  const namen = e.vorname !== undefined || e.name !== undefined;
  if (namen && (e.vorname === undefined || e.name === undefined)) throw new FachFehler("ungueltige_eingabe", "Vorname und Name gehören zusammen");
  if (!namen && e.ansicht === undefined && e.dichte === undefined) throw new FachFehler("ungueltige_eingabe", "Nichts zu ändern: Vorname und Name, Ansicht oder Dichte angeben");
  if (namen) await sql`select rebell.profil_aendern(${e.vorname}, ${e.name})`.execute(trx);
  if (e.ansicht !== undefined || e.dichte !== undefined) await sql`select rebell.darstellung_aendern(${e.ansicht ?? null}, ${e.dichte ?? null})`.execute(trx);
  return profilLesen(trx, k);
}

/** Passwort-Hash der angemeldeten Person (für die Passwortabfrage vor dem Wechsel der E-Mail-Adresse); null ohne Passwort-Konto */
export async function eigenerPasswortHash(trx: Trx, k: Kontext): Promise<string | null> {
  nurBenutzer(k);
  const r = await sql<{ hash: string | null }>`select rebell.email_wechsel_passwort_hash() as hash`.execute(trx);
  return r.rows[0]?.hash ?? null;
}

/** Merkt den Wechsel vor; gültig wird er erst mit der Bestätigung über den Link an die neue Adresse. */
export async function emailWechselAnfordern(trx: Trx, k: Kontext, neueEmail: string, tokenHash: string): Promise<"angelegt" | "gleich" | "vorhanden"> {
  nurBenutzer(k);
  const r = await sql<{ ergebnis: "angelegt" | "gleich" | "vorhanden" }>`select rebell.email_wechsel_anfordern(${neueEmail}, ${tokenHash}) as ergebnis`.execute(trx);
  return r.rows[0]!.ergebnis;
}

/** Bestätigt den Wechsel mit dem Token aus der E-Mail (ohne Anmeldung). */
export async function emailWechselBestaetigen(
  pool: pg.Pool,
  tokenHash: string,
): Promise<{ ergebnis: "bestaetigt" | "ungueltig" | "abgelaufen" | "vorhanden"; alteEmail: string | null; neueEmail: string | null; anzeige: string | null }> {
  try {
    const z = (await pool.query("select * from rebell.email_wechsel_bestaetigen($1)", [tokenHash])).rows[0]!;
    return { ergebnis: z.ergebnis, alteEmail: z.alte_email, neueEmail: z.neue_email, anzeige: z.anzeige };
  } catch (e) {
    throw alsFachFehler(e);
  }
}
