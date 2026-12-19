import { speicherAusUmgebung, versieglerAusUmgebung } from "./speicher.js";
import pg from "pg";
import { Rebell } from "@rebell/db";
import { bauen } from "./app.js";
import { authErstellen, authPool } from "./auth.js";
import { sitzungAus } from "./sitzung.js";
import { mcpAnbinden } from "./mcp.js";
import { seitenAnbinden } from "./seiten.js";
import { postAusUmgebung } from "./post.js";
import { registrierungenAufraeumen } from "@rebell/db";
import { Gateway } from "@rebell/gateway";

function pflicht(name: string): string {
  const w = process.env[name];
  if (!w) {
    console.error(`${name} fehlt`);
    process.exit(1);
  }
  return w;
}

const url = pflicht("DATABASE_URL");
const basisUrl = pflicht("BASIS_URL");
const geheimnis = pflicht("AUTH_SECRET");

const pool = authPool(url);
const post = postAusUmgebung();
if (!post) console.warn("Kein E-Mail-Versand (SMTP_HOST, SMTP_USER, SMTP_PASSWORD, MAIL_ABSENDER): Registrierung und «Passwort vergessen» sind nicht verfügbar");
const auth = authErstellen({ pool, basisUrl, geheimnis, ...(post ? { post } : {}) });
const speicher = speicherAusUmgebung();
if (!speicher) console.warn("Kein Belegspeicher (ARCHIV_S3_BUCKET oder ARCHIV_ORDNER): Beleg-Endpunkte antworten mit 503");
const versiegler = versieglerAusUmgebung(speicher);
if (speicher && !versiegler) console.warn("Kein Siegelschlüssel (ARCHIV_SIEGEL_SCHLUESSEL): Beleg-Endpunkte antworten mit 503 (versiegelung_fehler)");
const rebell = new Rebell(new pg.Pool({ connectionString: url, max: 20 }), versiegler);
const sperreTage = process.env.ARCHIV_SPERRE_TAGE ? Number(process.env.ARCHIV_SPERRE_TAGE) : undefined;
// Sprint 16: Atomic-Agents lesen Lieferantenrechnungen über das Modell-Gateway. Ohne Schlüssel liest Rebell nur den QR-Code.
const kiLimit = process.env.KI_MONATSLIMIT_USD;
const modell = process.env.ANTHROPIC_API_KEY && kiLimit && Number(kiLimit) > 0 ? new Gateway({ pool: rebell.pool, monatslimitUsd: kiLimit }) : undefined;
if (!modell) console.warn("Kein Modell-Gateway (ANTHROPIC_API_KEY, KI_MONATSLIMIT_USD): Lieferantenrechnungen werden nicht durch Agents gelesen, nur der QR-Code");
// Leseläufe, die ein Neustart unterbrochen hat, als Fehler kennzeichnen («Nochmals lesen»)
await rebell.pool.query("select rebell.rechnungen_lesen_abgebrochen()").catch((e) => console.error("rechnungen_lesen_abgebrochen", e));
const app = await bauen({ rebell, auth, sitzung: sitzungAus(auth, pool), logger: true, ...(modell ? { modell } : {}), ...(speicher ? { speicher } : {}), ...(sperreTage ? { archivSperreTage: sperreTage } : {}), ...(post ? { post } : {}) });
await mcpAnbinden(app, { basisUrl, auth, pool });
seitenAnbinden(app);
// Datenschutz (F11): abgelehnte und nie bestätigte Registrierungen nach 30 Tagen löschen
const aufraeumen = () => registrierungenAufraeumen(rebell.pool).catch((e) => app.log.error(e, "Registrierungen aufräumen"));
void aufraeumen();
setInterval(aufraeumen, 24 * 60 * 60 * 1000).unref();
await app.listen({ host: "0.0.0.0", port: Number(process.env.PORT ?? 3000) });

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, async () => {
    await app.close();
    await rebell.ende();
    await pool.end();
    process.exit(0);
  });
}
