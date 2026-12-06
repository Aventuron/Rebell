/**
 * Prüffälle F5 (MCP): Werkzeuge mit den Rechten des Zugangs, Entwürfe als Standard.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Rebell, schluesselHash } from "@rebell/db";
import { testDatenbank, type TestDb } from "@rebell/db/test";
import { bauen } from "./app.js";
import { mcpAnbinden } from "./mcp.js";

let t: TestDb;
let app: FastifyInstance;
let basis: string;
let u1: string;
let u2: string;
const ENTWURF = "rbl_mcp_entwurf_1234567890";
const FREMD = "rbl_mcp_fremd_1234567890";

async function verbinden(schluessel: string) {
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${basis}/mcp`), { requestInit: { headers: { authorization: `Bearer ${schluessel}` } } }));
  return client;
}

const inhalt = (r: unknown) => (r as { content: { text: string }[] }).content[0]!.text;

beforeAll(async () => {
  t = await testDatenbank();
  const rebell = new Rebell(t.api);
  const a = (await t.admin.query("select * from rebell.mandant_eroeffnen('M', 'M GmbH', 'gmbh', 'I', 'i@mcp.test')")).rows[0];
  const b = (await t.admin.query("select * from rebell.mandant_eroeffnen('N', 'N GmbH', 'gmbh', 'I', 'i@mcp2.test')")).rows[0];
  u1 = a.unternehmen_id;
  u2 = b.unternehmen_id;
  for (const [m, u, s] of [[a, u1, ENTWURF], [b, u2, FREMD]] as const) {
    await rebell.als({ typ: "benutzer", benutzerId: m.benutzer_id }, "api", async (trx, k) => {
      const { kontenplanEinrichten, geschaeftsjahrEroeffnen } = await import("@rebell/db");
      await kontenplanEinrichten(trx, k, u, "gmbh", "schlank", "effektiv");
      await geschaeftsjahrEroeffnen(trx, k, u, "2026-01-01");
      const sch = await trx.insertInto("rebell.api_schluessel").values({ mandant_id: k.mandantId, bezeichnung: "Claude", praefix: s.slice(0, 8), hash: schluesselHash(s), agent_name: "Claude Desktop" }).returning("id").executeTakeFirstOrThrow();
      await trx.insertInto("rebell.api_schluessel_berechtigung").values({ mandant_id: k.mandantId, api_schluessel_id: sch.id, unternehmen_id: u, rolle: "buchhalter" }).execute();
    });
  }
  app = await bauen({ rebell });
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

  it("bietet die Werkzeuge an", async () => {
    const c = await verbinden(ENTWURF);
    const { tools } = await c.listTools();
    expect(tools.map((x) => x.name).sort()).toEqual(["buchung_erfassen", "buchung_protokoll", "buchung_stornieren", "buchungen_auflisten", "konto_abfragen", "unternehmen_auflisten"]);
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
});
