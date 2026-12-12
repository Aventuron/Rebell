/**
 * Sprint 5, direkt gegen PostgreSQL: Profil und Wechsel der E-Mail-Adresse gehören der Person selbst.
 * Die Datenbank erzwingt das (Row-Level Security, Spaltenrechte, Funktionen), nicht nur die Anwendung.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "kysely";
import { testDatenbank, type TestDb } from "./test/setup.js";
import { Rebell, emailWechselAnfordern, emailWechselBestaetigen, profilAendern, profilLesen, schluesselHash, type Absender } from "./index.js";

let t: TestDb;
let rebell: Rebell;
let anna: Absender;
let beat: Absender;
let annaId: string;
const SCHLUESSEL = "rbl_profil_0123456789abcdef";

beforeAll(async () => {
  t = await testDatenbank();
  rebell = new Rebell(t.api);
  const a = (await t.admin.query("select * from rebell.mandant_eroeffnen('A', 'A GmbH', 'gmbh', 'Anna Muster', 'anna@a.test')")).rows[0];
  const b = (await t.admin.query("select * from rebell.mandant_eroeffnen('B', 'B GmbH', 'gmbh', 'Beat Beispiel', 'beat@b.test')")).rows[0];
  annaId = a.benutzer_id;
  anna = { typ: "benutzer", benutzerId: a.benutzer_id };
  beat = { typ: "benutzer", benutzerId: b.benutzer_id };
  await rebell.als(anna, "api", (trx, k) =>
    trx.insertInto("rebell.api_schluessel").values({ mandant_id: k.mandantId, bezeichnung: "S", praefix: SCHLUESSEL.slice(0, 8), hash: schluesselHash(SCHLUESSEL) }).execute(),
  );
}, 60_000);

afterAll(async () => {
  await t?.ende();
});

const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return "ok";
  } catch (e) {
    return (e as { code?: string }).code ?? String(e);
  }
};

describe("Sprint 5: Profil und E-Mail-Wechsel in der Datenbank", () => {
  it("die Person ändert nur ihr eigenes Profil; ein API-Schlüssel hat keines", async () => {
    await rebell.als(anna, "api", (trx, k) => profilAendern(trx, k, { vorname: "Anna Maria", name: "Muster" }));
    expect(await rebell.als(anna, "api", profilLesen)).toMatchObject({ vorname: "Anna Maria", name: "Muster", email: "anna@a.test" });
    expect(await rebell.als(beat, "api", profilLesen)).toMatchObject({ vorname: "Beat", name: "Beispiel", email: "beat@b.test" });
    expect(await code(rebell.als({ typ: "api_schluessel", schluessel: SCHLUESSEL }, "api", profilLesen))).toBe("keine_berechtigung");
    expect(await code(rebell.als({ typ: "api_schluessel", schluessel: SCHLUESSEL }, "api", (trx) => sql`select rebell.profil_aendern('X', 'Y')`.execute(trx)))).toBe("keine_berechtigung");
    expect(await code(rebell.als(anna, "api", (trx, k) => profilAendern(trx, k, { vorname: " ", name: "Muster" })))).toBe("ungueltige_eingabe");
    // direkt an der Tabelle vorbei geht es nicht: Benutzer verwaltet nur der Inhaber des eigenen Mandanten
    const fremd = await rebell.als(beat, "api", (trx) => trx.updateTable("rebell.benutzer").set({ vorname: "Hacker" }).where("id", "=", annaId).executeTakeFirst());
    expect(Number(fremd.numUpdatedRows)).toBe(0);
  });

  it("Sprint 8: Ansicht und Dichte ändert nur die Person selbst; die Datenbank lässt keine anderen Werte zu", async () => {
    expect(await rebell.als(beat, "api", profilLesen)).toMatchObject({ ansicht: "system", dichte: "uebersichtlich" });
    expect(await rebell.als(beat, "api", (trx, k) => profilAendern(trx, k, { ansicht: "retro" }))).toMatchObject({ ansicht: "retro", dichte: "uebersichtlich", vorname: "Beat" });
    expect(await rebell.als(beat, "api", (trx, k) => profilAendern(trx, k, { dichte: "kompakt" }))).toMatchObject({ ansicht: "retro", dichte: "kompakt" });
    // Anna ist nicht betroffen (anderer Mandant, andere Person)
    expect(await rebell.als(anna, "api", profilLesen)).toMatchObject({ ansicht: "system", dichte: "uebersichtlich" });
    expect(await code(rebell.als(beat, "api", (trx, k) => profilAendern(trx, k, { ansicht: "dunkel" as never })))).toBe("ungueltige_eingabe");
    expect(await code(rebell.als(beat, "api", (trx, k) => profilAendern(trx, k, {})))).toBe("ungueltige_eingabe");
    expect(await code(rebell.als(beat, "api", (trx, k) => profilAendern(trx, k, { vorname: "Beat", ansicht: "hell" })))).toBe("ungueltige_eingabe");
    expect(await code(rebell.als({ typ: "api_schluessel", schluessel: SCHLUESSEL }, "api", (trx, k) => profilAendern(trx, k, { ansicht: "hell" })))).toBe("keine_berechtigung");
    // die Prüfregel der Tabelle gilt auch ohne die Funktion
    expect(await code(t.admin.query("update rebell.benutzer set ansicht = 'dunkel' where email = 'beat@b.test'"))).not.toBe("ok");
    expect(await code(t.admin.query("update rebell.benutzer set dichte = 'eng' where email = 'beat@b.test'"))).not.toBe("ok");
    expect(await rebell.als(beat, "api", profilLesen)).toMatchObject({ ansicht: "retro", dichte: "kompakt" });
  });

  it("offener E-Mail-Wechsel: nur die Person selbst sieht ihn; Token-Hash und Schreiben sind der Anwendung verwehrt", async () => {
    expect(await rebell.als(anna, "api", (trx, k) => emailWechselAnfordern(trx, k, "Anna@Neu.test", "hash-anna-1"))).toBe("angelegt");
    expect(await rebell.als(anna, "api", (trx) => trx.selectFrom("rebell.email_wechsel").select("neue_email").execute())).toEqual([{ neue_email: "anna@neu.test" }]);
    expect(await rebell.als(beat, "api", (trx) => trx.selectFrom("rebell.email_wechsel").select("neue_email").execute())).toEqual([]);
    expect(await code(rebell.als(anna, "api", (trx) => sql`select token_hash from rebell.email_wechsel`.execute(trx)))).not.toBe("ok");
    expect(await code(rebell.als(anna, "api", (trx) => sql`update rebell.email_wechsel set neue_email = 'x@y.test'`.execute(trx)))).not.toBe("ok");
    expect(await code(rebell.als(anna, "api", (trx) => sql`delete from rebell.email_wechsel`.execute(trx)))).not.toBe("ok");
    // ohne Kontext (keine angemeldete Person) ist nichts sichtbar
    expect((await t.api.query("select count(*)::int as n from rebell.email_wechsel")).rows[0].n).toBe(0);
  });

  it("einzigartig: vergebene Adresse wird nicht vorgemerkt; die E-Mail der Tabelle lässt sich nicht direkt setzen", async () => {
    expect(await rebell.als(beat, "api", (trx, k) => emailWechselAnfordern(trx, k, "ANNA@a.test", "hash-beat-1"))).toBe("vorhanden");
    expect(await rebell.als(beat, "api", (trx, k) => emailWechselAnfordern(trx, k, "beat@b.test", "hash-beat-2"))).toBe("gleich");
    expect(await code(rebell.als(beat, "api", (trx, k) => emailWechselAnfordern(trx, k, "keine-adresse", "hash-beat-3")))).toBe("ungueltige_eingabe");
    // die Datenbank verhindert doppelte Adressen auch ohne die Funktion (eindeutiger Index über alle Mandanten)
    expect(await code(t.admin.query("select set_config('rebell.absender_typ', 'system', false)").then(() => t.admin.query("update rebell.benutzer set email = 'ANNA@A.TEST' where email = 'beat@b.test'")))).not.toBe("ok");
  });

  it("bestätigen wechselt die Adresse genau einmal und steht im Protokoll", async () => {
    expect((await emailWechselBestaetigen(t.api, "gibt-es-nicht")).ergebnis).toBe("ungueltig");
    expect(await emailWechselBestaetigen(t.api, "hash-anna-1")).toEqual({ ergebnis: "bestaetigt", alteEmail: "anna@a.test", neueEmail: "anna@neu.test", anzeige: "Anna Maria Muster" });
    expect((await emailWechselBestaetigen(t.api, "hash-anna-1")).ergebnis).toBe("ungueltig");
    expect(await rebell.als(anna, "api", profilLesen)).toMatchObject({ email: "anna@neu.test", emailNeu: null });
    const p = await t.admin.query("select absender_typ, absender_id, weg from rebell.aenderung where tabelle = 'benutzer' and nachher ->> 'email' = 'anna@neu.test' and vorher ->> 'email' = 'anna@a.test'");
    expect(p.rows).toEqual([{ absender_typ: "benutzer", absender_id: annaId, weg: "api" }]);
  });
});
