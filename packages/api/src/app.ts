import { createHash, randomBytes } from "node:crypto";
import { verifyPassword } from "better-auth/crypto";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import swagger from "@fastify/swagger";
import { FachFehler, FEHLER, type Entscheid } from "@rebell/domain";
import {
  Rebell,
  alsFachFehler,
  buchungBuchen,
  buchungErfassen,
  buchungenListe,
  buchungLesen,
  buchungStornieren,
  entwurfAendern,
  entwurfLoeschen,
  geschaeftsjahrEroeffnen,
  kontenErgaenzen,
  kontenListe,
  kontenVorlageFehlend,
  kontoSaldo,
  periodeAbschliessen,
  protokollBuchung,
  unternehmenAnlegen,
  unternehmenAendern,
  profilLesen,
  profilAendern,
  ANSICHTEN,
  DICHTEN,
  type Ansicht,
  type Dichte,
  eigenerPasswortHash,
  emailWechselAnfordern,
  emailWechselBestaetigen,
  type UnternehmenAenderung,
  unternehmenEinrichten,
  bankverbindungen,
  bankverbindungHinzufuegen,
  kontoAendern,
  kontoAnlegen,
  kontoLoeschen,
  kontenSammelaktion,
  SAMMELAKTION_MAX,
  type Sammelkonto,
  type SammelaktionEingabe,
  kontengruppen,
  mwstCodesListe,
  mwstCodeAnlegen,
  mwstCodeAendern,
  mwstCodeLoeschen,
  mwstCodesSammelaktion,
  mwstCodesErgaenzen,
  steuerVorschau,
  MWST_SAMMELAKTION_MAX,
  type MwstCodeEingabe,
  type MwstSammelAktion,
  type ZeileDaten,
  type KontoArt,
  type KontoEingabe,
  type KontoMwst,
  type KontoKostenstelle,
  kostenstelleAendern,
  kostenstelleAnlegen,
  kostenstelleLoeschen,
  kostenstellenListe,
  kostenstellenSammelaktion,
  KOSTENSTELLEN_SAMMELAKTION_MAX,
  type KostenstelleEingabe,
  type KostenstellenSammelaktionEingabe,
  zahlungsbedingungAendern,
  zahlungsbedingungAnlegen,
  zahlungsbedingungenListe,
  zahlungsbedingungLesen,
  PARTNER_SAMMELAKTION_MAX,
  kontaktpersonAendern,
  kontaktpersonAnlegen,
  kontaktpersonEntfernen,
  kontaktpersonen,
  partnerAendern,
  partnerSammelaktion,
  type KontaktpersonEingabe,
  type PartnerEingabe,
  type PartnerSammelaktionEingabe,
  partnerAnlegen,
  partnerLesen,
  partnerListe,
  bilanz,
  erfolgsrechnung,
  saldenliste,
  kontoauszug,
  archivPruefen,
  archivVollPruefen,
  belegEintragen,
  belegLesen,
  belegPruefen,
  belegVerknuepfen,
  belegVerlauf,
  belegVorhanden,
  belegeListe,
  sha256Hex,
  speicherSchluessel,
  sperrfrist,
  uebernahmeAusfuehren,
  uebernahmeVorschau,
  favoritenLesen,
  favoritSetzen,
  BELEG_HOECHSTENS,
  RECHTSFORMEN,
  rechnungAendern,
  rechnungAnlegen,
  rechnungErfassen,
  rechnungLesen,
  rechnungLesenStarten,
  rechnungStammdatenUebernehmen,
  rechnungVerwerfen,
  rechnungenListe,
  type RechnungEingabe,
  type RechnungStatus,
  type Rechtsform,
  type Absender,
  type Kontext,
  type Trx,
  type Weg,
} from "@rebell/db";
import { ALLE, Datum, Uuid } from "./schemas.js";
import type { Auth } from "./auth.js";
import { graphqlAnbinden } from "./graphql.js";
import type { Speicher } from "./speicher.js";
import { RechnungLeser, type LeseModell } from "./rechnung-lesen.js";
import { RECHNUNG_HOECHSTENS, rechnungPdfPruefen } from "./rechnung-pdf.js";
import type { Post } from "./post.js";
import { LAENDER } from "./laender.js";
import { registrierungAnbinden } from "./registrierung.js";
import { alsCsv, alsPdf, bilanzZeilen, erZeilen, saldenlisteZeilen, type Bericht } from "./bericht-export.js";
import { kontoauszugCsv, kontoauszugPdf } from "./kontoauszug-export.js";

export interface AppOptionen {
  rebell: Rebell;
  /** Better Auth; ohne Angabe nur API-Schlüssel (und die Test-Sitzung) */
  auth?: Auth;
  /** Ermittelt den angemeldeten Benutzer aus der Sitzung (Better Auth); null, wenn keine Sitzung besteht. */
  sitzung?: (req: FastifyRequest) => Promise<string | null>;
  logger?: boolean;
  /** Objektspeicher für Belege (F9); ohne Angabe sind die Beleg-Endpunkte nicht verfügbar (503) */
  speicher?: Speicher;
  /** Testumgebung: Sperrfrist in Tagen statt 10 Jahre (Entscheid Reto) */
  archivSperreTage?: number;
  /** E-Mail-Versand; mit Angabe (und Better Auth) sind Registrierung und Super-Admin-Endpunkte verfügbar (F11) */
  post?: Post;
  /** Modell-Gateway für die Atomic-Agents (Sprint 16); ohne Angabe liest Rebell aus Rechnungen nur den QR-Code */
  modell?: LeseModell;
  /** Öffentliche Aufrufe der Registrierung pro Absenderadresse in 10 Minuten */
  registrierungGrenze?: number;
}

declare module "fastify" {
  interface FastifyRequest {
    absender?: Absender;
  }
  interface FastifyInstance {
    /** Liest Lieferantenrechnungen im Hintergrund (Sprint 16) */
    rechnungLeser: RechnungLeser;
  }
}

/** Nur Aufrufe aus demselben Prozess (z. B. MCP-Server) dürfen einen anderen Weg als "api" angeben. */
export const INTERN = randomBytes(24).toString("hex");

const IDEMPOTENZ = /^[A-Za-z0-9_.:-]{8,200}$/;

function problem(reply: FastifyReply, code: keyof typeof FEHLER, detail?: string, daten?: unknown) {
  const f = FEHLER[code];
  return reply
    .status(f.status)
    .type("application/problem+json")
    .send({ type: `https://rebell.ch/probleme/${code}`, title: f.titel, status: f.status, code, ...(detail ? { detail } : {}), ...(code === "partner_dublette" && daten ? { treffer: daten } : {}) });
}

export async function bauen(opt: AppOptionen): Promise<FastifyInstance> {
  const app = Fastify({ logger: opt.logger ?? false, ajv: { customOptions: { removeAdditional: false, coerceTypes: true } } });
  for (const s of ALLE) app.addSchema(s);

  await app.register(swagger, {
    openapi: {
      openapi: "3.1.0",
      info: {
        title: "Rebell API",
        version: "1.0.0-sprint1",
        description:
          "Schweizer Web-Buchhaltung. REST schreibt und liest; jeder Aufruf nennt das Unternehmen. " +
          "Schreibende Aufrufe tragen den Kopf Idempotency-Key. Standard ist Entwurf; direkt buchen nur mit entsprechendem Recht.",
      },
      servers: [{ url: "/" }],
      components: {
        securitySchemes: {
          apiSchluessel: { type: "http", scheme: "bearer", description: "API-Schlüssel des Mandanten (rbl_…)" },
        },
      },
      security: [{ apiSchluessel: [] }],
    },
  });

  // Fehler einheitlich als Problem Details
  app.setErrorHandler((err, _req, reply) => {
    const f = alsFachFehler(err);
    if (f instanceof FachFehler) return problem(reply, f.code, f.detail, f.daten);
    const e = err as { validation?: unknown; statusCode?: number; message: string };
    if (e.validation) return problem(reply, "ungueltige_eingabe", e.message);
    if (e.statusCode === 415 || e.statusCode === 400) return problem(reply, "ungueltige_eingabe", e.message);
    app.log.error(err);
    return reply.status(500).type("application/problem+json").send({ type: "about:blank", title: "Interner Fehler", status: 500, code: "intern" });
  });

  const herkunft = opt.auth?.options.baseURL ? new URL(opt.auth.options.baseURL).origin : null;

  // Anmeldung: API-Schlüssel (Bearer) oder Sitzung
  app.addHook("onRequest", async (req, reply) => {
    if (
      !req.url.startsWith("/v1/") ||
      req.url.startsWith("/v1/openapi.json") ||
      req.url.startsWith("/v1/gesundheit") ||
      req.url.startsWith("/v1/auth/") ||
      /^\/v1\/registrierungen(\/|\?|$)/.test(req.url) ||
      // der Link aus der E-Mail ist der Nachweis; die Person muss dafür nicht angemeldet sein
      /^\/v1\/profil\/email\/bestaetigen(\?|$)/.test(req.url)
    )
      return;
    const intern = req.headers["x-rebell-intern"] === INTERN;
    const intBenutzer = req.headers["x-rebell-benutzer"];
    if (intern && typeof intBenutzer === "string") {
      req.absender = { typ: "benutzer", benutzerId: intBenutzer };
      return;
    }
    const auth = req.headers.authorization;
    if (auth?.startsWith("Bearer ")) {
      req.absender = { typ: "api_schluessel", schluessel: auth.slice(7).trim() };
      return;
    }
    const benutzerId = opt.sitzung ? await opt.sitzung(req) : null;
    if (benutzerId) {
      // Schutz vor fremden Seiten (CSRF): Schreiben mit Sitzungs-Cookie nur von der eigenen Herkunft
      if (req.method !== "GET" && req.method !== "HEAD" && herkunft && req.headers.origin !== herkunft) return problem(reply, "fremde_herkunft");
      req.absender = { typ: "benutzer", benutzerId };
      return;
    }
    return problem(reply, "nicht_angemeldet");
  });

  const weg = (req: FastifyRequest): Weg =>
    req.headers["x-rebell-intern"] === INTERN && req.headers["x-rebell-weg"] === "mcp" ? "mcp" : "api";
  const als = <T>(req: FastifyRequest, fn: (trx: Trx, k: Kontext) => Promise<T>) => opt.rebell.als(req.absender!, weg(req), fn);
  const idempotenz = (req: FastifyRequest): string => {
    const s = req.headers["idempotency-key"];
    if (typeof s !== "string") throw new FachFehler("idempotenz_schluessel_fehlt");
    if (!IDEMPOTENZ.test(s)) throw new FachFehler("ungueltige_eingabe", "Idempotency-Key: 8 bis 200 Zeichen, A-Z a-z 0-9 _ . : -");
    return s;
  };

  const fehler = (...codes: number[]) => Object.fromEntries(codes.map((c) => [c, { $ref: "Problem#" }]));
  const idemKopf = {
    type: "object",
    properties: { "idempotency-key": { type: "string", description: "Pflicht bei schreibenden Aufrufen; gleicher Schlüssel, gleiches Ergebnis" } },
  };
  const UP = { type: "object", required: ["unternehmenId"], properties: { unternehmenId: Uuid } };
  const UBP = { type: "object", required: ["unternehmenId", "buchungId"], properties: { unternehmenId: Uuid, buchungId: Uuid } };
  type U = { Params: { unternehmenId: string } };
  type UB = { Params: { unternehmenId: string; buchungId: string } };

  /** Die Buchung muss zum Unternehmen im Pfad gehören. */
  const pruefeZugehoerigkeit = async (trx: Trx, k: Kontext, unternehmenId: string, buchungId: string) => {
    const b = await buchungLesen(trx, k, buchungId);
    if (b.unternehmenId !== unternehmenId) throw new FachFehler("nicht_gefunden", "Buchung");
    return b;
  };

  // Anmeldung (Better Auth): Passwort, Zwei-Faktor, Sitzungen, OAuth 2.1
  if (opt.auth) {
    const auth = opt.auth;
    // OAuth-Token-Endpunkt erwartet application/x-www-form-urlencoded: unverändert weiterreichen
    app.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string" }, (_req, body, done) => done(null, body));
    app.route({
      method: ["GET", "POST"],
      url: "/v1/auth/*",
      schema: { hide: true },
      handler: async (req, reply) => {
        const url = new URL(req.url, `${req.protocol}://${req.headers.host}`);
        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.append(k, Array.isArray(v) ? v.join(", ") : String(v));
        const antwort = await auth.handler(
          new Request(url, { method: req.method, headers, ...(req.body !== undefined && req.method !== "GET" ? { body: typeof req.body === "string" ? req.body : JSON.stringify(req.body) } : {}) }),
        );
        reply.status(antwort.status);
        antwort.headers.forEach((wert, name) => {
          if (name !== "set-cookie") reply.header(name, wert);
        });
        const cookies = antwort.headers.getSetCookie();
        if (cookies.length) reply.header("set-cookie", cookies);
        return reply.send(antwort.body ? Buffer.from(await antwort.arrayBuffer()) : null);
      },
    });
  }

  // Registrieren mit Genehmigung (F11)
  if (opt.auth && opt.post && herkunft) {
    registrierungAnbinden(app, { pool: opt.rebell.pool, post: opt.post, basisUrl: herkunft, ...(opt.registrierungGrenze ? { grenze: opt.registrierungGrenze } : {}) }, problem);
  }

  app.get("/v1/gesundheit", { schema: { hide: true } }, async () => ({ status: "ok" }));
  app.get("/v1/openapi.json", { schema: { hide: true } }, async () => app.swagger());
  // Kennzahlen für Prometheus (Alarm bei fehlgeschlagener Versiegelung). Liegt nicht unter /v1 und ist darum von aussen
  // nicht erreichbar (der Reverse Proxy leitet den Pfad nicht weiter); enthält keine Daten von Mandanten.
  app.get("/kennzahlen", { schema: { hide: true } }, async (_req, reply) => {
    const z = opt.rebell.versiegler?.zaehler ?? { versiegelt: 0, fehler: 0 };
    return reply.type("text/plain; version=0.0.4").send(
      [
        "# HELP rebell_archiv_versiegelung_bereit 1, wenn Siegelschluessel und Speicher eingerichtet sind",
        "# TYPE rebell_archiv_versiegelung_bereit gauge",
        `rebell_archiv_versiegelung_bereit ${opt.rebell.versiegler ? 1 : 0}`,
        "# HELP rebell_archiv_glieder_versiegelt_total Sofort versiegelte Glieder der Pruefwert-Kette seit Start",
        "# TYPE rebell_archiv_glieder_versiegelt_total counter",
        `rebell_archiv_glieder_versiegelt_total ${z.versiegelt}`,
        "# HELP rebell_archiv_versiegelung_fehler_total Fehlgeschlagene Versiegelungen seit Start (Vorgang wurde abgelehnt)",
        "# TYPE rebell_archiv_versiegelung_fehler_total counter",
        `rebell_archiv_versiegelung_fehler_total ${z.fehler}`,
        "",
      ].join("\n"),
    );
  });

  // ---------------- Unternehmen ----------------
  app.get("/v1/unternehmen", { schema: { tags: ["Zugang"], summary: "Unternehmen, für die der Zugang eine Rolle hat", response: fehler(401) } }, (req) =>
    // «inhaber» steuert in der Oberfläche, wer die Einstellungen im Menu sieht, «schreiben», wer Aktionen sieht (Lesende nicht);
    // die Rechte selbst prüft jeder Aufruf
    als(req, async (trx, k) =>
      (await trx.selectFrom("rebell.unternehmen").select(["id", "name", "rechtsform", "uid", "mwst_nummer", "mwst_methode", "kostenstellen_aktiv", "debitoren_aktiv", "kreditoren_aktiv", "ki_auslesen_aktiv", "waehrung", "strasse", "strasse_nr", "plz", "ort", "land", "eingerichtet"]).orderBy("name").execute()).map((x) => ({
        ...x,
        inhaber: k.inhaber.includes(x.id),
        schreiben: k.schreiben.includes(x.id),
        // Betrieb: ohne Schlüssel und Monatslimit ist kein Modell angebunden, dann liest Rebell trotz Schalter nur den QR-Code
        ki_modell_angebunden: app.rechnungLeser.mitModell,
      })),
    ),
  );

  app.post<U & { Body: { rechtsform: Rechtsform; kontenplan: "vollstaendig" | "schlank"; mwstMethode?: "keine" | "effektiv" | "saldo"; geschaeftsjahrBeginn: string } }>(
    "/v1/unternehmen/:unternehmenId/einrichten",
    {
      schema: {
        tags: ["Zugang"],
        summary: "Unternehmen nach der Registrierung einrichten (nur Inhaber, einmal): Rechtsform, Kontenplan, MWST-Methode, erstes Geschäftsjahr",
        params: UP,
        headers: idemKopf,
        body: {
          type: "object", additionalProperties: false, required: ["rechtsform", "kontenplan", "geschaeftsjahrBeginn"],
          properties: {
            rechtsform: { type: "string", enum: RECHTSFORMEN },
            kontenplan: { type: "string", enum: ["vollstaendig", "schlank"] },
            mwstMethode: { type: "string", enum: ["keine", "effektiv", "saldo"] },
            geschaeftsjahrBeginn: Datum,
          },
        },
        response: fehler(400, 401, 403, 404, 409),
      },
    },
    async (req, reply) => {
      idempotenz(req);
      await als(req, (trx, k) => unternehmenEinrichten(trx, k, req.params.unternehmenId, req.body));
      return reply.status(204).send();
    },
  );

  app.post<{ Body: { name: string; rechtsform: Rechtsform; kontenplan: "vollstaendig" | "schlank"; mwstMethode?: "keine" | "effektiv" | "saldo"; uid?: string; mwstNummer?: string; gjBeginnMonat?: number } }>(
    "/v1/unternehmen",
    {
      schema: {
        tags: ["Zugang"],
        summary: "Unternehmen anlegen, mit Kontenplan (vollständig oder schlank) und MWST-Codes",
        headers: idemKopf,
        body: { $ref: "UnternehmenEingabe#" },
        response: fehler(400, 401, 403, 422),
      },
    },
    async (req, reply) => {
      idempotenz(req);
      const id = await als(req, (trx, k) => unternehmenAnlegen(trx, k, req.body));
      return reply.status(201).send({ id });
    },
  );

  const kurz = (max: number) => ({ type: "string", minLength: 1, maxLength: max, pattern: "\\S" });
  app.patch<U & { Body: UnternehmenAenderung }>(
    "/v1/unternehmen/:unternehmenId",
    {
      schema: {
        tags: ["Zugang"],
        summary:
          "Unternehmen ändern (nur Inhaber): Name, Rechtsform, Adresse, UID, MWST-Nummer, MWST-Methode (solange nichts mit MWST gebucht ist), Kostenstellen aktivieren. " +
          "Eine neue Rechtsform ändert nichts am Kontenplan.",
        params: UP,
        headers: idemKopf,
        body: {
          type: "object", additionalProperties: false, minProperties: 1,
          properties: {
            name: kurz(200),
            rechtsform: { type: "string", enum: RECHTSFORMEN },
            strasse: kurz(200),
            strasseNr: kurz(20),
            plz: kurz(12),
            ort: kurz(100),
            land: { type: "string", enum: LAENDER, description: "ISO 3166-1, zweistellig (Schweiz: CH)" },
            uid: { type: "string", nullable: true },
            mwstNummer: { type: "string", nullable: true, maxLength: 40 },
            mwstMethode: { type: "string", enum: ["keine", "effektiv", "saldo"] },
            kostenstellenAktiv: { type: "boolean", description: "true: die Einstellung Kostenstelle je Konto (pflicht, nicht_erlaubt) gilt beim Buchen; false: sie ruht" },
            debitorenAktiv: { type: "boolean", description: "true: Nebenbuch Debitoren aktiv; Kunden erhalten ohne Angabe das Standard-Sammelkonto Debitoren" },
            kreditorenAktiv: { type: "boolean", description: "true: Nebenbuch Kreditoren aktiv; Lieferanten erhalten ohne Angabe das Standard-Sammelkonto Kreditoren" },
            kiAuslesenAktiv: {
              type: "boolean",
              description:
                "true: hochgeladene Lieferantenrechnungen werden zum Auslesen an die Anthropic API (USA) übermittelt (Atomic-Agents). " +
                "false (Vorgabe): keine Übermittlung; Rebell liest nur den QR-Code per Programm, der Rest wird von Hand erfasst",
            },
          },
        },
        response: fehler(400, 401, 403, 409, 422),
      },
    },
    async (req) => {
      idempotenz(req);
      return als(req, (trx, k) => unternehmenAendern(trx, k, req.params.unternehmenId, req.body));
    },
  );

  // ---------------- Profil (Sprint 5) ----------------
  // Vorname und Name der angemeldeten Person; die E-Mail-Adresse wird nur angezeigt. PUT ist von sich aus wiederholbar.
  const ProfilAntwort = {
    type: "object",
    properties: { vorname: { type: "string" }, name: { type: "string" }, email: { type: "string" }, emailNeu: { type: "string", nullable: true, description: "neue Adresse, die auf die Bestätigung wartet" }, ansicht: { type: "string", enum: [...ANSICHTEN], description: "Ansicht der Oberfläche; «system» folgt dem Gerät" }, dichte: { type: "string", enum: [...DICHTEN] } },
  };
  app.get("/v1/profil", { schema: { tags: ["Zugang"], summary: "Profil des angemeldeten Benutzers: Vorname, Name, E-Mail-Adresse", response: { 200: ProfilAntwort, ...fehler(401, 403) } } }, (req) =>
    als(req, (trx, k) => profilLesen(trx, k)),
  );
  app.put<{ Body: { vorname?: string; name?: string; ansicht?: Ansicht; dichte?: Dichte } }>(
    "/v1/profil",
    {
      schema: {
        tags: ["Zugang"],
        summary: "Eigenes Profil ändern: Vorname und Name (nur zusammen), Ansicht und Dichte der Oberfläche. Was fehlt, bleibt. Die E-Mail-Adresse ändert POST /v1/profil/email.",
        body: {
          type: "object",
          additionalProperties: false,
          minProperties: 1,
          dependencies: { vorname: ["name"], name: ["vorname"] },
          properties: { vorname: kurz(100), name: kurz(100), ansicht: { type: "string", enum: [...ANSICHTEN] }, dichte: { type: "string", enum: [...DICHTEN] } },
        },
        response: { 200: ProfilAntwort, ...fehler(400, 401, 403) },
      },
    },
    (req) => als(req, (trx, k) => profilAendern(trx, k, req.body)),
  );

  // E-Mail-Adresse ändern (Vorgabe Reto 12.12.2026): einzigartig in Rebell und erneut bestätigt. Die alte Adresse gilt,
  // bis der Link an die neue Adresse geöffnet ist. Nur die Person selbst mit ihrem Passwort, nicht über MCP oder Schlüssel.
  const emailVersuche = new Map<string, { n: number; bis: number }>();
  const emailTokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
  app.post<{ Body: { email: string; passwort: string } }>(
    "/v1/profil/email",
    {
      schema: {
        tags: ["Zugang"],
        summary:
          "E-Mail-Adresse ändern: sendet einen Link an die neue Adresse (24 Stunden gültig, einmal verwendbar). Verlangt das aktuelle Passwort. " +
          "Ist die Adresse in Rebell schon vergeben, antwortet der Aufruf mit email_vergeben (409).",
        body: {
          type: "object", additionalProperties: false, required: ["email", "passwort"],
          properties: { email: { type: "string", maxLength: 254, pattern: "^\\s*[^@\\s]+@[^@\\s]+\\.[^@\\s]+\\s*$" }, passwort: { type: "string", minLength: 1, maxLength: 128 } },
        },
        response: fehler(400, 401, 403, 409, 429, 503),
      },
    },
    async (req, reply) => {
      const post = opt.post;
      if (!post || !herkunft) throw new FachFehler("post_fehler");
      if (req.absender?.typ !== "benutzer" || weg(req) === "mcp") throw new FachFehler("nur_mensch", "Die E-Mail-Adresse ändert nur die angemeldete Person in der Oberfläche");
      // Bremse pro Person: höchstens fünf Versuche in zehn Minuten (Passwort raten, Mails auslösen)
      const jetzt = Date.now();
      const z = emailVersuche.get(req.absender.benutzerId);
      if (!z || z.bis < jetzt) emailVersuche.set(req.absender.benutzerId, { n: 1, bis: jetzt + 600_000 });
      else if (++z.n > 5) return problem(reply, "zu_viele_anfragen");
      const neu = req.body.email.trim().toLowerCase();
      const token = randomBytes(32).toString("base64url");
      const r = await als(req, async (trx, k) => {
        const hash = await eigenerPasswortHash(trx, k);
        if (!hash || !(await verifyPassword({ hash, password: req.body.passwort }))) throw new FachFehler("passwort_falsch");
        const p = await profilLesen(trx, k);
        return { ergebnis: await emailWechselAnfordern(trx, k, neu, emailTokenHash(token)), vorname: p.vorname || p.name, alt: p.email };
      });
      if (r.ergebnis === "gleich") throw new FachFehler("ungueltige_eingabe", "Das ist bereits deine E-Mail-Adresse");
      // Entscheid Reto 12.12.2026: Die Seite sagt, wenn die Adresse vergeben ist (nur der angemeldeten Person, nach der Passwortabfrage)
      if (r.ergebnis === "vorhanden") throw new FachFehler("email_vergeben");
      const gruss = "\n\nFreundliche Grüsse\nRebell";
      {
        try {
          await post.senden({
            an: neu,
            betreff: "Rebell: Bitte bestätige deine neue E-Mail-Adresse",
            text:
              `Hallo ${r.vorname}\n\nDu möchtest dich bei Rebell künftig mit dieser E-Mail-Adresse anmelden. Bitte bestätige sie über diesen Link:\n\n` +
              `${herkunft}/profil/email-bestaetigen#token=${token}\n\n` +
              "Der Link gilt 24 Stunden und nur einmal. Bis dahin meldest du dich weiter mit der bisherigen Adresse an.\n\n" +
              `Hast du das nicht verlangt? Dann kannst du diese Nachricht ignorieren; es ändert sich nichts.${gruss}`,
          });
        } catch (err) {
          req.log.error(err, "Bestätigungsmail für die neue E-Mail-Adresse nicht versendet");
          throw new FachFehler("post_fehler");
        }
      }
      return reply.status(202).send({ status: "bestaetigung_gesendet", email: neu });
    },
  );

  app.post<{ Body: { token: string } }>(
    "/v1/profil/email/bestaetigen",
    {
      schema: {
        tags: ["Zugang"],
        security: [],
        summary: "Neue E-Mail-Adresse mit dem Token aus der Bestätigungsmail bestätigen (24 Stunden gültig, einmal verwendbar); danach gilt sie für die Anmeldung",
        body: { type: "object", additionalProperties: false, required: ["token"], properties: { token: { type: "string", minLength: 20, maxLength: 200 } } },
        response: fehler(400, 409, 410),
      },
    },
    async (req) => {
      const r = await emailWechselBestaetigen(opt.rebell.pool, emailTokenHash(req.body.token));
      if (r.ergebnis === "vorhanden") throw new FachFehler("email_vergeben");
      if (r.ergebnis !== "bestaetigt") throw new FachFehler("link_ungueltig");
      // Hinweis an die bisherige Adresse; ein Ausfall des Versands ändert nichts am Wechsel
      opt.post
        ?.senden({
          an: r.alteEmail!,
          betreff: "Rebell: Deine E-Mail-Adresse wurde geändert",
          text:
            `Hallo ${r.anzeige}\n\nDie E-Mail-Adresse deines Kontos bei Rebell wurde geändert. Du meldest dich ab jetzt mit der neuen Adresse an; Passwort und Zwei-Faktor bleiben gleich.\n\n` +
            "Warst du das nicht? Dann melde dich bitte umgehend bei uns.\n\nFreundliche Grüsse\nRebell",
        })
        .catch((err) => req.log.error(err, "Hinweis an die bisherige E-Mail-Adresse nicht versendet"));
      return { status: "bestaetigt", email: r.neueEmail };
    },
  );

  // ---------------- Konten und MWST ----------------
  app.get<U>("/v1/unternehmen/:unternehmenId/konten", { schema: { tags: ["Stammdaten"], summary: "Kontenplan", params: UP, response: fehler(401, 403) } }, (req) =>
    als(req, (trx, k) => kontenListe(trx, k, req.params.unternehmenId)),
  );

  app.get<U>(
    "/v1/unternehmen/:unternehmenId/konten/vorlage",
    { schema: { tags: ["Stammdaten"], summary: "Konten des vollständigen KMU-Kontenrahmens, die im Unternehmen noch fehlen (zum Ergänzen)", params: UP, response: fehler(401, 403, 409) } },
    (req) => als(req, (trx, k) => kontenVorlageFehlend(trx, k, req.params.unternehmenId)),
  );

  app.post<U & { Body: { nummern: string[] } }>(
    "/v1/unternehmen/:unternehmenId/konten/ergaenzen",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "Konten aus dem vollständigen KMU-Kontenrahmen ergänzen",
        params: UP,
        headers: idemKopf,
        body: { type: "object", required: ["nummern"], additionalProperties: false, properties: { nummern: { type: "array", items: { type: "string" }, maxItems: 500 } } },
        response: fehler(400, 401, 403),
      },
    },
    async (req) => {
      idempotenz(req);
      return { ergaenzt: await als(req, (trx, k) => kontenErgaenzen(trx, k, req.params.unternehmenId, req.body.nummern)) };
    },
  );

  app.get<U & { Params: { nummer: string }; Querystring: { bis?: string } }>(
    "/v1/unternehmen/:unternehmenId/konten/:nummer/saldo",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "Saldo eines Kontos (gebuchte Buchungen)",
        params: { type: "object", properties: { unternehmenId: Uuid, nummer: { type: "string" } } },
        querystring: { type: "object", properties: { bis: Datum } },
        response: fehler(401, 403, 404),
      },
    },
    (req) => als(req, (trx, k) => kontoSaldo(trx, k, req.params.unternehmenId, req.params.nummer, req.query.bis)),
  );

  // Kontenplan (Sprint 7): anlegen, ändern, sperren, löschen. Nur der Inhaber; die Regeln erzwingt die Datenbank.
  const KontoP = { type: "object", required: ["unternehmenId", "nummer"], properties: { unternehmenId: Uuid, nummer: { type: "string", pattern: "^\\d{3,6}$" } } };
  const kontoFelder = {
    nummer: { type: "string", pattern: "^\\d{3,6}$", description: "3 bis 6 Ziffern, im Unternehmen eindeutig" },
    bezeichnung: { type: "string", minLength: 1, maxLength: 120 },
    art: { type: "string", enum: ["aktiv", "passiv", "aufwand", "ertrag"] },
    gruppe: { type: "string", minLength: 1, maxLength: 120, description: "Kontengruppe des KMU-Kontenrahmens, passend zur Art (siehe GET …/kontengruppen)" },
    mwst: { type: "string", enum: ["ja", "nein", "optional"], description: "ja: beim Buchen ist ein MWST-Code Pflicht; nein: ein MWST-Code wird abgelehnt; optional: beides geht (gilt bei Unternehmen mit MWST)" },
    mwstCodeId: { ...Uuid, nullable: true, description: "Vorgeschlagener MWST-Code beim Erfassen; null entfernt ihn" },
    kostenstelle: { type: "string", enum: ["pflicht", "nicht_erlaubt", "optional"], description: "pflicht: jede Buchungszeile auf dem Konto braucht eine Kostenstelle; nicht_erlaubt: eine Kostenstelle wird abgelehnt; optional: beides geht" },
    sammelkonto: {
      type: "string", enum: ["debitoren", "kreditoren", null], nullable: true,
      description: "Sammelkonto Debitoren (nur Aktivkonto) oder Kreditoren (nur Passivkonto); null entfernt das Kennzeichen. Nur am unbebuchten Konto änderbar (konto_bebucht).",
    },
    sammelkontoStandard: {
      type: "boolean",
      description: "true: Standard-Sammelkonto seiner Art; löst den bisherigen Standard ab. false wird am Standard abgelehnt (sammelkonto_standard): zuerst ein anderes zum Standard machen.",
    },
  };

  app.get(
    "/v1/kontengruppen",
    { schema: { tags: ["Stammdaten"], summary: "Kontengruppen des KMU-Kontenrahmens je Art (Auswahl beim Anlegen und Ändern eines Kontos)", response: fehler(401) } },
    async (req) => {
      await als(req, async () => undefined);
      return kontengruppen();
    },
  );

  app.post<U & { Body: { nummer: string; bezeichnung: string; art: KontoArt; gruppe: string; mwst?: KontoMwst; mwstCodeId?: string | null; kostenstelle?: KontoKostenstelle; sammelkonto?: Sammelkonto | null; sammelkontoStandard?: boolean } }>(
    "/v1/unternehmen/:unternehmenId/konten",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "Eigenes Konto anlegen (nur Inhaber)",
        description: "Legt ein Konto in CHF an. Die Gruppe bestimmt die Stelle in Bilanz und Erfolgsrechnung. Mit «sammelkonto» entsteht ein weiteres Sammelkonto Debitoren oder Kreditoren; das erste seiner Art ist von selbst der Standard.",
        params: UP,
        headers: idemKopf,
        body: { type: "object", additionalProperties: false, required: ["nummer", "bezeichnung", "art", "gruppe"], properties: kontoFelder },
        response: fehler(400, 401, 403, 409, 422),
      },
    },
    async (req, reply) => {
      idempotenz(req);
      const r = await als(req, (trx, k) => kontoAnlegen(trx, k, req.params.unternehmenId, req.body));
      return reply.status(201).send(r);
    },
  );

  app.patch<U & { Params: { nummer: string }; Body: KontoEingabe }>(
    "/v1/unternehmen/:unternehmenId/konten/:nummer",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "Konto ändern, sperren oder aktivieren (nur Inhaber)",
        description:
          "Nur die angegebenen Felder ändern sich. Bebuchtes Konto (eine Buchungszeile nennt es, auch im Entwurf): Nummer und Art bleiben fest (konto_bebucht). " +
          "Gesperrtes Konto: nur «gesperrt: false» ist erlaubt (konto_gesperrt). Konten hinter aktiven MWST-Codes lassen sich nicht sperren (konto_systemkonto), das Standard-Sammelkonto auch nicht (sammelkonto_standard), " +
          "ein Sammelkonto mit aktiven Kunden oder Lieferanten ebenfalls nicht (sammelkonto_verwendet).",
        params: KontoP,
        headers: idemKopf,
        body: { type: "object", additionalProperties: false, minProperties: 1, properties: { ...kontoFelder, gesperrt: { type: "boolean" } } },
        response: fehler(400, 401, 403, 404, 409, 422),
      },
    },
    async (req) => {
      idempotenz(req);
      return als(req, (trx, k) => kontoAendern(trx, k, req.params.unternehmenId, req.params.nummer, req.body));
    },
  );

  app.delete<U & { Params: { nummer: string } }>(
    "/v1/unternehmen/:unternehmenId/konten/:nummer",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "Konto löschen (nur Inhaber; nur unbebucht, nicht gesperrt, kein Systemkonto, kein Standard-Sammelkonto, kein Sammelkonto mit Kunden oder Lieferanten)",
        params: KontoP,
        response: fehler(401, 403, 404, 409, 422),
      },
    },
    async (req, reply) => {
      await als(req, (trx, k) => kontoLoeschen(trx, k, req.params.unternehmenId, req.params.nummer));
      return reply.status(204).send();
    },
  );

  // Sammelaktion (Sprint 9): mehrere Konten in einem Aufruf sperren, aktivieren, löschen oder ändern
  const kontoKurz = { type: "object", properties: { nummer: { type: "string" }, bezeichnung: { type: "string" } } };
  app.post<U & { Body: SammelaktionEingabe }>(
    "/v1/unternehmen/:unternehmenId/konten/sammelaktion",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "Mehrere Konten sperren, aktivieren, löschen oder ändern (nur Inhaber)",
        description:
          "Wirkt auf die Konten in «nummern» oder auf den Bereich «von» bis «bis» (Kontonummern als Ziffernfolgen von links verglichen, beide Grenzen eingeschlossen: " +
          "10001 liegt in 1000 bis 1199). Jedes Konto wird einzeln nach den Regeln zum Kontenplan geprüft: Was erlaubt ist, wird ausgeführt und steht unter «erledigt»; " +
          "jedes andere bleibt, wie es ist, und steht mit Fehlercode unter «uebersprungen» (z. B. konto_bebucht, konto_gesperrt, konto_systemkonto, sammelkonto_standard, " +
          "sammelkonto_verwendet, nicht_gefunden; unveraendert, wenn das Konto schon im gewünschten Zustand ist). " +
          "«aendern» setzt MWST und/oder Kostenstelle (pflicht, nicht_erlaubt, optional); was nicht angegeben ist, bleibt je Konto. " +
          "Mit «nurPruefen» wird nichts gespeichert; die Antwort zeigt, was geschehen würde.",
        params: UP,
        headers: idemKopf,
        body: {
          type: "object", additionalProperties: false, required: ["aktion"],
          properties: {
            aktion: { type: "string", enum: ["sperren", "aktivieren", "loeschen", "aendern"] },
            nummern: { type: "array", minItems: 1, maxItems: SAMMELAKTION_MAX, items: { type: "string", pattern: "^\\d{3,6}$" } },
            von: { type: "string", pattern: "^\\d{1,6}$", description: "Anfang des Kontobereichs (statt nummern), zusammen mit bis" },
            bis: { type: "string", pattern: "^\\d{1,6}$", description: "Ende des Kontobereichs, eingeschlossen" },
            mwst: { type: "string", enum: ["ja", "nein", "optional"], description: "nur bei aendern" },
            kostenstelle: { type: "string", enum: ["pflicht", "nicht_erlaubt", "optional"], description: "nur bei aendern" },
            nurPruefen: { type: "boolean", description: "true: nichts speichern, nur zeigen, was geschehen würde" },
          },
        },
        response: {
          200: {
            type: "object",
            properties: {
              aktion: { type: "string" },
              nurPruefen: { type: "boolean" },
              erledigt: { type: "array", items: kontoKurz },
              uebersprungen: { type: "array", items: { type: "object", properties: { nummer: { type: "string" }, bezeichnung: { type: "string", nullable: true }, code: { type: "string" }, meldung: { type: "string" } } } },
            },
          },
          ...fehler(400, 401, 403),
        },
      },
    },
    async (req) => {
      idempotenz(req);
      return als(req, (trx, k) => kontenSammelaktion(trx, k, req.params.unternehmenId, req.body));
    },
  );

  // ---------------- Favoriten im Menu (Sprint 4) ----------------
  // Persönliche Einstellung der Oberfläche: jeder Benutzer wählt seine Favoriten selbst. PUT und DELETE sind von sich aus wiederholbar.
  const FavP = { type: "object", required: ["punkt"], properties: { punkt: { type: "string", pattern: "^[a-z0-9-]{1,60}$" } } };
  const Favoriten = { type: "array", items: { type: "string" } };
  app.get("/v1/favoriten", { schema: { tags: ["Zugang"], summary: "Favoriten des angemeldeten Benutzers im Menu (Schlüssel der Menupunkte)", response: { 200: Favoriten, ...fehler(401, 403) } } }, (req) =>
    als(req, (trx, k) => favoritenLesen(trx, k)),
  );
  app.put<{ Params: { punkt: string } }>(
    "/v1/favoriten/:punkt",
    { schema: { tags: ["Zugang"], summary: "Menupunkt als Favorit setzen", params: FavP, response: { 200: Favoriten, ...fehler(400, 401, 403) } } },
    (req) => als(req, (trx, k) => favoritSetzen(trx, k, req.params.punkt, true)),
  );
  app.delete<{ Params: { punkt: string } }>(
    "/v1/favoriten/:punkt",
    { schema: { tags: ["Zugang"], summary: "Favorit entfernen", params: FavP, response: { 200: Favoriten, ...fehler(400, 401, 403) } } },
    (req) => als(req, (trx, k) => favoritSetzen(trx, k, req.params.punkt, false)),
  );

  // ---------------- Kostenstellen (F7; Sprint 12: Stammdaten › Kostenstellen) ----------------
  // «kennung» ist die Nummer der Kostenstelle oder ihre id (UUID)
  const KsP = { type: "object", required: ["unternehmenId", "id"], properties: { unternehmenId: Uuid, id: Uuid } };
  const KsKennung = { type: "object", required: ["unternehmenId", "kennung"], properties: { unternehmenId: Uuid, kennung: { type: "string", pattern: "^[A-Za-z0-9._-]{1,36}$", description: "Nummer der Kostenstelle oder ihre id" } } };
  const ksNummer = { type: "string", pattern: "^[A-Za-z0-9._-]{1,20}$" };
  const ksDatum = { type: "string", format: "date", nullable: true };
  const KS_REGELN =
    "Nur der Inhaber pflegt Kostenstellen. Bebucht (eine Buchungszeile nennt sie, auch im Entwurf und storniert): die Nummer bleibt fest und Löschen geht nicht (kostenstelle_bebucht). " +
    "Gesperrt (aktiv: false): nur «aktiv: true» ist erlaubt (kostenstelle_gesperrt). Gültig von und Gültig bis sind freiwillig; beim Buchen zählt das Buchungsdatum (kostenstelle_nicht_gueltig), ein Storno ist ausgenommen.";
  app.get<U>(
    "/v1/unternehmen/:unternehmenId/kostenstellen",
    { schema: { tags: ["Stammdaten"], summary: "Kostenstellen (Stammdaten › Kostenstellen)", params: UP, response: { 200: { type: "array", items: { $ref: "Kostenstelle#" } }, ...fehler(401, 403) } } },
    (req) => als(req, (trx, k) => kostenstellenListe(trx, k, req.params.unternehmenId)),
  );
  app.post<U & { Body: { nummer: string; bezeichnung: string; gueltigVon?: string | null; gueltigBis?: string | null } }>(
    "/v1/unternehmen/:unternehmenId/kostenstellen",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "Kostenstelle anlegen (nur Inhaber)",
        description: KS_REGELN,
        params: UP,
        headers: idemKopf,
        body: {
          type: "object", additionalProperties: false, required: ["nummer", "bezeichnung"],
          properties: { nummer: ksNummer, bezeichnung: { type: "string", minLength: 1, maxLength: 200 }, gueltigVon: ksDatum, gueltigBis: ksDatum },
        },
        response: { 201: { $ref: "Kostenstelle#" }, ...fehler(400, 401, 403, 409) },
      },
    },
    async (req, reply) => {
      idempotenz(req);
      return reply.status(201).send(await als(req, (trx, k) => kostenstelleAnlegen(trx, k, req.params.unternehmenId, req.body)));
    },
  );
  const ksKurz = { type: "object", properties: { nummer: { type: "string" }, bezeichnung: { type: "string" } } };
  app.post<U & { Body: KostenstellenSammelaktionEingabe }>(
    "/v1/unternehmen/:unternehmenId/kostenstellen/sammelaktion",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "Mehrere Kostenstellen ändern, sperren, aktivieren oder löschen (nur Inhaber)",
        description:
          "Wirkt auf die Kostenstellen in «nummern» oder auf den Bereich «von» bis «bis» (beide Grenzen eingeschlossen; reine Zahlen werden als Zahlen verglichen, 90 liegt vor 100; " +
          "Nummern mit Buchstaben alphabetisch). Jede Kostenstelle wird einzeln geprüft: Was erlaubt ist, wird ausgeführt und steht unter «erledigt»; jede andere bleibt, wie sie ist, " +
          "und steht mit Fehlercode unter «uebersprungen» (z. B. kostenstelle_bebucht, kostenstelle_gesperrt, nicht_gefunden; unveraendert, wenn sie schon im gewünschten Zustand ist). " +
          "«aendern» setzt Gültig von und/oder Gültig bis: ein Datum setzt, null leert, weggelassen bleibt. Mit «nurPruefen» wird nichts gespeichert; die Antwort zeigt, was geschehen würde.",
        params: UP,
        headers: idemKopf,
        body: {
          type: "object", additionalProperties: false, required: ["aktion"],
          properties: {
            aktion: { type: "string", enum: ["aendern", "sperren", "aktivieren", "loeschen"] },
            nummern: { type: "array", minItems: 1, maxItems: KOSTENSTELLEN_SAMMELAKTION_MAX, items: ksNummer },
            von: { ...ksNummer, description: "Anfang des Bereichs (statt nummern), zusammen mit bis" },
            bis: { ...ksNummer, description: "Ende des Bereichs, eingeschlossen" },
            gueltigVon: { ...ksDatum, description: "nur bei aendern" },
            gueltigBis: { ...ksDatum, description: "nur bei aendern" },
            nurPruefen: { type: "boolean", description: "true: nichts speichern, nur zeigen, was geschehen würde" },
          },
        },
        response: {
          200: {
            type: "object",
            properties: {
              aktion: { type: "string" },
              nurPruefen: { type: "boolean" },
              erledigt: { type: "array", items: ksKurz },
              uebersprungen: { type: "array", items: { type: "object", properties: { nummer: { type: "string" }, bezeichnung: { type: "string", nullable: true }, code: { type: "string" }, meldung: { type: "string" } } } },
            },
          },
          ...fehler(400, 401, 403),
        },
      },
    },
    async (req) => {
      idempotenz(req);
      return als(req, (trx, k) => kostenstellenSammelaktion(trx, k, req.params.unternehmenId, req.body));
    },
  );
  app.patch<{ Params: { unternehmenId: string; kennung: string }; Body: KostenstelleEingabe }>(
    "/v1/unternehmen/:unternehmenId/kostenstellen/:kennung",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "Kostenstelle ändern, sperren oder aktivieren (nur Inhaber)",
        description: "Nur die angegebenen Felder ändern sich. " + KS_REGELN,
        params: KsKennung,
        headers: idemKopf,
        body: {
          type: "object", additionalProperties: false, minProperties: 1,
          properties: { nummer: ksNummer, bezeichnung: { type: "string", minLength: 1, maxLength: 200 }, gueltigVon: ksDatum, gueltigBis: ksDatum, aktiv: { type: "boolean" } },
        },
        response: { 200: { $ref: "Kostenstelle#" }, ...fehler(400, 401, 403, 404, 409) },
      },
    },
    async (req) => {
      idempotenz(req);
      return als(req, (trx, k) => kostenstelleAendern(trx, k, req.params.unternehmenId, req.params.kennung, req.body));
    },
  );
  app.delete<{ Params: { unternehmenId: string; kennung: string } }>(
    "/v1/unternehmen/:unternehmenId/kostenstellen/:kennung",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "Kostenstelle löschen (nur Inhaber)",
        description: "Geht nur, wenn die Kostenstelle nie bebucht wurde (kostenstelle_bebucht) und nicht gesperrt ist (kostenstelle_gesperrt). Sonst sperren oder über «Gültig bis» beenden.",
        params: KsKennung,
        response: { 204: { type: "null" }, ...fehler(401, 403, 404, 409) },
      },
    },
    async (req, reply) => {
      await als(req, (trx, k) => kostenstelleLoeschen(trx, k, req.params.unternehmenId, req.params.kennung));
      return reply.status(204).send();
    },
  );

  // ---------------- Zahlungsbedingungen (F10) ----------------
  app.get<U>(
    "/v1/unternehmen/:unternehmenId/zahlungsbedingungen",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "Zahlungsbedingungen (Tage netto, Skonto, Vorauszahlung, Raten)",
        params: UP,
        response: { 200: { type: "array", items: { $ref: "Zahlungsbedingung#" } }, ...fehler(401, 403) },
      },
    },
    (req) => als(req, (trx, k) => zahlungsbedingungenListe(trx, k, req.params.unternehmenId)),
  );
  app.get<{ Params: { unternehmenId: string; id: string } }>(
    "/v1/unternehmen/:unternehmenId/zahlungsbedingungen/:id",
    { schema: { tags: ["Stammdaten"], summary: "Zahlungsbedingung lesen", params: KsP, response: { 200: { $ref: "Zahlungsbedingung#" }, ...fehler(401, 403, 404) } } },
    (req) => als(req, (trx, k) => zahlungsbedingungLesen(trx, k, req.params.unternehmenId, req.params.id)),
  );
  app.post<U & { Body: Record<string, never> }>(
    "/v1/unternehmen/:unternehmenId/zahlungsbedingungen",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "Zahlungsbedingung anlegen",
        params: UP,
        headers: idemKopf,
        body: { $ref: "ZahlungsbedingungEingabe#" },
        response: { 201: { $ref: "Zahlungsbedingung#" }, ...fehler(400, 401, 403, 409, 422) },
      },
    },
    async (req, reply) => {
      idempotenz(req);
      return reply.status(201).send(await als(req, (trx, k) => zahlungsbedingungAnlegen(trx, k, req.params.unternehmenId, req.body as never)));
    },
  );
  app.patch<{ Params: { unternehmenId: string; id: string }; Body: Record<string, never> }>(
    "/v1/unternehmen/:unternehmenId/zahlungsbedingungen/:id",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "Zahlungsbedingung ändern oder deaktivieren (Skonto und Raten werden als Ganzes ersetzt)",
        params: KsP,
        headers: idemKopf,
        body: { $ref: "ZahlungsbedingungAenderung#" },
        response: { 200: { $ref: "Zahlungsbedingung#" }, ...fehler(400, 401, 403, 404, 409, 422) },
      },
    },
    async (req) => {
      idempotenz(req);
      return als(req, (trx, k) => zahlungsbedingungAendern(trx, k, req.params.unternehmenId, req.params.id, req.body as never));
    },
  );

  // ---------------- Geschäftspartner (F7; Sprint 13: Stammdaten › Geschäftspartner) ----------------
  // «id» ist die Kennung (UUID) oder die Partnernummer
  const PartnerP = { type: "object", required: ["unternehmenId", "id"], properties: { unternehmenId: Uuid, id: { type: "string", pattern: "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|\\d{1,9})$", description: "Kennung (UUID) oder Partnernummer" } } };
  const KontaktP = { type: "object", required: ["unternehmenId", "id", "kontaktId"], properties: { ...PartnerP.properties, kontaktId: Uuid } };
  type PP = { Params: { unternehmenId: string; id: string } };
  const partnerNummer = { type: "integer", minimum: 1, maximum: 999999999 } as const;
  const bankverbindungListe = {
    type: "array",
    items: {
      type: "object",
      properties: {
        id: Uuid, iban: { type: "string" }, gueltigAb: { type: "string", format: "date" }, erstelltAm: { type: "string", format: "date-time" },
        erfasstVon: { type: "string", nullable: true, description: "Name der Person, die die IBAN erfasst hat" },
        stand: { type: "string", enum: ["gueltig", "kuenftig", "abgeloest"] },
      },
    },
  };
  app.get<U & { Querystring: { suche?: string; rolle?: "kunde" | "lieferant"; nurAktive?: boolean } }>(
    "/v1/unternehmen/:unternehmenId/geschaeftspartner",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "Geschäftspartner (Kunden und Lieferanten) dieses Unternehmens, nach Partnernummer",
        description: "«suche» findet Nummer, Name, Vorname, Ort, UID und E-Mail.",
        params: UP,
        querystring: {
          type: "object",
          properties: { suche: { type: "string", maxLength: 100 }, rolle: { type: "string", enum: ["kunde", "lieferant"] }, nurAktive: { type: "boolean" } },
        },
        response: { 200: { type: "array", items: { $ref: "Geschaeftspartner#" } }, ...fehler(401, 403) },
      },
    },
    (req) => als(req, (trx, k) => partnerListe(trx, k, req.params.unternehmenId, req.query)),
  );
  app.post<U & { Body: PartnerSammelaktionEingabe }>(
    "/v1/unternehmen/:unternehmenId/geschaeftspartner/sammelaktion",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "Mehrere Geschäftspartner sperren, aktivieren oder ändern (nur angemeldete Personen)",
        description:
          "Wirkt auf die Partner in «nummern» oder auf den Bereich «von» bis «bis» (beide Grenzen eingeschlossen). Jeder Partner wird einzeln geprüft: Was erlaubt ist, wird ausgeführt " +
          "und steht unter «erledigt»; jeder andere bleibt, wie er ist, und steht mit Fehlercode unter «uebersprungen» (z. B. partner_gesperrt, nicht_gefunden; unveraendert, wenn er " +
          "schon im gewünschten Zustand ist). «aendern» setzt Zahlungsbedingung, Sammelkonto, Mahnsperre oder Sprache; Angaben als Kunde gelten nur für Kunden, Angaben als Lieferant " +
          "nur für Lieferanten. Mit «nurPruefen» wird nichts gespeichert. Löschen gibt es nicht. API-Schlüssel dürfen keine Sammelaktion ausführen.",
        params: UP,
        headers: idemKopf,
        body: {
          type: "object", additionalProperties: false, required: ["aktion"],
          properties: {
            aktion: { type: "string", enum: ["aendern", "sperren", "aktivieren"] },
            nummern: { type: "array", minItems: 1, maxItems: PARTNER_SAMMELAKTION_MAX, items: partnerNummer },
            von: { ...partnerNummer, description: "Anfang des Bereichs (statt nummern), zusammen mit bis" },
            bis: { ...partnerNummer, description: "Ende des Bereichs, eingeschlossen" },
            zahlungsbedingungKundeId: { ...Uuid, nullable: true, description: "nur bei aendern; null entfernt" },
            zahlungsbedingungLieferantId: { ...Uuid, nullable: true, description: "nur bei aendern; null entfernt" },
            sammelkontoKunde: { type: "string", pattern: "^\\d{3,6}$", description: "nur bei aendern: Kontonummer" },
            sammelkontoLieferant: { type: "string", pattern: "^\\d{3,6}$", description: "nur bei aendern: Kontonummer" },
            mahnsperre: { type: "boolean", description: "nur bei aendern" },
            sprache: { type: "string", enum: ["de", "fr", "it", "en"], description: "nur bei aendern" },
            nurPruefen: { type: "boolean", description: "true: nichts speichern, nur zeigen, was geschehen würde" },
          },
        },
        response: {
          200: {
            type: "object",
            properties: {
              aktion: { type: "string" },
              nurPruefen: { type: "boolean" },
              erledigt: { type: "array", items: { type: "object", properties: { nummer: { type: "integer" }, anzeigename: { type: "string" } } } },
              uebersprungen: { type: "array", items: { type: "object", properties: { nummer: { type: "integer" }, anzeigename: { type: "string", nullable: true }, code: { type: "string" }, meldung: { type: "string" } } } },
            },
          },
          ...fehler(400, 401, 403),
        },
      },
    },
    async (req) => {
      idempotenz(req);
      return als(req, (trx, k) => partnerSammelaktion(trx, k, req.params.unternehmenId, req.body));
    },
  );
  app.get<PP>(
    "/v1/unternehmen/:unternehmenId/geschaeftspartner/:id",
    { schema: { tags: ["Stammdaten"], summary: "Geschäftspartner lesen (mit Kontaktpersonen); «id» ist die Kennung oder die Partnernummer", params: PartnerP, response: { 200: { $ref: "Geschaeftspartner#" }, ...fehler(401, 403, 404) } } },
    (req) => als(req, (trx, k) => partnerLesen(trx, k, req.params.unternehmenId, req.params.id)),
  );
  app.post<U & { Body: PartnerEingabe & { iban?: string } }>(
    "/v1/unternehmen/:unternehmenId/geschaeftspartner",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "Geschäftspartner anlegen; die Partnernummer vergibt Rebell",
        description: "Gibt es schon einen Partner mit gleichem Namen und Ort, antwortet Rebell mit 409 partner_dublette und den Treffern; mit «dublettenBestaetigt» wird trotzdem gespeichert. Ein angelegter Partner lässt sich nicht löschen, nur sperren.",
        params: UP,
        headers: idemKopf,
        body: { $ref: "PartnerEingabe#" },
        response: { 201: { $ref: "Geschaeftspartner#" }, ...fehler(400, 401, 403, 409, 422) },
      },
    },
    async (req, reply) => {
      idempotenz(req);
      return reply.status(201).send(await als(req, (trx, k) => partnerAnlegen(trx, k, req.params.unternehmenId, req.body)));
    },
  );
  app.patch<PP & { Body: PartnerEingabe }>(
    "/v1/unternehmen/:unternehmenId/geschaeftspartner/:id",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "Geschäftspartner ändern, sperren (aktiv: false) oder aktivieren (aktiv: true)",
        description: "Ein gesperrter Partner lässt sich nur aktivieren (partner_gesperrt). Sperren und aktivieren dürfen nur angemeldete Personen, nicht API-Schlüssel.",
        params: PartnerP,
        headers: idemKopf,
        body: { $ref: "PartnerAenderung#" },
        response: { 200: { $ref: "Geschaeftspartner#" }, ...fehler(400, 401, 403, 404, 409, 422) },
      },
    },
    async (req) => {
      idempotenz(req);
      return als(req, (trx, k) => partnerAendern(trx, k, req.params.unternehmenId, req.params.id, req.body));
    },
  );
  app.get<PP>(
    "/v1/unternehmen/:unternehmenId/geschaeftspartner/:id/kontaktpersonen",
    { schema: { tags: ["Stammdaten"], summary: "Kontaktpersonen des Geschäftspartners", params: PartnerP, response: { 200: { type: "array", items: { $ref: "Kontaktperson#" } }, ...fehler(401, 403, 404) } } },
    (req) => als(req, (trx, k) => kontaktpersonen(trx, k, req.params.unternehmenId, req.params.id)),
  );
  app.post<PP & { Body: KontaktpersonEingabe }>(
    "/v1/unternehmen/:unternehmenId/geschaeftspartner/:id/kontaktpersonen",
    {
      schema: {
        tags: ["Stammdaten"], summary: "Kontaktperson hinzufügen", params: PartnerP, headers: idemKopf,
        body: { $ref: "KontaktpersonEingabe#" },
        response: { 201: { $ref: "Kontaktperson#" }, ...fehler(400, 401, 403, 404, 409) },
      },
    },
    async (req, reply) => {
      idempotenz(req);
      return reply.status(201).send(await als(req, (trx, k) => kontaktpersonAnlegen(trx, k, req.params.unternehmenId, req.params.id, req.body)));
    },
  );
  app.patch<{ Params: { unternehmenId: string; id: string; kontaktId: string }; Body: KontaktpersonEingabe }>(
    "/v1/unternehmen/:unternehmenId/geschaeftspartner/:id/kontaktpersonen/:kontaktId",
    {
      schema: {
        tags: ["Stammdaten"], summary: "Kontaktperson ändern", params: KontaktP, headers: idemKopf,
        body: { $ref: "KontaktpersonEingabe#" },
        response: { 200: { $ref: "Kontaktperson#" }, ...fehler(400, 401, 403, 404, 409) },
      },
    },
    async (req) => {
      idempotenz(req);
      return als(req, (trx, k) => kontaktpersonAendern(trx, k, req.params.unternehmenId, req.params.id, req.params.kontaktId, req.body));
    },
  );
  app.delete<{ Params: { unternehmenId: string; id: string; kontaktId: string } }>(
    "/v1/unternehmen/:unternehmenId/geschaeftspartner/:id/kontaktpersonen/:kontaktId",
    { schema: { tags: ["Stammdaten"], summary: "Kontaktperson entfernen", params: KontaktP, headers: idemKopf, response: { 204: { type: "null" }, ...fehler(400, 401, 403, 404, 409) } } },
    async (req, reply) => {
      idempotenz(req);
      await als(req, (trx, k) => kontaktpersonEntfernen(trx, k, req.params.unternehmenId, req.params.id, req.params.kontaktId));
      return reply.status(204).send();
    },
  );
  app.get<PP>(
    "/v1/unternehmen/:unternehmenId/geschaeftspartner/:id/bankverbindungen",
    { schema: { tags: ["Stammdaten"], summary: "Bankverbindungen mit «gültig ab», wer sie erfasst hat und Stand (nie überschrieben)", params: PartnerP, response: { 200: bankverbindungListe, ...fehler(401, 403, 404) } } },
    (req) => als(req, (trx, k) => bankverbindungen(trx, k, req.params.unternehmenId, req.params.id)),
  );
  app.post<PP & { Body: { iban: string; gueltigAb?: string } }>(
    "/v1/unternehmen/:unternehmenId/geschaeftspartner/:id/bankverbindungen",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "Neue IBAN ab Datum (nur Menschen; Agenten und API-Schlüssel nicht)",
        params: PartnerP,
        headers: idemKopf,
        body: { type: "object", additionalProperties: false, required: ["iban"], properties: { iban: { type: "string", maxLength: 42 }, gueltigAb: Datum } },
        response: { 201: bankverbindungListe, ...fehler(400, 401, 403, 404, 409, 422) },
      },
    },
    async (req, reply) => {
      idempotenz(req);
      const partner = await als(req, (trx, k) => partnerLesen(trx, k, req.params.unternehmenId, req.params.id));
      await als(req, (trx, k) => bankverbindungHinzufuegen(trx, k, req.params.unternehmenId, partner.id, req.body));
      return reply.status(201).send(await als(req, (trx, k) => bankverbindungen(trx, k, req.params.unternehmenId, partner.id)));
    },
  );

  // ---------------- MWST-Codes (Sprint 11): Stammdaten › Mehrwertsteuer ----------------
  const MwstP = { type: "object", required: ["unternehmenId", "code"], properties: { unternehmenId: Uuid, code: { type: "string", pattern: "^[A-Z0-9][A-Z0-9-]{0,9}$" } } };
  const kontoOderLeer = { type: "string", pattern: "^\\d{3,6}$", nullable: true };
  const mwstFelder = {
    code: { type: "string", pattern: "^[A-Z0-9][A-Z0-9-]{0,9}$", description: "1 bis 10 Zeichen: Grossbuchstaben, Ziffern, Bindestrich; im Unternehmen eindeutig. Diesen Code wählt man beim Buchen." },
    bezeichnung: { type: "string", minLength: 1, maxLength: 120 },
    satz: { type: "string", pattern: "^\\d{1,3}(\\.\\d{1,2})?$", description: "Fester Satz in Prozent, 0 bis 100, z. B. \"8.1\"" },
    typ: { type: "string", enum: ["umsatzsteuer", "vorsteuer", "bezugsteuer", "andere"], description: "bezugsteuer: geschuldete Steuer auf das Umsatzsteuerkonto und zugleich Vorsteuer auf das Vorsteuerkonto" },
    betragsart: {
      type: "string", enum: ["inklusive", "exklusive", "steuerbetrag", "ohne"],
      description: "inklusive: der erfasste Betrag enthält die Steuer; exklusive: die Steuer kommt dazu; steuerbetrag: der ganze Betrag ist Steuer (100 %); ohne: es wird keine Steuer gerechnet. Gilt beim Buchen und lässt sich dort nicht übersteuern.",
    },
    umsatzsteuerKonto: { ...kontoOderLeer, description: "Kontonummer. Typ umsatzsteuer und bezugsteuer: Pflicht; vorsteuer: nicht erlaubt; andere: genau eines der beiden Konten" },
    vorsteuerKonto: { ...kontoOderLeer, description: "Kontonummer. Typ vorsteuer: Pflicht; umsatzsteuer: nicht erlaubt; bezugsteuer: freiwillig (ohne geht die Vorsteuer auf das Konto der Buchungszeile)" },
    ziffer1: { type: "string", pattern: "^\\d{3}$", nullable: true, description: "Ziffer des MWST-Abrechnungsformulars (bei Bezugsteuer: geschuldete Steuer, z. B. 383)" },
    ziffer2: { type: "string", pattern: "^\\d{3}$", nullable: true, description: "zweite Ziffer des Formulars (bei Bezugsteuer: Vorsteuer, z. B. 405)" },
    gueltigVon: { ...Datum, nullable: true, description: "leer: ohne Anfang. Massgebend ist das Steuerdatum der Buchung." },
    gueltigBis: { ...Datum, nullable: true, description: "leer: ohne Ende" },
    gesperrt: { type: "boolean", description: "gesperrte Codes lassen sich beim Buchen nicht wählen" },
  };
  const MwstCode = {
    type: "object",
    properties: {
      id: Uuid, code: { type: "string" }, bezeichnung: { type: "string" }, satz: { type: "string" }, typ: { type: "string" }, betragsart: { type: "string" },
      umsatzsteuerKonto: { type: "string", nullable: true }, vorsteuerKonto: { type: "string", nullable: true }, ziffer1: { type: "string", nullable: true }, ziffer2: { type: "string", nullable: true },
      gueltigVon: { type: "string", nullable: true }, gueltigBis: { type: "string", nullable: true }, gesperrt: { type: "boolean" },
      verwendet: { type: "boolean", description: "eine Buchungszeile nennt den Code (auch im Entwurf): Code, Satz, Typ und Betragsart sind fest, Löschen geht nicht" },
    },
  };

  app.get<U>(
    "/v1/unternehmen/:unternehmenId/mwst-codes",
    { schema: { tags: ["Stammdaten"], summary: "MWST-Codes (Stammdaten › Mehrwertsteuer)", params: UP, response: { 200: { type: "array", items: MwstCode }, ...fehler(401, 403) } } },
    (req) => als(req, (trx, k) => mwstCodesListe(trx, k, req.params.unternehmenId)),
  );

  app.post<U & { Body: MwstCodeEingabe & { code: string; bezeichnung: string; satz: string; typ: MwstCodeEingabe["typ"] & string; betragsart: MwstCodeEingabe["betragsart"] & string } }>(
    "/v1/unternehmen/:unternehmenId/mwst-codes",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "MWST-Code anlegen (nur Inhaber)",
        description: "Legt einen Steuercode mit festem Satz an. Ändert sich ein Steuersatz, wird ein neuer Code angelegt und der alte mit «gueltigBis» begrenzt oder gesperrt.",
        params: UP,
        headers: idemKopf,
        body: { type: "object", additionalProperties: false, required: ["code", "bezeichnung", "satz", "typ", "betragsart"], properties: mwstFelder },
        response: { 201: MwstCode, ...fehler(400, 401, 403, 404, 409, 422) },
      },
    },
    async (req, reply) => {
      idempotenz(req);
      const r = await als(req, (trx, k) => mwstCodeAnlegen(trx, k, req.params.unternehmenId, req.body));
      return reply.status(201).send(r);
    },
  );

  // Sammelaktion und Ergänzen stehen vor den Wegen mit :code (feste Wege haben ohnehin Vorrang)
  app.post<U & { Body: { aktion: MwstSammelAktion; codes: string[]; nurPruefen?: boolean } }>(
    "/v1/unternehmen/:unternehmenId/mwst-codes/sammelaktion",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "Mehrere MWST-Codes sperren, aktivieren oder löschen (nur Inhaber)",
        description:
          "Jeder Code wird einzeln geprüft: Was erlaubt ist, wird ausgeführt und steht unter «erledigt»; jeder andere bleibt, wie er ist, und steht mit Fehlercode unter «uebersprungen» " +
          "(z. B. mwst_code_verwendet beim Löschen, nicht_gefunden, unveraendert). Mit «nurPruefen» wird nichts gespeichert.",
        params: UP,
        headers: idemKopf,
        body: {
          type: "object", additionalProperties: false, required: ["aktion", "codes"],
          properties: {
            aktion: { type: "string", enum: ["sperren", "aktivieren", "loeschen"] },
            codes: { type: "array", minItems: 1, maxItems: MWST_SAMMELAKTION_MAX, items: { type: "string", pattern: "^[A-Z0-9][A-Z0-9-]{0,9}$" } },
            nurPruefen: { type: "boolean" },
          },
        },
        response: {
          200: {
            type: "object",
            properties: {
              aktion: { type: "string" },
              nurPruefen: { type: "boolean" },
              erledigt: { type: "array", items: { type: "object", properties: { code: { type: "string" }, bezeichnung: { type: "string" } } } },
              uebersprungen: { type: "array", items: { type: "object", properties: { code: { type: "string" }, bezeichnung: { type: "string", nullable: true }, fehler: { type: "string" }, meldung: { type: "string" } } } },
            },
          },
          ...fehler(400, 401, 403),
        },
      },
    },
    async (req) => {
      idempotenz(req);
      return als(req, (trx, k) => mwstCodesSammelaktion(trx, k, req.params.unternehmenId, req.body));
    },
  );

  app.post<U>(
    "/v1/unternehmen/:unternehmenId/mwst-codes/ergaenzen",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "Fehlende MWST-Codes aus der Vorgabe ergänzen (nur Inhaber)",
        description: "Legt die Codes der Vorgabe zur MWST-Methode des Unternehmens an, die noch fehlen. Bestehende Codes bleiben unverändert. Von sich aus wiederholbar.",
        params: UP,
        response: { 200: { type: "object", properties: { angelegt: { type: "array", items: { type: "string" } } } }, ...fehler(401, 403, 404) },
      },
    },
    (req) => als(req, (trx, k) => mwstCodesErgaenzen(trx, k, req.params.unternehmenId)),
  );

  app.patch<U & { Params: { code: string }; Body: MwstCodeEingabe }>(
    "/v1/unternehmen/:unternehmenId/mwst-codes/:code",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "MWST-Code ändern, sperren oder aktivieren (nur Inhaber)",
        description:
          "Nur die angegebenen Felder ändern sich. Verwendeter Code (eine Buchungszeile nennt ihn, auch im Entwurf): Code, Satz, Typ und Betragsart bleiben fest (mwst_code_verwendet); " +
          "Bezeichnung, Konten, Ziffern, Gültigkeit und Sperre lassen sich ändern.",
        params: MwstP,
        headers: idemKopf,
        body: { type: "object", additionalProperties: false, minProperties: 1, properties: mwstFelder },
        response: { 200: MwstCode, ...fehler(400, 401, 403, 404, 409, 422) },
      },
    },
    async (req) => {
      idempotenz(req);
      return als(req, (trx, k) => mwstCodeAendern(trx, k, req.params.unternehmenId, req.params.code, req.body));
    },
  );

  app.delete<U & { Params: { code: string } }>(
    "/v1/unternehmen/:unternehmenId/mwst-codes/:code",
    {
      schema: {
        tags: ["Stammdaten"],
        summary: "MWST-Code löschen (nur Inhaber; nur unverwendet und nicht als Vorschlag an einem Konto hinterlegt)",
        params: MwstP,
        response: fehler(401, 403, 404, 409, 422),
      },
    },
    async (req, reply) => {
      await als(req, (trx, k) => mwstCodeLoeschen(trx, k, req.params.unternehmenId, req.params.code));
      return reply.status(204).send();
    },
  );

  app.post<U & { Body: { datum: string; steuerdatum?: string; zeilen: ZeileDaten[] } }>(
    "/v1/unternehmen/:unternehmenId/buchungen/vorschau",
    {
      schema: {
        tags: ["Buchungen"],
        summary: "So wird gebucht: Steuer rechnen, ohne zu speichern",
        description:
          "Rechnet für die erfassten Zeilen die Steuer aus den MWST-Codes, genau wie beim Erfassen, und liefert alle Zeilen samt den Steuerzeilen, die Rebell ergänzt. Es wird nichts gespeichert. " +
          "Die Zeilen müssen nicht ausgeglichen sein; «summeSoll» und «summeHaben» zeigen den Stand.",
        params: UP,
        body: {
          type: "object", additionalProperties: false, required: ["datum", "zeilen"],
          properties: { datum: Datum, steuerdatum: Datum, zeilen: { type: "array", minItems: 1, maxItems: 500, items: { $ref: "Buchungszeile#" } } },
        },
        response: fehler(400, 401, 403, 422),
      },
    },
    (req) => als(req, (trx, k) => steuerVorschau(trx, k, req.params.unternehmenId, req.body)),
  );

  app.get("/v1/mwst-saetze", { schema: { tags: ["Stammdaten"], summary: "MWST-Sätze der ESTV mit gültig ab" } }, (req) =>
    als(req, (trx) => trx.selectFrom("rebell.mwst_satz").selectAll().orderBy("satzart").orderBy("gueltig_ab").execute()),
  );

  // ---------------- Perioden ----------------
  app.post<U & { Body: { beginn: string } }>(
    "/v1/unternehmen/:unternehmenId/geschaeftsjahre",
    {
      schema: {
        tags: ["Perioden"],
        summary: "Geschäftsjahr mit zwölf Monatsperioden eröffnen",
        params: UP,
        headers: idemKopf,
        body: { type: "object", required: ["beginn"], additionalProperties: false, properties: { beginn: Datum } },
        response: fehler(400, 401, 403, 422),
      },
    },
    async (req, reply) => {
      idempotenz(req);
      const id = await als(req, (trx, k) => geschaeftsjahrEroeffnen(trx, k, req.params.unternehmenId, req.body.beginn));
      return reply.status(201).send({ id });
    },
  );

  app.get<U>("/v1/unternehmen/:unternehmenId/perioden", { schema: { tags: ["Perioden"], summary: "Perioden mit Status", params: UP } }, (req) =>
    als(req, async (trx, k) => {
      if (!k.lesen.includes(req.params.unternehmenId)) throw new FachFehler("keine_berechtigung");
      return trx.selectFrom("rebell.periode").select(["beginn", "ende", "status"]).where("unternehmen_id", "=", req.params.unternehmenId).orderBy("beginn").execute();
    }),
  );

  app.post<U & { Params: { beginn: string } }>(
    "/v1/unternehmen/:unternehmenId/perioden/:beginn/abschliessen",
    {
      schema: {
        tags: ["Perioden"],
        summary: "Periode abschliessen (nur Inhaber)",
        params: { type: "object", properties: { unternehmenId: Uuid, beginn: Datum } },
        headers: idemKopf,
        response: fehler(401, 403, 404),
      },
    },
    async (req) => {
      idempotenz(req);
      await als(req, (trx, k) => periodeAbschliessen(trx, k, req.params.unternehmenId, req.params.beginn));
      return { status: "abgeschlossen" };
    },
  );

  // ---------------- Buchungen ----------------
  app.get<U & { Querystring: { status?: "entwurf" | "gebucht" | "storniert"; von?: string; bis?: string; nach?: string; anzahl?: number; mitZeilen?: boolean } }>(
    "/v1/unternehmen/:unternehmenId/buchungen",
    {
      schema: {
        tags: ["Journal"],
        summary: "Buchungen seitenweise (Cursor)",
        params: UP,
        querystring: {
          type: "object",
          properties: {
            status: { type: "string", enum: ["entwurf", "gebucht", "storniert"] },
            von: Datum,
            bis: Datum,
            nach: Uuid,
            anzahl: { type: "integer", minimum: 1, maximum: 200 },
            mitZeilen: { type: "boolean", description: "true liefert die Buchungszeilen jeder Buchung mit (Journal)" },
          },
        },
        response: fehler(401, 403),
      },
    },
    (req) => als(req, (trx, k) => buchungenListe(trx, k, req.params.unternehmenId, { ...req.query, anzahl: req.query.anzahl ? Number(req.query.anzahl) : undefined })),
  );

  app.post<U & { Body: { datum: string; belegdatum?: string; steuerdatum?: string; text?: string; zeilen: never[]; buchen?: boolean } }>(
    "/v1/unternehmen/:unternehmenId/buchungen",
    {
      schema: {
        tags: ["Journal"],
        summary: "Buchung erfassen (Entwurf oder direkt buchen)",
        params: UP,
        headers: idemKopf,
        body: { $ref: "BuchungEingabe#" },
        response: { 200: { $ref: "Buchung#" }, 201: { $ref: "Buchung#" }, ...fehler(400, 401, 403, 409, 422) },
      },
    },
    async (req, reply) => {
      const schluessel = idempotenz(req);
      const r = await als(req, (trx, k) =>
        buchungErfassen(trx, k, { ...req.body, unternehmenId: req.params.unternehmenId, idempotenzSchluessel: schluessel, quelle: weg(req) }),
      ).catch(async (e) => {
        // Gleichzeitiger Aufruf mit demselben Schlüssel: der zweite liest das Ergebnis des ersten
        const f = e as { code?: string; constraint?: string; cause?: { code?: string } };
        if (f.code === "23505" || f.cause?.code === "23505") {
          return als(req, (trx, k) =>
            buchungErfassen(trx, k, { ...req.body, unternehmenId: req.params.unternehmenId, idempotenzSchluessel: schluessel, quelle: weg(req) }),
          );
        }
        throw e;
      });
      return reply.status(r.wiederholt ? 200 : 201).send(r.buchung);
    },
  );

  app.get<UB>(
    "/v1/unternehmen/:unternehmenId/buchungen/:buchungId",
    { schema: { tags: ["Journal"], summary: "Buchung lesen", params: UBP, response: { 200: { $ref: "Buchung#" }, ...fehler(401, 403, 404) } } },
    (req) => als(req, (trx, k) => pruefeZugehoerigkeit(trx, k, req.params.unternehmenId, req.params.buchungId)),
  );

  app.patch<UB & { Body: { datum?: string; belegdatum?: string; steuerdatum?: string; text?: string; zeilen?: never[] } }>(
    "/v1/unternehmen/:unternehmenId/buchungen/:buchungId",
    {
      schema: {
        tags: ["Journal"],
        summary: "Entwurf ändern",
        params: UBP,
        headers: idemKopf,
        body: { $ref: "EntwurfAenderung#" },
        response: { 200: { $ref: "Buchung#" }, ...fehler(400, 401, 403, 404, 409) },
      },
    },
    async (req) => {
      idempotenz(req);
      return als(req, async (trx, k) => {
        await pruefeZugehoerigkeit(trx, k, req.params.unternehmenId, req.params.buchungId);
        return entwurfAendern(trx, k, req.params.buchungId, req.body);
      });
    },
  );

  app.delete<UB>(
    "/v1/unternehmen/:unternehmenId/buchungen/:buchungId",
    { schema: { tags: ["Journal"], summary: "Entwurf löschen", params: UBP, response: fehler(401, 403, 404, 409) } },
    async (req, reply) => {
      await als(req, async (trx, k) => {
        await pruefeZugehoerigkeit(trx, k, req.params.unternehmenId, req.params.buchungId);
        await entwurfLoeschen(trx, k, req.params.buchungId);
      });
      return reply.status(204).send();
    },
  );

  app.post<UB>(
    "/v1/unternehmen/:unternehmenId/buchungen/:buchungId/buchen",
    {
      schema: {
        tags: ["Journal"],
        summary: "Entwurf buchen (Soll gleich Haben, offene Periode, Belegnummer)",
        params: UBP,
        headers: idemKopf,
        response: { 200: { $ref: "Buchung#" }, ...fehler(401, 403, 404, 409, 422) },
      },
    },
    async (req) => {
      idempotenz(req);
      return als(req, async (trx, k) => {
        const b = await pruefeZugehoerigkeit(trx, k, req.params.unternehmenId, req.params.buchungId);
        if (b.status === "gebucht") return b; // wiederholter Aufruf: gleiches Ergebnis
        return buchungBuchen(trx, k, req.params.buchungId);
      });
    },
  );

  app.post<UB & { Body: { datum?: string; text?: string } }>(
    "/v1/unternehmen/:unternehmenId/buchungen/:buchungId/stornieren",
    {
      schema: {
        tags: ["Journal"],
        summary: "Gebuchte Buchung stornieren (Gegenbuchung)",
        params: UBP,
        headers: idemKopf,
        body: { $ref: "StornoEingabe#" },
        response: { 201: { $ref: "Buchung#" }, ...fehler(400, 401, 403, 404, 409, 422) },
      },
    },
    async (req, reply) => {
      const schluessel = idempotenz(req);
      const storno = await als(req, async (trx, k) => {
        await pruefeZugehoerigkeit(trx, k, req.params.unternehmenId, req.params.buchungId);
        return buchungStornieren(trx, k, req.params.buchungId, { ...(req.body ?? {}), idempotenzSchluessel: schluessel });
      });
      return reply.status(201).send(storno);
    },
  );

  app.get<UB>(
    "/v1/unternehmen/:unternehmenId/buchungen/:buchungId/protokoll",
    { schema: { tags: ["Journal"], summary: "Änderungsprotokoll einer Buchung", params: UBP, response: fehler(401, 403, 404) } },
    (req) =>
      als(req, async (trx, k) => {
        await pruefeZugehoerigkeit(trx, k, req.params.unternehmenId, req.params.buchungId);
        return protokollBuchung(trx, k, req.params.buchungId);
      }),
  );

  // ---------------- Berichte (F8) ----------------
  const berichtFormat = {
    format: { type: "string", enum: ["json", "csv", "pdf"], default: "json", description: "json (vollständig gegliedert), csv oder pdf" },
    detail: { type: "boolean", default: false, description: "csv/pdf: Detail nach Kontengruppen und Konten statt Mindestgliederung nach OR" },
  };
  type BF = { format?: "json" | "csv" | "pdf"; detail?: boolean };
  const berichtAntwort = async (reply: FastifyReply, format: BF["format"], json: unknown, bericht: () => Bericht, datei: string) => {
    if (!format || format === "json") return json;
    const b = bericht();
    const erstellt = new Date().toLocaleString("de-CH", { timeZone: "Europe/Zurich" });
    const inhalt = format === "csv" ? alsCsv(b) : await alsPdf(b, erstellt);
    return reply
      .type(format === "csv" ? "text/csv; charset=utf-8" : "application/pdf")
      .header("content-disposition", `attachment; filename="${datei}.${format}"`)
      .send(inhalt);
  };
  const berichtAntworten = {
    200: { description: "JSON, CSV (text/csv) oder PDF (application/pdf) je nach format", type: "object", additionalProperties: true },
    ...fehler(400, 401, 403),
  };

  app.get<U & { Querystring: BF & { von?: string; bis: string } }>(
    "/v1/unternehmen/:unternehmenId/berichte/saldenliste",
    {
      schema: {
        tags: ["Berichte"],
        summary: "Saldenliste (Soll, Haben, Saldo je Konto; nur gebuchte Buchungen)",
        params: UP,
        querystring: { type: "object", required: ["bis"], properties: { von: Datum, bis: Datum, ...berichtFormat } },
        response: berichtAntworten,
      },
    },
    async (req, reply) => {
      const s = await als(req, (trx, k) => saldenliste(trx, k, req.params.unternehmenId, { bis: req.query.bis, ...(req.query.von ? { von: req.query.von } : {}) }));
      return berichtAntwort(reply, req.query.format, s, () => saldenlisteZeilen(s), `saldenliste-${s.bis}`);
    },
  );

  // Sprint 15: Kontoauszug (Kontoblatt) eines Kontos mit Anfangssaldo, laufendem Saldo und Endsaldo
  app.get<U & { Querystring: { konto: string; von?: string; bis: string; format?: "json" | "csv" | "pdf" } }>(
    "/v1/unternehmen/:unternehmenId/berichte/kontoauszug",
    {
      schema: {
        tags: ["Berichte"],
        summary: "Kontoauszug eines Kontos: alle gebuchten Buchungszeilen im Zeitraum mit Anfangssaldo, laufendem Saldo und Endsaldo",
        description:
          "Nur gebuchte Buchungen; stornierte Buchungen und Stornobuchungen erscheinen beide (Felder storniert, storno), Entwürfe nicht. " +
          "Saldo = Soll minus Haben. Anfangssaldo: bei Bilanzkonten alle Buchungen vor «von», bei Erfolgskonten ab Beginn des Geschäftsjahres von «von». " +
          "gegenkonto ist null, wenn die Gegenseite der Buchung mehrere Konten nennt («diverse»). Ohne «von» beginnt der Auszug am Beginn des Geschäftsjahres, in dem «bis» liegt.",
        params: UP,
        querystring: {
          type: "object",
          required: ["konto", "bis"],
          properties: {
            konto: { type: "string", minLength: 1, maxLength: 20, description: "Kontonummer, z. B. 1020" },
            von: Datum,
            bis: Datum,
            format: { type: "string", enum: ["json", "csv", "pdf"], default: "json", description: "json, csv oder pdf" },
          },
        },
        response: { ...berichtAntworten, ...fehler(400, 401, 403, 404) },
      },
    },
    async (req, reply) => {
      const a = await als(req, (trx, k) => kontoauszug(trx, k, req.params.unternehmenId, { konto: req.query.konto, bis: req.query.bis, ...(req.query.von ? { von: req.query.von } : {}) }));
      const format = req.query.format;
      if (!format || format === "json") return a;
      const inhalt = format === "csv" ? kontoauszugCsv(a) : await kontoauszugPdf(a, new Date().toLocaleString("de-CH", { timeZone: "Europe/Zurich" }));
      return reply
        .type(format === "csv" ? "text/csv; charset=utf-8" : "application/pdf")
        .header("content-disposition", `attachment; filename="kontoauszug-${a.konto.nummer.replace(/[^0-9A-Za-z._-]/g, "_")}-${a.von}-${a.bis}.${format}"`)
        .send(inhalt);
    },
  );

  app.get<U & { Querystring: BF & { stichtag: string } }>(
    "/v1/unternehmen/:unternehmenId/berichte/bilanz",
    {
      schema: {
        tags: ["Berichte"],
        summary: "Bilanz per Stichtag, gegliedert nach OR Art. 959a, mit Kontengruppen und Konten",
        params: UP,
        querystring: { type: "object", required: ["stichtag"], properties: { stichtag: Datum, ...berichtFormat } },
        response: berichtAntworten,
      },
    },
    async (req, reply) => {
      const b = await als(req, (trx, k) => bilanz(trx, k, req.params.unternehmenId, req.query.stichtag));
      return berichtAntwort(reply, req.query.format, b, () => bilanzZeilen(b, req.query.detail ?? false), `bilanz-${b.stichtag}`);
    },
  );

  app.get<U & { Querystring: BF & { von: string; bis: string } }>(
    "/v1/unternehmen/:unternehmenId/berichte/erfolgsrechnung",
    {
      schema: {
        tags: ["Berichte"],
        summary: "Erfolgsrechnung für einen Zeitraum, gegliedert nach OR Art. 959b Abs. 2, mit Kontengruppen und Konten",
        params: UP,
        querystring: { type: "object", required: ["von", "bis"], properties: { von: Datum, bis: Datum, ...berichtFormat } },
        response: berichtAntworten,
      },
    },
    async (req, reply) => {
      if (req.query.von > req.query.bis) throw new FachFehler("ungueltige_eingabe", "von liegt nach bis");
      const e = await als(req, (trx, k) => erfolgsrechnung(trx, k, req.params.unternehmenId, req.query.von, req.query.bis));
      return berichtAntwort(reply, req.query.format, e, () => erZeilen(e, req.query.detail ?? false), `erfolgsrechnung-${e.von}-${e.bis}`);
    },
  );

  // ---------------- Belegarchiv (F9) ----------------
  app.addContentTypeParser(["application/pdf", "image/jpeg", "image/png", "application/octet-stream"], { parseAs: "buffer", bodyLimit: BELEG_HOECHSTENS + 1024 }, (_req, body, done) =>
    done(null, body),
  );
  const speicher = () => {
    if (!opt.speicher) throw new FachFehler("speicher_fehler", "kein Belegspeicher eingerichtet");
    return opt.speicher;
  };
  const UBelP = { type: "object", required: ["unternehmenId", "belegId"], properties: { unternehmenId: Uuid, belegId: Uuid } };
  type UBel = { Params: { unternehmenId: string; belegId: string } };
  const heuteCH = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });
  const belegImUnternehmen = <T extends { unternehmenId: string }>(b: T, unternehmenId: string) => {
    if (b.unternehmenId !== unternehmenId) throw new FachFehler("nicht_gefunden", "Beleg");
    return b;
  };

  /** Archiviert den Inhalt als Beleg; derselbe Inhalt (oder derselbe Idempotency-Key) ergibt den bestehenden Beleg */
  const belegAblegen = async (trx: Trx, k: Kontext, unternehmenId: string, inhalt: Buffer, p: ReturnType<typeof belegPruefen>, dateiname: string | undefined, schluessel: string) => {
    const vorhanden = await belegVorhanden(trx, k, unternehmenId, { sha256: p.sha256, idempotenzSchluessel: schluessel });
    if (vorhanden) return { beleg: vorhanden, neu: false };
    const sk = speicherSchluessel(k.mandantId, unternehmenId, p.sha256);
    const gesperrtBis = await sperrfrist(trx, unternehmenId, heuteCH(), opt.archivSperreTage);
    await speicher().ablegen(sk, inhalt, p.medientyp, gesperrtBis);
    const b = await belegEintragen(trx, k, {
      unternehmenId,
      dateiname: dateiname ?? `beleg-${p.sha256.slice(0, 12)}${p.medientyp === "application/pdf" ? ".pdf" : p.medientyp === "image/png" ? ".png" : ".jpg"}`,
      ...p,
      speicherSchluessel: sk,
      gesperrtBis,
      idempotenzSchluessel: schluessel,
    });
    return { beleg: b, neu: true };
  };

  app.post<U & { Querystring: { dateiname?: string }; Body: Buffer }>(
    "/v1/unternehmen/:unternehmenId/belege",
    {
      bodyLimit: BELEG_HOECHSTENS + 1024,
      schema: {
        tags: ["Belegarchiv"],
        summary: "Beleg hochladen (PDF, JPEG, PNG; höchstens 20 MB). Inhalt als Rumpf, Dateityp im Kopf Content-Type",
        description:
          "Der Beleg wird mit Prüfwert (SHA-256) archiviert und im Objektspeicher gesperrt (10 Jahre ab Ende des Geschäftsjahres). " +
          "Derselbe Inhalt im selben Unternehmen ergibt keinen zweiten Beleg (200, bereitsVorhanden).",
        params: UP,
        headers: idemKopf,
        querystring: { type: "object", properties: { dateiname: { type: "string", maxLength: 255 } } },
        consumes: ["application/pdf", "image/jpeg", "image/png", "application/octet-stream"],
        response: { 200: { $ref: "Beleg#" }, 201: { $ref: "Beleg#" }, ...fehler(400, 401, 403, 409, 413, 422, 503) },
      },
    },
    async (req, reply) => {
      const schluessel = idempotenz(req);
      if (!Buffer.isBuffer(req.body)) throw new FachFehler("beleg_ungueltig", "Inhalt als Rumpf mit Content-Type application/pdf, image/jpeg oder image/png");
      const inhalt = req.body;
      const p = belegPruefen(inhalt);
      const { beleg, neu } = await als(req, (trx, k) => belegAblegen(trx, k, req.params.unternehmenId, inhalt, p, req.query.dateiname, schluessel));
      return reply.status(neu ? 201 : 200).send({ ...beleg, bereitsVorhanden: !neu });
    },
  );

  app.get<U & { Querystring: { buchungId?: string; anzahl?: number } }>(
    "/v1/unternehmen/:unternehmenId/belege",
    {
      schema: {
        tags: ["Belegarchiv"],
        summary: "Belege auflisten (neueste zuerst), optional nur die einer Buchung",
        params: UP,
        querystring: { type: "object", properties: { buchungId: Uuid, anzahl: { type: "integer", minimum: 1, maximum: 500 } } },
        response: { 200: { type: "array", items: { $ref: "Beleg#" } }, ...fehler(401, 403) },
      },
    },
    (req) => als(req, (trx, k) => belegeListe(trx, k, req.params.unternehmenId, req.query)),
  );

  app.get<UBel>(
    "/v1/unternehmen/:unternehmenId/belege/:belegId",
    {
      schema: {
        tags: ["Belegarchiv"],
        summary: "Angaben zu einem Beleg mit Verlauf (der Abruf wird selbst ein Glied der Prüfwert-Kette)",
        params: UBelP,
        response: { 200: { $ref: "Beleg#" }, ...fehler(401, 403, 404) },
      },
    },
    (req) =>
      als(req, async (trx, k) => {
        const { speicherSchluessel: _, ...b } = belegImUnternehmen(await belegLesen(trx, k, req.params.belegId, "angaben"), req.params.unternehmenId);
        // den Abruf selbst schon jetzt versiegeln, damit der Verlauf sein Siegel zeigt
        await k.versiegeln?.();
        return { ...b, verlauf: await belegVerlauf(trx, k, b.id) };
      }),
  );

  app.get<UBel>(
    "/v1/unternehmen/:unternehmenId/belege/:belegId/inhalt",
    {
      schema: {
        tags: ["Belegarchiv"],
        summary: "Inhalt eines Belegs (Original); jeder Abruf wird ein Glied der Prüfwert-Kette",
        params: UBelP,
        produces: ["application/pdf", "image/jpeg", "image/png"],
        response: fehler(401, 403, 404, 503),
      },
    },
    async (req, reply) => {
      const { b, inhalt } = await als(req, async (trx, k) => {
        const b = belegImUnternehmen(await belegLesen(trx, k, req.params.belegId, "inhalt"), req.params.unternehmenId);
        const inhalt = await speicher().lesen(b.speicherSchluessel);
        if (sha256Hex(inhalt) !== b.sha256) throw new FachFehler("speicher_fehler", "Inhalt weicht vom Prüfwert ab");
        return { b, inhalt };
      });
      return reply
        .type(b.medientyp)
        .header("content-disposition", `inline; filename*=UTF-8''${encodeURIComponent(b.dateiname)}`)
        .header("x-content-sha256", b.sha256)
        .send(inhalt);
    },
  );

  for (const [methode, aktion] of [["PUT", "verknuepfen"], ["DELETE", "loesen"]] as const) {
    app.route<{ Params: { unternehmenId: string; belegId: string; buchungId: string } }>({
      method: methode,
      url: "/v1/unternehmen/:unternehmenId/belege/:belegId/buchungen/:buchungId",
      schema: {
        tags: ["Belegarchiv"],
        summary: aktion === "verknuepfen" ? "Beleg mit einer Buchung verknüpfen (Glied der Prüfwert-Kette)" : "Verknüpfung lösen (Glied der Prüfwert-Kette; die alte Verknüpfung bleibt nachvollziehbar)",
        params: { type: "object", required: ["unternehmenId", "belegId", "buchungId"], properties: { unternehmenId: Uuid, belegId: Uuid, buchungId: Uuid } },
        response: { 204: { type: "null" }, ...fehler(401, 403, 404, 409, 422) },
      },
      handler: async (req, reply) => {
        await als(req, async (trx, k) => {
          await pruefeZugehoerigkeit(trx, k, req.params.unternehmenId, req.params.buchungId);
          await belegVerknuepfen(trx, k, req.params.unternehmenId, req.params.belegId, req.params.buchungId, aktion);
        });
        return reply.status(204).send();
      },
    });
  }

  // ---------------- Lieferantenrechnungen (Sprint 16: Kreditoren › Buchung erfassen) ----------------
  const leser = new RechnungLeser({ rebell: opt.rebell, speicher, ...(opt.modell ? { modell: opt.modell } : {}), log: (e, t) => app.log.error(e, t) });
  app.decorate("rechnungLeser", leser);
  const URP = { type: "object", required: ["unternehmenId", "rechnungId"], properties: { unternehmenId: Uuid, rechnungId: Uuid } };
  type UR = { Params: { unternehmenId: string; rechnungId: string } };
  const RECHNUNG = "Lieferantenrechnungen";

  app.post<U & { Querystring: { dateiname?: string }; Body: Buffer | { belegId?: string } | undefined }>(
    "/v1/unternehmen/:unternehmenId/lieferantenrechnungen",
    {
      bodyLimit: RECHNUNG_HOECHSTENS + 1024,
      schema: {
        tags: [RECHNUNG],
        summary: "Lieferantenrechnung hochladen (ein PDF je Rechnung, höchstens 10 MB und 20 Seiten) oder leere Maske für die Erfassung von Hand anlegen",
        description:
          "Mit Content-Type application/pdf: Das PDF wird im Belegarchiv abgelegt und kommt mit Status «wird_gelesen» in die Eingangsliste. Rebell liest den QR-Code per Programm; " +
          "ist beim Unternehmen «Rechnungen durch KI auslesen» eingeschaltet, lesen zusätzlich die Atomic-Agents (je Feld einer) im Hintergrund. Danach ist die Rechnung «bereit». " +
          "Mit Content-Type application/json: {\"belegId\": \"…\"} nimmt ein bereits archiviertes PDF in die Eingangsliste, {} legt eine leere Maske an (Status «bereit»). " +
          "Dasselbe PDF ergibt keinen zweiten Eintrag (200, bereitsVorhanden).",
        params: UP,
        headers: idemKopf,
        querystring: { type: "object", properties: { dateiname: { type: "string", maxLength: 255 } } },
        consumes: ["application/pdf", "application/json"],
        response: { 200: { $ref: "Lieferantenrechnung#" }, 201: { $ref: "Lieferantenrechnung#" }, ...fehler(400, 401, 403, 404, 413, 422, 503) },
      },
    },
    async (req, reply) => {
      const schluessel = idempotenz(req);
      const u = req.params.unternehmenId;
      const inhalt = Buffer.isBuffer(req.body) ? req.body : undefined;
      if (inhalt) await rechnungPdfPruefen(inhalt);
      const belegId = !inhalt && req.body && typeof req.body === "object" ? (req.body as { belegId?: string }).belegId : undefined;
      if (belegId !== undefined && !/^[0-9a-f-]{36}$/i.test(String(belegId))) throw new FachFehler("ungueltige_eingabe", "belegId");
      const { rechnung, vorhanden } = await als(req, async (trx, k) => {
        let beleg: string | null = null;
        if (inhalt) beleg = (await belegAblegen(trx, k, u, inhalt, belegPruefen(inhalt), req.query.dateiname, schluessel)).beleg.id;
        else if (belegId) {
          const b = belegImUnternehmen(await belegLesen(trx, k, belegId, "angaben"), u);
          if (b.medientyp !== "application/pdf") throw new FachFehler("beleg_kein_pdf", "Der Beleg ist kein PDF");
          beleg = b.id;
        }
        return rechnungAnlegen(trx, k, u, { belegId: beleg, lesen: true });
      });
      if (!vorhanden && rechnung.status === "wird_gelesen")
        leser.einreihen({ absender: req.absender!, weg: weg(req), unternehmenId: u, rechnungId: rechnung.id, lauf: 1, ...(inhalt ? { inhalt } : {}) });
      return reply.status(vorhanden ? 200 : 201).send({ ...rechnung, bereitsVorhanden: vorhanden });
    },
  );

  app.get<U & { Querystring: { status?: RechnungStatus; mitVerworfenen?: boolean } }>(
    "/v1/unternehmen/:unternehmenId/lieferantenrechnungen",
    {
      schema: {
        tags: [RECHNUNG],
        summary: "Eingangsliste der Lieferantenrechnungen (neueste zuerst), ohne verworfene",
        params: UP,
        querystring: {
          type: "object",
          properties: { status: { type: "string", enum: ["wird_gelesen", "bereit", "erfasst", "verworfen", "fehler"] }, mitVerworfenen: { type: "boolean", default: false } },
        },
        response: { 200: { type: "array", items: { $ref: "Lieferantenrechnung#" } }, ...fehler(401, 403) },
      },
    },
    (req) => als(req, (trx, k) => rechnungenListe(trx, k, req.params.unternehmenId, { ...(req.query.status ? { status: req.query.status } : {}), ...(req.query.mitVerworfenen ? { mitVerworfenen: true } : {}) })),
  );

  app.get<UR>(
    "/v1/unternehmen/:unternehmenId/lieferantenrechnungen/:rechnungId",
    {
      schema: {
        tags: [RECHNUNG],
        summary: "Lieferantenrechnung mit Maske, allen gelesenen Werten (Fundstelle, Confidence), Abgleich mit den Lieferantenstammdaten, Warnungen und Kontierungsvorschlägen",
        params: URP,
        response: { 200: { $ref: "LieferantenrechnungDetail#" }, ...fehler(401, 403, 404) },
      },
    },
    (req) => als(req, (trx, k) => rechnungLesen(trx, k, req.params.unternehmenId, req.params.rechnungId)),
  );

  app.patch<UR & { Body: RechnungEingabe }>(
    "/v1/unternehmen/:unternehmenId/lieferantenrechnungen/:rechnungId",
    {
      schema: {
        tags: [RECHNUNG],
        summary: "Werte der Maske speichern (Zwischenstand); die gelesenen Werte bleiben unverändert",
        params: URP,
        headers: idemKopf,
        body: { $ref: "LieferantenrechnungEingabe#" },
        response: { 200: { $ref: "Lieferantenrechnung#" }, ...fehler(400, 401, 403, 404, 409, 422) },
      },
    },
    async (req) => {
      idempotenz(req);
      return als(req, (trx, k) => rechnungAendern(trx, k, req.params.unternehmenId, req.params.rechnungId, req.body));
    },
  );

  app.post<UR & { Body: RechnungEingabe | undefined }>(
    "/v1/unternehmen/:unternehmenId/lieferantenrechnungen/:rechnungId/erfassen",
    {
      schema: {
        tags: [RECHNUNG],
        summary: "Rechnung erfassen: speichert die Maske und legt den Buchungsentwurf an (Aufwand und Vorsteuer an Kreditoren, mit dem Lieferanten)",
        description:
          "Gebucht wird wie jeder Entwurf mit «Freigeben». Pflicht: Lieferant, Rechnungsnummer, Rechnungsdatum, Buchungsdatum, mindestens eine Kontierungszeile; nur CHF. " +
          "Dieselbe Rechnungsnummer beim gleichen Lieferanten wird abgelehnt (409 rechnung_doppelt). Abweichungen bei UID, MWST-ID oder Zahlungsbedingung sind Warnungen und verhindern das Erfassen nicht.",
        params: URP,
        headers: idemKopf,
        body: { $ref: "LieferantenrechnungEingabe#" },
        response: { 200: { $ref: "Lieferantenrechnung#" }, ...fehler(400, 401, 403, 404, 409, 422) },
      },
    },
    async (req) => {
      idempotenz(req);
      return als(req, (trx, k) => rechnungErfassen(trx, k, req.params.unternehmenId, req.params.rechnungId, req.body ?? {}));
    },
  );

  app.post<UR>(
    "/v1/unternehmen/:unternehmenId/lieferantenrechnungen/:rechnungId/nochmals-lesen",
    {
      schema: {
        tags: [RECHNUNG],
        summary: "Rechnung nochmals lesen (neuer Leselauf; die bisherigen Lesungen bleiben gespeichert, die Maske wird neu vorabgefüllt)",
        params: URP,
        headers: idemKopf,
        response: { 200: { $ref: "Lieferantenrechnung#" }, ...fehler(400, 401, 403, 404, 409, 422) },
      },
    },
    async (req) => {
      idempotenz(req);
      const { rechnung, lauf } = await als(req, (trx, k) => rechnungLesenStarten(trx, k, req.params.unternehmenId, req.params.rechnungId));
      leser.einreihen({ absender: req.absender!, weg: weg(req), unternehmenId: req.params.unternehmenId, rechnungId: rechnung.id, lauf });
      return rechnung;
    },
  );

  app.post<UR>(
    "/v1/unternehmen/:unternehmenId/lieferantenrechnungen/:rechnungId/verwerfen",
    {
      schema: {
        tags: [RECHNUNG],
        summary: "Rechnung aus der Eingangsliste nehmen (das PDF bleibt im Belegarchiv); eine erfasste Rechnung lässt sich nicht verwerfen",
        params: URP,
        headers: idemKopf,
        response: { 200: { $ref: "Lieferantenrechnung#" }, ...fehler(400, 401, 403, 404, 409) },
      },
    },
    async (req) => {
      idempotenz(req);
      return als(req, (trx, k) => rechnungVerwerfen(trx, k, req.params.unternehmenId, req.params.rechnungId));
    },
  );

  app.post<UR & { Body: { felder: string[] } }>(
    "/v1/unternehmen/:unternehmenId/lieferantenrechnungen/:rechnungId/stammdaten",
    {
      schema: {
        tags: [RECHNUNG],
        summary: "Stammdaten des Lieferanten aus der Rechnung aktualisieren: nur die genannten Felder, nur Personen (kein API-Schlüssel)",
        description: "Felder aus abgleich.abweichungen der Rechnung. Die IBAN gehört nicht dazu: eine neue Bankverbindung legt eine Person beim Geschäftspartner an.",
        params: URP,
        headers: idemKopf,
        body: { type: "object", additionalProperties: false, required: ["felder"], properties: { felder: { type: "array", minItems: 1, maxItems: 20, items: { type: "string", maxLength: 40 } } } },
        response: { 200: { $ref: "LieferantenrechnungDetail#" }, ...fehler(400, 401, 403, 404, 409, 422) },
      },
    },
    async (req) => {
      idempotenz(req);
      return als(req, async (trx, k) => {
        await rechnungStammdatenUebernehmen(trx, k, req.params.unternehmenId, req.params.rechnungId, req.body.felder);
        return rechnungLesen(trx, k, req.params.unternehmenId, req.params.rechnungId);
      });
    },
  );

  app.get<{ Querystring: { inhalte?: boolean } }>(
    "/v1/archiv/pruefung",
    {
      schema: {
        tags: ["Belegarchiv"],
        summary: "Prüfwert-Kette des Mandanten nachrechnen, das Siegel jedes Glieds prüfen und (inhalte=true) jedes Glied und jeden Beleg mit dem gesperrten Speicher vergleichen",
        querystring: { type: "object", properties: { inhalte: { type: "boolean", default: false } } },
        response: { 200: { $ref: "Pruefbericht#" }, ...fehler(401, 403, 503) },
      },
    },
    (req) =>
      als(req, async (trx, k) =>
        req.query.inhalte ? archivVollPruefen(trx, k, speicher()) : { ...(await archivPruefen(trx, k)), belege: { geprueft: 0, ohneInhalt: 0 } },
      ),
  );

  // ---------------- Datenübernahme aus Banana (K8 Teil 1) ----------------
  const SBetrag = { type: "string", pattern: "^-?\\d{1,17}\\.\\d{2}$", description: "Betrag, Soll positiv, Haben negativ" };
  const UEBERNAHME_HOECHSTENS = 30 * 1024 * 1024;
  const Entscheide = {
    type: "object",
    description: "Entscheide je Konto der Quelle (Kontonummer in Banana): anlegen (mit Gruppe), zuordnen (auf ein Konto in Rebell) oder weglassen",
    additionalProperties: {
      type: "object",
      required: ["aktion"],
      properties: { aktion: { type: "string", enum: ["anlegen", "zuordnen", "weglassen"] }, gruppe: { type: "string" }, ziel: { type: "string", pattern: "^\\d{3,6}$" } },
    },
  };
  const UebernahmeEingabe = {
    type: "object",
    required: ["inhaltBase64"],
    properties: {
      inhaltBase64: { type: "string", minLength: 8, description: "Banana-Export (Excel-Datei .xls im XML-Format oder Text mit Tabulator), Base64" },
      entscheide: Entscheide,
    },
  };
  const Zuordnung = {
    type: "object",
    properties: {
      quelle: {
        type: "object",
        properties: { nummer: { type: "string" }, bezeichnung: { type: "string" }, klasse: { type: "integer" }, gruppe: { type: "string" }, waehrung: { type: "string" }, eroeffnung: SBetrag, saldo: SBetrag },
      },
      aktion: { type: "string", enum: ["gleich", "anlegen", "sammelkonto", "zuordnen", "weglassen"] },
      ziel: { type: "string", nullable: true },
      art: { type: "string" },
      gruppe: { type: "string", nullable: true },
      rueckfrage: { type: "string", nullable: true, description: "Gesetzt, wenn die Zuordnung unklar ist; die Übernahme verlangt dann einen Entscheid" },
    },
  };
  const Vortrag = {
    type: "object",
    properties: {
      zeilen: { type: "array", items: { type: "object", properties: { nummer: { type: "string" }, seite: { type: "string", enum: ["S", "H"] }, betrag: SBetrag } } },
      summeSoll: SBetrag,
      summeHaben: SBetrag,
      differenz: SBetrag,
    },
  };
  /** Text aus der Datei: UTF-8 (mit oder ohne BOM), UTF-16 mit BOM, sonst Windows-1252 */
  const textAus = (b64: string): string => {
    const b = Buffer.from(b64, "base64");
    if (b.length > UEBERNAHME_HOECHSTENS) throw new FachFehler("export_ungueltig", "Datei zu gross (höchstens 30 MB)");
    if (b[0] === 0xff && b[1] === 0xfe) return b.subarray(2).toString("utf16le");
    const t = new TextDecoder("utf-8", { fatal: false }).decode(b);
    return t.includes("\uFFFD") ? new TextDecoder("windows-1252").decode(b) : t;
  };

  app.post<U & { Body: { inhaltBase64: string; entscheide?: Record<string, Entscheid> } }>(
    "/v1/unternehmen/:unternehmenId/uebernahme/vorschau",
    {
      bodyLimit: UEBERNAHME_HOECHSTENS * 2,
      schema: {
        tags: ["Datenübernahme"],
        summary: "Banana-Export lesen und die Zuordnung zum KMU-Kontenrahmen vorschlagen (schreibt nichts)",
        description:
          "Liest Konten und Eröffnungssalden aus einem Banana-Export (Excel oder Text; kein Direktimport der .ac2-Datei). " +
          "Debitoren und Kreditoren als Einzelkonten werden auf die Sammelkonten summiert, Kostenstellen übergangen. Unklare Zuordnungen kommen als Rückfrage.",
        params: UP,
        body: UebernahmeEingabe,
        response: {
          200: {
            type: "object",
            properties: {
              format: { type: "string" },
              konten: { type: "array", items: Zuordnung },
              vortrag: Vortrag,
              rueckfragen: { type: "integer" },
              gruppen: { type: "array", items: { type: "object", properties: { gruppe: { type: "string" }, art: { type: "string" } } } },
            },
          },
          ...fehler(400, 401, 403, 413, 422),
        },
      },
    },
    (req) => als(req, (trx, k) => uebernahmeVorschau(trx, k, req.params.unternehmenId, textAus(req.body.inhaltBase64), req.body.entscheide)),
  );

  app.post<U & { Body: { inhaltBase64: string; beginn: string; entscheide?: Record<string, Entscheid> } }>(
    "/v1/unternehmen/:unternehmenId/uebernahme",
    {
      bodyLimit: UEBERNAHME_HOECHSTENS * 2,
      schema: {
        tags: ["Datenübernahme"],
        summary: "Kontenplan und Saldovorträge aus dem Banana-Export übernehmen, mit Abstimmung je Konto",
        description:
          "Legt fehlende Konten an und bucht die Eröffnungssalden als Saldovortrag am ersten Tag des Geschäftsjahrs (Quelle «import»). " +
          "Nichts wird übernommen, wenn eine Rückfrage offen ist, die Quelle nicht aufgeht, das Geschäftsjahr schon Buchungen hat " +
          "oder nach dem Buchen ein Konto vom Quellsystem abweicht.",
        params: UP,
        headers: idemKopf,
        body: { ...UebernahmeEingabe, required: ["inhaltBase64", "beginn"], properties: { ...UebernahmeEingabe.properties, beginn: { ...Datum, description: "Beginn des Geschäftsjahrs (JJJJ-MM-TT)" } } },
        response: {
          201: {
            type: "object",
            properties: {
              buchung: { type: "object", nullable: true, properties: { id: Uuid, belegnummer: { type: "string", nullable: true } } },
              angelegt: { type: "array", items: { type: "string" } },
              abstimmung: {
                type: "array",
                items: { type: "object", properties: { nummer: { type: "string" }, quellKonten: { type: "array", items: { type: "string" } }, quelle: SBetrag, rebell: SBetrag, differenz: SBetrag } },
              },
              wiederholt: { type: "boolean" },
            },
          },
          ...fehler(400, 401, 403, 409, 413, 422),
        },
      },
    },
    async (req, reply) => {
      const schluessel = idempotenz(req);
      const r = await als(req, (trx, k) =>
        uebernahmeAusfuehren(trx, k, req.params.unternehmenId, { inhalt: textAus(req.body.inhaltBase64), beginn: req.body.beginn, entscheide: req.body.entscheide, idempotenzSchluessel: schluessel }),
      );
      return reply.status(201).send(r);
    },
  );

  // GraphQL nur lesend (F5), unter /v1 mit derselben Anmeldung
  await graphqlAnbinden(app, opt.rebell);

  return app;
}
