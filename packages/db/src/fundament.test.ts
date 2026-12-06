/**
 * Prüffälle zu den Akzeptanzkriterien der Intents F1 bis F4 (intents/F1 … F4).
 * Jeder Test nennt das Kriterium, das er prüft.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { FachFehler } from "@rebell/domain";
import { testDatenbank, type TestDb } from "./test/setup.js";
import {
  Rebell,
  buchungBuchen,
  buchungErfassen,
  buchungLesen,
  buchungStornieren,
  entwurfAendern,
  entwurfLoeschen,
  geschaeftsjahrEroeffnen,
  kontenErgaenzen,
  kontenFuer,
  kontenListe,
  kontoSaldo,
  periodeAbschliessen,
  protokollBuchung,
  schluesselHash,
  unternehmenAnlegen,
  type Absender,
  type Kontext,
  type Trx,
} from "./index.js";

let t: TestDb;
let rebell: Rebell;

interface Welt {
  mandant: string;
  inhaber: Absender;
  u1: string; // GmbH, effektive Methode, vollständiger Kontenplan
  u2: string; // Einzelfirma, schlanker Kontenplan
  buchhalter: Absender; // Buchhalter für u1, lesend für u2
  lesend: Absender; // nur lesend für u1
  konto: Record<string, string>; // Nummer -> id in u1
}

let a: Welt; // Mandant A
let b: Welt; // Mandant B

async function mandantAnlegen(name: string): Promise<Welt> {
  const r = await t.admin.query(
    "select * from rebell.mandant_eroeffnen($1, $2, 'gmbh', $3, $4)",
    [name, `${name} Startunternehmen`, `Inhaber ${name}`, `inhaber@${name.toLowerCase()}.test`],
  );
  const { mandant_id, benutzer_id } = r.rows[0];
  const inhaber: Absender = { typ: "benutzer", benutzerId: benutzer_id };
  const { u1, u2 } = await rebell.als(inhaber, "api", async (trx, k) => {
    const u1 = await unternehmenAnlegen(trx, k, { name: `${name} GmbH`, rechtsform: "gmbh", kontenplan: "vollstaendig", mwstMethode: "effektiv" });
    const u2 = await unternehmenAnlegen(trx, k, { name: `${name} Einzelfirma`, rechtsform: "einzelfirma", kontenplan: "schlank" });
    await geschaeftsjahrEroeffnen(trx, k, u1, "2026-01-01");
    await geschaeftsjahrEroeffnen(trx, k, u2, "2026-01-01");
    return { u1, u2 };
  });
  const benutzer = await rebell.als(inhaber, "api", async (trx, k) => {
    const neu = async (n: string) =>
      (await trx.insertInto("rebell.benutzer").values({ mandant_id: k.mandantId, name: n, email: `${n}@${name.toLowerCase()}.test` }).returning("id").executeTakeFirstOrThrow()).id;
    const bh = await neu("buchhalter");
    const le = await neu("lesend");
    await trx
      .insertInto("rebell.berechtigung")
      .values([
        { mandant_id: k.mandantId, benutzer_id: bh, unternehmen_id: u1, rolle: "buchhalter" },
        { mandant_id: k.mandantId, benutzer_id: bh, unternehmen_id: u2, rolle: "lesend" },
        { mandant_id: k.mandantId, benutzer_id: le, unternehmen_id: u1, rolle: "lesend" },
      ])
      .execute();
    return { bh, le };
  });
  const konten = await rebell.als(inhaber, "api", (trx, k) => kontenListe(trx, k, u1));
  return {
    mandant: mandant_id,
    inhaber,
    u1,
    u2,
    buchhalter: { typ: "benutzer", benutzerId: benutzer.bh },
    lesend: { typ: "benutzer", benutzerId: benutzer.le },
    konto: Object.fromEntries(konten.map((kt) => [kt.nummer, kt.id])),
  };
}

const einfach = (w: Welt, betrag = "100.00", datum = "2026-03-15") => ({
  unternehmenId: w.u1,
  datum,
  text: "Büromaterial bar",
  zeilen: [
    { kontoId: w.konto["6500"]!, seite: "S" as const, betrag },
    { kontoId: w.konto["1000"]!, seite: "H" as const, betrag },
  ],
});

async function fehlerCode(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof FachFehler) return e.code;
    throw e;
  }
  throw new Error("kein Fehler");
}

/** Direkt in der Datenbank, mit der Rolle der API und dem Kontext eines Benutzers, aber ohne Prüfungen der Anwendung. */
async function roh<T>(absender: Absender, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await t.api.connect();
  try {
    await c.query("begin");
    if (absender.typ === "benutzer") await c.query("select rebell.kontext_benutzer($1, 'api')", [absender.benutzerId]);
    else await c.query("select rebell.kontext_api_schluessel($1, 'api')", [schluesselHash(absender.schluessel)]);
    return await fn(c);
  } finally {
    await c.query("rollback");
    c.release();
  }
}

beforeAll(async () => {
  t = await testDatenbank();
  rebell = new Rebell(t.api);
  a = await mandantAnlegen("Alpha");
  b = await mandantAnlegen("Beta");
}, 60_000);

afterAll(async () => {
  await t?.ende();
});

// ---------------------------------------------------------------------------
describe("F1 Mandant, Unternehmen, Benutzer und Rollen", () => {
  it("AK1: Ein Benutzer sieht nur Unternehmen, für die er eine Rolle hat", async () => {
    const sicht = (w: Absender) => rebell.als(w, "api", (trx) => trx.selectFrom("rebell.unternehmen").select("id").execute());
    const inhaberA = (await sicht(a.inhaber)).map((r) => r.id);
    expect(inhaberA).toEqual(expect.arrayContaining([a.u1, a.u2]));
    expect(inhaberA).not.toContain(b.u1);
    expect((await sicht(a.lesend)).map((r) => r.id)).toEqual([a.u1]);
    expect((await sicht(a.buchhalter)).map((r) => r.id).sort()).toEqual([a.u1, a.u2].sort());
  });

  it("AK1: Buchungen, Konten und Protokoll anderer Unternehmen bleiben unsichtbar", async () => {
    await rebell.als(a.inhaber, "api", (trx, k) => buchungErfassen(trx, k, { ...einfach(a), buchen: true }));
    const zaehle = (w: Absender, tabelle: "rebell.buchung" | "rebell.konto" | "rebell.aenderung") =>
      rebell.als(w, "api", async (trx) => {
        const r = await trx.selectFrom(tabelle).select(({ fn }) => fn.countAll<string>().as("n")).executeTakeFirstOrThrow();
        return Number(r.n);
      });
    expect(await zaehle(b.inhaber, "rebell.buchung")).toBe(0);
    for (const tab of ["rebell.buchung", "rebell.konto", "rebell.aenderung"] as const) {
      const alle = await zaehle(a.inhaber, tab);
      const nurLesend = await zaehle(a.lesend, tab);
      expect(nurLesend).toBeLessThanOrEqual(alle);
    }
    const kontenLesend = await rebell.als(a.lesend, "api", (trx) => trx.selectFrom("rebell.konto").select("unternehmen_id").distinct().execute());
    expect(kontenLesend.map((r) => r.unternehmen_id)).toEqual([a.u1]);
  });

  it("AK2: Fremder Mandant bleibt gesperrt, auch wenn der Programmcode die Prüfung vergisst", async () => {
    // Direkt in der Datenbank mit der Rolle der API: B liest gezielt A, ohne jede Prüfung der Anwendung.
    const ergebnis = await roh(b.inhaber, async (c) => ({
      unternehmen: (await c.query("select * from rebell.unternehmen where id = $1", [a.u1])).rowCount,
      konten: (await c.query("select * from rebell.konto where unternehmen_id = $1", [a.u1])).rowCount,
      buchungen: (await c.query("select * from rebell.buchung where mandant_id = $1", [a.mandant])).rowCount,
      benutzer: (await c.query("select * from rebell.benutzer where mandant_id = $1", [a.mandant])).rowCount,
      protokoll: (await c.query("select * from rebell.aenderung where mandant_id = $1", [a.mandant])).rowCount,
      mandant: (await c.query("select * from rebell.mandant where id = $1", [a.mandant])).rowCount,
    }));
    expect(ergebnis).toEqual({ unternehmen: 0, konten: 0, buchungen: 0, benutzer: 0, protokoll: 0, mandant: 0 });
  });

  it("AK2: Schreiben in einen fremden Mandanten scheitert direkt in der Datenbank", async () => {
    await expect(
      roh(b.inhaber, (c) =>
        c.query("insert into rebell.buchung (mandant_id, unternehmen_id, datum, erfasst_von) values ($1, $2, '2026-03-01', 'x')", [a.mandant, a.u1]),
      ),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      roh(b.inhaber, (c) => c.query("update rebell.konto set gesperrt = true where unternehmen_id = $1", [a.u1]).then((r) => r.rowCount)),
    ).resolves.toBe(0);
  });

  it("AK2: Ohne gesetzten Kontext sieht die API-Rolle gar nichts", async () => {
    const c = await t.api.connect();
    try {
      const r = await c.query("select count(*)::int as n from rebell.unternehmen");
      expect(r.rows[0].n).toBe(0);
      const k = await c.query("select count(*)::int as n from rebell.konto");
      expect(k.rows[0].n).toBe(0);
    } finally {
      c.release();
    }
  });

  it("AK3: Die Rolle Lesend kann nichts schreiben, weder über die Anwendung noch direkt", async () => {
    expect(await fehlerCode(rebell.als(a.lesend, "api", (trx, k) => buchungErfassen(trx, k, einfach(a))))).toBe("keine_berechtigung");
    await expect(
      roh(a.lesend, (c) =>
        c.query("insert into rebell.buchung (mandant_id, unternehmen_id, datum, erfasst_von) values ($1, $2, '2026-03-01', 'x')", [a.mandant, a.u1]),
      ),
    ).rejects.toMatchObject({ code: "42501" });
    const geaendert = await roh(a.lesend, async (c) => (await c.query("update rebell.konto set gesperrt = true where unternehmen_id = $1", [a.u1])).rowCount);
    expect(geaendert).toBe(0);
    // Buchhalter mit Rolle Lesend für u2
    expect(
      await fehlerCode(
        rebell.als(a.buchhalter, "api", (trx, k) =>
          buchungErfassen(trx, k, { ...einfach(a), unternehmenId: a.u2 }),
        ),
      ),
    ).toBe("keine_berechtigung");
  });

  it("AK3: Nur Inhaber verwalten Benutzer und Berechtigungen", async () => {
    await expect(
      roh(a.buchhalter, (c) =>
        c.query("insert into rebell.berechtigung (mandant_id, benutzer_id, unternehmen_id, rolle) values ($1, $2, $3, 'inhaber')", [
          a.mandant,
          (a.buchhalter as { benutzerId: string }).benutzerId,
          a.u1,
        ]),
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("AK4: Ein neuer API-Schlüssel erzeugt standardmässig nur Entwürfe", async () => {
    const schluessel = "rbl_test_" + Math.random().toString(36).slice(2);
    await rebell.als(a.inhaber, "api", async (trx, k) => {
      const s = await trx
        .insertInto("rebell.api_schluessel")
        .values({ mandant_id: k.mandantId, bezeichnung: "Test", praefix: schluessel.slice(0, 8), hash: schluesselHash(schluessel) })
        .returning(["id", "direkt_buchen"])
        .executeTakeFirstOrThrow();
      expect(s.direkt_buchen).toBe(false);
      await trx.insertInto("rebell.api_schluessel_berechtigung").values({ mandant_id: k.mandantId, api_schluessel_id: s.id, unternehmen_id: a.u1, rolle: "buchhalter" }).execute();
    });
    const sch: Absender = { typ: "api_schluessel", schluessel };
    const entwurf = await rebell.als(sch, "api", (trx, k) => buchungErfassen(trx, k, einfach(a)));
    expect(entwurf.buchung.status).toBe("entwurf");
    expect(await fehlerCode(rebell.als(sch, "api", (trx, k) => buchungErfassen(trx, k, { ...einfach(a), buchen: true })))).toBe("keine_berechtigung");
    expect(await fehlerCode(rebell.als(sch, "api", (trx, k) => buchungBuchen(trx, k, entwurf.buchung.id)))).toBe("keine_berechtigung");
    // Der Inhaber gibt frei
    const gebucht = await rebell.als(a.inhaber, "api", (trx, k) => buchungBuchen(trx, k, entwurf.buchung.id));
    expect(gebucht.status).toBe("gebucht");
    // Schlüssel ohne Recht auf u2 sieht u2 nicht
    expect(await fehlerCode(rebell.als(sch, "api", (trx, k) => kontenListe(trx, k, a.u2)))).toBe("keine_berechtigung");
  });

  it("Unbekannter oder widerrufener Schlüssel wird abgewiesen", async () => {
    expect(await fehlerCode(rebell.als({ typ: "api_schluessel", schluessel: "falsch" }, "api", async () => 1))).toBe("nicht_angemeldet");
  });
});

// ---------------------------------------------------------------------------
describe("F2 Kontenplan und MWST-Codes", () => {
  it("AK1: Kontenplan und MWST-Codes stehen in unter 5 Sekunden bereit", async () => {
    const start = performance.now();
    const u = await rebell.als(a.inhaber, "api", (trx, k) =>
      unternehmenAnlegen(trx, k, { name: "Schnell AG", rechtsform: "ag", kontenplan: "vollstaendig", mwstMethode: "effektiv" }),
    );
    const dauer = performance.now() - start;
    expect(dauer).toBeLessThan(5000);
    const anzahl = await rebell.als(a.inhaber, "api", async (trx) => ({
      konten: (await trx.selectFrom("rebell.konto").select("id").where("unternehmen_id", "=", u).execute()).length,
      codes: (await trx.selectFrom("rebell.mwst_code").select("id").where("unternehmen_id", "=", u).execute()).length,
    }));
    expect(anzahl.konten).toBe(kontenFuer("ag", "vollstaendig").length);
    expect(anzahl.codes).toBeGreaterThan(10);
  });

  it("AK2: Die Satztabelle liefert für jedes Datum ab 1.1.2018 den richtigen Satz", async () => {
    const satz = (art: string, datum: string) =>
      t.api.query("select rebell.mwst_satz_am($1, $2::date)::text as p", [art, datum]).then((r) => r.rows[0].p);
    const faelle: [string, string, string][] = [
      ["normal", "2018-01-01", "7.70"],
      ["normal", "2023-12-31", "7.70"],
      ["normal", "2024-01-01", "8.10"],
      ["normal", "2026-12-06", "8.10"],
      ["reduziert", "2019-06-30", "2.50"],
      ["reduziert", "2024-01-01", "2.60"],
      ["beherbergung", "2020-02-29", "3.70"],
      ["beherbergung", "2027-07-12", "3.80"],
    ];
    for (const [art, datum, erwartet] of faelle) expect(await satz(art, datum), `${art} ${datum}`).toBe(erwartet);
  });

  it("Grenze: Sätze werden nie überschrieben", async () => {
    const c = await t.admin.connect();
    try {
      await expect(c.query("update rebell.mwst_satz set prozent = 9 where satzart = 'normal'")).rejects.toMatchObject({ message: "stammdaten_unveraenderbar" });
      await expect(c.query("delete from rebell.mwst_satz")).rejects.toMatchObject({ message: "stammdaten_unveraenderbar" });
    } finally {
      c.release();
    }
    await expect(t.api.query("insert into rebell.mwst_satz values ('normal', '2030-01-01', 9, 'x')")).rejects.toMatchObject({ code: "42501" });
  });

  it("AK3: Konto mit Bewegungen lässt sich nicht löschen, nur sperren", async () => {
    await rebell.als(a.inhaber, "api", (trx, k) => buchungErfassen(trx, k, { ...einfach(a), buchen: true }));
    expect(
      await fehlerCode(rebell.als(a.inhaber, "api", (trx) => trx.deleteFrom("rebell.konto").where("id", "=", a.konto["6500"]!).execute())),
    ).toBe("konto_hat_bewegungen");
    await rebell.als(a.inhaber, "api", (trx) => trx.updateTable("rebell.konto").set({ gesperrt: true }).where("id", "=", a.konto["6500"]!).execute());
    expect(await fehlerCode(rebell.als(a.inhaber, "api", (trx, k) => buchungErfassen(trx, k, { ...einfach(a), buchen: true })))).toBe("konto_gesperrt");
    await rebell.als(a.inhaber, "api", (trx) => trx.updateTable("rebell.konto").set({ gesperrt: false }).where("id", "=", a.konto["6500"]!).execute());
    // Konto ohne Bewegungen lässt sich löschen
    await rebell.als(a.inhaber, "api", (trx) => trx.deleteFrom("rebell.konto").where("id", "=", a.konto["1060"]!).execute());
  });

  it("AK4 (Entscheid Reto): Wahl vollständig oder schlank, danach Konten aus dem Rahmen ergänzen", async () => {
    const schlank = await rebell.als(a.inhaber, "api", (trx, k) => kontenListe(trx, k, a.u2));
    expect(schlank.length).toBe(kontenFuer("einzelfirma", "schlank").length);
    expect(schlank.map((k) => k.nummer)).toContain("2850"); // Privat bei Einzelfirma
    expect(schlank.map((k) => k.nummer)).not.toContain("2979"); // Kapitalgesellschaft
    const n = await rebell.als(a.inhaber, "api", (trx, k) => kontenErgaenzen(trx, k, a.u2, ["1500", "6260", "1000"]));
    expect(n).toBe(2);
    // eigenes Konto anlegen
    await rebell.als(a.inhaber, "api", (trx, k) =>
      trx.insertInto("rebell.konto").values({ mandant_id: k.mandantId, unternehmen_id: a.u2, nummer: "6575", bezeichnung: JSON.stringify({ de: "Software-Abos" }), art: "aufwand", gruppe: null, sammelkonto: null, mwst_code_id: null }).execute(),
    );
  });
});

// ---------------------------------------------------------------------------
describe("F3 Buchen über die API", () => {
  it("AK1: Gebuchte Buchungen sind immer ausgeglichen, auch direkt in der Datenbank", async () => {
    // Die Anwendung prüft vorher (10 000 Zufallsfälle im Paket domain); hier: die Datenbank lehnt selbst ab
    const id = await roh(a.inhaber, async (c) => {
      const r = await c.query("insert into rebell.buchung (mandant_id, unternehmen_id, datum, erfasst_von) values ($1, $2, '2026-03-02', 'roh') returning id", [a.mandant, a.u1]);
      const bid = r.rows[0].id;
      await c.query("insert into rebell.buchungszeile (mandant_id, unternehmen_id, buchung_id, zeile, konto_id, seite, betrag) values ($1,$2,$3,1,$4,'S',100.00),($1,$2,$3,2,$5,'H',99.95)", [a.mandant, a.u1, bid, a.konto["6500"], a.konto["1000"]]);
      try {
        await c.query("update rebell.buchung set status = 'gebucht' where id = $1", [bid]);
        return "gebucht";
      } catch (e) {
        return (e as Error).message;
      }
    });
    expect(id).toBe("soll_ungleich_haben");
    expect(await fehlerCode(rebell.als(a.inhaber, "api", (trx, k) => buchungErfassen(trx, k, { ...einfach(a), zeilen: [einfach(a).zeilen[0]!, { ...einfach(a).zeilen[1]!, betrag: "99.99" }], buchen: true })))).toBe("soll_ungleich_haben");
  });

  it("AK1: Eine Buchung kann nicht gleich als gebucht eingefügt werden", async () => {
    await expect(
      roh(a.inhaber, (c) => c.query("insert into rebell.buchung (mandant_id, unternehmen_id, datum, erfasst_von, status, belegnummer) values ($1, $2, '2026-03-02', 'roh', 'gebucht', 999)", [a.mandant, a.u1])),
    ).rejects.toMatchObject({ message: "buchung_unveraenderbar" });
  });

  it("AK2: Derselbe Idempotenz-Schlüssel ergibt immer dieselbe Buchung, nie zwei", async () => {
    const e = { ...einfach(a, "42.00"), buchen: true, idempotenzSchluessel: "idem-1" };
    const erste = await rebell.als(a.inhaber, "api", (trx, k) => buchungErfassen(trx, k, e));
    const ergebnisse = await Promise.all(
      Array.from({ length: 20 }, () => rebell.als(a.inhaber, "api", (trx, k) => buchungErfassen(trx, k, e))),
    );
    for (const r of ergebnisse) {
      expect(r.buchung.id).toBe(erste.buchung.id);
      expect(r.wiederholt).toBe(true);
    }
    const anzahl = await rebell.als(a.inhaber, "api", (trx) =>
      trx.selectFrom("rebell.buchung").select("id").where("idempotenz_schluessel", "=", "idem-1").execute(),
    );
    expect(anzahl).toHaveLength(1);
    expect(await fehlerCode(rebell.als(a.inhaber, "api", (trx, k) => buchungErfassen(trx, k, { ...e, text: "anders" })))).toBe("idempotenz_konflikt");
  });

  it("AK2: Gleichzeitige Erstaufrufe mit neuem Schlüssel erzeugen genau eine Buchung", async () => {
    const e = { ...einfach(a, "7.00"), buchen: true, idempotenzSchluessel: "idem-gleichzeitig" };
    const ergebnisse = await Promise.allSettled(
      Array.from({ length: 10 }, () => rebell.als(a.inhaber, "api", (trx, k) => buchungErfassen(trx, k, e))),
    );
    const ok = ergebnisse.filter((r) => r.status === "fulfilled");
    expect(ok.length).toBeGreaterThan(0);
    const anzahl = await rebell.als(a.inhaber, "api", (trx) =>
      trx.selectFrom("rebell.buchung").select("id").where("idempotenz_schluessel", "=", "idem-gleichzeitig").execute(),
    );
    expect(anzahl).toHaveLength(1);
  });

  it("AK3: Belegnummern sind lückenlos und werden erst beim Buchen vergeben, auch bei 50 gleichzeitigen Buchungen", async () => {
    const u = await rebell.als(a.inhaber, "api", async (trx, k) => {
      const u = await unternehmenAnlegen(trx, k, { name: "Nummern GmbH", rechtsform: "gmbh", kontenplan: "schlank" });
      await geschaeftsjahrEroeffnen(trx, k, u, "2026-01-01");
      return u;
    });
    const konten = Object.fromEntries((await rebell.als(a.inhaber, "api", (trx, k) => kontenListe(trx, k, u))).map((kt) => [kt.nummer, kt.id]));
    const entwurf = await rebell.als(a.inhaber, "api", (trx, k) =>
      buchungErfassen(trx, k, { unternehmenId: u, datum: "2026-04-01", zeilen: [{ kontoId: konten["6500"]!, seite: "S", betrag: "1.00" }, { kontoId: konten["1000"]!, seite: "H", betrag: "1.00" }] }),
    );
    expect(entwurf.buchung.belegnummer).toBeNull();
    // 50 gleichzeitig, davon 10 absichtlich fehlerhaft (unausgeglichen): sie dürfen keine Nummer verbrauchen
    const laeufe = await Promise.allSettled(
      Array.from({ length: 50 }, (_, i) =>
        rebell.als(a.inhaber, "api", (trx, k) =>
          buchungErfassen(trx, k, {
            unternehmenId: u,
            datum: "2026-04-02",
            buchen: true,
            zeilen: [
              { kontoId: konten["6500"]!, seite: "S", betrag: "10.00" },
              { kontoId: konten["1000"]!, seite: "H", betrag: i % 5 === 0 ? "9.00" : "10.00" },
            ],
          }),
        ),
      ),
    );
    expect(laeufe.filter((l) => l.status === "fulfilled")).toHaveLength(40);
    await rebell.als(a.inhaber, "api", (trx, k) => buchungBuchen(trx, k, entwurf.buchung.id));
    const nummern = await rebell.als(a.inhaber, "api", async (trx) =>
      (await trx.selectFrom("rebell.buchung").select("belegnummer").where("unternehmen_id", "=", u).where("status", "!=", "entwurf").execute())
        .map((r) => Number(r.belegnummer))
        .sort((x, y) => x - y),
    );
    expect(nummern).toEqual(Array.from({ length: 41 }, (_, i) => i + 1));
  });

  it("AK4: Gebuchte Buchungen lassen sich weder ändern noch löschen, auch nicht direkt in der Datenbank", async () => {
    const g = await rebell.als(a.inhaber, "api", (trx, k) => buchungErfassen(trx, k, { ...einfach(a), buchen: true }));
    const id = g.buchung.id;
    expect(await fehlerCode(rebell.als(a.inhaber, "api", (trx, k) => entwurfAendern(trx, k, id, { text: "neu" })))).toBe("buchung_unveraenderbar");
    expect(await fehlerCode(rebell.als(a.inhaber, "api", (trx, k) => entwurfLoeschen(trx, k, id)))).toBe("buchung_unveraenderbar");
    const versuche = [
      "update rebell.buchung set text = 'x' where id = $1",
      "update rebell.buchung set datum = '2026-03-16' where id = $1",
      "update rebell.buchung set status = 'entwurf', belegnummer = null where id = $1",
      "delete from rebell.buchung where id = $1",
      "update rebell.buchungszeile set betrag = 1 where buchung_id = $1",
      "delete from rebell.buchungszeile where buchung_id = $1",
      "update rebell.buchung set status = 'storniert' where id = $1",
    ];
    for (const v of versuche) {
      await expect(roh(a.inhaber, (c) => c.query(v, [id])), v).rejects.toMatchObject({ message: "buchung_unveraenderbar" });
    }
    // auch der Eigentümer der Datenbank kommt nicht daran vorbei (ausser mit bewusst abgeschalteten Auslösern)
    await expect(t.admin.query("update rebell.buchungszeile set betrag = 1 where buchung_id = $1", [id])).rejects.toMatchObject({ message: "buchung_unveraenderbar" });
  });

  it("AK4: Entwürfe dürfen geändert und gelöscht werden", async () => {
    const e = await rebell.als(a.buchhalter, "api", (trx, k) => buchungErfassen(trx, k, einfach(a)));
    const geaendert = await rebell.als(a.buchhalter, "api", (trx, k) =>
      entwurfAendern(trx, k, e.buchung.id, { text: "korrigiert", zeilen: einfach(a, "55.50").zeilen }),
    );
    expect(geaendert.text).toBe("korrigiert");
    expect(geaendert.zeilen.map((z) => z.betrag)).toEqual(["55.50", "55.50"]);
    await rebell.als(a.buchhalter, "api", (trx, k) => entwurfLoeschen(trx, k, e.buchung.id));
    expect(await fehlerCode(rebell.als(a.buchhalter, "api", (trx, k) => buchungLesen(trx, k, e.buchung.id)))).toBe("nicht_gefunden");
  });

  it("AK5: Storno mit Datum der Originalbuchung; bei abgeschlossener Periode nur mit Datum in offener Periode", async () => {
    const g = await rebell.als(a.inhaber, "api", (trx, k) => buchungErfassen(trx, k, { ...einfach(a, "80.00", "2026-01-20"), buchen: true }));
    const g2 = await rebell.als(a.inhaber, "api", (trx, k) => buchungErfassen(trx, k, { ...einfach(a, "30.00", "2026-01-21"), buchen: true }));
    // Standard: Datum der Originalbuchung
    const s = await rebell.als(a.inhaber, "api", (trx, k) => buchungStornieren(trx, k, g.buchung.id));
    expect(s.datum).toBe("2026-01-20");
    expect(s.stornoVon).toBe(g.buchung.id);
    expect(s.zeilen.map((z) => [z.kontoNummer, z.seite, z.betrag])).toEqual([
      ["6500", "H", "80.00"],
      ["1000", "S", "80.00"],
    ]);
    const orig = await rebell.als(a.inhaber, "api", (trx, k) => buchungLesen(trx, k, g.buchung.id));
    expect(orig.status).toBe("storniert");
    expect(orig.storniertDurch).toBe(s.id);
    // zweimal stornieren geht nicht, Storno stornieren auch nicht
    expect(await fehlerCode(rebell.als(a.inhaber, "api", (trx, k) => buchungStornieren(trx, k, g.buchung.id)))).toBe("buchung_nicht_stornierbar");
    expect(await fehlerCode(rebell.als(a.inhaber, "api", (trx, k) => buchungStornieren(trx, k, s.id)))).toBe("buchung_nicht_stornierbar");
    // Januar abschliessen: Storno mit Originaldatum scheitert, mit Datum im März geht es
    await rebell.als(a.inhaber, "api", (trx, k) => periodeAbschliessen(trx, k, a.u1, "2026-01-01"));
    expect(await fehlerCode(rebell.als(a.inhaber, "api", (trx, k) => buchungStornieren(trx, k, g2.buchung.id)))).toBe("periode_abgeschlossen");
    const s2 = await rebell.als(a.inhaber, "api", (trx, k) => buchungStornieren(trx, k, g2.buchung.id, { datum: "2026-03-31" }));
    expect(s2.datum).toBe("2026-03-31");
    // Saldo Januar: das erste Storno hebt im Januar auf, das zweite wirkt erst im März
    const saldo = await rebell.als(a.inhaber, "api", (trx, k) => kontoSaldo(trx, k, a.u1, "6500", "2026-01-31"));
    expect(saldo.saldo).toBe("30.00");
  });

  it("Grenze: keine Buchung in eine abgeschlossene Periode oder ohne Periode", async () => {
    expect(await fehlerCode(rebell.als(a.inhaber, "api", (trx, k) => buchungErfassen(trx, k, { ...einfach(a, "5.00", "2026-01-10"), buchen: true })))).toBe("periode_abgeschlossen");
    expect(await fehlerCode(rebell.als(a.inhaber, "api", (trx, k) => buchungErfassen(trx, k, { ...einfach(a, "5.00", "2025-12-31"), buchen: true })))).toBe("keine_periode");
    // Abgeschlossene Periode bleibt abgeschlossen
    await expect(roh(a.inhaber, (c) => c.query("update rebell.periode set status = 'offen' where unternehmen_id = $1 and beginn = '2026-01-01'", [a.u1]))).rejects.toMatchObject({ message: "periode_abgeschlossen" });
  });

  it("Periodenabschluss in Sprint 1 nur durch den Inhaber", async () => {
    expect(await fehlerCode(rebell.als(a.buchhalter, "api", (trx, k) => periodeAbschliessen(trx, k, a.u1, "2026-02-01")))).toBe("keine_berechtigung");
  });

  it("Konten anderer Unternehmen können nicht bebucht werden", async () => {
    const fremd = await rebell.als(a.inhaber, "api", (trx, k) => kontenListe(trx, k, a.u2));
    const kasseU2 = fremd.find((kt) => kt.nummer === "1000")!.id;
    expect(
      await fehlerCode(rebell.als(a.inhaber, "api", (trx, k) => buchungErfassen(trx, k, { ...einfach(a), zeilen: [einfach(a).zeilen[0]!, { ...einfach(a).zeilen[1]!, kontoId: kasseU2 }] }))),
    ).toBe("konto_fremd");
  });
});

// ---------------------------------------------------------------------------
describe("F4 Änderungsprotokoll", () => {
  it("AK1: Jede schreibende Handlung steht mit Absender, Weg und Vorher/Nachher im Protokoll", async () => {
    const e = await rebell.als(a.buchhalter, "mcp", (trx, k) => buchungErfassen(trx, k, einfach(a, "12.30")));
    await rebell.als(a.buchhalter, "api", (trx, k) => entwurfAendern(trx, k, e.buchung.id, { text: "geändert" }));
    await rebell.als(a.inhaber, "oberflaeche", (trx, k) => buchungBuchen(trx, k, e.buchung.id));
    const p = await rebell.als(a.lesend, "api", (trx, k) => protokollBuchung(trx, k, e.buchung.id));
    const kopf = p.filter((x) => x.tabelle === "buchung");
    expect(kopf.map((x) => [x.aktion, x.weg, x.absender.id])).toEqual([
      ["anlegen", "mcp", (a.buchhalter as { benutzerId: string }).benutzerId],
      ["aendern", "api", (a.buchhalter as { benutzerId: string }).benutzerId],
      ["aendern", "oberflaeche", (a.inhaber as { benutzerId: string }).benutzerId],
    ]);
    expect((kopf[1]!.vorher as { text: string }).text).toBe("Büromaterial bar");
    expect((kopf[1]!.nachher as { text: string }).text).toBe("geändert");
    expect((kopf[2]!.nachher as { status: string }).status).toBe("gebucht");
    expect(p.filter((x) => x.tabelle === "buchungszeile" && x.aktion === "anlegen")).toHaveLength(2);
  });

  it("AK1: Schreiben ohne Absender ist unmöglich", async () => {
    await expect(
      t.admin.query("insert into rebell.mandant (name) values ('ohne Absender')"),
    ).rejects.toMatchObject({ message: "absender_fehlt" });
  });

  it("AK1: Protokoll speichert keine Schlüssel-Prüfwerte", async () => {
    const r = await t.admin.query("select count(*)::int as n from rebell.aenderung where tabelle = 'api_schluessel' and (nachher ? 'hash' or vorher ? 'hash')");
    expect(r.rows[0].n).toBe(0);
  });

  it("AK2: Das Protokoll lässt sich weder ändern noch löschen, auch nicht direkt in der Datenbank", async () => {
    await expect(roh(a.inhaber, (c) => c.query("update rebell.aenderung set weg = 'x'").then((r) => r.rowCount))).rejects.toMatchObject({ code: "42501" });
    await expect(roh(a.inhaber, (c) => c.query("delete from rebell.aenderung"))).rejects.toMatchObject({ code: "42501" });
    await expect(roh(a.inhaber, (c) => c.query("insert into rebell.aenderung (tabelle, datensatz_id, aktion, absender_typ, absender_id, weg) values ('x','x','anlegen','system','x','system')"))).rejects.toMatchObject({ code: "42501" });
    // auch der Eigentümer nicht
    await expect(t.admin.query("update rebell.aenderung set weg = 'x'")).rejects.toMatchObject({ message: "protokoll_unveraenderbar" });
    await expect(t.admin.query("delete from rebell.aenderung")).rejects.toMatchObject({ message: "protokoll_unveraenderbar" });
    await expect(t.admin.query("truncate rebell.aenderung")).rejects.toMatchObject({ message: "protokoll_unveraenderbar" });
  });

  it("AK3: Das Protokoll ist nur für Berechtigte lesbar", async () => {
    const e = await rebell.als(a.inhaber, "api", (trx, k) => buchungErfassen(trx, k, einfach(a, "1.10")));
    expect(await fehlerCode(rebell.als(b.inhaber, "api", (trx, k) => protokollBuchung(trx, k, e.buchung.id)))).toBe("nicht_gefunden");
  });
});

// Typen nur für den Compiler
export type { Kontext, Trx };
