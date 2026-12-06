import { speicherAusUmgebung } from "./speicher.js";
import pg from "pg";
import { Rebell } from "@rebell/db";
import { bauen } from "./app.js";
import { authErstellen, authPool } from "./auth.js";
import { sitzungAus } from "./sitzung.js";
import { mcpAnbinden } from "./mcp.js";
import { seitenAnbinden } from "./seiten.js";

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

const rebell = new Rebell(new pg.Pool({ connectionString: url, max: 20 }));
const pool = authPool(url);
const auth = authErstellen({ pool, basisUrl, geheimnis });
const speicher = speicherAusUmgebung();
if (!speicher) console.warn("Kein Belegspeicher (ARCHIV_S3_BUCKET oder ARCHIV_ORDNER): Beleg-Endpunkte antworten mit 503");
const sperreTage = process.env.ARCHIV_SPERRE_TAGE ? Number(process.env.ARCHIV_SPERRE_TAGE) : undefined;
const app = await bauen({ rebell, auth, sitzung: sitzungAus(auth, pool), logger: true, ...(speicher ? { speicher } : {}), ...(sperreTage ? { archivSperreTage: sperreTage } : {}) });
await mcpAnbinden(app, { basisUrl, auth, pool });
seitenAnbinden(app);
await app.listen({ host: "0.0.0.0", port: Number(process.env.PORT ?? 3000) });

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, async () => {
    await app.close();
    await rebell.ende();
    await pool.end();
    process.exit(0);
  });
}
