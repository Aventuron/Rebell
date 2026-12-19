/**
 * Prüffälle F5 (MCP): Werkzeuge mit den Rechten des Zugangs, Entwürfe als Standard.
 */
import { generateKeyPairSync } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DateiSpeicher } from "./speicher.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Rebell, Versiegler, schluesselHash } from "@rebell/db";
import { testDatenbank, type TestDb } from "@rebell/db/test";
import { bauen } from "./app.js";
import { mcpAnbinden } from "./mcp.js";
import { swissQrText, testRechnungPdf } from "./test-rechnung.js";

let t: TestDb;
let app: FastifyInstance;
let basis: string;
let u1: string;
let u2: string;
const ENTWURF = "rbl_mcp_entwurf_1234567890";
let rebellTest: Rebell;
let inhaberTest: string;
const FREMD = "rbl_mcp_fremd_1234567890";

async function verbinden(schluessel: string) {
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${basis}/mcp`), { requestInit: { headers: { authorization: `Bearer ${schluessel}` } } }));
  return client;
}

const inhalt = (r: unknown) => (r as { content: { text: string }[] }).content[0]!.text;

beforeAll(async () => {
  t = await testDatenbank();
  const speicher = new DateiSpeicher(await mkdtemp(path.join(tmpdir(), "rebell-mcp-archiv-")));
  const rebell = new Rebell(t.api, new Versiegler(generateKeyPairSync("ed25519").privateKey, speicher));
  rebellTest = rebell;
  const a = (await t.admin.query("select * from rebell.mandant_eroeffnen('M', 'M GmbH', 'gmbh', 'I', 'i@mcp.test')")).rows[0];
  inhaberTest = a.benutzer_id;
  const b = (await t.admin.query("select * from rebell.mandant_eroeffnen('N', 'N GmbH', 'gmbh', 'I', 'i@mcp2.test')")).rows[0];
  u1 = a.unternehmen_id;
  u2 = b.unternehmen_id;
  for (const [m, u, s] of [[a, u1, ENTWURF], [b, u2, FREMD]] as const) {
    await rebell.als({ typ: "benutzer", benutzerId: m.benutzer_id }, "api", async (trx, k) => {
      const { kontenplanEinrichten, geschaeftsjahrEroeffnen, unternehmenAendern } = await import("@rebell/db");
      await kontenplanEinrichten(trx, k, u, "gmbh", "schlank", "effektiv");
      await unternehmenAendern(trx, k, u, { debitorenAktiv: true, kreditorenAktiv: true });
      await geschaeftsjahrEroeffnen(trx, k, u, "2026-01-01");
      const sch = await trx.insertInto("rebell.api_schluessel").values({ mandant_id: k.mandantId, bezeichnung: "Claude", praefix: s.slice(0, 8), hash: schluesselHash(s), agent_name: "Claude Desktop" }).returning("id").executeTakeFirstOrThrow();
      await trx.insertInto("rebell.api_schluessel_berechtigung").values({ mandant_id: k.mandantId, api_schluessel_id: sch.id, unternehmen_id: u, rolle: "buchhalter" }).execute();
    });
  }
  app = await bauen({ rebell, speicher });
  await mcpAnbinden(app, { basisUrl: "http://127.0.0.1" });
  basis = await app.listen({ host: "127.0.0.1", port: 0 });
}, 60_000);

afterAll(async () => {
  await app?.close();
  await t?.ende();
});

describe("F5 MCP-Server", () => {
  it("ohne Anmeldung: 401 mit Hinweis auf die OAuth-Metadaten", async () => {
    const r = await fetch(`${basis}/mcp`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toContain("resource_metadata=");
    const meta = await (await fetch(`${basis}/.well-known/oauth-protected-resource`)).json();
    expect(meta.authorization_servers[0]).toContain("/v1/auth");
  });

  it("Sprint 5: unternehmen_aendern und Profil gehen über dieselben Rechte wie die API (ein Schlüssel ist kein Inhaber und keine Person)", async () => {
    const c = await verbinden(ENTWURF);
    const r = await c.callTool({ name: "unternehmen_aendern", arguments: { unternehmenId: u1, ort: "Bern", idempotenzSchluessel: "mcp-s5-0001" } });
    expect(r.isError).toBe(true);
    expect(inhalt(r)).toContain("keine_berechtigung");
    const fremd = await c.callTool({ name: "unternehmen_aendern", arguments: { unternehmenId: u2, ort: "Bern", idempotenzSchluessel: "mcp-s5-0002" } });
    expect(fremd.isError).toBe(true);
    const leer = await c.callTool({ name: "unternehmen_aendern", arguments: { unternehmenId: u1, idempotenzSchluessel: "mcp-s5-0003" } });
    expect(inhalt(leer)).toContain("ungueltige_eingabe");
    const p = await c.callTool({ name: "profil_abrufen", arguments: {} });
    expect(p.isError).toBe(true);
    expect(inhalt(p)).toContain("keine_berechtigung");
    // Sprint 8: Ansicht und Dichte gehören zur Person; das Werkzeug nimmt sie an, ein Schlüssel hat aber kein Profil
    const werkzeug = (await c.listTools()).tools.find((w) => w.name === "profil_aendern")!;
    expect(Object.keys(werkzeug.inputSchema.properties ?? {}).sort()).toEqual(["ansicht", "dichte", "name", "vorname"]);
    const d = await c.callTool({ name: "profil_aendern", arguments: { ansicht: "retro" } });
    expect(d.isError).toBe(true);
    expect(inhalt(d)).toContain("keine_berechtigung");
    const liste = JSON.parse(inhalt(await c.callTool({ name: "unternehmen_auflisten", arguments: {} })));
    expect(liste[0].ort).toBeNull();
    await c.close();
  });

  it("Sprint 7: Kontenplan über MCP: lesen mit den neuen Feldern; anlegen, ändern, löschen nur für den Inhaber (ein Schlüssel ist keiner)", async () => {
    const c = await verbinden(ENTWURF);
    const konten = JSON.parse(inhalt(await c.callTool({ name: "konto_abfragen", arguments: { unternehmenId: u1 } }))) as { nummer: string; mwst: string; bebucht: boolean; systemkonto: boolean }[];
    expect(konten.find((k) => k.nummer === "2200")).toMatchObject({ mwst: "optional", systemkonto: true });
    expect(konten.find((k) => k.nummer === "1020")).toMatchObject({ systemkonto: false });
    const anlegen = await c.callTool({ name: "konto_anlegen", arguments: { unternehmenId: u1, nummer: "6588", bezeichnung: "Cloud", art: "aufwand", gruppe: "65 Verwaltungs- und Informatikaufwand", idempotenzSchluessel: "mcp-s7-0001" } });
    expect(anlegen.isError).toBe(true);
    expect(inhalt(anlegen)).toContain("keine_berechtigung");
    const aendern = await c.callTool({ name: "konto_aendern", arguments: { unternehmenId: u1, kontonummer: "6500", gesperrt: true, idempotenzSchluessel: "mcp-s7-0002" } });
    expect(inhalt(aendern)).toContain("keine_berechtigung");
    const leer = await c.callTool({ name: "konto_aendern", arguments: { unternehmenId: u1, kontonummer: "6500", idempotenzSchluessel: "mcp-s7-0003" } });
    expect(inhalt(leer)).toContain("ungueltige_eingabe");
    const loeschen = await c.callTool({ name: "konto_loeschen", arguments: { unternehmenId: u1, kontonummer: "6500" } });
    expect(loeschen.isError).toBe(true);
    expect(inhalt(loeschen)).toContain("keine_berechtigung");
    const fremd = await c.callTool({ name: "konto_aendern", arguments: { unternehmenId: u2, kontonummer: "6500", bezeichnung: "fremd", idempotenzSchluessel: "mcp-s7-0004" } });
    expect(fremd.isError).toBe(true);
    await c.close();
  });

  it("Sprint 9: Sammelaktion und Sammelkonten über MCP: lesen für alle, die Sammelaktion nur für den Inhaber; Partner mit Sammelkonto", async () => {
    const c = await verbinden(ENTWURF);
    const konten = JSON.parse(inhalt(await c.callTool({ name: "konto_abfragen", arguments: { unternehmenId: u1 } }))) as { nummer: string; sammelkonto: string | null; sammelkonto_standard: boolean; systemkonto: boolean }[];
    expect(konten.find((k) => k.nummer === "1100")).toMatchObject({ sammelkonto: "debitoren", sammelkonto_standard: true, systemkonto: false });
    const werkzeug = (await c.listTools()).tools.find((w) => w.name === "konten_sammelaktion")!;
    expect(Object.keys(werkzeug.inputSchema.properties ?? {}).sort()).toEqual(["aktion", "bis", "idempotenzSchluessel", "kostenstelle", "mwst", "nummern", "nurPruefen", "unternehmenId", "von"]);
    for (const args of [{ aktion: "sperren", nummern: ["6500"] }, { aktion: "aendern", von: "6000", bis: "6999", mwst: "nein" }, { aktion: "loeschen", nummern: ["6500"], nurPruefen: true }]) {
      const r = await c.callTool({ name: "konten_sammelaktion", arguments: { unternehmenId: u1, ...args, idempotenzSchluessel: `mcp-s9-${JSON.stringify(args).length}` } });
      expect(r.isError).toBe(true);
      expect(inhalt(r)).toContain("keine_berechtigung");
    }
    const standard = await c.callTool({ name: "konto_aendern", arguments: { unternehmenId: u1, kontonummer: "1100", sammelkontoStandard: true, idempotenzSchluessel: "mcp-s9-0001" } });
    expect(inhalt(standard)).toContain("keine_berechtigung");
    const p = await c.callTool({ name: "geschaeftspartner_anlegen", arguments: { unternehmenId: u1, name: "MCP Sammelkonto AG", kunde: true, lieferant: true, sammelkontoLieferant: "2000", idempotenzSchluessel: "mcp-s9-0002" } });
    expect(p.isError).toBeFalsy();
    expect(JSON.parse(inhalt(p).split("\n\n").slice(1).join("\n\n"))).toMatchObject({ sammelkontoKunde: "1100", sammelkontoLieferant: "2000" });
    const falsch = await c.callTool({ name: "geschaeftspartner_anlegen", arguments: { unternehmenId: u1, name: "MCP Falsch AG", kunde: true, sammelkontoKunde: "2000", idempotenzSchluessel: "mcp-s9-0003" } });
    expect(falsch.isError).toBe(true);
    expect(inhalt(falsch)).toContain("ungueltige_eingabe");
    const suche = JSON.parse(inhalt(await c.callTool({ name: "geschaeftspartner_suchen", arguments: { unternehmenId: u1, suche: "MCP Sammelkonto" } })));
    expect(suche[0]).toMatchObject({ sammelkontoKunde: "1100", sammelkontoLieferant: "2000" });
    await c.close();
  });

  it("Sprint 11: MWST-Codes über MCP: lesen für alle, pflegen nur für den Inhaber; Buchen mit Code rechnet die Steuer; fremder Zugang sieht nichts", async () => {
    const c = await verbinden(ENTWURF);
    const codes = JSON.parse(inhalt(await c.callTool({ name: "mwst_codes_auflisten", arguments: { unternehmenId: u1 } }))) as { id: string; code: string; satz: string; typ: string; umsatzsteuerKonto: string | null; vorsteuerKonto: string | null }[];
    expect(codes).toHaveLength(25);
    const v81 = codes.find((x) => x.code === "V81")!;
    expect(v81).toMatchObject({ satz: "8.10", typ: "umsatzsteuer", umsatzsteuerKonto: "2200", vorsteuerKonto: null });
    const versuche: [string, Record<string, unknown>][] = [
      ["mwst_code_anlegen", { code: "T1", bezeichnung: "Test", satz: "1", typ: "umsatzsteuer", betragsart: "inklusive", umsatzsteuerKonto: "2200", idempotenzSchluessel: "mcp-s11-0001" }],
      ["mwst_code_aendern", { mwstCode: "V38", gesperrt: true, idempotenzSchluessel: "mcp-s11-0002" }],
      ["mwst_code_loeschen", { mwstCode: "V38" }],
      ["mwst_codes_sammelaktion", { aktion: "sperren", codes: ["V38"], idempotenzSchluessel: "mcp-s11-0003" }],
    ];
    for (const [name, args] of versuche) {
      const r = await c.callTool({ name, arguments: { unternehmenId: u1, ...args } });
      expect(r.isError, name).toBe(true);
      expect(inhalt(r)).toContain("keine_berechtigung");
    }
    expect(inhalt(await c.callTool({ name: "mwst_code_aendern", arguments: { unternehmenId: u1, mwstCode: "V38", idempotenzSchluessel: "mcp-s11-0004" } }))).toContain("ungueltige_eingabe");
    const konten = JSON.parse(inhalt(await c.callTool({ name: "konto_abfragen", arguments: { unternehmenId: u1 } }))) as { id: string; nummer: string }[];
    const k = (n: string) => konten.find((x) => x.nummer === n)!.id;
    const b = await c.callTool({
      name: "buchung_erfassen",
      arguments: { unternehmenId: u1, datum: "2026-06-02", text: "Verkauf mit MWST", idempotenzSchluessel: "mcp-s11-0005", zeilen: [{ kontoId: k("1020"), seite: "S", betrag: "108.10" }, { kontoId: k("3200"), seite: "H", betrag: "108.10", mwstCodeId: v81.id }] },
    });
    expect(b.isError, inhalt(b)).toBeFalsy();
    const buchung = JSON.parse(inhalt(b).split("\n\n").slice(1).join("\n\n")) as { zeilen: { kontoNummer: string; betrag: string; mwstCode: string | null; mwstBezugZeile: number | null }[] };
    expect(buchung.zeilen.map((z) => `${z.kontoNummer} ${z.betrag}`)).toEqual(["1020 108.10", "3200 100.00", "2200 8.10"]);
    expect(buchung.zeilen[2]).toMatchObject({ mwstCode: "V81", mwstBezugZeile: 2 });
    const fremd = await c.callTool({ name: "mwst_codes_auflisten", arguments: { unternehmenId: u2 } });
    expect(fremd.isError).toBe(true);
    await c.close();
  });

  it("bietet die Werkzeuge an", async () => {
    const c = await verbinden(ENTWURF);
    const { tools } = await c.listTools();
    expect(tools.map((x) => x.name).sort()).toEqual([
      "archiv_pruefen", "beleg_hochladen", "beleg_verknuepfen", "belege_auflisten", "bericht_abrufen", "buchung_erfassen", "buchung_protokoll", "buchung_stornieren", "buchungen_auflisten", "geschaeftspartner_aendern", "geschaeftspartner_anlegen", "geschaeftspartner_sammelaktion", "geschaeftspartner_suchen",
      "konten_sammelaktion", "konto_abfragen", "konto_aendern", "konto_anlegen", "konto_loeschen", "kostenstelle_aendern", "kostenstelle_anlegen", "kostenstelle_loeschen", "kostenstellen_auflisten", "kostenstellen_sammelaktion",
      "lieferantenrechnung_abrufen", "lieferantenrechnung_erfassen", "lieferantenrechnung_hochladen", "lieferantenrechnung_verwerfen", "lieferantenrechnungen_auflisten",
      "mwst_code_aendern", "mwst_code_anlegen", "mwst_code_loeschen", "mwst_codes_auflisten", "mwst_codes_sammelaktion", "profil_abrufen", "profil_aendern", "uebernahme_ausfuehren", "uebernahme_vorschau", "unternehmen_aendern", "unternehmen_auflisten",
      "zahlungsbedingung_anlegen", "zahlungsbedingungen_auflisten",
    ]);
    await c.close();
  });

  it("AK1/AK2: erfasst eine Buchung als Entwurf, mit den Rechten des Zugangs, Weg mcp im Protokoll", async () => {
    const c = await verbinden(ENTWURF);
    const liste = JSON.parse(inhalt(await c.callTool({ name: "unternehmen_auflisten", arguments: {} })));
    expect(liste.map((u: { id: string }) => u.id)).toEqual([u1]);
    const konten = JSON.parse(inhalt(await c.callTool({ name: "konto_abfragen", arguments: { unternehmenId: u1 } })));
    const id = (n: string) => konten.find((k: { nummer: string }) => k.nummer === n).id;
    const r = await c.callTool({
      name: "buchung_erfassen",
      arguments: {
        unternehmenId: u1,
        datum: "2026-06-01",
        text: "Software-Abo",
        zeilen: [
          { kontoId: id("6570"), seite: "S", betrag: "49.00" },
          { kontoId: id("1020"), seite: "H", betrag: "49.00" },
        ],
        idempotenzSchluessel: "mcp-test-0001",
      },
    });
    expect(r.isError).toBeFalsy();
    expect(inhalt(r)).toContain("Entwurf erfasst");
    const buchung = JSON.parse(inhalt(r).split("\n\n")[1]!);
    expect(buchung.status).toBe("entwurf");
    expect(buchung.quelle).toBe("mcp");
    // derselbe Schlüssel: keine zweite Buchung
    const r2 = await c.callTool({ name: "buchung_erfassen", arguments: { unternehmenId: u1, datum: "2026-06-01", text: "Software-Abo", zeilen: buchung.zeilen.map((z: { kontoId: string; seite: string; betrag: string }) => ({ kontoId: z.kontoId, seite: z.seite, betrag: z.betrag })), idempotenzSchluessel: "mcp-test-0001" } });
    expect(JSON.parse(inhalt(r2).split("\n\n")[1]!).id).toBe(buchung.id);
    // direkt buchen ist mit diesem Schlüssel verboten
    const r3 = await c.callTool({ name: "buchung_erfassen", arguments: { unternehmenId: u1, datum: "2026-06-01", text: "x", zeilen: buchung.zeilen.map((z: { kontoId: string; seite: string; betrag: string }) => ({ kontoId: z.kontoId, seite: z.seite, betrag: z.betrag })), idempotenzSchluessel: "mcp-test-0002", buchen: true } });
    expect(r3.isError).toBe(true);
    expect(inhalt(r3)).toContain("keine_berechtigung");
    // F4 AK3: Protokoll über MCP, mit Weg mcp
    const liste2 = JSON.parse(inhalt(await c.callTool({ name: "buchungen_auflisten", arguments: { unternehmenId: u1, status: "entwurf" } })));
    expect(JSON.stringify(liste2)).toContain(buchung.id);
    const prot = await c.callTool({ name: "buchung_protokoll", arguments: { unternehmenId: u1, buchungId: buchung.id } });
    expect(prot.isError).toBeFalsy();
    expect(inhalt(prot)).toContain("mcp");
    await c.close();
  });

  it("AK2: ein fremder Zugang sieht das Unternehmen nicht", async () => {
    const c = await verbinden(FREMD);
    const r = await c.callTool({ name: "konto_abfragen", arguments: { unternehmenId: u1, kontonummer: "1020" } });
    expect(r.isError).toBe(true);
    expect(inhalt(r)).toContain("keine_berechtigung");
    await c.close();
  });

  it("F7 AK3: Geschäftspartner und Kostenstellen über MCP; IBAN nur durch Menschen", async () => {
    const c = await verbinden(ENTWURF);
    const p = await c.callTool({
      name: "geschaeftspartner_anlegen",
      arguments: { unternehmenId: u1, name: "Druckerei Muster AG", lieferant: true, ort: "Thun", uid: "CHE-116.281.710", idempotenzSchluessel: "mcp-partner-0001" },
    });
    expect(p.isError).toBeFalsy();
    expect(JSON.parse(inhalt(p).split("\n\n").slice(1).join("\n\n"))).toMatchObject({ name: "Druckerei Muster AG", uid: "CHE-116.281.710", lieferant: true });
    const falsch = await c.callTool({
      name: "geschaeftspartner_anlegen",
      arguments: { unternehmenId: u1, name: "Falsch AG", kunde: true, uid: "CHE-116.281.711", idempotenzSchluessel: "mcp-partner-0002" },
    });
    expect(falsch.isError).toBe(true);
    expect(inhalt(falsch)).toContain("uid_ungueltig");
    const gefunden = JSON.parse(inhalt(await c.callTool({ name: "geschaeftspartner_suchen", arguments: { unternehmenId: u1, suche: "Druckerei" } })));
    expect(gefunden).toHaveLength(1);
    // Sprint 12: Kostenstellen pflegt nur der Inhaber. Der Zugang (Rolle Buchhalter) listet auf, ändert aber nichts.
    await rebellTest.als({ typ: "benutzer", benutzerId: inhaberTest }, "api", async (trx, k) => {
      const { kostenstelleAnlegen } = await import("@rebell/db");
      await kostenstelleAnlegen(trx, k, u1, { nummer: "100", bezeichnung: "Verwaltung", gueltigBis: "2026-12-31" });
    });
    const versuche: [string, Record<string, unknown>][] = [
      ["kostenstelle_anlegen", { nummer: "110", bezeichnung: "Verkauf", idempotenzSchluessel: "mcp-ks-0001" }],
      ["kostenstelle_aendern", { kostenstelle: "100", bezeichnung: "Anders", idempotenzSchluessel: "mcp-ks-0002" }],
      ["kostenstelle_loeschen", { kostenstelle: "100" }],
      ["kostenstellen_sammelaktion", { aktion: "sperren", von: "100", bis: "199", idempotenzSchluessel: "mcp-ks-0003" }],
    ];
    for (const [name, args] of versuche) {
      const r = await c.callTool({ name, arguments: { unternehmenId: u1, ...args } });
      expect(r.isError, name).toBe(true);
      expect(inhalt(r), name).toContain("keine_berechtigung");
    }
    expect(inhalt(await c.callTool({ name: "kostenstelle_aendern", arguments: { unternehmenId: u1, kostenstelle: "100", idempotenzSchluessel: "mcp-ks-0004" } }))).toContain("ungueltige_eingabe");
    const liste = JSON.parse(inhalt(await c.callTool({ name: "kostenstellen_auflisten", arguments: { unternehmenId: u1 } })));
    expect(liste).toMatchObject([{ nummer: "100", bezeichnung: "Verwaltung", aktiv: true, gueltigVon: null, gueltigBis: "2026-12-31", bebucht: false }]);
    // fremder Zugang sieht nichts
    const f = await verbinden(FREMD);
    const fremd = await f.callTool({ name: "geschaeftspartner_suchen", arguments: { unternehmenId: u1 } });
    expect(fremd.isError).toBe(true);
    await c.close();
    await f.close();
  });

  it("F10: Zahlungsbedingungen über MCP; Raten müssen 100 % ergeben; fremder Zugang sieht nichts", async () => {
    const c = await verbinden(ENTWURF);
    const z = await c.callTool({
      name: "zahlungsbedingung_anlegen",
      arguments: { unternehmenId: u1, kuerzel: "30-2-10", bezeichnung: "30 Tage netto, 10 Tage 2 %", tageNetto: 30, skonto: [{ tage: 10, prozent: "2.00" }], idempotenzSchluessel: "mcp-zb-0001" },
    });
    expect(z.isError).toBeFalsy();
    const falsch = await c.callTool({
      name: "zahlungsbedingung_anlegen",
      arguments: { unternehmenId: u1, kuerzel: "R2", bezeichnung: "Raten", tageNetto: 60, raten: [{ prozent: "50.00", tage: 30 }, { prozent: "40.00", tage: 60 }], idempotenzSchluessel: "mcp-zb-0002" },
    });
    expect(falsch.isError).toBe(true);
    expect(inhalt(falsch)).toContain("zahlungsbedingung_ungueltig");
    const liste = JSON.parse(inhalt(await c.callTool({ name: "zahlungsbedingungen_auflisten", arguments: { unternehmenId: u1 } })));
    expect(liste.map((x: { kuerzel: string }) => x.kuerzel)).toEqual(["30-2-10"]);
    const f = await verbinden(FREMD);
    expect((await f.callTool({ name: "zahlungsbedingungen_auflisten", arguments: { unternehmenId: u1 } })).isError).toBe(true);
    await c.close();
    await f.close();
  });

  it("F8: Bericht über MCP abrufen; fremder Zugang sieht nichts", async () => {
    const c = await verbinden(ENTWURF);
    const b = await c.callTool({ name: "bericht_abrufen", arguments: { unternehmenId: u1, bericht: "bilanz", stichtag: "2026-12-31" } });
    expect(b.isError).toBeFalsy();
    const bilanz = JSON.parse(inhalt(b));
    expect(bilanz.summeAktiven).toBe(bilanz.summePassiven);
    const s = await c.callTool({ name: "bericht_abrufen", arguments: { unternehmenId: u1, bericht: "saldenliste", bis: "2026-12-31" } });
    expect(JSON.parse(inhalt(s)).summeSaldo).toBe("0.00");
    // Sprint 15: Kontoauszug über dasselbe Werkzeug
    const ka = await c.callTool({ name: "bericht_abrufen", arguments: { unternehmenId: u1, bericht: "kontoauszug", konto: "1020", von: "2026-01-01", bis: "2026-12-31" } });
    expect(ka.isError).toBeFalsy();
    const auszug = JSON.parse(inhalt(ka));
    const salden = JSON.parse(inhalt(await c.callTool({ name: "bericht_abrufen", arguments: { unternehmenId: u1, bericht: "saldenliste", von: "2026-01-01", bis: "2026-12-31" } })));
    expect(auszug.konto.nummer).toBe("1020");
    expect(auszug.umsatz).toBe(salden.zeilen.find((z: { nummer: string }) => z.nummer === "1020")?.saldo ?? "0.00");
    expect(Array.isArray(auszug.zeilen)).toBe(true);
    const ohneKonto = await c.callTool({ name: "bericht_abrufen", arguments: { unternehmenId: u1, bericht: "kontoauszug", von: "2026-01-01", bis: "2026-12-31" } });
    expect(ohneKonto.isError).toBe(true);
    const f = await verbinden(FREMD);
    const fremd = await f.callTool({ name: "bericht_abrufen", arguments: { unternehmenId: u1, bericht: "erfolgsrechnung", von: "2026-01-01", bis: "2026-12-31" } });
    expect(fremd.isError).toBe(true);
    const fremdAuszug = await f.callTool({ name: "bericht_abrufen", arguments: { unternehmenId: u1, bericht: "kontoauszug", konto: "1020", von: "2026-01-01", bis: "2026-12-31" } });
    expect(fremdAuszug.isError).toBe(true);
    await c.close();
    await f.close();
  });

  it("F9: Beleg über MCP archivieren, auflisten und das Archiv prüfen", async () => {
    const c = await verbinden(ENTWURF);
    const pdf = Buffer.from("%PDF-1.4\n% Quittung MCP\n%%EOF\n").toString("base64");
    const h = await c.callTool({ name: "beleg_hochladen", arguments: { unternehmenId: u1, dateiname: "quittung.pdf", inhaltBase64: pdf, idempotenzSchluessel: "mcp-beleg-0001" } });
    expect(h.isError, inhalt(h)).toBeFalsy();
    const beleg = JSON.parse(inhalt(h).split("\n\n").slice(1).join("\n\n"));
    expect(beleg).toMatchObject({ dateiname: "quittung.pdf", medientyp: "application/pdf", kanal: "mcp" });
    const nochmals = await c.callTool({ name: "beleg_hochladen", arguments: { unternehmenId: u1, dateiname: "quittung.pdf", inhaltBase64: pdf, idempotenzSchluessel: "mcp-beleg-0002" } });
    expect(inhalt(nochmals)).toContain("schon archiviert");
    const liste = JSON.parse(inhalt(await c.callTool({ name: "belege_auflisten", arguments: { unternehmenId: u1 } })));
    expect(liste.map((b: { id: string }) => b.id)).toContain(beleg.id);
    const p = JSON.parse(inhalt(await c.callTool({ name: "archiv_pruefen", arguments: {} })));
    expect(p).toMatchObject({ ok: true, belege: { geprueft: 1, ohneInhalt: 0 }, versiegelung: { glieder: p.glieder, nachgetragen: 0, imSpeicherGeprueft: p.glieder } });
    expect(p.glieder).toBeGreaterThan(0);
    const f = await verbinden(FREMD);
    expect((await f.callTool({ name: "belege_auflisten", arguments: { unternehmenId: u1 } })).isError).toBe(true);
    await c.close();
    await f.close();
  });

  it("Sprint 16: Lieferantenrechnung über MCP hochladen (QR-Code wird gelesen), auflisten, abrufen, Zwischenstand speichern, verwerfen", async () => {
    const c = await verbinden(ENTWURF);
    const pdf = (await testRechnungPdf({ zeilen: ["Muster & Söhne AG", "Rechnung 2026-17"], qr: swissQrText() })).toString("base64");
    const h = await c.callTool({ name: "lieferantenrechnung_hochladen", arguments: { unternehmenId: u1, dateiname: "muster.pdf", inhaltBase64: pdf, idempotenzSchluessel: "mcp-s16-0001" } });
    expect(h.isError, inhalt(h)).toBeFalsy();
    const id = JSON.parse(inhalt(h).split("\n\n").slice(1).join("\n\n")).id;
    await app.rechnungLeser.leer();
    const liste = JSON.parse(inhalt(await c.callTool({ name: "lieferantenrechnungen_auflisten", arguments: { unternehmenId: u1, status: "bereit" } })));
    expect(liste.map((x: { id: string }) => x.id)).toEqual([id]);
    const d = JSON.parse(inhalt(await c.callTool({ name: "lieferantenrechnung_abrufen", arguments: { unternehmenId: u1, rechnungId: id } })));
    expect(d).toMatchObject({ status: "bereit", brutto: "1949.75", iban: "CH4431999123000889012", zahlungsreferenz: "210000000003139471430009017", lieferant: null });
    expect(d.abgleich).toMatchObject({ ergebnis: "keiner", iban: "neu" });
    const s = await c.callTool({ name: "lieferantenrechnung_erfassen", arguments: { unternehmenId: u1, rechnungId: id, rechnungsnummer: "2026-17", nurSpeichern: true, idempotenzSchluessel: "mcp-s16-0002" } });
    expect(inhalt(s)).toContain("Zwischenstand gespeichert");
    const e = await c.callTool({ name: "lieferantenrechnung_erfassen", arguments: { unternehmenId: u1, rechnungId: id, idempotenzSchluessel: "mcp-s16-0003" } });
    expect(e.isError).toBe(true);
    expect(inhalt(e)).toMatch(/rechnung_unvollstaendig|nebenbuch_nicht_aktiv/);
    const v = await c.callTool({ name: "lieferantenrechnung_verwerfen", arguments: { unternehmenId: u1, rechnungId: id, idempotenzSchluessel: "mcp-s16-0004" } });
    expect(inhalt(v)).toContain("Rechnung verworfen");
    const f = await verbinden(FREMD);
    expect((await f.callTool({ name: "lieferantenrechnungen_auflisten", arguments: { unternehmenId: u1 } })).isError).toBe(true);
    await c.close();
    await f.close();
  });

  it("K8: Vorschau eines Banana-Exports mit Rückfragen; Übernahme nur mit Recht zum Buchen", async () => {
    const { readFileSync } = await import("node:fs");
    const b64 = readFileSync(new URL("../../domain/testdaten/banana-excel-muster.xml", import.meta.url)).toString("base64");
    const c = await verbinden(ENTWURF);
    const v = await c.callTool({ name: "uebernahme_vorschau", arguments: { unternehmenId: u1, inhaltBase64: b64 } });
    expect(v.isError, inhalt(v)).toBeFalsy();
    expect(inhalt(v)).toContain("1 Rückfragen offen");
    const daten = JSON.parse(inhalt(v).split("\n\n").slice(1).join("\n\n"));
    expect(daten.rueckfragen.map((r: { konto: string }) => r.konto)).toEqual(["1091"]);
    expect(daten.vortrag.differenz).toBe("0.00");
    const a = await c.callTool({
      name: "uebernahme_ausfuehren",
      arguments: { unternehmenId: u1, inhaltBase64: b64, beginn: "2026-01-01", entscheide: { "1091": { aktion: "weglassen" } }, idempotenzSchluessel: "mcp-uebernahme-1" },
    });
    expect(a.isError).toBe(true);
    expect(inhalt(a)).toContain("keine_berechtigung");
    await c.close();
  });

  it("Sprint 13: Geschäftspartner über MCP: Nummer, neue Felder, Dubletten-Hinweis, ändern, Kontaktperson; sperren nur als Person", async () => {
    const c = await verbinden(ENTWURF);
    const daten = (r: unknown) => JSON.parse(inhalt(r).split("\n\n").slice(1).join("\n\n"));
    const a = await c.callTool({
      name: "geschaeftspartner_anlegen",
      arguments: { unternehmenId: u1, art: "privatperson", anrede: "herr", vorname: "Peter", name: "Müller", strasse: "Rheingasse", hausnummer: "4", plz: "4058", ort: "Basel", email: "peter.mueller@beispiel.example", kunde: true, idempotenzSchluessel: "mcp-s13-0001" },
    });
    expect(a.isError, inhalt(a)).toBeFalsy();
    const p = daten(a);
    expect(p).toMatchObject({ art: "privatperson", anzeigename: "Müller Peter", hausnummer: "4", aktiv: true });
    expect(inhalt(a)).toContain(`Geschäftspartner ${p.nummer} angelegt.`);
    const doppelt = await c.callTool({ name: "geschaeftspartner_anlegen", arguments: { unternehmenId: u1, art: "privatperson", vorname: "peter", name: "MÜLLER", ort: "Basel", kunde: true, idempotenzSchluessel: "mcp-s13-0002" } });
    expect(doppelt.isError).toBe(true);
    expect(inhalt(doppelt)).toContain("partner_dublette");
    expect(inhalt(doppelt)).toContain(`"nummer":${p.nummer}`);
    const trotzdem = await c.callTool({ name: "geschaeftspartner_anlegen", arguments: { unternehmenId: u1, art: "privatperson", vorname: "Peter", name: "Müller", ort: "Basel", kunde: true, dublettenBestaetigt: true, idempotenzSchluessel: "mcp-s13-0003" } });
    expect(daten(trotzdem).nummer).toBe(p.nummer + 1);

    const g = await c.callTool({
      name: "geschaeftspartner_aendern",
      arguments: { unternehmenId: u1, partner: p.nummer, telefon: "+41 61 555 00 00", kontaktperson: { name: "Müller", vorname: "Ruth", funktion: "Ehefrau" }, idempotenzSchluessel: "mcp-s13-0004" },
    });
    expect(g.isError, inhalt(g)).toBeFalsy();
    expect(daten(g)).toMatchObject({ telefon: "+41 61 555 00 00", kontaktpersonen: [{ name: "Müller", vorname: "Ruth", funktion: "Ehefrau" }] });
    const kp = daten(g).kontaktpersonen[0].id;
    const weg = await c.callTool({ name: "geschaeftspartner_aendern", arguments: { unternehmenId: u1, partner: p.id, kontaktperson: { id: kp, entfernen: true }, idempotenzSchluessel: "mcp-s13-0005" } });
    expect(daten(weg).kontaktpersonen).toEqual([]);
    const einer = await c.callTool({ name: "geschaeftspartner_suchen", arguments: { unternehmenId: u1, partner: p.nummer } });
    expect(daten(einer)).toMatchObject({ id: p.id, nummer: p.nummer, bankverbindungen: [] });
    const liste = JSON.parse(inhalt(await c.callTool({ name: "geschaeftspartner_suchen", arguments: { unternehmenId: u1, suche: String(p.nummer), nurAktive: true } })));
    expect(liste.map((x: { nummer: number }) => x.nummer)).toEqual([p.nummer]);

    // Sperren und Sammelaktion sind Personen vorbehalten: der API-Schlüssel wird abgewiesen
    const sperren = await c.callTool({ name: "geschaeftspartner_aendern", arguments: { unternehmenId: u1, partner: p.nummer, aktiv: false, idempotenzSchluessel: "mcp-s13-0006" } });
    expect(sperren.isError).toBe(true);
    expect(inhalt(sperren)).toContain("keine_berechtigung");
    const sammel = await c.callTool({ name: "geschaeftspartner_sammelaktion", arguments: { unternehmenId: u1, aktion: "sperren", von: p.nummer, bis: p.nummer + 1, idempotenzSchluessel: "mcp-s13-0007" } });
    expect(sammel.isError).toBe(true);
    expect(inhalt(sammel)).toContain("keine_berechtigung");
    await c.close();
    const f = await verbinden(FREMD);
    const fremd = await f.callTool({ name: "geschaeftspartner_suchen", arguments: { unternehmenId: u1, partner: p.nummer } });
    expect(fremd.isError).toBe(true);
    await f.close();
  });
});
