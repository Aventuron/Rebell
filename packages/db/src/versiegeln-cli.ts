import { createPrivateKey } from "node:crypto";
import pg from "pg";
import { versiegeln } from "./archiv.js";

/**
 * F9 AK4: tägliche Versiegelung der Prüfwert-Kette aller Mandanten (systemd-Timer, infra/scripts/versiegeln.sh).
 *   node dist/versiegeln-cli.js [JJJJ-MM-TT]
 * DATABASE_ADMIN_URL: Eigentümer der Datenbank. ARCHIV_SIEGEL_SCHLUESSEL: privater Ed25519-Schlüssel, PKCS#8 DER als Base64
 * (erzeugen: openssl genpkey -algorithm ed25519 -outform DER | base64 -w0). Nur aus der SOPS-Datei, nie im Klartext ablegen.
 * Die Kennzahl für Prometheus schreibt versiegeln.sh nach erfolgreichem Lauf (Alarm, wenn sie älter als 26 Stunden ist).
 */
const admin = process.env.DATABASE_ADMIN_URL;
const schluessel = process.env.ARCHIV_SIEGEL_SCHLUESSEL;
if (!admin || !schluessel) {
  console.error("DATABASE_ADMIN_URL und ARCHIV_SIEGEL_SCHLUESSEL nötig");
  process.exit(1);
}
const datum = process.argv[2] ?? new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });
const privat = createPrivateKey({ key: Buffer.from(schluessel, "base64"), format: "der", type: "pkcs8" });
const pool = new pg.Pool({ connectionString: admin, max: 1 });
try {
  const e = await versiegeln(pool, privat, datum);
  console.log(`Versiegelt ${datum}: ${e.gesiegelt} neu, ${e.unveraendert} bereits gesiegelt, ${e.mandanten} Mandanten`);
} finally {
  await pool.end();
}
