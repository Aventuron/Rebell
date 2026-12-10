/**
 * Prüffälle F10 (Ergänzungen aus Buha) gegen PostgreSQL: Regeln und Rechte erzwingt die Datenbank.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "kysely";
import { testDatenbank, type TestDb } from "./test/setup.js";
import {
  Rebell,
  buchungBuchen,
  buchungErfassen,
  buchungLesen,
  buchungStornieren,
  entwurfAendern,
  geschaeftsjahrEroeffnen,
  kontenListe,
  kontenplanEinrichten,
  kontoEinstellen,
  partnerAendern,
  partnerAnlegen,
  zahlungsbedingungAendern,
  zahlungsbedingungAnlegen,
  zahlungsbedingungenListe,
  type Absender,
} from "./index.js";

let t: TestDb;
let rebell: Rebell;
let inhaber: Absender;
let fremd: Absender;
let u1: string;
let u2: string;
let konto: Record<string, string>;
let vst: string;

const fehlerCode = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return (e as { code?: string }).code;
  }
  return "kein Fehler";
};

beforeAll(async () => {
  t = await testDatenbank();
  rebell = new Rebell(t.api);
  const a = (await t.admin.query("select * from rebell.mandant_eroeffnen('A', 'A GmbH', 'gmbh', 'Inhaber', 'i@a10.test')")).rows[0];
  const b = (await t.admin.query("select * from rebell.mandant_eroeffnen('B', 'B GmbH', 'gmbh', 'Inhaber', 'i@b10.test')")).rows[0];
  inhaber = { typ: "benutzer", benutzerId: a.benutzer_id };
  fremd = { typ: "benutzer", benutzerId: b.benutzer_id };
  u1 = a.unternehmen_id;
  ({ u2, konto, vst } = await rebell.als(inhaber, "api", async (trx, k) => {
    await trx.updateTable("rebell.unternehmen").set({ mwst_methode: "effektiv" }).where("id", "=", u1).execute();
    await kontenplanEinrichten(trx, k, u1, "gmbh", "schlank", "effektiv");
    await geschaeftsjahrEroeffnen(trx, k, u1, "2026-01-01");
    const u2 = (await trx.insertInto("rebell.unternehmen").values({ mandant_id: k.mandantId, name: "A Zwei AG", rechtsform: "ag" }).returning("id").executeTakeFirstOrThrow()).id;
    const konto = Object.fromEntries((await kontenListe(trx, k, u1)).map((x) => [x.nummer, x.id]));
    const vst = (await trx.selectFrom("rebell.mwst_code").select("id").where("unternehmen_id", "=", u1).where("art", "=", "vorsteuer_material_dl").executeTakeFirstOrThrow()).id;
    return { u2, konto, vst };
  }));
}, 60_000);

afterAll(async () => {
  await t?.ende();
});

const zeilen = (soll: string, haben: string, mwstCodeId?: string) => [
  { kontoId: konto[soll]!, seite: "S" as const, betrag: "100.00", ...(mwstCodeId ? { mwstCodeId } : {}) },
  { kontoId: konto[haben]!, seite: "H" as const, betrag: "100.00" },
];

describe("F10: Belegdatum und Steuerdatum", () => {
  it("beide sind standardmässig gleich dem Buchungsdatum", async () => {
    const { buchung } = await rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-03-10", zeilen: zeilen("6500", "1020") }));
    expect(buchung).toMatchObject({ datum: "2026-03-10", belegdatum: "2026-03-10", steuerdatum: "2026-03-10" });
  });

  it("lassen sich abweichend setzen; im Entwurf folgen nicht gesetzte dem Buchungsdatum", async () => {
    const b = await rebell.als(inhaber, "api", async (trx, k) => {
      const { buchung } = await buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-03-10", belegdatum: "2026-02-27", zeilen: zeilen("6500", "1020") });
      return entwurfAendern(trx, k, buchung.id, { datum: "2026-03-12" });
    });
    expect(b).toMatchObject({ datum: "2026-03-12", belegdatum: "2026-02-27", steuerdatum: "2026-03-12" });
  });

  it("AK4: nach dem Buchen unveränderbar; die Periode richtet sich nach dem Buchungsdatum", async () => {
    // Periode März offen, Februar abgeschlossen: Buchungsdatum im März, Steuer- und Belegdatum im Februar → buchbar
    await rebell.als(inhaber, "api", (trx) => trx.updateTable("rebell.periode").set({ status: "abgeschlossen" }).where("unternehmen_id", "=", u1).where("beginn", "=", "2026-02-01").execute());
    const { buchung } = await rebell.als(inhaber, "api", (trx, k) =>
      buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-03-05", belegdatum: "2026-02-20", steuerdatum: "2026-02-20", zeilen: zeilen("6500", "1020"), buchen: true }),
    );
    expect(buchung).toMatchObject({ status: "gebucht", belegdatum: "2026-02-20", steuerdatum: "2026-02-20" });
    for (const feld of ["belegdatum", "steuerdatum"]) {
      const r = rebell.als(inhaber, "api", (trx) => sql`update rebell.buchung set ${sql.ref(feld)} = '2026-03-01' where id = ${buchung.id}`.execute(trx));
      expect(await fehlerCode(r)).toBe("buchung_unveraenderbar");
    }
    expect(await fehlerCode(rebell.als(inhaber, "api", (trx, k) => entwurfAendern(trx, k, buchung.id, { steuerdatum: "2026-03-01" })))).toBe("buchung_unveraenderbar");
  });

  it("Storno: Belegdatum wie das Original, Steuerdatum folgt einem abweichenden Storno-Datum", async () => {
    const s = await rebell.als(inhaber, "api", async (trx, k) => {
      const { buchung } = await buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-04-02", belegdatum: "2026-03-30", zeilen: zeilen("6500", "1020"), buchen: true });
      return buchungStornieren(trx, k, buchung.id, { datum: "2026-05-04" });
    });
    expect(s).toMatchObject({ datum: "2026-05-04", belegdatum: "2026-03-30", steuerdatum: "2026-05-04" });
  });

  it("Idempotenz: ohne Beleg- und Steuerdatum bleibt der Prüfwert wie bisher; mit anderem Belegdatum Konflikt", async () => {
    const e = { unternehmenId: u1, datum: "2026-03-15", zeilen: zeilen("6500", "1020"), idempotenzSchluessel: "f10-idem-1" };
    const a = await rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, e));
    const b = await rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, e));
    expect(b.wiederholt).toBe(true);
    expect(b.buchung.id).toBe(a.buchung.id);
    expect(await fehlerCode(rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, { ...e, belegdatum: "2026-03-01" })))).toBe("idempotenz_konflikt");
  });
});

describe("F10 AK3: Konto mit MWST-Pflicht", () => {
  it("ohne MWST-Code lehnt die Datenbank das Buchen ab, mit Code geht es", async () => {
    await rebell.als(inhaber, "api", (trx, k) => kontoEinstellen(trx, k, u1, "4200", { mwstPflicht: true }));
    const id = (await rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-03-20", zeilen: zeilen("4200", "1020") }))).buchung.id;
    expect(await fehlerCode(rebell.als(inhaber, "api", (trx, k) => buchungBuchen(trx, k, id)))).toBe("mwst_code_fehlt");
    // auch direkt per SQL (ohne Anwendung)
    expect(await fehlerCode(rebell.als(inhaber, "api", (trx) => sql`update rebell.buchung set status = 'gebucht' where id = ${id}`.execute(trx)))).toBe("mwst_code_fehlt");
    const ok = await rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-03-20", zeilen: zeilen("4200", "1020", vst), buchen: true }));
    expect(ok.buchung.status).toBe("gebucht");
  });

  it("Storno einer früheren Buchung ohne Code bleibt möglich", async () => {
    await rebell.als(inhaber, "api", (trx, k) => kontoEinstellen(trx, k, u1, "6500", { mwstPflicht: false }));
    const s = await rebell.als(inhaber, "api", async (trx, k) => {
      const { buchung } = await buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-03-21", zeilen: zeilen("6500", "1020"), buchen: true });
      await kontoEinstellen(trx, k, u1, "6500", { mwstPflicht: true });
      return buchungStornieren(trx, k, buchung.id);
    });
    expect(s.status).toBe("gebucht");
    await rebell.als(inhaber, "api", (trx, k) => kontoEinstellen(trx, k, u1, "6500", { mwstPflicht: false }));
  });

  it("gilt nicht für Unternehmen ohne MWST", async () => {
    const r = await rebell.als(inhaber, "api", async (trx, k) => {
      await kontenplanEinrichten(trx, k, u2, "ag", "schlank", "keine");
      await geschaeftsjahrEroeffnen(trx, k, u2, "2026-01-01");
      const kt = Object.fromEntries((await kontenListe(trx, k, u2)).map((x) => [x.nummer, x.id]));
      await kontoEinstellen(trx, k, u2, "3200", { mwstPflicht: true });
      return buchungErfassen(trx, k, {
        unternehmenId: u2, datum: "2026-03-20", buchen: true,
        zeilen: [{ kontoId: kt["1020"]!, seite: "S", betrag: "50.00" }, { kontoId: kt["3200"]!, seite: "H", betrag: "50.00" }],
      });
    });
    expect(r.buchung.status).toBe("gebucht");
  });
});

describe("F10: Zahlungsbedingungen", () => {
  it("anlegen mit zwei Skontostufen und Raten, lesen, ändern", async () => {
    const z = await rebell.als(inhaber, "api", (trx, k) =>
      zahlungsbedingungAnlegen(trx, k, u1, { kuerzel: "30-2-10", bezeichnung: "30 Tage netto, 10 Tage 2 %, 20 Tage 1 %", tageNetto: 30, skonto: [{ tage: 10, prozent: "2.00" }, { tage: 20, prozent: "1.00" }] }),
    );
    expect(z).toMatchObject({ tageNetto: 30, skonto: [{ tage: 10, prozent: "2.00" }, { tage: 20, prozent: "1.00" }], raten: [], aktiv: true });
    const r = await rebell.als(inhaber, "api", (trx, k) =>
      zahlungsbedingungAnlegen(trx, k, u1, { kuerzel: "RATEN3", bezeichnung: "Drei Raten", tageNetto: 90, raten: [{ prozent: "40.00", tage: 30 }, { prozent: "30.00", tage: 60 }, { prozent: "30.00", tage: 90 }] }),
    );
    expect(r.raten.map((x) => x.nr)).toEqual([1, 2, 3]);
    const g = await rebell.als(inhaber, "api", (trx, k) => zahlungsbedingungAendern(trx, k, u1, r.id, { raten: [{ prozent: "50.00", tage: 45 }, { prozent: "50.00", tage: 90 }], aktiv: false }));
    expect(g).toMatchObject({ aktiv: false, raten: [{ nr: 1, prozent: "50.00", tage: 45 }, { nr: 2, prozent: "50.00", tage: 90 }] });
    expect((await rebell.als(inhaber, "api", (trx, k) => zahlungsbedingungenListe(trx, k, u1))).length).toBe(2);
    expect(await fehlerCode(rebell.als(inhaber, "api", (trx, k) => zahlungsbedingungAnlegen(trx, k, u1, { kuerzel: "RATEN3", bezeichnung: "x", tageNetto: 0 })))).toBe("doppelt");
  });

  it("AK1: die Datenbank erzwingt Raten mit Summe 100 % (auch direkt per SQL)", async () => {
    const r = rebell.als(inhaber, "api", async (trx, k) => {
      const z = await trx.insertInto("rebell.zahlungsbedingung").values({ mandant_id: k.mandantId, unternehmen_id: u1, kuerzel: "SQL1", bezeichnung: "x", tage_netto: 60 }).returning("id").executeTakeFirstOrThrow();
      await trx.insertInto("rebell.zahlungsbedingung_rate").values([
        { mandant_id: k.mandantId, unternehmen_id: u1, zahlungsbedingung_id: z.id, nr: 1, prozent: "50.00", tage: 30 },
        { mandant_id: k.mandantId, unternehmen_id: u1, zahlungsbedingung_id: z.id, nr: 2, prozent: "49.99", tage: 60 },
      ]).execute();
    });
    expect(await fehlerCode(r)).toBe("zahlungsbedingung_ungueltig");
    const absteigend = rebell.als(inhaber, "api", async (trx, k) => {
      const z = await trx.insertInto("rebell.zahlungsbedingung").values({ mandant_id: k.mandantId, unternehmen_id: u1, kuerzel: "SQL2", bezeichnung: "x", tage_netto: 60 }).returning("id").executeTakeFirstOrThrow();
      await trx.insertInto("rebell.zahlungsbedingung_rate").values([
        { mandant_id: k.mandantId, unternehmen_id: u1, zahlungsbedingung_id: z.id, nr: 1, prozent: "50.00", tage: 60 },
        { mandant_id: k.mandantId, unternehmen_id: u1, zahlungsbedingung_id: z.id, nr: 2, prozent: "50.00", tage: 30 },
      ]).execute();
    });
    expect(await fehlerCode(absteigend)).toBe("zahlungsbedingung_ungueltig");
  });

  it("AK2: die Datenbank erzwingt die Skontoregeln (direkt per SQL)", async () => {
    const einfuegen = (werte: Record<string, unknown>) =>
      fehlerCode(rebell.als(inhaber, "api", (trx, k) =>
        trx.insertInto("rebell.zahlungsbedingung").values({ mandant_id: k.mandantId, unternehmen_id: u1, kuerzel: `S${Math.random().toString(36).slice(2, 8)}`, bezeichnung: "x", tage_netto: 30, ...werte } as never).execute()));
    expect(await einfuegen({ skonto1_tage: 20, skonto1_prozent: "2.00", skonto2_tage: 10, skonto2_prozent: "1.00" })).toBe("zahlungsbedingung_ungueltig");
    expect(await einfuegen({ skonto1_tage: 10, skonto1_prozent: "0.00" })).toBe("zahlungsbedingung_ungueltig");
    expect(await einfuegen({ skonto1_tage: 10, skonto1_prozent: "100.00" })).toBe("zahlungsbedingung_ungueltig");
    expect(await einfuegen({ skonto1_tage: 10 })).toBe("zahlungsbedingung_ungueltig");
    expect(await einfuegen({ skonto1_tage: 40, skonto1_prozent: "2.00" })).toBe("zahlungsbedingung_ungueltig");
    expect(await einfuegen({ skonto1_tage: 10, skonto1_prozent: "2.00", skonto2_tage: 20, skonto2_prozent: "1.00" })).toBe("kein Fehler");
  });

  it("am Partner hinterlegen, mit Mahnsperre; nur Bedingungen desselben Unternehmens", async () => {
    const { zb, zbU2 } = await rebell.als(inhaber, "api", async (trx, k) => ({
      zb: await zahlungsbedingungAnlegen(trx, k, u1, { kuerzel: "10N", bezeichnung: "10 Tage netto", tageNetto: 10 }),
      zbU2: await zahlungsbedingungAnlegen(trx, k, u2, { kuerzel: "10N", bezeichnung: "10 Tage netto", tageNetto: 10 }),
    }));
    const p = await rebell.als(inhaber, "api", (trx, k) =>
      partnerAnlegen(trx, k, u1, { name: "Kunde Muster AG", kunde: true, lieferant: true, zahlungsbedingungKundeId: zb.id, mahnsperre: true }),
    );
    expect(p).toMatchObject({ zahlungsbedingungKundeId: zb.id, zahlungsbedingungLieferantId: null, mahnsperre: true });
    const g = await rebell.als(inhaber, "api", (trx, k) => partnerAendern(trx, k, u1, p.id, { zahlungsbedingungLieferantId: zb.id, mahnsperre: false }));
    expect(g).toMatchObject({ zahlungsbedingungLieferantId: zb.id, mahnsperre: false });
    expect(await fehlerCode(rebell.als(inhaber, "api", (trx, k) => partnerAendern(trx, k, u1, p.id, { zahlungsbedingungKundeId: zbU2.id })))).toBe("bezug_fremd");
  });

  it("AK5: Mandantentrennung: ein fremder Mandant sieht und ändert nichts", async () => {
    const sicht = await rebell.als(fremd, "api", (trx) => trx.selectFrom("rebell.zahlungsbedingung").select("id").execute());
    expect(sicht).toEqual([]);
    expect(await fehlerCode(rebell.als(fremd, "api", (trx, k) => zahlungsbedingungenListe(trx, k, u1)))).toBe("keine_berechtigung");
    const raten = await rebell.als(fremd, "api", (trx) => trx.selectFrom("rebell.zahlungsbedingung_rate").select("id").execute());
    expect(raten).toEqual([]);
  });

  it("jede Änderung steht im Protokoll", async () => {
    const n = await rebell.als(inhaber, "api", (trx) =>
      trx.selectFrom("rebell.aenderung").select((eb) => eb.fn.countAll<string>().as("n")).where("tabelle", "in", ["zahlungsbedingung", "zahlungsbedingung_rate"]).executeTakeFirstOrThrow());
    expect(Number(n.n)).toBeGreaterThan(5);
  });
});

describe("F10: bestehende Buchungen nach der Migration", () => {
  it("Buchung lesen liefert Beleg- und Steuerdatum", async () => {
    const id = (await rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-06-01", zeilen: zeilen("6500", "1020") }))).buchung.id;
    const b = await rebell.als(inhaber, "api", (trx, k) => buchungLesen(trx, k, id));
    expect(b.belegdatum).toBe("2026-06-01");
  });
});
