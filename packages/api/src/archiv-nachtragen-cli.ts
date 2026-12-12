import pg from "pg";
import { speicherAusUmgebung, versieglerAusUmgebung } from "./speicher.js";

/**
 * Sprint 6: trägt Glieder der Prüfwert-Kette nach, die vor der sofortigen Versiegelung entstanden sind
 * (signiert, gesperrt abgelegt, als nachgetragen gekennzeichnet). Läuft bei jedem Start des Containers nach den
 * Migrationen; ohne offene Glieder geschieht nichts.
 *   node dist/archiv-nachtragen-cli.js
 * DATABASE_ADMIN_URL: Eigentümer der Datenbank. Ohne Speicher oder Siegelschlüssel wird nur gewarnt.
 */
const admin = process.env.DATABASE_ADMIN_URL;
const versiegler = versieglerAusUmgebung(speicherAusUmgebung());
if (!admin || !versiegler) {
  console.warn("Nachtragen übersprungen: DATABASE_ADMIN_URL, Belegspeicher oder ARCHIV_SIEGEL_SCHLUESSEL fehlt");
  process.exit(0);
}
const pool = new pg.Pool({ connectionString: admin, max: 2 });
try {
  const e = await versiegler.nachtragen(pool);
  console.log(`Belegarchiv: ${e.nachgetragen} Glieder nachgetragen`);
} finally {
  await pool.end();
}
