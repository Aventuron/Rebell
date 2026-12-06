/**
 * Prüffälle F9 (Belegarchiv mit Prüfwert-Kette) gegen PostgreSQL.
 * AK1: jede Veränderung eines Belegs oder Kettenglieds wird erkannt (absichtliche Manipulationen),
 * AK2: Zugriffe und Verknüpfungen sind Glieder der Kette, AK3: Belege lassen sich auch als Administrator nicht löschen,
 * AK4: tägliche Versiegelung.
 */
import { generateKeyPairSync } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatenbank, type TestDb } from "./test/setup.js";
import {
  Rebell,
  archivPruefen,
  belegEintragen,
  belegLesen,
  belegPruefen,
  belegVerknuepfen,
  belegVerlauf,
  belegVorhanden,
  belegeListe,
  buchungErfassen,
  geschaeftsjahrEroeffnen,
  kontenListe,
  kontenplanEinrichten,
  sperrfrist,
  speicherSchluessel,
  versiegeln,
  type Absender,
  type Kontext,
  type Trx,
} from "./index.js";

let t: TestDb;
let rebell: Rebell;
const { privateKey } = generateKeyPairSync("ed25519");

interface Mandant { inhaber: Absender; mandant: string; u: string; konto: Record<string, string> }

async function mandantAnlegen(name: string): Promise<Mandant> {
  const r = (await t.admin.query("select * from rebell.mandant_eroeffnen($1, $2, 'gmbh', 'Inhaber', $3)", [name, `${name} GmbH`, `i@${name}.f9.test`])).rows[0];
  const inhaber: Absender = { typ: "benutzer", benutzerId: r.benutzer_id };
  const konto = await rebell.als(inhaber, "api", async (trx, k) => {
    await kontenplanEinrichten(trx, k, r.unternehmen_id, "gmbh", "schlank", "keine");
    await geschaeftsjahrEroeffnen(trx, k, r.unternehmen_id, "2026-01-01");
    return Object.fromEntries((await kontenListe(trx, k, r.unternehmen_id)).map((x) => [x.nummer, x.id]));
  });
  return { inhaber, mandant: r.mandant_id, u: r.unternehmen_id, konto };
}

const pdf = (text: string) => Buffer.from(`%PDF-1.4\n% ${text}\n%%EOF\n`);

async function hochladen(m: Mandant, inhalt: Buffer, idem?: string) {
  return rebell.als(m.inhaber, "api", async (trx, k) => {
    const p = belegPruefen(inhalt);
    const vorhanden = await belegVorhanden(trx, k, m.u, { sha256: p.sha256, ...(idem ? { idempotenzSchluessel: idem } : {}) });
    if (vorhanden) return { beleg: vorhanden, neu: false };
    const beleg = await belegEintragen(trx, k, {
      unternehmenId: m.u, dateiname: "rechnung.pdf", ...p,
      speicherSchluessel: speicherSchluessel(k.mandantId, m.u, p.sha256), gesperrtBis: await sperrfrist(trx, m.u, "2026-12-06"),
      ...(idem ? { idempotenzSchluessel: idem } : {}),
    });
    return { beleg, neu: true };
  });
}

async function buchung(m: Mandant) {
  return rebell.als(m.inhaber, "api", async (trx, k) =>
    (await buchungErfassen(trx, k, { unternehmenId: m.u, datum: "2026-12-01", text: "Material", zeilen: [
      { kontoId: m.konto["6500"]!, seite: "S", betrag: "20.00" }, { kontoId: m.konto["1020"]!, seite: "H", betrag: "20.00" }] })).buchung.id);
}

const pruefen = (m: Mandant) => rebell.als(m.inhaber, "api", (trx, k) => archivPruefen(trx, k));
const fehlerCode = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return (e as { code?: string }).code;
  }
  return "kein Fehler";
};

/** Manipulation als Datenbank-Administrator mit ausgeschalteten Triggern, dann Prüfung, dann zurückrollen */
async function manipuliert(m: Mandant, angriff: string, werte: unknown[] = []) {
  const c = await t.admin.connect();
  try {
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    await c.query(angriff, werte);
    await c.query("set local session_replication_role = origin");
    await c.query("select set_config('rebell.mandant_id', $1, true)", [m.mandant]);
    return (await c.query<{ nr: string | null; befund: string }>("select * from rebell.archiv_pruefen()")).rows.map((r) => r.befund);
  } finally {
    await c.query("rollback");
    c.release();
  }
}

let a: Mandant;
let b: Mandant;

beforeAll(async () => {
  t = await testDatenbank();
  rebell = new Rebell(t.api);
  a = await mandantAnlegen("archiva");
  b = await mandantAnlegen("archivb");
  await hochladen(b, pdf("Beleg von B"));
}, 60_000);

afterAll(async () => {
  await t?.ende();
});

describe("F9 Belegarchiv", () => {
  it("Eingang: Prüfwert, Typ aus dem Inhalt, Sperrfrist 10 Jahre ab Ende Geschäftsjahr; gleicher Inhalt kein zweites Mal", async () => {
    const { beleg, neu } = await hochladen(a, pdf("Rechnung 1"), "beleg-a-0001");
    expect(neu).toBe(true);
    expect(beleg).toMatchObject({ medientyp: "application/pdf", gesperrtBis: "2036-12-31", kanal: "api", buchungen: [] });
    expect(beleg.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect((await hochladen(a, pdf("Rechnung 1"))).beleg.id).toBe(beleg.id);
    expect((await hochladen(a, pdf("Rechnung 1"), "beleg-a-0001")).neu).toBe(false);
    expect(await fehlerCode(hochladen(a, pdf("anderer Inhalt"), "beleg-a-0001"))).toBe("idempotenz_konflikt");
    expect(() => belegPruefen(Buffer.from("MZ ausführbar"))).toThrow(/beleg_ungueltig/);
    expect((await pruefen(a)).ok).toBe(true);
  });

  it("AK2: Zugriff, Verknüpfen und Lösen sind Glieder der Kette, mit Absender und Weg", async () => {
    const { beleg } = await hochladen(a, pdf("Rechnung 2"));
    const id = await buchung(a);
    await rebell.als(a.inhaber, "api", (trx, k) => belegVerknuepfen(trx, k, a.u, beleg.id, id, "verknuepfen"));
    expect(await fehlerCode(rebell.als(a.inhaber, "api", (trx, k) => belegVerknuepfen(trx, k, a.u, beleg.id, id, "verknuepfen")))).toBe("doppelt");
    const gelesen = await rebell.als(a.inhaber, "mcp", (trx, k) => belegLesen(trx, k, beleg.id, "inhalt"));
    expect(gelesen.buchungen).toEqual([id]);
    await rebell.als(a.inhaber, "api", (trx, k) => belegVerknuepfen(trx, k, a.u, beleg.id, id, "loesen"));
    expect(await fehlerCode(rebell.als(a.inhaber, "api", (trx, k) => belegVerknuepfen(trx, k, a.u, beleg.id, id, "loesen")))).toBe("nicht_gefunden");
    const liste = await rebell.als(a.inhaber, "api", (trx, k) => belegeListe(trx, k, a.u, { buchungId: id }));
    expect(liste).toEqual([]);
    const verlauf = await rebell.als(a.inhaber, "api", (trx, k) => belegVerlauf(trx, k, beleg.id));
    expect(verlauf.map((v) => v.art)).toEqual(["beleg", "verknuepfen", "zugriff", "loesen"]);
    expect(verlauf[2]).toMatchObject({ zweck: "inhalt", weg: "mcp", absender: { typ: "benutzer" } });
    expect((await pruefen(a)).ok).toBe(true);
  });

  it("Mandantentrennung: ein anderer Mandant sieht und öffnet fremde Belege nicht", async () => {
    const { beleg } = await hochladen(a, pdf("Rechnung 3"));
    expect(await fehlerCode(rebell.als(b.inhaber, "api", (trx, k) => belegLesen(trx, k, beleg.id, "angaben")))).toBe("nicht_gefunden");
    expect(await fehlerCode(rebell.als(b.inhaber, "api", (trx, k) => belegeListe(trx, k, a.u)))).toBe("keine_berechtigung");
    const kette = await rebell.als(b.inhaber, "api", (trx) => trx.selectFrom("rebell.archiv_kette").select("mandant_id").execute());
    expect(kette.length).toBeGreaterThan(0);
    expect(kette.every((g) => g.mandant_id === b.mandant)).toBe(true);
  });

  it("AK3: kein Ändern oder Löschen, weder für die Anwendung noch für den Datenbank-Administrator", async () => {
    const { beleg } = await hochladen(a, pdf("Rechnung 4"));
    const api = (fn: (trx: Trx, k: Kontext) => Promise<unknown>) => fehlerCode(rebell.als(a.inhaber, "api", fn));
    expect(await api((trx) => trx.deleteFrom("rebell.beleg").where("id", "=", beleg.id).execute())).toBe("keine_berechtigung");
    expect(await api((trx) => trx.deleteFrom("rebell.archiv_kette").execute())).toBe("keine_berechtigung");
    for (const angriff of [
      "delete from rebell.beleg where id = $1",
      "update rebell.beleg set sha256 = repeat('a', 64) where id = $1",
      "delete from rebell.archiv_kette where beleg_id = $1",
      "delete from rebell.beleg_verknuepfung where beleg_id = $1",
    ]) {
      const e = await t.admin.query(angriff, [beleg.id]).then((r) => `Zeilen: ${r.rowCount}`, (x: { message: string }) => x.message);
      expect(e, angriff).toMatch(/beleg_gesperrt|archiv_unveraenderbar|Zeilen: 0/);
    }
    expect(await t.admin.query("truncate rebell.beleg cascade").catch((x: { message: string }) => x.message)).toMatch(/beleg_gesperrt|archiv_unveraenderbar/);
  });

  it("AK1: jede Manipulation wird erkannt", async () => {
    const { beleg } = await hochladen(a, pdf("Rechnung 5"));
    const id = await buchung(a);
    await rebell.als(a.inhaber, "api", (trx, k) => belegVerknuepfen(trx, k, a.u, beleg.id, id, "verknuepfen"));
    expect((await pruefen(a)).ok).toBe(true);
    const glied = (await t.admin.query("select max(nr) as nr from rebell.archiv_kette where mandant_id = $1 and art = 'zugriff'", [a.mandant])).rows[0].nr;

    // Glied verändern, löschen, Verweis umbiegen
    expect(await manipuliert(a, "update rebell.archiv_kette set inhalt = replace(inhalt, 'inhalt', 'angaben') where mandant_id = $1 and nr = $2", [a.mandant, glied]))
      .toContain("Prüfwert stimmt nicht (Glied verändert)");
    expect(await manipuliert(a, "delete from rebell.archiv_kette where mandant_id = $1 and nr = $2", [a.mandant, glied])).toContain("Glied fehlt");
    // Angreifer rechnet Prüfwert des veränderten Glieds nach: dann passt das nächste Glied nicht mehr
    expect(await manipuliert(a, `update rebell.archiv_kette set inhalt = replace(inhalt, 'inhalt', 'angaben'),
                                   pruefwert = rebell.archiv_pruefwert(vorher, nr, art, replace(inhalt, 'inhalt', 'angaben'))
                                 where mandant_id = $1 and nr = $2`, [a.mandant, glied]))
      .toContain("Verweis auf das vorherige Glied stimmt nicht");
    // Beleg-Angaben, Beleg löschen, Verknüpfung löschen oder verändern
    expect(await manipuliert(a, "update rebell.beleg set sha256 = repeat('b', 64) where id = $1", [beleg.id])).toContain(`Beleg ${beleg.id}: Angaben weichen von der Kette ab`);
    expect((await manipuliert(a, "delete from rebell.beleg_verknuepfung where beleg_id = $1", [beleg.id])).join()).toMatch(/Verknüpfung aus der Kette fehlt/);
    expect((await manipuliert(a, "update rebell.beleg_verknuepfung set aktion = 'loesen' where beleg_id = $1", [beleg.id])).join()).toMatch(/Aktion weicht von der Kette ab/);
    expect(await manipuliert(a, "delete from rebell.beleg where id = $1", [beleg.id])).toContain(`Beleg ${beleg.id} fehlt`);
    expect(await manipuliert(a, "update rebell.archiv_kopf set nr = nr - 1 where mandant_id = $1", [a.mandant])).toContain("Kopf der Kette stimmt nicht mit dem letzten Glied überein");
    expect((await pruefen(a)).ok).toBe(true);
  });

  it("AK4: Versiegelung einmal pro Tag; Siegel wird geprüft; neu berechnete Kette fällt am Siegel auf", async () => {
    const erst = await versiegeln(t.admin, privateKey, "2026-12-06");
    expect(erst.gesiegelt).toBe(2);
    expect((await versiegeln(t.admin, privateKey, "2026-12-06")).unveraendert).toBe(2);
    const bericht = await pruefen(a);
    expect(bericht).toMatchObject({ ok: true, siegel: { anzahl: 1, letztes: "2026-12-06" } });

    // ganze Kette ab Glied 2 konsistent neu berechnen (Angreifer mit Administratorrechten): das Siegel passt nicht mehr
    const neuBerechnen = `
      do $$ declare g record; v text; begin
        select pruefwert into v from rebell.archiv_kette where mandant_id = '${a.mandant}' and nr = 1;
        for g in select * from rebell.archiv_kette where mandant_id = '${a.mandant}' and nr > 1 and art <> 'siegel' order by nr loop
          update rebell.archiv_kette set inhalt = case when g.nr = 2 then replace(g.inhalt, 'api', 'oberflaeche') else g.inhalt end,
                 vorher = v, pruefwert = rebell.archiv_pruefwert(v, g.nr, g.art, case when g.nr = 2 then replace(g.inhalt, 'api', 'oberflaeche') else g.inhalt end)
           where mandant_id = g.mandant_id and nr = g.nr returning pruefwert into v;
        end loop; end $$`;
    expect((await manipuliert(a, neuBerechnen)).join()).toMatch(/Siegel passt nicht zur Kette/);

    // Signatur fälschen (dauerhaft, in Mandant B): die Prüfung der Signatur schlägt an
    const c = await t.admin.connect();
    await c.query("set session_replication_role = replica");
    await c.query("update rebell.archiv_kette set inhalt = regexp_replace(inhalt, '\"signatur\": \"[^\"]+\"', '\"signatur\": \"AAAA\"') where mandant_id = $1 and art = 'siegel'", [b.mandant]);
    await c.query("set session_replication_role = origin");
    c.release();
    const gefaelscht = await pruefen(b);
    expect(gefaelscht.ok).toBe(false);
    expect(gefaelscht.befunde.map((x) => x.befund)).toContain("Signatur des Siegels ungültig");
  });
});
