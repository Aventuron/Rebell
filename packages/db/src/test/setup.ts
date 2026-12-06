import pg from "pg";
import { randomBytes } from "node:crypto";
import { migrieren } from "../migrieren.js";

/** Eigene, frische Datenbank pro Testdatei. Admin-URL zeigt auf die Datenbank "postgres" des Test-Servers. */
export const ADMIN_URL = process.env.TEST_DATABASE_URL ?? "postgres://rebell:dev@localhost:5432/postgres";
const API_PASSWORT = "test-api";

export interface TestDb {
  name: string;
  admin: pg.Pool;
  api: pg.Pool;
  ende(): Promise<void>;
}

export async function testDatenbank(): Promise<TestDb> {
  const name = `rebell_test_${randomBytes(4).toString("hex")}`;
  const server = new pg.Client({ connectionString: ADMIN_URL });
  await server.connect();
  await server.query(`create database ${name}`);
  // Advisory-Lock: mehrere Testpakete laufen parallel und legen die Rollen sonst gleichzeitig an
  await server.query(`do $$ begin
      perform pg_advisory_xact_lock(4711);
      if not exists (select 1 from pg_roles where rolname = 'rebell_app') then create role rebell_app nologin nobypassrls; end if;
      if not exists (select 1 from pg_roles where rolname = 'rebell_api') then
        create role rebell_api login nobypassrls password '${API_PASSWORT}' in role rebell_app; end if;
    end $$`);
  await server.end();

  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  const admin = new pg.Pool({ connectionString: url.toString(), max: 4 });
  const c = await admin.connect();
  try {
    await migrieren(c);
  } finally {
    c.release();
  }
  const apiUrl = new URL(url.toString());
  apiUrl.username = "rebell_api";
  apiUrl.password = API_PASSWORT;
  const api = new pg.Pool({ connectionString: apiUrl.toString(), max: 60 });
  // Beim Aufräumen beendet "drop database ... with (force)" Verbindungen, die pg noch schliesst:
  // diese Fehler (57P01) sind erwartet und dürfen den Testlauf nicht abbrechen.
  const ignorieren = (e: Error & { code?: string }) => {
    if (e.code !== "57P01") throw e;
  };
  admin.on("error", ignorieren);
  api.on("error", ignorieren);
  return {
    name,
    admin,
    api,
    async ende() {
      await api.end();
      await admin.end();
      const s = new pg.Client({ connectionString: ADMIN_URL });
      await s.connect();
      await s.query(`drop database if exists ${name} with (force)`);
      await s.end();
    },
  };
}
