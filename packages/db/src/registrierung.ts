import type pg from "pg";
import { alsFachFehler } from "./rebell.js";
import type { Rechtsform } from "./vorlagen.js";

/**
 * Registrieren mit Genehmigung (F11). Registrierungen gehören noch zu keinem Mandanten; die App-Rolle erreicht
 * sie nur über die Funktionen der Datenbank (Migration 0009). Super-Admin-Funktionen prüfen dort Rolle und Zwei-Faktor.
 */
export interface RegistrierungEingabe {
  vorname: string;
  name: string;
  email: string;
  passwortHash: string;
  unternehmen: string;
  rechtsform: Rechtsform;
  strasse: string;
  strasseNr: string;
  plz: string;
  ort: string;
  land: string;
  tokenHash: string;
}

export interface RegistrierungOffen {
  id: string;
  vorname: string;
  name: string;
  email: string;
  unternehmen: string;
  /** null nur bei Registrierungen von vor der Ergänzung (Migration 0010) */
  rechtsform: string | null;
  strasse: string;
  strasseNr: string;
  plz: string;
  ort: string;
  land: string;
  erstelltAm: string;
  bestaetigtAm: string;
}

async function abfrage<T extends pg.QueryResultRow>(pool: pg.Pool, text: string, werte: unknown[]): Promise<T[]> {
  try {
    return (await pool.query<T>(text, werte)).rows;
  } catch (e) {
    throw alsFachFehler(e);
  }
}

export async function registrierungAnlegen(pool: pg.Pool, e: RegistrierungEingabe): Promise<"angelegt" | "vorhanden" | "zu_viele"> {
  const r = await abfrage<{ ergebnis: "angelegt" | "vorhanden" | "zu_viele" }>(
    pool,
    "select rebell.registrierung_anlegen($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) as ergebnis",
    [e.vorname, e.name, e.email, e.passwortHash, e.unternehmen, e.rechtsform, e.strasse, e.strasseNr, e.plz, e.ort, e.land, e.tokenHash],
  );
  return r[0]!.ergebnis;
}

export async function registrierungBestaetigen(
  pool: pg.Pool,
  tokenHash: string,
): Promise<{ ergebnis: "bestaetigt" | "ungueltig" | "abgelaufen" | "vorhanden"; id: string | null; vorname: string | null; unternehmen: string | null; ort: string | null }> {
  return (await abfrage<never>(pool, "select * from rebell.registrierung_bestaetigen($1)", [tokenHash]))[0]!;
}

export async function registrierungTokenErneuern(pool: pg.Pool, email: string, tokenHash: string): Promise<{ id: string; vorname: string; unternehmen: string } | null> {
  return (await abfrage<{ id: string; vorname: string; unternehmen: string }>(pool, "select * from rebell.registrierung_token_erneuern($1, $2)", [email, tokenHash]))[0] ?? null;
}

export async function registrierungStand(pool: pg.Pool, email: string): Promise<{ status: "unbestaetigt" | "bestaetigt"; passwort_hash: string }[]> {
  return abfrage(pool, "select * from rebell.registrierung_stand($1)", [email]);
}

export async function superAdminStand(pool: pg.Pool, benutzerId: string): Promise<{ superAdmin: boolean; zweiFaktor: boolean }> {
  const r = (await abfrage<{ super_admin: boolean; zwei_faktor: boolean }>(pool, "select * from rebell.super_admin_stand($1)", [benutzerId]))[0]!;
  return { superAdmin: r.super_admin, zweiFaktor: r.zwei_faktor };
}

export async function superAdminEmails(pool: pg.Pool): Promise<string[]> {
  return (await abfrage<{ email: string }>(pool, "select rebell.super_admin_emails() as email", [])).map((r) => r.email);
}

export async function registrierungenOffen(pool: pg.Pool, adminId: string): Promise<RegistrierungOffen[]> {
  const r = await abfrage<Record<string, string>>(pool, "select * from rebell.registrierungen_offen($1)", [adminId]);
  return r.map((z) => ({
    id: z.id!, vorname: z.vorname!, name: z.name!, email: z.email!, unternehmen: z.unternehmen!, rechtsform: z.rechtsform ?? null, strasse: z.strasse!, strasseNr: z.strasse_nr!,
    plz: z.plz!, ort: z.ort!, land: z.land!, erstelltAm: new Date(z.erstellt_am!).toISOString(), bestaetigtAm: new Date(z.bestaetigt_am!).toISOString(),
  }));
}

export async function registrierungGenehmigen(
  pool: pg.Pool,
  adminId: string,
  id: string,
): Promise<{ mandantId: string; unternehmenId: string; benutzerId: string; email: string; vorname: string; unternehmen: string }> {
  const z = (await abfrage<Record<string, string>>(pool, "select * from rebell.registrierung_genehmigen($1, $2)", [adminId, id]))[0]!;
  return { mandantId: z.mandant_id!, unternehmenId: z.unternehmen_id!, benutzerId: z.benutzer_id!, email: z.email!, vorname: z.vorname!, unternehmen: z.unternehmen! };
}

export async function registrierungAblehnen(pool: pg.Pool, adminId: string, id: string, grund?: string): Promise<{ email: string; vorname: string; unternehmen: string }> {
  return (await abfrage<{ email: string; vorname: string; unternehmen: string }>(pool, "select * from rebell.registrierung_ablehnen($1, $2, $3)", [adminId, id, grund ?? null]))[0]!;
}

/** Löscht abgelehnte und nie bestätigte Registrierungen nach 30 Tagen (Datenschutz). */
export async function registrierungenAufraeumen(pool: pg.Pool): Promise<number> {
  return (await abfrage<{ n: number }>(pool, "select rebell.registrierungen_aufraeumen() as n", []))[0]!.n;
}
