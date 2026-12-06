/**
 * Prüffälle der REST-API (F1 bis F4 über die API, Definition of Done "erreichbar über API").
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Rebell, schluesselHash } from "@rebell/db";
import { testDatenbank, type TestDb } from "@rebell/db/test";
import { bauen } from "./app.js";

let t: TestDb;
let app: FastifyInstance;
let rebell: Rebell;
let u1: string;
let fremdU: string;
let konto: Record<string, string>;
const SCHLUESSEL_DIREKT = "rbl_direkt_0123456789abcdef";
const SCHLUESSEL_ENTWURF = "rbl_entwurf_0123456789abcdef";
const SCHLUESSEL_FREMD = "rbl_fremd_0123456789abcdef";
let inhaberId: string;

async function mandant(name: string) {
  const r = await t.admin.query("select * from rebell.mandant_eroeffnen($1, $2, 'gmbh', $3, $4)", [name, `${name} GmbH`, "Inhaber", `i@${name}.test`]);
  return r.rows[0] as { mandant_id: string; unternehmen_id: string; benutzer_id: string };
}

async function schluessel(benutzerId: string, unternehmenId: string, klartext: string, direkt: boolean) {
  await rebell.als({ typ: "benutzer", benutzerId }, "api", async (trx, k) => {
    const s = await trx
      .insertInto("rebell.api_schluessel")
      .values({ mandant_id: k.mandantId, bezeichnung: klartext, praefix: klartext.slice(0, 8), hash: schluesselHash(klartext), direkt_buchen: direkt, agent_name: "Testagent" })
      .returning("id")
      .executeTakeFirstOrThrow();
    await trx.insertInto("rebell.api_schluessel_berechtigung").values({ mandant_id: k.mandantId, api_schluessel_id: s.id, unternehmen_id: unternehmenId, rolle: "buchhalter" }).execute();
  });
}

const kopf = (s: string, idem?: string) => ({ authorization: `Bearer ${s}`, ...(idem ? { "idempotency-key": idem } : {}) });
let zaehler = 0;
const neuerSchluessel = () => `test-${Date.now()}-${zaehler++}`;

beforeAll(async () => {
  t = await testDatenbank();
  rebell = new Rebell(t.api);
  const a = await mandant("alpha");
  const b = await mandant("beta");
  inhaberId = a.benutzer_id;
  fremdU = b.unternehmen_id;
  app = await bauen({ rebell, sitzung: async (req) => (req.headers["x-test-benutzer"] as string) ?? null });
  // Unternehmen über die API anlegen (als Inhaber per Sitzung)
  const r = await app.inject({
    method: "POST",
    url: "/v1/unternehmen",
    headers: { "x-test-benutzer": inhaberId, "idempotency-key": "anlegen-0001" },
    payload: { name: "API GmbH", rechtsform: "gmbh", kontenplan: "schlank", mwstMethode: "effektiv" },
  });
  expect(r.statusCode).toBe(201);
  u1 = r.json().id;
  const gj = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/geschaeftsjahre`, headers: { "x-test-benutzer": inhaberId, "idempotency-key": "gj-2026-0001" }, payload: { beginn: "2026-01-01" } });
  expect(gj.statusCode).toBe(201);
  await schluessel(inhaberId, u1, SCHLUESSEL_DIREKT, true);
  await schluessel(inhaberId, u1, SCHLUESSEL_ENTWURF, false);
  await schluessel(b.benutzer_id, fremdU, SCHLUESSEL_FREMD, true);
  const k = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/konten`, headers: kopf(SCHLUESSEL_DIREKT) });
  konto = Object.fromEntries(k.json().map((x: { nummer: string; id: string }) => [x.nummer, x.id]));
}, 60_000);

afterAll(async () => {
  await app?.close();
  await t?.ende();
});

const buchung = (betrag = "250.00", datum = "2026-05-10") => ({
  datum,
  text: "Beratung bar",
  zeilen: [
    { kontoId: konto["1000"], seite: "S", betrag },
    { kontoId: konto["3400"], seite: "H", betrag },
  ],
});

describe("Anmeldung und Rechte", () => {
  it("ohne Anmeldung: 401 als Problem Details", async () => {
    const r = await app.inject({ method: "GET", url: "/v1/unternehmen" });
    expect(r.statusCode).toBe(401);
    expect(r.headers["content-type"]).toContain("application/problem+json");
    expect(r.json()).toMatchObject({ status: 401, code: "nicht_angemeldet" });
  });

  it("F1 AK1: ein Schlüssel sieht nur seine Unternehmen", async () => {
    const r = await app.inject({ method: "GET", url: "/v1/unternehmen", headers: kopf(SCHLUESSEL_DIREKT) });
    expect(r.json().map((u: { id: string }) => u.id)).toEqual([u1]);
    const fremd = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/konten`, headers: kopf(SCHLUESSEL_FREMD) });
    expect(fremd.statusCode).toBe(403);
    expect(fremd.json().code).toBe("keine_berechtigung");
  });

  it("F1 AK4: Entwurfs-Schlüssel kann nicht direkt buchen", async () => {
    const r = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_ENTWURF, neuerSchluessel()), payload: { ...buchung(), buchen: true } });
    expect(r.statusCode).toBe(403);
    const e = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_ENTWURF, neuerSchluessel()), payload: buchung() });
    expect(e.statusCode).toBe(201);
    expect(e.json().status).toBe("entwurf");
  });

  it("eine Buchung kann nicht über das Unternehmen eines anderen Mandanten gelesen werden", async () => {
    const e = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: buchung() });
    const r = await app.inject({ method: "GET", url: `/v1/unternehmen/${fremdU}/buchungen/${e.json().id}`, headers: kopf(SCHLUESSEL_FREMD) });
    expect(r.statusCode).toBe(404);
  });
});

describe("F3 Buchen über die API", () => {
  it("Idempotency-Key ist Pflicht", async () => {
    const r = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT), payload: buchung() });
    expect(r.statusCode).toBe(400);
    expect(r.json().code).toBe("idempotenz_schluessel_fehlt");
  });

  it("AK2: derselbe Schlüssel zweimal ergibt dieselbe Buchung (201, dann 200)", async () => {
    const s = neuerSchluessel();
    const r1 = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, s), payload: { ...buchung(), buchen: true } });
    const r2 = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, s), payload: { ...buchung(), buchen: true } });
    expect(r1.statusCode).toBe(201);
    expect(r2.statusCode).toBe(200);
    expect(r2.json().id).toBe(r1.json().id);
    expect(r2.json().belegnummer).toBe(r1.json().belegnummer);
    const gleichzeitig = await Promise.all(
      Array.from({ length: 10 }, () => app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, "gleichzeitig-0001"), payload: buchung("3.00") })),
    );
    expect(new Set(gleichzeitig.map((r) => r.json().id)).size).toBe(1);
    expect(gleichzeitig.every((r) => r.statusCode === 200 || r.statusCode === 201)).toBe(true);
  });

  it("AK6: Fehler als Problem Details mit fachlichem Code", async () => {
    const r = await app.inject({
      method: "POST",
      url: `/v1/unternehmen/${u1}/buchungen`,
      headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()),
      payload: { ...buchung(), zeilen: [buchung().zeilen[0], { ...buchung().zeilen[1], betrag: "249.95" }], buchen: true },
    });
    expect(r.statusCode).toBe(422);
    expect(r.json()).toMatchObject({ code: "soll_ungleich_haben", status: 422, type: "https://rebell.ch/probleme/soll_ungleich_haben" });
    const z = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: { ...buchung(), zeilen: [{ ...buchung().zeilen[0], betrag: 250 }] } });
    expect(z.statusCode).toBe(400);
    expect(z.json().code).toBe("ungueltige_eingabe");
  });

  it("Entwurf ändern, buchen, stornieren, Protokoll lesen", async () => {
    const e = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: buchung("100.00") });
    const id = e.json().id;
    const p = await app.inject({ method: "PATCH", url: `/v1/unternehmen/${u1}/buchungen/${id}`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: { text: "Beratung Mai" } });
    expect(p.json().text).toBe("Beratung Mai");
    const g = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen/${id}/buchen`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()) });
    expect(g.statusCode).toBe(200);
    expect(g.json().status).toBe("gebucht");
    expect(g.json().belegnummer).toMatch(/^\d+$/);
    const nochmal = await app.inject({ method: "PATCH", url: `/v1/unternehmen/${u1}/buchungen/${id}`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: { text: "x" } });
    expect(nochmal.statusCode).toBe(409);
    expect(nochmal.json().code).toBe("buchung_unveraenderbar");
    const sk = neuerSchluessel();
    const s = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen/${id}/stornieren`, headers: kopf(SCHLUESSEL_DIREKT, sk), payload: {} });
    expect(s.statusCode).toBe(201);
    expect(s.json()).toMatchObject({ stornoVon: id, datum: "2026-05-10", status: "gebucht" });
    const s2 = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen/${id}/stornieren`, headers: kopf(SCHLUESSEL_DIREKT, sk), payload: {} });
    expect(s2.json().id).toBe(s.json().id);
    const prot = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/buchungen/${id}/protokoll`, headers: kopf(SCHLUESSEL_DIREKT) });
    const kopfZeilen = prot.json().filter((x: { tabelle: string }) => x.tabelle === "buchung");
    expect(kopfZeilen.map((x: { aktion: string }) => x.aktion)).toEqual(["anlegen", "aendern", "aendern", "aendern"]);
    expect(kopfZeilen[0].absender).toMatchObject({ typ: "api_schluessel", name: "Testagent" });
    expect(kopfZeilen[0].weg).toBe("api");
  });

  it("Liste mit Cursor", async () => {
    const r = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/buchungen?anzahl=2`, headers: kopf(SCHLUESSEL_DIREKT) });
    expect(r.json().eintraege).toHaveLength(2);
    expect(r.json().weiter).toBeTruthy();
    const r2 = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/buchungen?anzahl=2&nach=${r.json().weiter}`, headers: kopf(SCHLUESSEL_DIREKT) });
    expect(r2.json().eintraege[0].id > r.json().eintraege[1].id).toBe(true);
  });

  it("F6: Journal mit Zeilen (mitZeilen=true) in einem Aufruf", async () => {
    const r = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/buchungen?anzahl=5&mitZeilen=true`, headers: kopf(SCHLUESSEL_DIREKT) });
    expect(r.statusCode).toBe(200);
    for (const e of r.json().eintraege) {
      expect(e.zeilen.length).toBeGreaterThanOrEqual(2);
      expect(e.zeilen[0]).toMatchObject({ kontoNummer: expect.any(String), seite: expect.stringMatching(/^[SH]$/), betrag: expect.stringMatching(/^\d+\.\d{2}$/) });
    }
    const ohne = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/buchungen?anzahl=1`, headers: kopf(SCHLUESSEL_DIREKT) });
    expect(ohne.json().eintraege[0].zeilen).toBeUndefined();
  });
});

describe("F2 über die API", () => {
  it("MWST-Codes und Sätze", async () => {
    const c = await app.inject({ method: "GET", url: `/v1/unternehmen/${u1}/mwst-codes`, headers: kopf(SCHLUESSEL_DIREKT) });
    expect(c.json().map((x: { kuerzel: string }) => x.kuerzel)).toContain("UN");
    const s = await app.inject({ method: "GET", url: `/v1/mwst-saetze`, headers: kopf(SCHLUESSEL_DIREKT) });
    expect(s.json()).toContainEqual(expect.objectContaining({ satzart: "normal", gueltig_ab: "2024-01-01", prozent: "8.10" }));
  });
});

describe("OpenAPI", () => {
  it("liefert eine OpenAPI-3.1-Beschreibung ohne Anmeldung", async () => {
    const r = await app.inject({ method: "GET", url: "/v1/openapi.json" });
    expect(r.statusCode).toBe(200);
    const doc = r.json();
    expect(doc.openapi).toBe("3.1.0");
    expect(Object.keys(doc.paths)).toContain("/v1/unternehmen/{unternehmenId}/buchungen");
  });
});

describe("GraphQL (nur lesend, F5)", () => {
  const gql = (s: string, query: string, variables?: object) =>
    app.inject({ method: "POST", url: "/v1/graphql", headers: kopf(s), payload: { query, ...(variables ? { variables } : {}) } });

  it("ohne Anmeldung: 401", async () => {
    const r = await app.inject({ method: "POST", url: "/v1/graphql", payload: { query: "{ unternehmen { id } }" } });
    expect(r.statusCode).toBe(401);
  });

  it("F1 AK1: ein Zugang sieht über GraphQL nur seine Unternehmen", async () => {
    const eigen = await gql(SCHLUESSEL_DIREKT, "{ unternehmen { id name } }");
    expect(eigen.json().data.unternehmen.map((u: { id: string }) => u.id)).toEqual([u1]);
    const fremd = await gql(SCHLUESSEL_FREMD, "{ unternehmen { id } }");
    expect(fremd.json().data.unternehmen.map((u: { id: string }) => u.id)).toEqual([fremdU]);
    const versuch = await gql(SCHLUESSEL_FREMD, "query($u: ID!) { konten(unternehmenId: $u) { nummer } }", { u: u1 });
    expect(versuch.json().errors[0].extensions.code).toBe("keine_berechtigung");
  });

  it("liest Buchung mit Zeilen und Protokoll, Saldo und Liste", async () => {
    const b = await app.inject({ method: "POST", url: `/v1/unternehmen/${u1}/buchungen`, headers: kopf(SCHLUESSEL_DIREKT, neuerSchluessel()), payload: { ...buchung("80.00"), buchen: true } });
    expect(b.statusCode).toBe(201);
    const id = b.json().id;
    const r = await gql(
      SCHLUESSEL_ENTWURF,
      `query($id: ID!, $u: ID!) {
        buchung(id: $id) { status belegnummer zeilen { kontoNummer seite betrag } protokoll { aktion weg absender { typ name } } }
        saldo(unternehmenId: $u, kontonummer: "1000") { konto { nummer bezeichnung } saldo }
        buchungen(unternehmenId: $u, status: gebucht) { eintraege { id } }
      }`,
      { id, u: u1 },
    );
    const d = r.json().data;
    expect(r.json().errors).toBeUndefined();
    expect(d.buchung.status).toBe("gebucht");
    expect(d.buchung.zeilen).toHaveLength(2);
    expect(d.buchung.protokoll.length).toBeGreaterThan(0);
    expect(d.saldo.konto.nummer).toBe("1000");
    expect(d.buchungen.eintraege.map((e: { id: string }) => e.id)).toContain(id);
  });

  it("Mutationen gibt es nicht", async () => {
    const r = await gql(SCHLUESSEL_DIREKT, "mutation { x }");
    expect(r.json().errors?.length).toBeGreaterThan(0);
  });
});
