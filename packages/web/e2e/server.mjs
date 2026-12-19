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
import { drehbuchClient, swissQrText, testRechnungPdf } from "@rebell/api/test";
import { Gateway } from "@rebell/gateway";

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

// Sprint 16: erfundene Lieferantenrechnungen. Das Modell ist durch ein Drehbuch ersetzt (kein Aufruf verlässt den Rechner);
// Gateway, Protokoll, QR-Code und PDF sind echt. Die Tests holen die PDF unter /_test/rechnung/<szenario>.
const w = (wert, mehr = {}) => [{ wert, ...mehr }];
const papeterie = (nummer, mehr = {}) => ({
  "Positionen abgrenzen": [
    { position: 1, wert: "P-100 Kopierpapier A4 10 Pak 9.00 8.1% 90.00", wortlaut: "P-100 Kopierpapier A4 10 Pak 9.00 8.1% 90.00" },
    { position: 2, wert: "T-220 Toner schwarz 1 Stk 110.00 8.1% 110.00", wortlaut: "T-220 Toner schwarz 1 Stk 110.00 8.1% 110.00" },
  ],
  "Lieferant Name": w("Papeterie Zumstein AG"), "Lieferant Strasse": w("Marktgasse"), "Lieferant Strassen-Nr.": w("14"), "Lieferant PLZ": w("3011"), "Lieferant Ort": w("Bern"),
  Rechnungsnummer: w(nummer), Rechnungsreferenz: w("Bestellung 4711"), UID: w("CHE-106.017.086", { wortlaut: "CHE-106.017.086 MWST" }), "MWST-ID": w("CHE-106.017.086 MWST"),
  Rechnungsdatum: w("2026-12-01", { wortlaut: "01.12.2026" }), Währung: w("CHF"), Nettobetrag: w("200.00"), Bruttobetrag: w("216.20"),
  "MWST-Sätze": [{ schluessel: "satz", wert: "8.1", wortlaut: "MWST 8.1 %" }, { schluessel: "grundlage", wert: "200.00" }, { schluessel: "betrag", wert: "16.20" }],
  Zahlungsbedingung: [{ schluessel: "wortlaut", wert: "30 Tage netto" }, { schluessel: "tage_netto", wert: "30", wortlaut: "30 Tage netto" }],
  IBAN: w("CH3500790016931234567", { wortlaut: "CH35 0079 0016 9312 3456 7" }), Rechnungsinhalt: w("Büromaterial: Kopierpapier und Toner", { wortlaut: "Kopierpapier A4" }), Belegart: w("rechnung", { wortlaut: "Rechnung" }),
  Rechnungsempfänger: w("Neukundin Treuhand", { confidence: "mittel" }),
  Artikelnummer: [{ position: 1, wert: "P-100" }, { position: 2, wert: "T-220" }], Bezeichnung: [{ position: 1, wert: "Kopierpapier A4" }, { position: 2, wert: "Toner schwarz" }],
  Anzahl: [{ position: 1, wert: "10" }, { position: 2, wert: "1" }], Mengeneinheit: [{ position: 1, wert: "Pak" }, { position: 2, wert: "Stk" }],
  "Preis exkl. MWST": [{ position: 1, wert: "9.00" }, { position: 2, wert: "110.00" }], "MWST-Satz der Position": [{ position: 1, wert: "8.1", wortlaut: "8.1%" }, { position: 2, wert: "8.1", wortlaut: "8.1%" }],
  "Nettobetrag der Position": [{ position: 1, wert: "90.00" }, { position: 2, wert: "110.00" }],
  Positionsinhalt: [{ position: 1, wert: "Büromaterial, Papier", wortlaut: "Kopierpapier A4" }, { position: 2, wert: "Verbrauchsmaterial Drucker", wortlaut: "Toner schwarz" }],
  ...mehr,
});
const papeterieZeilen = (nummer, strasse = "Marktgasse 14") => [
  "Papeterie Zumstein AG", strasse, "3011 Bern", "CHE-106.017.086 MWST", "", "Neukundin Treuhand, 8000 Zürich", "",
  `Rechnung Nr. ${nummer}`, "Datum: 01.12.2026   Ihre Referenz: Bestellung 4711   Zahlbar: 30 Tage netto", "",
  "P-100 Kopierpapier A4 10 Pak 9.00 8.1% 90.00", "T-220 Toner schwarz 1 Stk 110.00 8.1% 110.00", "",
  "Total netto 200.00", "MWST 8.1 % 16.20", "Total CHF 216.20", "", "Zahlbar an CH35 0079 0016 9312 3456 7",
];
const papeterieQr = swissQrText({ iban: "CH3500790016931234567", name: "Papeterie Zumstein AG", strasse: "Marktgasse", hausnummer: "14", plz: "3011", ort: "Bern", betrag: "216.20", referenzart: "NON" });
const RECHNUNGEN = {
  // bekannter Lieferant, alles stimmt
  bekannt: { pdf: { zeilen: papeterieZeilen("R-2026-501"), qr: papeterieQr }, drehbuch: papeterie("R-2026-501") },
  // bekannter Lieferant an neuer Adresse
  umzug: { pdf: { zeilen: papeterieZeilen("R-2026-502", "Neuengasse 7"), qr: papeterieQr }, drehbuch: papeterie("R-2026-502", { "Lieferant Strasse": w("Neuengasse"), "Lieferant Strassen-Nr.": w("7") }) },
  // Lieferant nicht in den Stammdaten, ohne QR-Code
  unbekannt: {
    pdf: { zeilen: ["Gartenbau Hugentobler GmbH", "Seeweg 3", "6300 Zug", "CHE-314.829.070 MWST", "", "Rechnung Nr. 2026-0042", "Datum: 03.12.2026", "Heckenschnitt 450.00", "MWST 8.1 % 36.45", "Total CHF 486.45", "IBAN CH57 0078 1612 3456 7890 1"] },
    drehbuch: {
      "Positionen abgrenzen": [{ position: 1, wert: "Heckenschnitt 450.00" }],
      "Lieferant Name": w("Gartenbau Hugentobler GmbH"), "Lieferant Strasse": w("Seeweg"), "Lieferant Strassen-Nr.": w("3"), "Lieferant PLZ": w("6300"), "Lieferant Ort": w("Zug"),
      Rechnungsnummer: w("2026-0042"), UID: w("CHE-314.829.070", { wortlaut: "CHE-314.829.070 MWST" }), "MWST-ID": w("CHE-314.829.070 MWST"), Rechnungsdatum: w("2026-12-03", { wortlaut: "03.12.2026" }), Währung: w("CHF"),
      Nettobetrag: w("450.00"), Bruttobetrag: w("486.45"), "MWST-Sätze": [{ schluessel: "satz", wert: "8.1", wortlaut: "MWST 8.1 %" }, { schluessel: "betrag", wert: "36.45" }],
      IBAN: w("CH5700781612345678901", { wortlaut: "CH57 0078 1612 3456 7890 1" }), Rechnungsinhalt: w("Gartenunterhalt: Heckenschnitt", { wortlaut: "Heckenschnitt" }), Belegart: w("rechnung", { wortlaut: "Rechnung" }),
      Bezeichnung: [{ position: 1, wert: "Heckenschnitt" }], "Nettobetrag der Position": [{ position: 1, wert: "450.00" }], Positionsinhalt: [{ position: 1, wert: "Gartenunterhalt", wortlaut: "Heckenschnitt" }],
    },
  },
  // keine Rechnung
  offerte: { pdf: { zeilen: ["Offerte 77", "Gerne offerieren wir Ihnen …"] }, drehbuch: { Belegart: w("kein_beleg", { wortlaut: "Offerte 77" }) } },
  // nur QR-Code (für den Fall «Schalter aus»)
  "nur-qr": { pdf: { zeilen: papeterieZeilen("R-2026-500"), qr: papeterieQr }, drehbuch: {} },
};
const modell = new Gateway({ pool: t.api, monatslimitUsd: "50", client: drehbuchClient(Object.fromEntries(Object.entries(RECHNUNGEN).map(([k, v]) => [k, v.drehbuch])), 15) });
const app = await bauen({ rebell, auth, sitzung: sitzungAus(auth, pool), speicher: belegSpeicher, post, registrierungGrenze: 1000, modell });
app.get("/_test/rechnung/:szenario", { schema: { hide: true } }, async (req, reply) => {
  const r = RECHNUNGEN[req.params.szenario];
  if (!r) return reply.status(404).send();
  return reply.type("application/pdf").send(await testRechnungPdf({ ...r.pdf, szenario: req.params.szenario }));
});
app.get("/_test/post", { schema: { hide: true } }, async () => post.gesendet);
await mcpAnbinden(app, { basisUrl: BASIS, auth, pool });
seitenAnbinden(app);

// Oberfläche: Dateien aus dist/, sonst index.html (Routen der Oberfläche)
const TYPEN = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".map": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".woff": "font/woff" };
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
