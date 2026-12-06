import pg from "pg";
import { migrieren } from "./migrieren.js";

const url = process.env.DATABASE_ADMIN_URL;
if (!url) {
  console.error("DATABASE_ADMIN_URL fehlt");
  process.exit(1);
}
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const neu = await migrieren(client);
  console.log(neu.length ? `Angewendet: ${neu.join(", ")}` : "Datenbank ist aktuell.");
} finally {
  await client.end();
}
