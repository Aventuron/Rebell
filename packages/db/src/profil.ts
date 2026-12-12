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
}

function nurBenutzer(k: Kontext) {
  if (k.absenderTyp !== "benutzer") throw new FachFehler("keine_berechtigung", "Ein Profil gibt es nur für angemeldete Benutzer");
}

/**
 * Liest das eigene Profil. Konten, die vor Sprint 5 ohne Registrierung entstanden sind, haben nur einen Anzeigenamen;
 * er wird als Vorschlag am ersten Leerzeichen geteilt und erst beim Speichern getrennt abgelegt.
 */
export async function profilLesen(trx: Trx, k: Kontext): Promise<Profil> {
  nurBenutzer(k);
  const b = await trx.selectFrom("rebell.benutzer").select(["name", "vorname", "nachname", "email"]).where("id", "=", k.absenderId).executeTakeFirstOrThrow();
  const w = await trx.selectFrom("rebell.email_wechsel").select("neue_email").where("benutzer_id", "=", k.absenderId).where("gueltig_bis", ">", sql<Date>`now()`).executeTakeFirst();
  const rest = { email: b.email, emailNeu: w?.neue_email ?? null };
  if (b.vorname !== null && b.nachname !== null) return { vorname: b.vorname, name: b.nachname, ...rest };
  const anzeige = b.name.trim();
  const i = anzeige.indexOf(" ");
  return i < 0 ? { vorname: "", name: anzeige, ...rest } : { vorname: anzeige.slice(0, i), name: anzeige.slice(i + 1).trim(), ...rest };
}

/** Ändert Vorname und Name der angemeldeten Person; der Anzeigename (Kopfzeile, Protokoll) folgt. */
export async function profilAendern(trx: Trx, k: Kontext, e: { vorname: string; name: string }): Promise<Profil> {
  nurBenutzer(k);
  await sql`select rebell.profil_aendern(${e.vorname}, ${e.name})`.execute(trx);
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
