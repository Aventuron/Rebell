import pg from "pg";

/**
 * Trägt einen bestehenden Benutzer als Super-Admin (Betreiber) ein. Nur direkt auf dem Server, nie über die App:
 *   node dist/superadmin-cli.js <email>
 * DATABASE_ADMIN_URL: Eigentümer der Datenbank. Der Benutzer braucht Zwei-Faktor, sonst bleibt die Seite gesperrt.
 */
const [email] = process.argv.slice(2);
const admin = process.env.DATABASE_ADMIN_URL;
if (!email || !admin) {
  console.error("Aufruf: superadmin-cli <email>; DATABASE_ADMIN_URL nötig");
  process.exit(1);
}
const c = new pg.Client({ connectionString: admin });
await c.connect();
try {
  const r = await c.query("select rebell.super_admin_eintragen($1) as id", [email]);
  console.log(`Super-Admin eingetragen: ${email} (Benutzer ${r.rows[0].id})`);
} catch (e) {
  console.error(`Nicht eingetragen: ${(e as Error).message} (gibt es ein aktives Konto mit dieser E-Mail-Adresse?)`);
  process.exitCode = 1;
} finally {
  await c.end();
}
