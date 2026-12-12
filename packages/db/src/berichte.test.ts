/**
 * Prüffälle F8 gegen PostgreSQL: Saldenliste, Bilanz und Erfolgsrechnung aus echten Buchungen,
 * inklusive Storno, Entwürfen (zählen nicht) und 10 000 Buchungen in einem Jahr (AK4: unter 2 Sekunden).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "kysely";
import { testDatenbank, type TestDb } from "./test/setup.js";
import { Rebell, bilanz, buchungErfassen, buchungStornieren, erfolgsrechnung, geschaeftsjahrEroeffnen, kontenListe, kontenplanEinrichten, saldenliste, unternehmenAendern, type Absender } from "./index.js";

let t: TestDb;
let rebell: Rebell;
let inhaber: Absender;
let fremd: Absender;
let u: string;
let konto: Record<string, string>;

beforeAll(async () => {
  t = await testDatenbank();
  rebell = new Rebell(t.api);
  const a = (await t.admin.query("select * from rebell.mandant_eroeffnen('F8', 'Bericht GmbH', 'gmbh', 'Inhaber', 'i@f8.test')")).rows[0];
  const b = (await t.admin.query("select * from rebell.mandant_eroeffnen('F8b', 'Fremd GmbH', 'gmbh', 'Inhaber', 'i@f8b.test')")).rows[0];
  inhaber = { typ: "benutzer", benutzerId: a.benutzer_id };
  fremd = { typ: "benutzer", benutzerId: b.benutzer_id };
  u = a.unternehmen_id;
  konto = await rebell.als(inhaber, "api", async (trx, k) => {
    await kontenplanEinrichten(trx, k, u, "gmbh", "vollstaendig", "effektiv");
    // Sprint 9: Buchungen auf Sammelkonten brauchen das aktivierte Nebenbuch
    await unternehmenAendern(trx, k, u, { debitorenAktiv: true, kreditorenAktiv: true });
    await geschaeftsjahrEroeffnen(trx, k, u, "2025-01-01");
    await geschaeftsjahrEroeffnen(trx, k, u, "2026-01-01");
    return Object.fromEntries((await kontenListe(trx, k, u)).map((x) => [x.nummer, x.id]));
  });
  const b2 = (soll: string, haben: string, betrag: string, datum: string, buchen = true) =>
    rebell.als(inhaber, "api", (trx, k) =>
      buchungErfassen(trx, k, { unternehmenId: u, datum, text: `${soll}/${haben}`, buchen, zeilen: [{ kontoId: konto[soll]!, seite: "S", betrag }, { kontoId: konto[haben]!, seite: "H", betrag }] }),
    );
  await b2("1020", "2800", "20000.00", "2025-01-05"); // Gründung
  await b2("1100", "3400", "50000.00", "2025-06-30"); // Erlös Vorjahr
  await b2("6000", "1020", "12000.00", "2025-12-31"); // Miete Vorjahr
  await b2("1020", "1100", "30000.00", "2026-02-01"); // Zahlungseingang
  await b2("5000", "1020", "8000.00", "2026-03-25"); // Lohn
  await b2("6500", "1020", "120.50", "2026-04-02"); // Büromaterial
  const falsch = await b2("6570", "1020", "999.00", "2026-04-03");
  await rebell.als(inhaber, "api", (trx, k) => buchungStornieren(trx, k, falsch.buchung.id)); // Storno: zählt nicht mehr
  await b2("6000", "1020", "77777.00", "2026-04-04", false); // Entwurf: zählt nicht
}, 60_000);

afterAll(async () => {
  await t?.ende();
});

describe("F8 Berichte aus der Datenbank", () => {
  it("AK2: Saldenliste mit Summe null; Entwurf zählt nicht, Storno hebt auf", async () => {
    const s = await rebell.als(inhaber, "api", (trx, k) => saldenliste(trx, k, u, { bis: "2026-12-31" }));
    expect(s.summeSaldo).toBe("0.00");
    const z = Object.fromEntries(s.zeilen.map((x) => [x.nummer, x.saldo]));
    expect(z["1020"]).toBe("29879.50"); // 20000 - 12000 + 30000 - 8000 - 120.50 (Storno 999 hebt sich auf)
    expect(z["6570"]).toBe("0.00");
    expect(z["6000"]).toBe("12000.00");
  });

  it("AK1: Bilanz ausgeglichen; Vorjahresgewinn und laufendes Ergebnis getrennt", async () => {
    const b = await rebell.als(inhaber, "api", (trx, k) => bilanz(trx, k, u, "2026-06-30"));
    expect(b.summeAktiven).toBe(b.summePassiven);
    expect(b.summeAktiven).toBe("49879.50"); // Bank 29879.50 + Forderungen 20000
    expect(b.gewinnVorjahre).toBe("38000.00");
    expect(b.gewinnLaufend).toBe("-8120.50");
    expect(b.geschaeftsjahrBeginn).toBe("2026-01-01");
  });

  it("Erfolgsrechnung eines Zeitraums nach OR 959b", async () => {
    const er = await rebell.als(inhaber, "api", (trx, k) => erfolgsrechnung(trx, k, u, "2025-01-01", "2025-12-31"));
    expect(er.positionen.map((p) => [p.position, p.betrag])).toEqual([
      ["Nettoerlöse aus Lieferungen und Leistungen", "50000.00"],
      ["Übriger betrieblicher Aufwand", "-12000.00"],
    ]);
    expect(er.ergebnis).toBe("38000.00");
  });

  it("Mandantentrennung: fremder Mandant erhält keinen Bericht", async () => {
    await expect(rebell.als(fremd, "api", (trx, k) => bilanz(trx, k, u, "2026-06-30"))).rejects.toMatchObject({ code: "keine_berechtigung" });
  });

  it("AK4: ein Jahr mit 10 000 Buchungen: jeder Bericht in unter 2 Sekunden", async () => {
    await rebell.als(inhaber, "api", async (trx, k) => {
      const ids = [konto["1020"], konto["1100"], konto["3400"], konto["6000"], konto["5000"], konto["4400"], konto["2000"]];
      await sql`
        with b as (
          insert into rebell.buchung (mandant_id, unternehmen_id, datum, text, quelle, erfasst_von)
          select ${k.mandantId}, ${u}, date '2026-01-01' + (i % 360), 'Last ' || i, 'api', ${k.absenderId}
            from generate_series(1, 10000) i
          returning id, substr(text, 6)::int as n)
        insert into rebell.buchungszeile (mandant_id, unternehmen_id, buchung_id, zeile, konto_id, seite, betrag)
        select ${k.mandantId}, ${u}, b.id, z.zeile, (${ids}::uuid[])[1 + ((b.n + z.zeile * 3) % 7)], z.seite, ((b.n % 5000 + 1) || '.35')::numeric
          from b cross join (values (1, 'S'), (2, 'H')) z(zeile, seite)`.execute(trx);
      await sql`update rebell.buchung set status = 'gebucht' where unternehmen_id = ${u} and text like 'Last %'`.execute(trx);
    });
    for (const [name, fn] of [
      ["Saldenliste", (trx: never, k: never) => saldenliste(trx, k, u, { bis: "2026-12-31" })],
      ["Bilanz", (trx: never, k: never) => bilanz(trx, k, u, "2026-12-31")],
      ["Erfolgsrechnung", (trx: never, k: never) => erfolgsrechnung(trx, k, u, "2026-01-01", "2026-12-31")],
    ] as const) {
      const start = performance.now();
      const r = (await rebell.als(inhaber, "api", fn as never)) as { summeAktiven?: string; summePassiven?: string; summeSaldo?: string };
      const ms = performance.now() - start;
      console.log(`AK4 ${name}: ${ms.toFixed(0)} ms bei 10 000 Buchungen`);
      expect(ms).toBeLessThan(2000);
      if (r.summeAktiven) expect(r.summeAktiven).toBe(r.summePassiven);
      if (r.summeSaldo) expect(r.summeSaldo).toBe("0.00");
    }
  }, 120_000);
});
