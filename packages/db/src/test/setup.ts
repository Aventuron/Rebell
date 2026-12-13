import pg from "pg";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { Versiegler, type KettenSpeicher, type VersieglerOptionen } from "../versiegelung.js";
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
      // Pools melden «beendet», bevor ihre Verbindungen wirklich zu sind. Träfe «with (force)» eine solche
      // Verbindung eines fremden Pools (z. B. Anmeldung), bräche deren Fehler 57P01 den Testlauf ab: kurz warten.
      for (let i = 0; i < 40; i++) {
        const r = await s.query("select count(*)::int as n from pg_stat_activity where datname = $1", [name]);
        if (r.rows[0].n === 0) break;
        await new Promise((f) => setTimeout(f, 50));
      }
      await s.query(`drop database if exists ${name} with (force)`);
      await s.end();
    },
  };
}

/**
 * Objektspeicher für Tests: hält Objekte im Arbeitsspeicher, mit derselben Regel wie der gesperrte Bucket
 * (ein vorhandenes Objekt wird nie überschrieben). «gestoert» lässt jedes Ablegen scheitern.
 */
export class TestSpeicher implements KettenSpeicher {
  readonly objekte = new Map<string, { inhalt: Buffer; bis: string; abgelegtAm: string }>();
  gestoert = false;

  async ablegen(schluessel: string, inhalt: Buffer, _medientyp: string, gesperrtBis: string) {
    if (this.gestoert) throw new Error("Speicher nicht erreichbar");
    if (!this.objekte.has(schluessel)) this.objekte.set(schluessel, { inhalt, bis: `${gesperrtBis}T23:59:59.000Z`, abgelegtAm: new Date().toISOString() });
  }
  async lesen(schluessel: string) {
    const o = this.objekte.get(schluessel);
    if (!o) throw new Error("fehlt");
    return o.inhalt;
  }
  async sperre(schluessel: string) {
    const o = this.objekte.get(schluessel);
    return { modus: o ? "COMPLIANCE" : null, bis: o?.bis ?? null, abgelegtAm: o?.abgelegtAm ?? null };
  }
  async auflisten(praefix: string) {
    return [...this.objekte.keys()].filter((s) => s.startsWith(praefix)).sort();
  }
}

/** Versiegler mit frischem Schlüssel und Speicher im Arbeitsspeicher */
export function testVersiegler(speicher: KettenSpeicher = new TestSpeicher(), opt: VersieglerOptionen = {}): Versiegler {
  return new Versiegler(generateKeyPairSync("ed25519").privateKey, speicher, opt);
}
