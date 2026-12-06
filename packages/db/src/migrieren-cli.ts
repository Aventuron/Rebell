import pg from "pg";
import { migrieren } from "./migrieren.js";

/**
 * Richtet die Datenbank ein: Rollen der App anlegen (falls nötig) und Migrationen anwenden.
 * DATABASE_ADMIN_URL: Verbindung als Eigentümer der Datenbank.
 * REBELL_API_PASSWORT: Passwort der Anmelderolle rebell_api (wird bei jedem Lauf gesetzt).
 */
const url = process.env.DATABASE_ADMIN_URL;
if (!url) {
  console.error("DATABASE_ADMIN_URL fehlt");
  process.exit(1);
}
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query("select pg_advisory_lock(4711)");
  await client.query(`do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'rebell_app') then create role rebell_app nologin nobypassrls; end if;
      if not exists (select 1 from pg_roles where rolname = 'rebell_api') then create role rebell_api login nobypassrls in role rebell_app; end if;
    end $$`);
  const pw = process.env.REBELL_API_PASSWORT;
  if (pw) await client.query(`alter role rebell_api password ${client.escapeLiteral(pw)}`);
  const neu = await migrieren(client);
  console.log(neu.length ? `Angewendet: ${neu.join(", ")}` : "Datenbank ist aktuell.");
} finally {
  await client.end();
}
