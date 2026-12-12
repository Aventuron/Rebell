/**
 * Prüffälle Sprint 7 «Kontenplan» gegen PostgreSQL: Regeln und Rechte erzwingt die Datenbank.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "kysely";
import { testDatenbank, type TestDb } from "./test/setup.js";
import {
  Rebell,
  buchungBuchen,
  buchungErfassen,
  buchungStornieren,
  entwurfAendern,
  geschaeftsjahrEroeffnen,
  kontenListe,
  kontengruppen,
  kontenplanEinrichten,
  kontoAendern,
  kontoAnlegen,
  kontoLoeschen,
  type Absender,
} from "./index.js";

let t: TestDb;
let rebell: Rebell;
let inhaber: Absender;
let buchhalter: Absender;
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

const als = <T>(fn: Parameters<Rebell["als"]>[2] extends (trx: infer A, k: infer B) => unknown ? (trx: A, k: B) => Promise<T> : never, wer: Absender = inhaber) =>
  rebell.als(wer, "api", fn);

const liste = async () => Object.fromEntries((await als((trx, k) => kontenListe(trx, k, u1))).map((x) => [x.nummer, x]));
const neu = (nummer: string, mehr: object = {}) =>
  als((trx, k) => kontoAnlegen(trx, k, u1, { nummer, bezeichnung: `Test ${nummer}`, art: "aufwand", gruppe: "65 Verwaltungs- und Informatikaufwand", ...mehr }));
const zeilen = (soll: string, haben: string, mwstCodeId?: string) => [
  { kontoId: soll, seite: "S" as const, betrag: "100.00", ...(mwstCodeId ? { mwstCodeId } : {}) },
  { kontoId: haben, seite: "H" as const, betrag: "100.00" },
];

beforeAll(async () => {
  t = await testDatenbank();
  rebell = new Rebell(t.api);
  const a = (await t.admin.query("select * from rebell.mandant_eroeffnen('A', 'A GmbH', 'gmbh', 'Inhaber', 'i@a7.test')")).rows[0];
  const b = (await t.admin.query("select * from rebell.mandant_eroeffnen('B', 'B GmbH', 'gmbh', 'Inhaber', 'i@b7.test')")).rows[0];
  inhaber = { typ: "benutzer", benutzerId: a.benutzer_id };
  fremd = { typ: "benutzer", benutzerId: b.benutzer_id };
  u1 = a.unternehmen_id;
  u2 = b.unternehmen_id;
  const bh = await rebell.als(inhaber, "api", async (trx, k) => {
    await trx.updateTable("rebell.unternehmen").set({ mwst_methode: "effektiv" }).where("id", "=", u1).execute();
    await kontenplanEinrichten(trx, k, u1, "gmbh", "schlank", "effektiv");
    await geschaeftsjahrEroeffnen(trx, k, u1, "2026-01-01");
    const bh = (await trx.insertInto("rebell.benutzer").values({ mandant_id: k.mandantId, name: "Buchhalter", email: "bh@a7.test" }).returning("id").executeTakeFirstOrThrow()).id;
    await trx.insertInto("rebell.berechtigung").values({ mandant_id: k.mandantId, benutzer_id: bh, unternehmen_id: u1, rolle: "buchhalter" }).execute();
    return bh;
  });
  buchhalter = { typ: "benutzer", benutzerId: bh };
  await rebell.als(fremd, "api", async (trx, k) => {
    await kontenplanEinrichten(trx, k, u2, "gmbh", "schlank", "keine");
    await geschaeftsjahrEroeffnen(trx, k, u2, "2026-01-01");
  });
  konto = Object.fromEntries(Object.values(await liste()).map((x) => [x.nummer, x.id]));
  vst = (await als((trx) => trx.selectFrom("rebell.mwst_code").select("id").where("unternehmen_id", "=", u1).where("art", "=", "vorsteuer_material_dl").executeTakeFirstOrThrow())).id;
}, 60_000);

afterAll(async () => {
  await t?.ende();
});

describe("AK2: Konto anlegen", () => {
  it("ein neues Konto steht in der Liste und ist sofort bebuchbar", async () => {
    const k = await neu("6577", { bezeichnung: "  Informatik Cloud  " });
    expect(k).toMatchObject({ nummer: "6577", bezeichnung: { de: "Informatik Cloud" }, art: "aufwand", gruppe: "65 Verwaltungs- und Informatikaufwand", mwst: "optional", gesperrt: false, bebucht: false, systemkonto: false, sammelkonto: null });
    expect((await liste())["6577"]).toMatchObject({ bebucht: false, systemkonto: false });
    const b = await als((trx, kx) => buchungErfassen(trx, kx, { unternehmenId: u1, datum: "2026-03-01", zeilen: zeilen(k.id, konto["1020"]!), buchen: true }));
    expect(b.buchung.status).toBe("gebucht");
    expect((await liste())["6577"]!.bebucht).toBe(true);
  });

  it("vergebene Nummer, falsche Nummer, leere Bezeichnung und unpassende Gruppe werden abgelehnt", async () => {
    expect(await fehlerCode(neu("1020"))).toBe("konto_nummer_vergeben");
    expect(await fehlerCode(neu("12"))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu("65A0"))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu("6571", { bezeichnung: "  " }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu("6571", { gruppe: "100 Flüssige Mittel" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu("6571", { gruppe: "Erfunden" }))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(neu("6571", { mwst: "nein", mwstCodeId: vst }))).toBe("ungueltige_eingabe");
    // auch die Datenbank selbst: «nein» mit Code und doppelte Nummer
    expect(await fehlerCode(als((trx) => sql`update rebell.konto set mwst = 'nein', mwst_code_id = ${vst} where id = ${konto["6500"]}`.execute(trx)))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(als((trx) => sql`update rebell.konto set nummer = '1020' where id = ${konto["6500"]}`.execute(trx)))).not.toBe("kein Fehler");
  });

  it("die Kontengruppen kommen aus dem KMU-Kontenrahmen, je Art", () => {
    const g = kontengruppen();
    expect(g).toContainEqual({ art: "aktiv", gruppe: "100 Flüssige Mittel" });
    expect(g).toContainEqual({ art: "ertrag", gruppe: "69 Finanzaufwand und Finanzertrag" });
    expect(g).toContainEqual({ art: "aufwand", gruppe: "69 Finanzaufwand und Finanzertrag" });
    expect(new Set(g.map((x) => `${x.art}|${x.gruppe}`)).size).toBe(g.length);
  });
});

describe("AK3/AK4: Konto ändern", () => {
  it("AK3: unbebucht lässt sich alles ändern", async () => {
    await neu("6580");
    const k = await als((trx, kx) =>
      kontoAendern(trx, kx, u1, "6580", { nummer: "1095", bezeichnung: "Durchlaufkonto", art: "aktiv", gruppe: "100 Flüssige Mittel", mwst: "ja", mwstCodeId: vst, kostenstellePflicht: true }),
    );
    expect(k).toMatchObject({ nummer: "1095", bezeichnung: { de: "Durchlaufkonto" }, art: "aktiv", gruppe: "100 Flüssige Mittel", mwst: "ja", mwstCodeId: vst, kostenstellePflicht: true });
    expect((await liste())["6580"]).toBeUndefined();
    // Art ohne passende Gruppe geht nicht
    expect(await fehlerCode(als((trx, kx) => kontoAendern(trx, kx, u1, "1095", { art: "passiv" })))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(als((trx, kx) => kontoAendern(trx, kx, u1, "1095", { nummer: "1020" })))).toBe("konto_nummer_vergeben");
    expect(await fehlerCode(als((trx, kx) => kontoAendern(trx, kx, u1, "1095", {})))).toBe("ungueltige_eingabe");
    expect(await fehlerCode(als((trx, kx) => kontoAendern(trx, kx, u1, "9999", { bezeichnung: "x" })))).toBe("nicht_gefunden");
  });

  it("MWST «nein» entfernt den vorgeschlagenen MWST-Code", async () => {
    const k = await als((trx, kx) => kontoAendern(trx, kx, u1, "1095", { mwst: "nein" }));
    expect(k).toMatchObject({ mwst: "nein", mwstCodeId: null });
    expect(await fehlerCode(als((trx, kx) => kontoAendern(trx, kx, u1, "1095", { mwstCodeId: vst })))).toBe("ungueltige_eingabe");
  });

  for (const [fall, vorbereiten] of [
    ["im Entwurf", async (id: string) => void (await als((trx, kx) => buchungErfassen(trx, kx, { unternehmenId: u1, datum: "2026-03-02", zeilen: zeilen(id, konto["1020"]!) })))],
    ["gebucht", async (id: string) => void (await als((trx, kx) => buchungErfassen(trx, kx, { unternehmenId: u1, datum: "2026-03-02", zeilen: zeilen(id, konto["1020"]!), buchen: true })))],
    ["storniert", async (id: string) =>
      void (await als(async (trx, kx) => {
        const { buchung } = await buchungErfassen(trx, kx, { unternehmenId: u1, datum: "2026-03-02", zeilen: zeilen(id, konto["1020"]!), buchen: true });
        await buchungStornieren(trx, kx, buchung.id);
      }))],
  ] as const) {
    it(`AK4/AK8: bebucht (${fall}): Nummer und Art fest, nicht löschbar; Bezeichnung, Gruppe, MWST, MWST-Code und Kostenstelle änderbar`, async () => {
      const nummer = { "im Entwurf": "6591", gebucht: "6592", storniert: "6593" }[fall];
      const k = await neu(nummer);
      await vorbereiten(k.id);
      expect((await liste())[nummer]!.bebucht).toBe(true);
      expect(await fehlerCode(als((trx, kx) => kontoAendern(trx, kx, u1, nummer, { nummer: "6599" })))).toBe("konto_bebucht");
      expect(await fehlerCode(als((trx, kx) => kontoAendern(trx, kx, u1, nummer, { art: "ertrag", gruppe: "36 Übrige Erlöse aus Lieferungen und Leistungen" })))).toBe("konto_bebucht");
      expect(await fehlerCode(als((trx, kx) => kontoLoeschen(trx, kx, u1, nummer)))).toBe("konto_bebucht");
      // direkt gegen die Datenbank
      expect(await fehlerCode(als((trx) => sql`update rebell.konto set nummer = '6599' where id = ${k.id}`.execute(trx)))).toBe("konto_bebucht");
      expect(await fehlerCode(als((trx) => sql`update rebell.konto set art = 'ertrag' where id = ${k.id}`.execute(trx)))).toBe("konto_bebucht");
      expect(await fehlerCode(als((trx) => sql`delete from rebell.konto where id = ${k.id}`.execute(trx)))).toBe("konto_bebucht");
      const g = await als((trx, kx) =>
        kontoAendern(trx, kx, u1, nummer, { bezeichnung: "Neu benannt", gruppe: "67 Sonstiger betrieblicher Aufwand", mwst: "ja", mwstCodeId: vst, kostenstellePflicht: true }),
      );
      expect(g).toMatchObject({ nummer, bezeichnung: { de: "Neu benannt" }, gruppe: "67 Sonstiger betrieblicher Aufwand", mwst: "ja", mwstCodeId: vst, kostenstellePflicht: true, bebucht: true });
      await als((trx, kx) => kontoAendern(trx, kx, u1, nummer, { mwst: "optional", kostenstellePflicht: false }));
    });
  }
});

describe("AK4a: MWST ja, nein, optional", () => {
  it("ja: ohne Code abgelehnt; nein: mit Code abgelehnt; optional: beides geht", async () => {
    const k = await neu("6601");
    const buchen = (mwstCodeId?: string) => als((trx, kx) => buchungErfassen(trx, kx, { unternehmenId: u1, datum: "2026-04-01", zeilen: zeilen(k.id, konto["1020"]!, mwstCodeId), buchen: true }));
    expect((await buchen()).buchung.status).toBe("gebucht");
    expect((await buchen(vst)).buchung.status).toBe("gebucht");
    await als((trx, kx) => kontoAendern(trx, kx, u1, "6601", { mwst: "ja" }));
    expect(await fehlerCode(buchen())).toBe("mwst_code_fehlt");
    expect((await buchen(vst)).buchung.status).toBe("gebucht");
    await als((trx, kx) => kontoAendern(trx, kx, u1, "6601", { mwst: "nein" }));
    expect(await fehlerCode(buchen(vst))).toBe("mwst_code_nicht_erlaubt");
    expect((await buchen()).buchung.status).toBe("gebucht");
    // direkt per SQL: Entwurf mit Code auf «nein»-Konto lässt sich nicht buchen
    const id = (await als((trx, kx) => buchungErfassen(trx, kx, { unternehmenId: u1, datum: "2026-04-01", zeilen: zeilen(k.id, konto["1020"]!, vst) }))).buchung.id;
    expect(await fehlerCode(als((trx) => sql`update rebell.buchung set status = 'gebucht' where id = ${id}`.execute(trx)))).toBe("mwst_code_nicht_erlaubt");
  });

  it("die Änderung gilt ab jetzt: Storno einer früheren Buchung mit Code bleibt möglich", async () => {
    const k = await neu("6602");
    const s = await als(async (trx, kx) => {
      const { buchung } = await buchungErfassen(trx, kx, { unternehmenId: u1, datum: "2026-04-02", zeilen: zeilen(k.id, konto["1020"]!, vst), buchen: true });
      await kontoAendern(trx, kx, u1, "6602", { mwst: "nein" });
      return buchungStornieren(trx, kx, buchung.id);
    });
    expect(s.status).toBe("gebucht");
  });

  it("gilt nicht für Unternehmen ohne MWST", async () => {
    const r = await rebell.als(fremd, "api", async (trx, kx) => {
      const kt = Object.fromEntries((await kontenListe(trx, kx, u2)).map((x) => [x.nummer, x.id]));
      await kontoAendern(trx, kx, u2, "3200", { mwst: "ja" });
      return buchungErfassen(trx, kx, { unternehmenId: u2, datum: "2026-03-20", buchen: true, zeilen: zeilen(kt["1020"]!, kt["3200"]!) });
    });
    expect(r.buchung.status).toBe("gebucht");
  });

  it("Überführung: bestehende Konten sind «optional»", async () => {
    expect((await liste())["6500"]!.mwst).toBe("optional");
  });
});

describe("AK5/AK6: gesperrtes Konto", () => {
  it("AK5: nur aktivieren, sonst keine Änderung und kein Löschen (auch direkt in der Datenbank)", async () => {
    const k = await neu("6611");
    expect((await als((trx, kx) => kontoAendern(trx, kx, u1, "6611", { gesperrt: true }))).gesperrt).toBe(true);
    for (const e of [{ bezeichnung: "anders" }, { gruppe: "67 Sonstiger betrieblicher Aufwand" }, { mwst: "ja" as const }, { kostenstellePflicht: true }, { nummer: "6619" }, { gesperrt: true }, { gesperrt: false, bezeichnung: "anders" }]) {
      expect(await fehlerCode(als((trx, kx) => kontoAendern(trx, kx, u1, "6611", e)))).toBe("konto_gesperrt");
    }
    expect(await fehlerCode(als((trx, kx) => kontoLoeschen(trx, kx, u1, "6611")))).toBe("konto_gesperrt");
    expect(await fehlerCode(als((trx) => sql`update rebell.konto set bezeichnung = '{"de":"x"}' where id = ${k.id}`.execute(trx)))).toBe("konto_gesperrt");
    expect(await fehlerCode(als((trx) => sql`update rebell.konto set gesperrt = false, kostenstelle_pflicht = true where id = ${k.id}`.execute(trx)))).toBe("konto_gesperrt");
    expect(await fehlerCode(als((trx) => sql`delete from rebell.konto where id = ${k.id}`.execute(trx)))).toBe("konto_gesperrt");
    expect((await liste())["6611"]).toMatchObject({ gesperrt: true, bezeichnung: { de: "Test 6611" } });
    // aktivieren, danach wieder änderbar und löschbar
    expect((await als((trx, kx) => kontoAendern(trx, kx, u1, "6611", { gesperrt: false }))).gesperrt).toBe(false);
    await als((trx, kx) => kontoAendern(trx, kx, u1, "6611", { bezeichnung: "wieder offen" }));
    await als((trx, kx) => kontoLoeschen(trx, kx, u1, "6611"));
    expect((await liste())["6611"]).toBeUndefined();
  });

  it("AK6: weder buchen noch neue Entwurfszeile; bestehender Entwurf bleibt, bucht aber erst nach dem Aktivieren", async () => {
    const k = await neu("6612");
    const entwurf = (await als((trx, kx) => buchungErfassen(trx, kx, { unternehmenId: u1, datum: "2026-05-01", zeilen: zeilen(k.id, konto["1020"]!) }))).buchung.id;
    await als((trx, kx) => kontoAendern(trx, kx, u1, "6612", { gesperrt: true }));
    expect(await fehlerCode(als((trx, kx) => buchungErfassen(trx, kx, { unternehmenId: u1, datum: "2026-05-01", zeilen: zeilen(k.id, konto["1020"]!) })))).toBe("konto_gesperrt");
    expect(await fehlerCode(als((trx, kx) => buchungErfassen(trx, kx, { unternehmenId: u1, datum: "2026-05-01", zeilen: zeilen(k.id, konto["1020"]!), buchen: true })))).toBe("konto_gesperrt");
    expect(await fehlerCode(als((trx, kx) => buchungBuchen(trx, kx, entwurf)))).toBe("konto_gesperrt");
    // die Zeile auf ein aktives Konto ändern: dann lässt sich der Entwurf buchen
    await als((trx, kx) => entwurfAendern(trx, kx, entwurf, { zeilen: zeilen(konto["6500"]!, konto["1020"]!) }));
    expect((await als((trx, kx) => buchungBuchen(trx, kx, entwurf))).status).toBe("gebucht");
    await als((trx, kx) => kontoAendern(trx, kx, u1, "6612", { gesperrt: false }));
    expect((await als((trx, kx) => buchungErfassen(trx, kx, { unternehmenId: u1, datum: "2026-05-01", zeilen: zeilen(k.id, konto["1020"]!), buchen: true }))).buchung.status).toBe("gebucht");
  });

  it("ein Konto mit Saldo und mit Entwürfen lässt sich sperren", async () => {
    expect((await als((trx, kx) => kontoAendern(trx, kx, u1, "6577", { gesperrt: true }))).gesperrt).toBe(true);
    await als((trx, kx) => kontoAendern(trx, kx, u1, "6577", { gesperrt: false }));
  });
});

describe("AK7/AK8: Systemkonten und Löschen", () => {
  it("AK7: Konten hinter aktiven MWST-Codes und (seit Sprint 9) Standard-Sammelkonten lassen sich weder sperren noch löschen", async () => {
    const l = await liste();
    const sammel = Object.values(l).filter((x) => x.sammelkonto);
    expect(sammel.map((x) => x.sammelkonto).sort()).toEqual(["debitoren", "kreditoren"]);
    const system = Object.values(l).filter((x) => x.systemkonto).map((x) => x.nummer);
    expect(system).toEqual(expect.arrayContaining(["1170", "1171", "2200"]));
    expect(l["1020"]!.systemkonto).toBe(false);
    // Sprint 9: Sammelkonten sind kein Systemkonto mehr; die beiden aus dem Kontenrahmen sind der Standard ihrer Art
    expect(sammel.every((x) => x.sammelkonto_standard && !x.systemkonto)).toBe(true);
    for (const [nummer, code] of [...sammel.map((x) => [x.nummer, "sammelkonto_standard"]), ["1170", "konto_systemkonto"], ["2200", "konto_systemkonto"]] as [string, string][]) {
      expect(await fehlerCode(als((trx, kx) => kontoAendern(trx, kx, u1, nummer, { gesperrt: true })))).toBe(code);
      expect(await fehlerCode(als((trx, kx) => kontoLoeschen(trx, kx, u1, nummer)))).toBe(code);
      expect(await fehlerCode(als((trx) => sql`update rebell.konto set gesperrt = true where nummer = ${nummer} and unternehmen_id = ${u1}`.execute(trx)))).toBe(code);
      expect(await fehlerCode(als((trx) => sql`delete from rebell.konto where nummer = ${nummer} and unternehmen_id = ${u1}`.execute(trx)))).toBe(code);
    }
    // die Bezeichnung eines Systemkontos bleibt änderbar; das Kennzeichen Sammelkonto an einem bebuchten Konto nicht
    expect((await als((trx, kx) => kontoAendern(trx, kx, u1, "2200", { bezeichnung: "Geschuldete MWST" }))).bezeichnung).toMatchObject({ de: "Geschuldete MWST" });
    expect(await fehlerCode(als((trx) => sql`update rebell.konto set sammelkonto = 'debitoren' where id = ${konto["1020"]}`.execute(trx)))).toBe("konto_bebucht");
  });

  it("Konto hinter einem gesperrten MWST-Code: sperrbar, aber nicht löschbar", async () => {
    await als((trx) => trx.updateTable("rebell.mwst_code").set({ gesperrt: true }).where("unternehmen_id", "=", u1).where("konto_id", "=", konto["1171"]!).execute());
    expect((await liste())["1171"]!.systemkonto).toBe(false);
    expect(await fehlerCode(als((trx, kx) => kontoLoeschen(trx, kx, u1, "1171")))).toBe("konto_systemkonto");
    expect((await als((trx, kx) => kontoAendern(trx, kx, u1, "1171", { gesperrt: true }))).gesperrt).toBe(true);
  });

  it("AK8: ein unbebuchtes Konto lässt sich löschen", async () => {
    await neu("6621");
    await als((trx, kx) => kontoLoeschen(trx, kx, u1, "6621"));
    expect((await liste())["6621"]).toBeUndefined();
    expect(await fehlerCode(als((trx, kx) => kontoLoeschen(trx, kx, u1, "6621")))).toBe("nicht_gefunden");
  });
});

describe("AK9: Änderungsprotokoll", () => {
  it("Anlegen, Ändern, Sperren und Löschen stehen mit Absender im Protokoll", async () => {
    const k = await neu("6631");
    await als((trx, kx) => kontoAendern(trx, kx, u1, "6631", { bezeichnung: "Protokoll" }));
    await als((trx, kx) => kontoAendern(trx, kx, u1, "6631", { gesperrt: true }));
    await als((trx, kx) => kontoAendern(trx, kx, u1, "6631", { gesperrt: false }));
    await als((trx, kx) => kontoLoeschen(trx, kx, u1, "6631"));
    const p = await als((trx) => trx.selectFrom("rebell.aenderung").select(["aktion", "absender_typ", "absender_id", "vorher", "nachher"]).where("tabelle", "=", "konto").where("datensatz_id", "=", k.id).orderBy("id").execute());
    expect(p.map((x) => x.aktion)).toEqual(["anlegen", "aendern", "aendern", "aendern", "loeschen"]);
    expect(p.every((x) => x.absender_typ === "benutzer" && x.absender_id === (inhaber as { benutzerId: string }).benutzerId)).toBe(true);
    expect((p[4]!.vorher as { nummer: string }).nummer).toBe("6631");
    expect(p[4]!.nachher).toBeNull();
  });
});

describe("AK10: Rechte und Mandantentrennung", () => {
  it("nur der Inhaber ändert den Kontenplan; der Buchhalter liest ihn", async () => {
    expect((await rebell.als(buchhalter, "api", (trx, kx) => kontenListe(trx, kx, u1))).length).toBeGreaterThan(10);
    expect(await fehlerCode(rebell.als(buchhalter, "api", (trx, kx) => kontoAnlegen(trx, kx, u1, { nummer: "6641", bezeichnung: "x", art: "aufwand", gruppe: "65 Verwaltungs- und Informatikaufwand" })))).toBe("keine_berechtigung");
    expect(await fehlerCode(rebell.als(buchhalter, "api", (trx, kx) => kontoAendern(trx, kx, u1, "6500", { bezeichnung: "x" })))).toBe("keine_berechtigung");
    expect(await fehlerCode(rebell.als(buchhalter, "api", (trx, kx) => kontoAendern(trx, kx, u1, "6500", { gesperrt: true })))).toBe("keine_berechtigung");
    expect(await fehlerCode(rebell.als(buchhalter, "api", (trx, kx) => kontoLoeschen(trx, kx, u1, "6500")))).toBe("keine_berechtigung");
  });

  it("ein fremder Mandant sieht und ändert nichts (Row-Level Security)", async () => {
    expect(await fehlerCode(rebell.als(fremd, "api", (trx, kx) => kontenListe(trx, kx, u1)))).toBe("keine_berechtigung");
    expect(await fehlerCode(rebell.als(fremd, "api", (trx, kx) => kontoAendern(trx, kx, u1, "6500", { bezeichnung: "x" })))).toBe("keine_berechtigung");
    expect(await fehlerCode(rebell.als(fremd, "api", (trx, kx) => kontoLoeschen(trx, kx, u1, "6500")))).toBe("keine_berechtigung");
    // direkt gegen die Datenbank, an der Anwendung vorbei
    const r = await rebell.als(fremd, "api", async (trx) => ({
      gelesen: (await trx.selectFrom("rebell.konto").select("id").where("unternehmen_id", "=", u1).execute()).length,
      geaendert: Number((await sql`update rebell.konto set gesperrt = true where unternehmen_id = ${u1}`.execute(trx)).numAffectedRows ?? 0),
      geloescht: Number((await sql`delete from rebell.konto where unternehmen_id = ${u1}`.execute(trx)).numAffectedRows ?? 0),
    }));
    expect(r).toEqual({ gelesen: 0, geaendert: 0, geloescht: 0 });
    expect(await fehlerCode(rebell.als(fremd, "api", (trx, kx) =>
      trx.insertInto("rebell.konto").values({ mandant_id: kx.mandantId, unternehmen_id: u1, nummer: "6642", bezeichnung: JSON.stringify({ de: "fremd" }), art: "aufwand" }).execute(),
    ))).not.toBe("kein Fehler");
    expect((await liste())["6500"]).toMatchObject({ gesperrt: false });
  });
});
