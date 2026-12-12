import pg from "pg";
import { archiveNachtsPruefen } from "@rebell/db";
import { speicherAusUmgebung } from "./speicher.js";

/**
 * Sprint 6: Nachtprüfung. Prüft das Belegarchiv aller Mandanten vollständig: Prüfwert-Kette, Siegel jedes Glieds,
 * jedes Glied und jeden Beleg gegen den Speicher mit Objektsperre (systemd-Timer, infra/scripts/archivpruefung.sh).
 *   node dist/archivpruefung-cli.js
 * Letzte Zeile der Ausgabe: «ERGEBNIS <Mandanten> <Glieder> <Befunde>». Die Kennzahlen für Prometheus schreibt das Skript.
 * Befunde nennen nur Mandant, Nummer des Glieds und Art der Abweichung, keine Inhalte.
 */
const admin = process.env.DATABASE_ADMIN_URL;
const speicher = speicherAusUmgebung();
if (!admin || !speicher) {
  console.error("DATABASE_ADMIN_URL und Belegspeicher (ARCHIV_S3_BUCKET oder ARCHIV_ORDNER) nötig");
  process.exit(1);
}
const pool = new pg.Pool({ connectionString: admin, max: 2 });
try {
  const e = await archiveNachtsPruefen(pool, speicher);
  for (const b of e.befunde) console.log(`BEFUND Mandant ${b.mandantId} Glied ${b.nr ?? "-"}: ${b.befund}`);
  console.log(`ERGEBNIS ${e.mandanten} ${e.glieder} ${e.befunde.length}`);
} finally {
  await pool.end();
}
