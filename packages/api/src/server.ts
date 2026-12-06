import pg from "pg";
import { Rebell } from "@rebell/db";
import { bauen } from "./app.js";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL fehlt");
  process.exit(1);
}
const rebell = new Rebell(new pg.Pool({ connectionString: url, max: 20 }));
const app = await bauen({ rebell, logger: true });
const port = Number(process.env.PORT ?? 3000);
await app.listen({ host: "0.0.0.0", port });

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, async () => {
    await app.close();
    await rebell.ende();
    process.exit(0);
  });
}
