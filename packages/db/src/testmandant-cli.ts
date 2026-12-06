import pg from "pg";
import { Rebell, geschaeftsjahrEroeffnen, kontenplanEinrichten } from "./rebell.js";

/**
 * Legt auf der Testumgebung einen Mandanten mit einem Unternehmen an (nur Testdaten):
 * Kontenplan KMU (schlank, effektive MWST) und Geschäftsjahr. Der Inhaber kann danach mit
 * dieser E-Mail ein Konto anlegen (Seite /anmelden, «Konto anlegen»).
 *   node dist/testmandant-cli.js "<Mandant>" "<Unternehmen>" <rechtsform> "<Inhaber>" <email> [<gj-beginn>]
 * DATABASE_ADMIN_URL: Eigentümer der Datenbank; DATABASE_URL: Rolle rebell_api.
 */
const [mandant, unternehmen, rechtsform, inhaber, email, beginn = "2026-01-01"] = process.argv.slice(2);
const admin = process.env.DATABASE_ADMIN_URL;
const api = process.env.DATABASE_URL;
if (!mandant || !unternehmen || !rechtsform || !inhaber || !email || !admin || !api) {
  console.error('Aufruf: testmandant-cli "<Mandant>" "<Unternehmen>" <gmbh|ag|einzelfirma> "<Inhaber>" <email> [JJJJ-MM-TT]; DATABASE_ADMIN_URL und DATABASE_URL nötig');
  process.exit(1);
}
const a = new pg.Client({ connectionString: admin });
await a.connect();
const r = (await a.query("select * from rebell.mandant_eroeffnen($1, $2, $3, $4, $5)", [mandant, unternehmen, rechtsform, inhaber, email])).rows[0];
await a.end();
const rebell = new Rebell(new pg.Pool({ connectionString: api, max: 2 }));
await rebell.als({ typ: "benutzer", benutzerId: r.benutzer_id }, "api", async (trx, k) => {
  await trx.updateTable("rebell.unternehmen").set({ mwst_methode: "effektiv" }).where("id", "=", r.unternehmen_id).execute();
  await kontenplanEinrichten(trx, k, r.unternehmen_id, rechtsform as never, "schlank", "effektiv");
  await geschaeftsjahrEroeffnen(trx, k, r.unternehmen_id, beginn);
});
await rebell.ende();
console.log(`Angelegt: Mandant ${r.mandant_id}, Unternehmen ${r.unternehmen_id}, Inhaber ${email}`);
