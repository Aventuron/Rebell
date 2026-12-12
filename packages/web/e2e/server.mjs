/**
 * Testserver für die Oberflächentests (F6): frische Testdatenbank, Muster GmbH (erfunden),
 * echte API mit Better Auth und MCP, dazu die gebaute Oberfläche aus dist/ auf derselben Herkunft
 * (wie im Betrieb hinter Caddy). Nur Testdaten.
 */
import { generateKeyPairSync } from "node:crypto";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path, { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Rebell, Versiegler, geschaeftsjahrEroeffnen, kontenplanEinrichten, kontoAendern, kostenstelleAnlegen, schluesselHash, unternehmenAendern } from "@rebell/db";
import { testDatenbank } from "@rebell/db/test";
import { bauen, authErstellen, authPool, sitzungAus, mcpAnbinden, seitenAnbinden, DateiSpeicher, TestPost } from "@rebell/api";

const PORT = Number(process.env.E2E_PORT ?? 4310);
const BASIS = `http://localhost:${PORT}`;
export const EMAIL = "reto@muster.test";
export const PASSWORT = "ein-langes-Passwort-2026";
const CLAUDE = "rbl_e2e_claude_0123456789";
const DIST = fileURLToPath(new URL("../dist/", import.meta.url));

const t = await testDatenbank();
const m = (await t.admin.query("select * from rebell.mandant_eroeffnen('Reto Test', 'Muster GmbH', 'gmbh', 'Reto Test', $1)", [EMAIL])).rows[0];
const archiv = await mkdtemp(path.join(tmpdir(), "rebell-e2e-archiv-"));
const belegSpeicher = new DateiSpeicher(archiv);
const rebell = new Rebell(t.api, new Versiegler(generateKeyPairSync("ed25519").privateKey, belegSpeicher));
await rebell.als({ typ: "benutzer", benutzerId: m.benutzer_id }, "api", async (trx, k) => {
  await trx.updateTable("rebell.unternehmen").set({ mwst_methode: "effektiv" }).where("id", "=", m.unternehmen_id).execute();
  await kontenplanEinrichten(trx, k, m.unternehmen_id, "gmbh", "schlank", "effektiv");
  await geschaeftsjahrEroeffnen(trx, k, m.unternehmen_id, "2026-01-01");
  // F7: Kostenstelle und Pflicht-Kostenstelle auf dem Mietaufwand
  await kostenstelleAnlegen(trx, k, m.unternehmen_id, { nummer: "100", bezeichnung: "Verwaltung" });
  // Sprint 9: Kostenstellen und Nebenbücher aktiviert (das Aktivieren setzt Aufwand und Ertrag auf «Pflicht»).
  // Danach gilt «Pflicht» hier nur für den Mietaufwand; die übrigen Erfolgskonten sind «optional», damit die
  // Prüffälle F6 ohne Kostenstelle buchen.
  await unternehmenAendern(trx, k, m.unternehmen_id, { kostenstellenAktiv: true, debitorenAktiv: true, kreditorenAktiv: true });
  await trx.updateTable("rebell.konto").set({ kostenstelle: "optional" }).where("unternehmen_id", "=", m.unternehmen_id).where("art", "in", ["aufwand", "ertrag"]).where("nummer", "<>", "6000").execute();
  const s = await trx
    .insertInto("rebell.api_schluessel")
    .values({ mandant_id: k.mandantId, bezeichnung: "Claude", praefix: CLAUDE.slice(0, 8), hash: schluesselHash(CLAUDE), agent_name: "Claude" })
    .returning("id")
    .executeTakeFirstOrThrow();
  await trx.insertInto("rebell.api_schluessel_berechtigung").values({ mandant_id: k.mandantId, api_schluessel_id: s.id, unternehmen_id: m.unternehmen_id, rolle: "buchhalter" }).execute();
});

const u = new URL(t.api.options.connectionString);
const pool = authPool(u.toString());
// F11: E-Mails werden gesammelt statt versendet; die Tests lesen sie unter /_test/post
const post = new TestPost();
const auth = authErstellen({ pool, basisUrl: BASIS, geheimnis: "e2e-geheimnis-".repeat(4), ratenbegrenzung: false, post });
const app = await bauen({ rebell, auth, sitzung: sitzungAus(auth, pool), speicher: belegSpeicher, post, registrierungGrenze: 1000 });
app.get("/_test/post", { schema: { hide: true } }, async () => post.gesendet);
await mcpAnbinden(app, { basisUrl: BASIS, auth, pool });
seitenAnbinden(app);

// Oberfläche: Dateien aus dist/, sonst index.html (Routen der Oberfläche)
const TYPEN = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".map": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".woff": "font/woff" };
app.setNotFoundHandler(async (req, reply) => {
  if (req.method !== "GET" || req.url.startsWith("/v1/")) return reply.status(404).send({ code: "nicht_gefunden" });
  const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
  const datei = join(DIST, pfad);
  if (datei.startsWith(DIST) && extname(datei)) {
    try {
      return reply.type(TYPEN[extname(datei)] ?? "application/octet-stream").send(await readFile(datei));
    } catch {
      return reply.status(404).send();
    }
  }
  return reply.type(TYPEN[".html"]).send(await readFile(join(DIST, "index.html")));
});

// Konto von Reto (wie nach der Einladung)
const konto = await app.inject({ method: "POST", url: "/v1/auth/sign-up/email", payload: { email: EMAIL, password: PASSWORT, name: "Reto Test" } });
if (konto.statusCode !== 200) throw new Error(`Konto: ${konto.body}`);

// F11: Super-Admin (Betreiber) mit eigenem Mandanten; Zwei-Faktor schaltet der Test in der Oberfläche ein
const ADMIN = "admin@betreiber.test";
await t.admin.query("select * from rebell.mandant_eroeffnen('Betreiber', 'Betreiber GmbH', 'gmbh', 'Betreiber', $1)", [ADMIN]);
const betreiber = await app.inject({ method: "POST", url: "/v1/auth/sign-up/email", payload: { email: ADMIN, password: PASSWORT, name: "Betreiber" } });
if (betreiber.statusCode !== 200) throw new Error(`Betreiber: ${betreiber.body}`);
await t.admin.query("select rebell.super_admin_eintragen($1)", [ADMIN]);

await app.listen({ host: "127.0.0.1", port: PORT });

// Ein Entwurf aus Claude über MCP (wie in Sprint 1 live): Software-Abo 6570 an 1020, CHF 49.00
const konten = await (await fetch(`${BASIS}/v1/unternehmen/${m.unternehmen_id}/konten`, { headers: { authorization: `Bearer ${CLAUDE}` } })).json();
// Aufwandkonten verlangen eine Kostenstelle (Vorgabe seit Sprint 9), darum trägt die Soll-Zeile eine
const kostenstellen = await (await fetch(`${BASIS}/v1/unternehmen/${m.unternehmen_id}/kostenstellen`, { headers: { authorization: `Bearer ${CLAUDE}` } })).json();
const id = (n) => konten.find((k) => k.nummer === n).id;
const client = new Client({ name: "Claude", version: "1" });
await client.connect(new StreamableHTTPClientTransport(new URL(`${BASIS}/mcp`), { requestInit: { headers: { authorization: `Bearer ${CLAUDE}` } } }));
const r = await client.callTool({
  name: "buchung_erfassen",
  arguments: {
    unternehmenId: m.unternehmen_id, datum: "2026-12-01", text: "Software-Abo Dezember", idempotenzSchluessel: "e2e-claude-entwurf-1",
    zeilen: [{ kontoId: id("6570"), seite: "S", betrag: "49.00", kostenstelleId: kostenstellen[0].id }, { kontoId: id("1020"), seite: "H", betrag: "49.00" }],
  },
});
if (r.isError) throw new Error(`MCP: ${JSON.stringify(r.content)}`);
await client.close();
console.log(`E2E-Server bereit auf ${BASIS}`);

const ende = async () => {
  await app.close();
  await pool.end();
  await t.ende();
  process.exit(0);
};
process.on("SIGTERM", ende);
process.on("SIGINT", ende);
