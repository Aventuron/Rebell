/**
 * Prüffälle K8 Teil 1 über die REST-API: Vorschau, Übernahme mit Entscheiden, Abstimmung, Fehlerfälle.
 * Erfundener Export im Aufbau von Banana; echte Exporte liegen nie im Repository.
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Rebell, geschaeftsjahrEroeffnen, kontenplanEinrichten, unternehmenAendern } from "@rebell/db";
import { testDatenbank, type TestDb } from "@rebell/db/test";
import { bauen } from "./app.js";

const XML = readFileSync(new URL("../../domain/testdaten/banana-excel-muster.xml", import.meta.url));
const TEXT = readFileSync(new URL("../../domain/testdaten/banana-text-muster.txt", import.meta.url));

let t: TestDb;
let app: FastifyInstance;
let u: string;
let fremdU: string;
let inhaberId: string;
let fremdId: string;
const mensch = (id = inhaberId, idem?: string) => ({ "x-test-benutzer": id, ...(idem ? { "idempotency-key": idem } : {}) });

beforeAll(async () => {
  t = await testDatenbank();
  const rebell = new Rebell(t.api);
  for (const name of ["k8a", "k8b"]) {
    const r = (await t.admin.query("select * from rebell.mandant_eroeffnen($1, $2, 'gmbh', 'Inhaber', $3)", [name, `${name} GmbH`, `i@${name}.test`])).rows[0];
    await rebell.als({ typ: "benutzer", benutzerId: r.benutzer_id }, "api", async (trx, k) => {
      await kontenplanEinrichten(trx, k, r.unternehmen_id, "gmbh", "schlank", "keine");
      // Sprint 9: Buchungen auf Sammelkonten brauchen das aktivierte Nebenbuch
      await unternehmenAendern(trx, k, r.unternehmen_id, { debitorenAktiv: true, kreditorenAktiv: true });
      await geschaeftsjahrEroeffnen(trx, k, r.unternehmen_id, "2025-01-01");
    });
    if (name === "k8a") (u = r.unternehmen_id), (inhaberId = r.benutzer_id);
    else (fremdU = r.unternehmen_id), (fremdId = r.benutzer_id);
  }
  app = await bauen({ rebell, sitzung: async (req) => (req.headers["x-test-benutzer"] as string) ?? null });
}, 60_000);

afterAll(async () => {
  await app?.close();
  await t?.ende();
});

const vorschau = (inhalt: Buffer, kopf = mensch(), entscheide?: object, unternehmen = u) =>
  app.inject({ method: "POST", url: `/v1/unternehmen/${unternehmen}/uebernahme/vorschau`, headers: kopf, payload: { inhaltBase64: inhalt.toString("base64"), entscheide } });
const uebernehmen = (body: object, kopf: Record<string, string>) => app.inject({ method: "POST", url: `/v1/unternehmen/${u}/uebernahme`, headers: kopf, payload: body });

describe("K8 Teil 1 über REST", () => {
  it("Vorschau aus Excel und aus Text: gleiche Zuordnung, eine Rückfrage, Vortrag geht auf", async () => {
    const x = await vorschau(XML);
    expect(x.statusCode, x.body).toBe(200);
    const v = x.json();
    expect(v).toMatchObject({ format: "banana-excel", rueckfragen: 1, vortrag: { summeSoll: "23135.35", summeHaben: "23135.35", differenz: "0.00" } });
    expect(v.konten.find((k: { quelle: { nummer: string } }) => k.quelle.nummer === "D1")).toMatchObject({ aktion: "sammelkonto", ziel: "1100" });
    const tx = (await vorschau(TEXT)).json();
    expect(tx.format).toBe("banana-text");
    expect(tx.konten.map((k: { ziel: string }) => k.ziel)).toEqual(v.konten.map((k: { ziel: string }) => k.ziel));
  });

  it("ungültige Datei 422 export_ungueltig; fremdes Unternehmen 403", async () => {
    const r = await vorschau(Buffer.from("Datum;Text;Betrag\n2025-01-01;x;1\n"));
    expect(r.statusCode).toBe(422);
    expect(r.json().code).toBe("export_ungueltig");
    expect((await vorschau(XML, mensch(fremdId))).statusCode).toBe(403);
    expect((await vorschau(XML, mensch(fremdId), undefined, fremdU)).statusCode).toBe(200);
  });

  it("Übernahme: ohne Idempotency-Key 400, offene Rückfrage 422 und nichts übernommen", async () => {
    const body = { inhaltBase64: XML.toString("base64"), beginn: "2025-01-01" };
    expect((await uebernehmen(body, mensch())).json().code).toBe("idempotenz_schluessel_fehlt");
    const r = await uebernehmen(body, mensch(inhaberId, "k8-rest-0001"));
    expect(r.statusCode).toBe(422);
    expect(r.json()).toMatchObject({ code: "uebernahme_rueckfrage" });
    expect(r.json().detail).toContain("1091");
    const saldo = await app.inject({ method: "GET", url: `/v1/unternehmen/${u}/konten/1020/saldo`, headers: mensch() });
    expect(saldo.json().saldo).toBe("0.00");
  });

  it("AK2/AK3: Übernahme mit Entscheid; Abstimmung ohne Differenz; Saldenliste zeigt die Vorträge", async () => {
    const body = { inhaltBase64: XML.toString("base64"), beginn: "2025-01-01", entscheide: { "1091": { aktion: "anlegen", gruppe: "100 Flüssige Mittel" } } };
    const r = await uebernehmen(body, mensch(inhaberId, "k8-rest-0002"));
    expect(r.statusCode, r.body).toBe(201);
    const e = r.json();
    expect(e.wiederholt).toBe(false);
    expect(e.angelegt).toContain("1120");
    expect(e.abstimmung.every((a: { differenz: string }) => a.differenz === "0.00")).toBe(true);
    expect(e.abstimmung.find((a: { nummer: string }) => a.nummer === "2000")).toMatchObject({ quelle: "-1150.00", rebell: "-1150.00", quellKonten: ["2000", "K1"] });
    const saldo = await app.inject({ method: "GET", url: `/v1/unternehmen/${u}/konten/1120/saldo?bis=2025-01-01`, headers: mensch() });
    expect(saldo.json().saldo).toBe("5000.00");
    // dasselbe nochmals: gleiche Antwort; anderer Schlüssel: Jahr belegt
    expect((await uebernehmen(body, mensch(inhaberId, "k8-rest-0002"))).json().wiederholt).toBe(true);
    expect((await uebernehmen(body, mensch(inhaberId, "k8-rest-0003"))).json().code).toBe("uebernahme_nicht_leer");
  });
});
