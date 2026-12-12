/**
 * Prüffälle F9 (Belegarchiv mit Prüfwert-Kette) gegen PostgreSQL.
 * AK1: jede Veränderung eines Belegs oder Kettenglieds wird erkannt (absichtliche Manipulationen),
 * AK2: Zugriffe und Verknüpfungen sind Glieder der Kette, AK3: Belege lassen sich auch als Administrator nicht löschen,
 * Sprint 6: sofortige Versiegelung jedes Glieds (signiert, gesperrt abgelegt), ganz oder gar nicht, Nachtragen, Nachtprüfung.
 */
import { generateKeyPairSync, sign } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestSpeicher, testDatenbank, testVersiegler, type TestDb } from "./test/setup.js";
import {
  Rebell,
  archivPruefen,
  archivVollPruefen,
  archiveNachtsPruefen,
  gliedSchluessel,
  schluesselId,
  siegelText,
  type GliedObjekt,
  type Versiegler,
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
  type Absender,
  type Kontext,
  type Trx,
} from "./index.js";

let t: TestDb;
let rebell: Rebell;
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const speicher = new TestSpeicher();
let versiegler: Versiegler;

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
    await speicher.ablegen(speicherSchluessel(k.mandantId, m.u, p.sha256), inhalt, p.medientyp, "2036-12-31");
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
  versiegler = testVersiegler(speicher);
  rebell = new Rebell(t.api, versiegler);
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

});

describe("Sprint 6: sofortige Versiegelung", () => {
  const vollPruefen = (m: Mandant) => rebell.als(m.inhaber, "api", (trx, k) => archivVollPruefen(trx, k, speicher));
  const glieder = async (m: Mandant) =>
    (await t.admin.query<{ nr: string; art: string; pruefwert: string; inhalt: string; objekt: string | null; versiegelt_am: string | null; nachgetragen: boolean | null }>(
      `select g.nr, g.art, g.pruefwert, g.inhalt, a.objekt, a.versiegelt_am, a.nachgetragen from rebell.archiv_kette g
         left join rebell.archiv_anker a on a.mandant_id = g.mandant_id and a.nr = g.nr where g.mandant_id = $1 order by g.nr`, [m.mandant])).rows;

  it("AK1: Eingang, Zugriff, Verknüpfen und Lösen sind sofort signiert und gesperrt im Speicher, mit eigenem Zeitstempel", async () => {
    const vorher = (await glieder(a)).length;
    const { beleg } = await hochladen(a, pdf("Rechnung sofort"));
    const id = await buchung(a);
    await rebell.als(a.inhaber, "api", (trx, k) => belegVerknuepfen(trx, k, a.u, beleg.id, id, "verknuepfen"));
    await rebell.als(a.inhaber, "api", (trx, k) => belegLesen(trx, k, beleg.id, "angaben"));
    await rebell.als(a.inhaber, "api", (trx, k) => belegLesen(trx, k, beleg.id, "inhalt"));
    await rebell.als(a.inhaber, "api", (trx, k) => belegVerknuepfen(trx, k, a.u, beleg.id, id, "loesen"));
    const neu = (await glieder(a)).slice(vorher);
    expect(neu.map((g) => g.art)).toEqual(["beleg", "verknuepfen", "zugriff", "zugriff", "loesen"]);
    for (const g of neu) {
      expect(g.objekt).toBe(gliedSchluessel(a.mandant, g.nr, g.pruefwert));
      const o = JSON.parse((await speicher.lesen(g.objekt!)).toString()) as GliedObjekt;
      expect(o).toMatchObject({ v: 1, mandant: a.mandant, nr: Number(g.nr), art: g.art, pruefwert: g.pruefwert, inhalt: g.inhalt, nachgetragen: false, schluessel: versiegler.schluessel });
      expect(o.versiegeltAm).toBe(g.versiegelt_am);
      // eigener Zeitstempel: Siegel innert Sekunden nach dem Eintrag des Glieds
      const zeit = Date.parse((JSON.parse(g.inhalt) as { zeit: string }).zeit);
      expect(Math.abs(Date.parse(o.versiegeltAm) - zeit)).toBeLessThan(5000);
      expect(await speicher.sperre(g.objekt!)).toMatchObject({ modus: "COMPLIANCE", bis: "2036-12-31T23:59:59.000Z" });
    }
    const verlauf = await rebell.als(a.inhaber, "api", (trx, k) => belegVerlauf(trx, k, beleg.id));
    expect(verlauf.every((v) => v.versiegeltAm && !v.nachgetragen)).toBe(true);
    const bericht = await vollPruefen(a);
    expect(bericht.ok, JSON.stringify(bericht.befunde)).toBe(true);
    expect(bericht.versiegelung).toMatchObject({ glieder: bericht.glieder, nachgetragen: 0, imSpeicherGeprueft: bericht.glieder });
    expect(bericht.versiegelung.letzteAm).toBe(neu.at(-1)!.versiegelt_am);
  });

  it("AK2: ganz oder gar nicht: ohne Speicher oder ohne Schlüssel weder Glied noch Beleg, auch kein Abruf", async () => {
    const { beleg } = await hochladen(a, pdf("Rechnung vor der Störung"));
    const id = await buchung(a);
    const stand = async () => (await t.admin.query("select (select count(*) from rebell.archiv_kette) as k, (select count(*) from rebell.beleg) as b, (select count(*) from rebell.beleg_verknuepfung) as v, (select count(*) from rebell.archiv_anker) as a")).rows[0];
    const vorher = await stand();
    const fehlerVorher = versiegler.zaehler.fehler;
    const ohne = new Rebell(t.api);
    for (const r of [rebell, ohne]) {
      speicher.gestoert = r === rebell;
      const als = (fn: (trx: Trx, k: Kontext) => Promise<unknown>) => fehlerCode(r.als(a.inhaber, "api", fn));
      expect(await als(async (trx, k) => {
        const p = belegPruefen(pdf("Rechnung in der Störung"));
        return belegEintragen(trx, k, { unternehmenId: a.u, dateiname: "x.pdf", ...p, speicherSchluessel: speicherSchluessel(k.mandantId, a.u, p.sha256), gesperrtBis: "2036-12-31" });
      })).toBe("versiegelung_fehler");
      expect(await als((trx, k) => belegLesen(trx, k, beleg.id, "inhalt"))).toBe("versiegelung_fehler");
      expect(await als((trx, k) => belegLesen(trx, k, beleg.id, "angaben"))).toBe("versiegelung_fehler");
      expect(await als((trx, k) => belegVerknuepfen(trx, k, a.u, beleg.id, id, "verknuepfen"))).toBe("versiegelung_fehler");
      // Handlungen ohne Glied laufen weiter
      expect(await als((trx, k) => belegeListe(trx, k, a.u))).toBe("kein Fehler");
    }
    speicher.gestoert = false;
    expect(await stand()).toEqual(vorher);
    expect(versiegler.zaehler.fehler).toBe(fehlerVorher + 4);
    expect((await vollPruefen(a)).ok).toBe(true);
  });

  it("AK3: die Datenbank selbst schliesst keine Transaktion mit einem Glied ohne Anker ab; fremde Glieder lassen sich nicht verankern", async () => {
    // Anwendung, die das Versiegeln auslässt
    const stumm = new Rebell(t.api, { versiegeln: async () => {}, zaehler: { versiegelt: 0, fehler: 0 } } as unknown as Versiegler);
    expect(await fehlerCode(stumm.als(a.inhaber, "api", async (trx, k) => {
      const p = belegPruefen(pdf("Rechnung ohne Anker"));
      return belegEintragen(trx, k, { unternehmenId: a.u, dateiname: "x.pdf", ...p, speicherSchluessel: speicherSchluessel(k.mandantId, a.u, p.sha256), gesperrtBis: "2036-12-31" });
    }))).toBe("versiegelung_fehler");
    // Datenbank-Administrator: Glied direkt anhängen
    const c = await t.admin.connect();
    await c.query("begin");
    await c.query("select rebell.kette_anhaengen($1, 'zugriff', $2, null, null, '{}'::jsonb)", [a.mandant, a.u]);
    expect(await c.query("commit").then(() => "abgeschlossen", (e: { message: string }) => e.message)).toBe("versiegelung_fehler");
    c.release();
    // Anwendung: Anker nur für Glieder der eigenen, laufenden Transaktion
    const alt = (await glieder(b))[0]!;
    for (const m of [a, b]) {
      expect(await fehlerCode(rebell.als(m.inhaber, "api", (trx) =>
        trx.executeQuery({ sql: "select rebell.archiv_anker_eintragen($1, 'x', 'x', $2, 'x', '2036-12-31', '2026-12-12T00:00:00.000Z')", parameters: [alt.nr, "A".repeat(88)], query: { kind: "RawNode" } as never, queryId: { queryId: "t" } as never })))).toBe("keine_berechtigung");
    }
    const api = (q: string) => fehlerCode(rebell.als(a.inhaber, "api", (trx) => trx.executeQuery({ sql: q, parameters: [], query: { kind: "RawNode" } as never, queryId: { queryId: "t" } as never })));
    expect(await api("delete from rebell.archiv_anker")).toBe("keine_berechtigung");
    expect(await api("select rebell.archiv_anker_nachtragen(gen_random_uuid(), 1, 'x', 'x', 'x', 'x', '2036-12-31', 'x')")).toBe("keine_berechtigung");
    expect(await t.admin.query("delete from rebell.archiv_anker").catch((e: { message: string }) => e.message)).toBe("archiv_unveraenderbar");
  });

  it("AK4: Abweichungen zwischen Datenbank und Speicher werden erkannt", async () => {
    await hochladen(a, pdf("Rechnung für die Prüfung"));
    const alle = await glieder(a);
    const g = alle.at(-1)!;
    const original = speicher.objekte.get(g.objekt!)!;
    const mit = async (aendern: () => void | Promise<void>) => {
      await aendern();
      try {
        return (await vollPruefen(a)).befunde.map((x) => `${x.nr}: ${x.befund}`);
      } finally {
        speicher.objekte.set(g.objekt!, original);
      }
    };
    const o = JSON.parse(original.inhalt.toString()) as GliedObjekt;
    const als = (x: Partial<GliedObjekt>) => ({ ...original, inhalt: Buffer.from(JSON.stringify({ ...o, ...x })) });
    expect(await mit(() => void speicher.objekte.delete(g.objekt!))).toEqual([`${g.nr}: Glied fehlt im Speicher`]);
    expect(await mit(() => void speicher.objekte.set(g.objekt!, als({ inhalt: o.inhalt.replace("api", "mcp") })))).toEqual([`${g.nr}: Glied weicht vom Speicher ab`]);
    expect(await mit(() => void speicher.objekte.set(g.objekt!, als({ versiegeltAm: "2020-01-01T00:00:00.000Z" })))).toEqual([`${g.nr}: Siegel weicht vom Speicher ab`]);
    expect(await mit(() => void speicher.objekte.set(g.objekt!, { ...original, bis: "2026-01-01T00:00:00.000Z" }))).toEqual([`${g.nr}: Glied im Speicher ist nicht gesperrt`]);
    // AK10: der Speicher führt einen anderen Zeitpunkt der Ablage als das Siegel (z. B. später untergeschobenes Objekt)
    expect(await mit(() => void speicher.objekte.set(g.objekt!, { ...original, abgelegtAm: "2027-06-01T00:00:00.000Z" }))).toEqual([`${g.nr}: Zeitpunkt der Ablage im Speicher weicht vom Siegel ab`]);
    // Objekt, das die Datenbank nicht kennt (z. B. ein aus der Datenbank entferntes Glied)
    const fremd = gliedSchluessel(a.mandant, Number(g.nr) + 1, "f".repeat(64));
    speicher.objekte.set(fremd, original);
    expect((await vollPruefen(a)).befunde.map((x) => x.befund)).toEqual([`Glied im Speicher ohne Eintrag in der Datenbank (${fremd.split("/").pop()})`]);
    speicher.objekte.delete(fremd);

    // Datenbank verändert (Administrator, Trigger aus): gefälschte Signatur, umgeschriebene Kette
    const db = async (angriff: string, werte: unknown[]) => {
      const c = await t.admin.connect();
      try {
        await c.query("set session_replication_role = replica");
        await c.query("begin");
        await c.query(angriff, werte);
        await c.query("commit");
        const befunde = (await vollPruefen(a)).befunde.map((x) => x.befund);
        return befunde;
      } finally {
        await c.query("set session_replication_role = origin");
        c.release();
      }
    };
    const zurueck = (await t.admin.query("select signatur from rebell.archiv_anker where mandant_id = $1 and nr = $2", [a.mandant, g.nr])).rows[0].signatur;
    expect(await db("update rebell.archiv_anker set signatur = $3 where mandant_id = $1 and nr = $2", [a.mandant, g.nr, "A".repeat(88)])).toEqual(["Signatur des Glieds ungültig", "Siegel weicht vom Speicher ab"]);
    await db("update rebell.archiv_anker set signatur = $3 where mandant_id = $1 and nr = $2", [a.mandant, g.nr, zurueck]);
    // Angreifer mit Administratorrechten ändert das letzte Glied und rechnet Prüfwert und Kopf konsistent neu: Siegel und Speicher widersprechen
    const neu = g.inhalt.replace('"weg": "api"', '"weg": "oberflaeche"');
    expect(neu).not.toBe(g.inhalt);
    const umgeschrieben = await db(
      `with x as (update rebell.archiv_kette set inhalt = $3, pruefwert = rebell.archiv_pruefwert(vorher, nr, art, $3) where mandant_id = $1 and nr = $2 returning pruefwert)
       update rebell.archiv_kopf set pruefwert = (select pruefwert from x) where mandant_id = $1`, [a.mandant, g.nr, neu]);
    expect(umgeschrieben).toEqual(expect.arrayContaining(["Signatur des Glieds ungültig", "Ablageort des Glieds stimmt nicht", "Glied weicht vom Speicher ab"]));
    await db(`with x as (update rebell.archiv_kette set inhalt = $3, pruefwert = $4 where mandant_id = $1 and nr = $2 returning pruefwert)
              update rebell.archiv_kopf set pruefwert = (select pruefwert from x) where mandant_id = $1`, [a.mandant, g.nr, g.inhalt, g.pruefwert]);
    expect((await vollPruefen(a)).ok).toBe(true);
  });

  it("AK5/AK6: Glieder und Tagessiegel aus der Zeit davor werden einmalig nachgetragen; alte Siegel bleiben geprüft", async () => {
    // Stand vor Sprint 6 nachstellen: Mandant mit Gliedern und einem Tagessiegel, ohne Anker
    const c = await t.admin.connect();
    await c.query("alter table rebell.archiv_kette disable trigger archiv_anker_pflicht");
    const stumm = new Rebell(t.api, { versiegeln: async () => {}, zaehler: { versiegelt: 0, fehler: 0 } } as unknown as Versiegler);
    const alt = await mandantAnlegen("archivalt");
    const eintragen = (text: string) => stumm.als(alt.inhaber, "api", async (trx, k) => {
      const p = belegPruefen(pdf(text));
      await speicher.ablegen(speicherSchluessel(k.mandantId, alt.u, p.sha256), pdf(text), p.medientyp, "2036-12-31");
      return belegEintragen(trx, k, { unternehmenId: alt.u, dateiname: "alt.pdf", ...p, speicherSchluessel: speicherSchluessel(k.mandantId, alt.u, p.sha256), gesperrtBis: "2036-12-31" });
    });
    const erster = await eintragen("alter Beleg 1");
    await stumm.als(alt.inhaber, "api", (trx, k) => belegLesen(trx, k, erster.id, "inhalt"));
    const kopf = (await c.query("select nr, pruefwert from rebell.archiv_kopf where mandant_id = $1", [alt.mandant])).rows[0];
    const id = schluesselId(publicKey);
    await c.query("insert into rebell.siegel_schluessel (id, oeffentlich) values ($1, $2)", [id, publicKey.export({ type: "spki", format: "pem" })]);
    await c.query("select rebell.kette_anhaengen($1, 'siegel', null, null, null, $2::jsonb)", [alt.mandant, JSON.stringify({
      bisNr: Number(kopf.nr), bisPruefwert: kopf.pruefwert, datum: "2026-12-11", schluessel: id,
      signatur: sign(null, Buffer.from(siegelText(alt.mandant, kopf.nr, kopf.pruefwert, "2026-12-11")), privateKey).toString("base64") })]);
    await eintragen("alter Beleg 2");
    await c.query("alter table rebell.archiv_kette enable trigger archiv_anker_pflicht");
    c.release();

    const pruefenAlt = () => rebell.als(alt.inhaber, "api", (trx, k) => archivVollPruefen(trx, k, speicher));
    const davor = await pruefenAlt();
    expect(davor.befunde.map((x) => x.befund)).toEqual(Array(4).fill("Glied ohne Siegel"));
    expect(davor.siegel).toEqual({ anzahl: 1, letztes: "2026-12-11", letztesBisNr: 2 });

    expect(await versiegler.nachtragen(t.admin)).toEqual({ nachgetragen: 4 });
    expect(await versiegler.nachtragen(t.admin)).toEqual({ nachgetragen: 0 });
    const danach = await pruefenAlt();
    expect(danach.ok, JSON.stringify(danach.befunde)).toBe(true);
    expect(danach).toMatchObject({ glieder: 4, siegel: { anzahl: 1, letztes: "2026-12-11" }, versiegelung: { glieder: 4, nachgetragen: 4, imSpeicherGeprueft: 4 } });
    const g = await glieder(alt);
    expect(g.every((x) => x.nachgetragen === true)).toBe(true);
    const o = JSON.parse((await speicher.lesen(g[0]!.objekt!)).toString()) as GliedObjekt;
    expect(o.nachgetragen).toBe(true);
    // Zeitpunkt der Umstellung, nicht des ursprünglichen Eintrags
    expect(Date.parse(o.versiegeltAm)).toBeGreaterThanOrEqual(Date.parse((JSON.parse(g[0]!.inhalt) as { zeit: string }).zeit));
    // neue Glieder desselben Mandanten: sofort versiegelt, nicht nachgetragen; das alte Tagessiegel bleibt geprüft
    await rebell.als(alt.inhaber, "api", (trx, k) => belegLesen(trx, k, erster.id, "angaben"));
    expect((await pruefenAlt())).toMatchObject({ ok: true, glieder: 5, versiegelung: { glieder: 5, nachgetragen: 4 } });

    // gefälschtes Tagessiegel fällt weiterhin auf
    const f = await t.admin.connect();
    try {
      await f.query("begin");
      await f.query("set local session_replication_role = replica");
      await f.query("update rebell.archiv_kette set inhalt = regexp_replace(inhalt, '\"signatur\": \"[^\"]+\"', '\"signatur\": \"AAAA\"') where mandant_id = $1 and art = 'siegel'", [alt.mandant]);
      await f.query("select set_config('rebell.mandant_id', $1, true)", [alt.mandant]);
      const kette = (await f.query<{ befund: string }>("select * from rebell.archiv_pruefen()")).rows.map((r) => r.befund);
      expect(kette).toContain("Prüfwert stimmt nicht (Glied verändert)");
    } finally {
      await f.query("rollback");
      f.release();
    }
  });

  it("AK7: die Nachtprüfung prüft alle Mandanten und nennt Abweichungen mit Mandant und Glied", async () => {
    const sauber = await archiveNachtsPruefen(t.admin, speicher);
    expect(sauber.befunde).toEqual([]);
    expect(sauber.mandanten).toBe(3);
    expect(sauber.glieder).toBe((await t.admin.query("select count(*)::int as n from rebell.archiv_kette")).rows[0].n);
    const g = (await glieder(b))[0]!;
    const original = speicher.objekte.get(g.objekt!)!;
    speicher.objekte.delete(g.objekt!);
    const bericht = await archiveNachtsPruefen(t.admin, speicher);
    speicher.objekte.set(g.objekt!, original);
    expect(bericht.befunde).toEqual([
      { mandantId: b.mandant, nr: Number(g.nr), befund: "Glied fehlt im Speicher" },
    ]);
  });

  it("AK9: Mandantentrennung: Anker und Objekte liegen je Mandant getrennt, fremde Anker sind nicht sichtbar", async () => {
    const sicht = await rebell.als(b.inhaber, "api", (trx) => trx.selectFrom("rebell.archiv_anker").select(["mandant_id", "objekt"]).execute());
    expect(sicht.length).toBeGreaterThan(0);
    expect(sicht.every((x) => x.mandant_id === b.mandant && x.objekt.startsWith(`${b.mandant}/kette/`))).toBe(true);
    const neue = await rebell.als(b.inhaber, "api", async (trx) => (await trx.executeQuery<{ nr: string }>({ sql: "select * from rebell.archiv_neue_glieder()", parameters: [], query: { kind: "RawNode" } as never, queryId: { queryId: "t" } as never })).rows);
    expect(neue).toEqual([]);
  });
});
