/**
 * Prüffälle F7 (Geschäftspartner und Kostenstellen) gegen PostgreSQL: Regeln und Rechte erzwingt die Datenbank.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "kysely";
import { testDatenbank, type TestDb } from "./test/setup.js";
import {
  Rebell,
  bankverbindungHinzufuegen,
  bankverbindungen,
  buchungBuchen,
  buchungErfassen,
  buchungStornieren,
  geschaeftsjahrEroeffnen,
  kontenListe,
  unternehmenAendern,
  kontenplanEinrichten,
  kontoAendern,
  kostenstelleAendern,
  kostenstelleAnlegen,
  kostenstellenListe,
  partnerAendern,
  partnerAnlegen,
  partnerListe,
  schluesselHash,
  type Absender,
} from "./index.js";

let t: TestDb;
let rebell: Rebell;
let inhaber: Absender;
let lesend: Absender;
let fremd: Absender;
let schluessel: Absender;
let u1: string;
let u2: string;
let konto: Record<string, string>;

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
  const a = (await t.admin.query("select * from rebell.mandant_eroeffnen('A', 'A GmbH', 'gmbh', 'Inhaber', 'i@a7.test')")).rows[0];
  const b = (await t.admin.query("select * from rebell.mandant_eroeffnen('B', 'B GmbH', 'gmbh', 'Inhaber', 'i@b7.test')")).rows[0];
  inhaber = { typ: "benutzer", benutzerId: a.benutzer_id };
  fremd = { typ: "benutzer", benutzerId: b.benutzer_id };
  u1 = a.unternehmen_id;
  ({ u2, lesend, konto } = await rebell.als(inhaber, "api", async (trx, k) => {
    await kontenplanEinrichten(trx, k, u1, "gmbh", "schlank", "effektiv");
    await geschaeftsjahrEroeffnen(trx, k, u1, "2026-01-01");
    const u2 = (await trx.insertInto("rebell.unternehmen").values({ mandant_id: k.mandantId, name: "A Zwei AG", rechtsform: "ag" }).returning("id").executeTakeFirstOrThrow()).id;
    const le = (await trx.insertInto("rebell.benutzer").values({ mandant_id: k.mandantId, name: "Lesend", email: "l@a7.test" }).returning("id").executeTakeFirstOrThrow()).id;
    await trx.insertInto("rebell.berechtigung").values({ mandant_id: k.mandantId, benutzer_id: le, unternehmen_id: u1, rolle: "lesend" }).execute();
    const s = await trx.insertInto("rebell.api_schluessel")
      .values({ mandant_id: k.mandantId, bezeichnung: "Agent", praefix: "rbl_f7ag", hash: schluesselHash("rbl_f7_agent_0123456789"), direkt_buchen: true, agent_name: "Agent" })
      .returning("id").executeTakeFirstOrThrow();
    await trx.insertInto("rebell.api_schluessel_berechtigung").values({ mandant_id: k.mandantId, api_schluessel_id: s.id, unternehmen_id: u1, rolle: "buchhalter" }).execute();
    const konto = Object.fromEntries((await kontenListe(trx, k, u1)).map((x) => [x.nummer, x.id]));
    return { u2, lesend: { typ: "benutzer", benutzerId: le } as Absender, konto };
  }));
  // Rechte für das neue Unternehmen u2 entstehen beim Anlegen (Inhaber)
  schluessel = { typ: "api_schluessel", schluessel: "rbl_f7_agent_0123456789" };
}, 60_000);

afterAll(async () => {
  await t?.ende();
});

describe("F7 AK1: UID und IBAN mit Prüfziffer, auch in der Datenbank", () => {
  it("die Anwendung normalisiert und prüft", async () => {
    const p = await rebell.als(inhaber, "api", (trx, k) =>
      partnerAnlegen(trx, k, u1, { name: "Papeterie Muster AG", uid: "che116281710", lieferant: true, iban: "CH93 0076 2011 6238 5295 7", ort: "Bern" }),
    );
    expect(p).toMatchObject({ uid: "CHE-116.281.710", iban: "CH9300762011623852957", lieferant: true, kunde: false, zentral: false });
    expect(await fehlerCode(rebell.als(inhaber, "api", (trx, k) => partnerAnlegen(trx, k, u1, { name: "X", uid: "CHE-116.281.711", kunde: true })))).toBe("uid_ungueltig");
    expect(await fehlerCode(rebell.als(inhaber, "api", (trx, k) => partnerAnlegen(trx, k, u1, { name: "X", kunde: true, iban: "CH93 0076 2011 6238 5295 8" })))).toBe("iban_ungueltig");
  });

  it("direkt per SQL scheitern falsche Prüfziffern ebenfalls", async () => {
    const uid = rebell.als(inhaber, "api", (trx, k) =>
      sql`insert into rebell.geschaeftspartner (mandant_id, unternehmen_id, name, uid) values (${k.mandantId}, ${u1}, 'Y', 'CHE-116.281.711')`.execute(trx));
    expect(await fehlerCode(uid)).toBe("uid_ungueltig");
    const iban = rebell.als(inhaber, "api", async (trx, k) => {
      const p = await partnerAnlegen(trx, k, u1, { name: "Z", kunde: true });
      await sql`insert into rebell.bankverbindung (mandant_id, partner_id, iban) values (${k.mandantId}, ${p.id}, 'CH9300762011623852958')`.execute(trx);
    });
    expect(await fehlerCode(iban)).toBe("iban_ungueltig");
    const eigen = rebell.als(inhaber, "api", (trx) => sql`update rebell.unternehmen set uid = 'CHE-116.281.711' where id = ${u1}`.execute(trx));
    expect(await fehlerCode(eigen)).toBe("uid_ungueltig");
  });

  it("IBAN ändern nur als Mensch (Stufe C) und nie überschreiben", async () => {
    const p = await rebell.als(inhaber, "api", (trx, k) => partnerAnlegen(trx, k, u1, { name: "Bank-Test GmbH", lieferant: true, iban: "CH9300762011623852957" }));
    // Agent mit API-Schlüssel und Claude über MCP: abgewiesen
    expect(await fehlerCode(rebell.als(schluessel, "api", (trx, k) => bankverbindungHinzufuegen(trx, k, u1, p.id, { iban: "DE89370400440532013000" })))).toBe("nur_mensch");
    expect(await fehlerCode(rebell.als(inhaber, "mcp", (trx, k) => bankverbindungHinzufuegen(trx, k, u1, p.id, { iban: "DE89370400440532013000" })))).toBe("nur_mensch");
    // neue IBAN ab einem späteren Datum: bis dahin gilt die bisherige
    await rebell.als(inhaber, "api", (trx, k) => bankverbindungHinzufuegen(trx, k, u1, p.id, { iban: "DE89370400440532013000", gueltigAb: "2099-01-01" }));
    const jetzt = await rebell.als(inhaber, "api", (trx, k) => partnerListe(trx, k, u1, { suche: "Bank-Test" }));
    expect(jetzt[0]!.iban).toBe("CH9300762011623852957");
    expect(await rebell.als(inhaber, "api", (trx, k) => bankverbindungen(trx, k, u1, p.id))).toHaveLength(2);
    const ueberschreiben = rebell.als(inhaber, "api", (trx) => sql`update rebell.bankverbindung set iban = 'CH9300762011623852957' where partner_id = ${p.id}`.execute(trx));
    // kein Recht zum Ändern (Grant) und zusätzlich ein Trigger, der jede Änderung abweist
    expect(["keine_berechtigung", "stammdaten_unveraenderbar"]).toContain(await fehlerCode(ueberschreiben));
    const admin = t.admin.query("update rebell.bankverbindung set iban = 'CH9300762011623852957' where partner_id = $1", [p.id]);
    expect(await admin.then(() => "kein Fehler", (e) => e.message)).toBe("stammdaten_unveraenderbar");
  });
});

describe("F7 AK2: Pflicht-Kostenstelle von der Datenbank erzwungen", () => {
  let vertrieb: string;
  let alt: string;
  it("Kostenstellen anlegen; Nummer eindeutig; Lesend darf nicht", async () => {
    vertrieb = (await rebell.als(inhaber, "api", (trx, k) => kostenstelleAnlegen(trx, k, u1, { nummer: "200", bezeichnung: "Vertrieb" }))).id;
    alt = (await rebell.als(inhaber, "api", (trx, k) => kostenstelleAnlegen(trx, k, u1, { nummer: "900", bezeichnung: "Alt" }))).id;
    expect(await fehlerCode(rebell.als(inhaber, "api", (trx, k) => kostenstelleAnlegen(trx, k, u1, { nummer: "200", bezeichnung: "Doppelt" })))).toBe("doppelt");
    expect(await fehlerCode(rebell.als(lesend, "api", (trx, k) => kostenstelleAnlegen(trx, k, u1, { nummer: "300", bezeichnung: "X" })))).toBe("keine_berechtigung");
    const direkt = rebell.als(lesend, "api", (trx, k) =>
      sql`insert into rebell.kostenstelle (mandant_id, unternehmen_id, nummer, bezeichnung) values (${k.mandantId}, ${u1}, '301', 'X')`.execute(trx));
    expect(await fehlerCode(direkt)).toBe("keine_berechtigung");
    expect((await rebell.als(lesend, "api", (trx, k) => kostenstellenListe(trx, k, u1))).map((x) => x.nummer)).toEqual(["200", "900"]);
    await rebell.als(inhaber, "api", (trx, k) => kontoAendern(trx, k, u1, "6000", { kostenstelle: "pflicht" }));
    // die Regeln je Konto gelten erst, wenn das Unternehmen die Kostenstellen aktiviert hat (Sprint 9)
    expect((await rebell.als(inhaber, "api", (trx, k) => unternehmenAendern(trx, k, u1, { kostenstellenAktiv: true }))).kostenstellen_aktiv).toBe(true);
  });

  const zeilen = (ks?: string) => [
    { kontoId: konto["6000"]!, seite: "S" as const, betrag: "2400.00", kostenstelleId: ks ?? null },
    { kontoId: konto["1020"]!, seite: "H" as const, betrag: "2400.00" },
  ];

  it("ohne Kostenstelle lässt sich das Konto nicht buchen, weder über die Anwendung noch direkt", async () => {
    expect(await fehlerCode(rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-03-01", text: "Miete", zeilen: zeilen(), buchen: true })))).toBe("kostenstelle_fehlt");
    const e = await rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-03-01", text: "Miete", zeilen: zeilen() }));
    expect(e.buchung.status).toBe("entwurf"); // als Entwurf erlaubt
    expect(await fehlerCode(rebell.als(inhaber, "api", (trx, k) => buchungBuchen(trx, k, e.buchung.id)))).toBe("kostenstelle_fehlt");
    const direkt = rebell.als(inhaber, "api", (trx) => sql`update rebell.buchung set status = 'gebucht' where id = ${e.buchung.id}`.execute(trx));
    expect(await fehlerCode(direkt)).toBe("kostenstelle_fehlt");
  });

  it("mit Kostenstelle geht es; inaktive Kostenstelle nicht; Storno übernimmt die Kostenstelle", async () => {
    const b = await rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-03-01", text: "Miete", zeilen: zeilen(vertrieb), buchen: true }));
    expect(b.buchung.status).toBe("gebucht");
    expect(b.buchung.zeilen[0]!.kostenstelleId).toBe(vertrieb);
    await rebell.als(inhaber, "api", (trx, k) => kostenstelleAendern(trx, k, u1, alt, { aktiv: false }));
    expect(await fehlerCode(rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-03-02", text: "Miete", zeilen: zeilen(alt), buchen: true })))).toBe("kostenstelle_inaktiv");
    await rebell.als(inhaber, "api", (trx, k) => kostenstelleAendern(trx, k, u1, vertrieb, { aktiv: false }));
    const s = await rebell.als(inhaber, "api", (trx, k) => buchungStornieren(trx, k, b.buchung.id));
    expect(s.zeilen.find((z) => z.kontoId === konto["6000"])!.kostenstelleId).toBe(vertrieb);
    await rebell.als(inhaber, "api", (trx, k) => kostenstelleAendern(trx, k, u1, vertrieb, { aktiv: true }));
  });

  it("Sprint 9: Kostenstelle je Konto hat drei Werte; Vorgabe Bilanz «nicht_erlaubt», Erfolgsrechnung «pflicht»", async () => {
    const l = await rebell.als(inhaber, "api", (trx, k) => kontenListe(trx, k, u1));
    const falsch = l.filter((x) => x.nummer !== "6000" && x.kostenstelle !== (x.art === "aufwand" || x.art === "ertrag" ? "pflicht" : "nicht_erlaubt"));
    expect(falsch.map((x) => x.nummer)).toEqual([]);
    expect(new Set(l.map((x) => x.art))).toEqual(new Set(["aktiv", "passiv", "aufwand", "ertrag"]));
    expect(await fehlerCode(rebell.als(inhaber, "api", (trx, k) => kontoAendern(trx, k, u1, "6000", { kostenstelle: "manchmal" as never })))).toBe("ungueltige_eingabe");
    const direkt = rebell.als(inhaber, "api", (trx) => sql`update rebell.konto set kostenstelle = 'manchmal' where id = ${konto["6000"]!}`.execute(trx));
    await expect(direkt).rejects.toThrow();
  });

  it("Sprint 9: «nicht_erlaubt» lehnt eine Kostenstelle beim Buchen ab, auch direkt; «optional» lässt beides zu; Storno bleibt möglich", async () => {
    const aufBank = [{ ...zeilen(vertrieb)[0]! }, { ...zeilen()[1]!, kostenstelleId: vertrieb }];
    expect(await fehlerCode(rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-03-04", text: "Miete", zeilen: aufBank, buchen: true })))).toBe("kostenstelle_nicht_erlaubt");
    const e = await rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-03-04", text: "Miete", zeilen: aufBank }));
    const direkt = rebell.als(inhaber, "api", (trx) => sql`update rebell.buchung set status = 'gebucht' where id = ${e.buchung.id}`.execute(trx));
    expect(await fehlerCode(direkt)).toBe("kostenstelle_nicht_erlaubt");
    // optional: mit und ohne Kostenstelle
    await rebell.als(inhaber, "api", (trx, k) => kontoAendern(trx, k, u1, "1020", { kostenstelle: "optional" }));
    const b = await rebell.als(inhaber, "api", (trx, k) => buchungBuchen(trx, k, e.buchung.id));
    expect(b.status).toBe("gebucht");
    await rebell.als(inhaber, "api", (trx, k) => kontoAendern(trx, k, u1, "6000", { kostenstelle: "optional" }));
    expect((await rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-03-04", text: "Miete", zeilen: zeilen(), buchen: true }))).buchung.status).toBe("gebucht");
    // die Einstellung ändert danach auf «nicht_erlaubt»: die frühere Buchung lässt sich trotzdem stornieren
    await rebell.als(inhaber, "api", (trx, k) => kontoAendern(trx, k, u1, "1020", { kostenstelle: "nicht_erlaubt" }));
    await rebell.als(inhaber, "api", (trx, k) => kontoAendern(trx, k, u1, "6000", { kostenstelle: "nicht_erlaubt" }));
    const s = await rebell.als(inhaber, "api", (trx, k) => buchungStornieren(trx, k, e.buchung.id));
    expect(s.zeilen.find((z) => z.kontoId === konto["1020"])!.kostenstelleId).toBe(vertrieb);
    await rebell.als(inhaber, "api", (trx, k) => kontoAendern(trx, k, u1, "6000", { kostenstelle: "pflicht" }));
  });

  it("Sprint 9: ohne aktivierte Kostenstellen ruht «pflicht» und eine Buchung mit Kostenstelle wird abgelehnt; Aktivieren setzt Erfolgsrechnung «pflicht» und Bilanz «nicht_erlaubt»; nur der Inhaber schaltet um", async () => {
    expect(await fehlerCode(rebell.als(lesend, "api", (trx, k) => unternehmenAendern(trx, k, u1, { kostenstellenAktiv: false })))).toBe("keine_berechtigung");
    const frueher = await rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-03-05", text: "Miete", zeilen: zeilen(vertrieb), buchen: true }));
    await rebell.als(inhaber, "api", (trx, k) => unternehmenAendern(trx, k, u1, { kostenstellenAktiv: false }));
    // mit Kostenstelle: abgelehnt, auch direkt in der Datenbank; als Entwurf bleibt die Zeile möglich
    expect(await fehlerCode(rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-03-05", text: "Miete", zeilen: zeilen(vertrieb), buchen: true })))).toBe("kostenstellen_nicht_aktiv");
    const e = await rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-03-05", text: "Miete", zeilen: zeilen(vertrieb) }));
    expect(await fehlerCode(rebell.als(inhaber, "api", (trx) => sql`update rebell.buchung set status = 'gebucht' where id = ${e.buchung.id}`.execute(trx)))).toBe("kostenstellen_nicht_aktiv");
    // eine frühere Buchung mit Kostenstelle lässt sich trotzdem stornieren
    expect((await rebell.als(inhaber, "api", (trx, k) => buchungStornieren(trx, k, frueher.buchung.id))).zeilen.some((z) => z.kostenstelleId)).toBe(true);
    // ohne Kostenstelle: «pflicht» ruht
    const ohne = await rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-03-05", text: "Miete", zeilen: zeilen(), buchen: true }));
    expect(ohne.buchung.status).toBe("gebucht");
    // Aktivieren setzt alle Konten der Erfolgsrechnung auf «pflicht» und alle Bilanzkonten auf «nicht_erlaubt»; gesperrte Konten bleiben
    await rebell.als(inhaber, "api", async (trx, k) => {
      await kontoAendern(trx, k, u1, "6000", { kostenstelle: "optional" });
      await kontoAendern(trx, k, u1, "3200", { kostenstelle: "nicht_erlaubt" });
      await kontoAendern(trx, k, u1, "1020", { kostenstelle: "optional" });
      await kontoAendern(trx, k, u1, "6500", { kostenstelle: "optional" });
      await kontoAendern(trx, k, u1, "6500", { gesperrt: true });
    });
    await rebell.als(inhaber, "api", (trx, k) => unternehmenAendern(trx, k, u1, { kostenstellenAktiv: true }));
    const l = Object.fromEntries((await rebell.als(inhaber, "api", (trx, k) => kontenListe(trx, k, u1))).map((x) => [x.nummer, x.kostenstelle]));
    expect([l["6000"], l["3200"], l["1020"], l["6500"]]).toEqual(["pflicht", "pflicht", "nicht_erlaubt", "optional"]);
    await rebell.als(inhaber, "api", async (trx, k) => {
      await kontoAendern(trx, k, u1, "6500", { gesperrt: false });
      await kontoAendern(trx, k, u1, "6500", { kostenstelle: "pflicht" });
    });
    expect(await fehlerCode(rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-03-05", text: "Miete", zeilen: zeilen(), buchen: true })))).toBe("kostenstelle_fehlt");
  });

  it("Kostenstelle oder Partner eines anderen Unternehmens: abgewiesen", async () => {
    const fremdeKs = await rebell.als(inhaber, "api", (trx, k) => kostenstelleAnlegen(trx, k, u2, { nummer: "200", bezeichnung: "Vertrieb Zwei" }));
    expect(await fehlerCode(rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-03-03", zeilen: zeilen(fremdeKs.id) })))).toBe("bezug_fremd");
    const p2 = await rebell.als(inhaber, "api", (trx, k) => partnerAnlegen(trx, k, u2, { name: "Kunde Zwei", kunde: true }));
    const z = [{ ...zeilen()[0]!, kostenstelleId: null }, { ...zeilen()[1]!, geschaeftspartnerId: p2.id }];
    expect(await fehlerCode(rebell.als(inhaber, "api", (trx, k) => buchungErfassen(trx, k, { unternehmenId: u1, datum: "2026-03-03", zeilen: z })))).toBe("bezug_fremd");
  });
});

describe("F7 Geschäftspartner: zentral oder dezentral (Entscheid Reto, analog SAP)", () => {
  it("dezentral: Partner gehört dem Unternehmen; in einem anderen Unternehmen nicht verwendbar", async () => {
    const p = await rebell.als(inhaber, "api", (trx, k) => partnerAnlegen(trx, k, u1, { name: "Nur Eins AG", kunde: true }));
    expect(p.zentral).toBe(false);
    expect(await fehlerCode(rebell.als(inhaber, "api", (trx, k) => partnerAnlegen(trx, k, u2, { partnerId: p.id, kunde: true })))).toBe("bezug_fremd");
  });

  it("zentral: einmal anlegen, in mehreren Unternehmen mit eigener Rolle verwenden", async () => {
    await rebell.als(inhaber, "api", (trx, k) => trx.updateTable("rebell.mandant").set({ partner_fuehrung: "zentral" }).where("id", "=", k.mandantId).execute());
    const p = await rebell.als(inhaber, "api", (trx, k) => partnerAnlegen(trx, k, u1, { name: "Gemeinsam GmbH", kunde: true }));
    expect(p.zentral).toBe(true);
    const in2 = await rebell.als(inhaber, "api", (trx, k) => partnerAnlegen(trx, k, u2, { partnerId: p.id, lieferant: true }));
    expect(in2).toMatchObject({ id: p.id, kunde: false, lieferant: true });
    // Name ändern gilt überall, Rolle bleibt pro Unternehmen
    await rebell.als(inhaber, "api", (trx, k) => partnerAendern(trx, k, u2, p.id, { name: "Gemeinsam AG", aktiv: false }));
    const in1 = (await rebell.als(inhaber, "api", (trx, k) => partnerListe(trx, k, u1, { suche: "Gemeinsam" })))[0]!;
    expect(in1).toMatchObject({ name: "Gemeinsam AG", kunde: true, aktiv: true });
    await rebell.als(inhaber, "api", (trx, k) => trx.updateTable("rebell.mandant").set({ partner_fuehrung: "dezentral" }).where("id", "=", k.mandantId).execute());
  });

  it("Mandantentrennung: ein fremder Mandant sieht keine Partner und Kostenstellen", async () => {
    const r = await rebell.als(fremd, "api", async (trx) => ({
      p: (await trx.selectFrom("rebell.geschaeftspartner").select("id").execute()).length,
      k: (await trx.selectFrom("rebell.kostenstelle").select("id").execute()).length,
      b: (await trx.selectFrom("rebell.bankverbindung").select("id").execute()).length,
    }));
    expect(r).toEqual({ p: 0, k: 0, b: 0 });
    expect(await fehlerCode(rebell.als(fremd, "api", (trx, k) => partnerListe(trx, k, u1)))).toBe("keine_berechtigung");
  });

  it("Lesend sieht die Partner, ändert aber nichts", async () => {
    expect((await rebell.als(lesend, "api", (trx, k) => partnerListe(trx, k, u1))).length).toBeGreaterThan(0);
    const direkt = rebell.als(lesend, "api", (trx) => sql`update rebell.geschaeftspartner set name = 'gehackt' where unternehmen_id = ${u1}`.execute(trx));
    await direkt.catch(() => undefined);
    const namen = (await rebell.als(inhaber, "api", (trx, k) => partnerListe(trx, k, u1))).map((p) => p.name);
    expect(namen).not.toContain("gehackt");
  });
});
