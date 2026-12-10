import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type pg from "pg";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { FachFehler } from "@rebell/domain";
import {
  registrierungAblehnen,
  registrierungAnlegen,
  registrierungBestaetigen,
  registrierungenOffen,
  registrierungGenehmigen,
  registrierungStand,
  registrierungTokenErneuern,
  superAdminEmails,
  superAdminStand,
} from "@rebell/db";
import { LAENDER } from "./laender.js";
import type { Post } from "./post.js";
import { Uuid } from "./schemas.js";

/**
 * Registrieren mit Genehmigung (Intent F11).
 * Öffentlich: registrieren, E-Mail bestätigen, Bestätigungsmail neu anfordern, Stand abfragen (nur mit Passwort).
 * Betreiber (/v1/admin): nur Super-Admins mit Sitzung und Zwei-Faktor; nicht über API-Schlüssel und nicht über MCP.
 */
export interface RegistrierungOptionen {
  pool: pg.Pool;
  post: Post;
  /** Herkunft der Oberfläche, z. B. https://test.rebell.example (für den Link in der Bestätigungsmail) */
  basisUrl: string;
  /** Öffentliche Aufrufe pro Absenderadresse in 10 Minuten (Standard 20) */
  grenze?: number;
}

interface Eingabe {
  vorname: string;
  name: string;
  email: string;
  passwort: string;
  unternehmen: string;
  rechtsform: "einzelfirma" | "gmbh" | "ag";
  strasse: string;
  strasseNr: string;
  plz: string;
  ort: string;
  land: string;
}

const text = (max: number) => ({ type: "string", minLength: 1, maxLength: max, pattern: "\\S" });
const EMAIL = { type: "string", maxLength: 254, pattern: "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$" };
const EINGABE = {
  type: "object",
  additionalProperties: false,
  required: ["vorname", "name", "email", "passwort", "unternehmen", "rechtsform", "strasse", "strasseNr", "plz", "ort", "land"],
  properties: {
    vorname: text(100),
    name: text(100),
    email: EMAIL,
    passwort: { type: "string", minLength: 12, maxLength: 128 },
    unternehmen: text(200),
    rechtsform: { type: "string", enum: ["einzelfirma", "gmbh", "ag"] },
    strasse: text(200),
    strasseNr: text(20),
    plz: text(12),
    ort: text(100),
    land: { type: "string", enum: LAENDER, description: "ISO 3166-1, zweistellig (Schweiz: CH)" },
  },
};

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
const neuesToken = () => randomBytes(32).toString("base64url");

export function registrierungAnbinden(
  app: FastifyInstance,
  o: RegistrierungOptionen,
  problem: (reply: FastifyReply, code: "zu_viele_anfragen") => FastifyReply,
): void {
  const link = (token: string) => `${o.basisUrl}/registrieren/bestaetigen#token=${token}`;
  const gruss = "\n\nFreundliche Grüsse\nRebell";

  // Einfache Bremse pro Absenderadresse (hinter Caddy steht die Adresse des Aufrufers zuletzt in X-Forwarded-For)
  const grenze = o.grenze ?? 20;
  const zaehler = new Map<string, { n: number; bis: number }>();
  const bremse = async (req: FastifyRequest, reply: FastifyReply) => {
    const xff = req.headers["x-forwarded-for"];
    const ip = (typeof xff === "string" ? xff.split(",").pop()?.trim() : undefined) || req.ip;
    const jetzt = Date.now();
    if (zaehler.size > 10_000) for (const [k, v] of zaehler) if (v.bis < jetzt) zaehler.delete(k);
    const z = zaehler.get(ip);
    if (!z || z.bis < jetzt) zaehler.set(ip, { n: 1, bis: jetzt + 600_000 });
    else if (++z.n > grenze) return problem(reply, "zu_viele_anfragen");
  };
  const oeffentlich = { tags: ["Registrierung"], security: [] };
  const fehler = (...codes: number[]) => Object.fromEntries(codes.map((c) => [c, { $ref: "Problem#" }]));

  const bestaetigungSenden = (an: string, vorname: string, unternehmen: string, token: string) =>
    o.post.senden({
      an,
      betreff: "Rebell: Bitte bestätige deine E-Mail-Adresse",
      text:
        `Hallo ${vorname}\n\nDu hast «${unternehmen}» bei Rebell registriert. Bitte bestätige deine E-Mail-Adresse über diesen Link:\n\n${link(token)}\n\n` +
        "Der Link gilt 24 Stunden und nur einmal. Danach prüfen wir deine Registrierung und melden uns per E-Mail.\n\n" +
        `Hast du dich nicht registriert? Dann kannst du diese Nachricht ignorieren; ohne Bestätigung entsteht kein Konto.${gruss}`,
    });

  app.post<{ Body: Eingabe }>(
    "/v1/registrierungen",
    {
      preHandler: bremse,
      schema: {
        ...oeffentlich,
        summary: "Registrieren: Die Person erhält eine E-Mail mit einem Link zur Bestätigung; aktiv wird das Konto erst nach der Genehmigung",
        body: EINGABE,
        response: fehler(400, 429, 503),
      },
    },
    async (req, reply) => {
      const e = req.body;
      const land = e.land.toUpperCase();
      if (land === "CH" && !/^\d{4}$/.test(e.plz.trim())) throw new FachFehler("ungueltige_eingabe", "PLZ: in der Schweiz vier Ziffern");
      const email = e.email.trim().toLowerCase();
      const token = neuesToken();
      // Das Passwort wird immer gehasht, damit die Antwortzeit nichts über bestehende Konten verrät
      const passwortHash = await hashPassword(e.passwort);
      const ergebnis = await registrierungAnlegen(o.pool, {
        vorname: e.vorname, name: e.name, email, passwortHash, unternehmen: e.unternehmen, rechtsform: e.rechtsform,
        strasse: e.strasse, strasseNr: e.strasseNr, plz: e.plz, ort: e.ort, land, tokenHash: tokenHash(token),
      });
      if (ergebnis === "angelegt") {
        try {
          await bestaetigungSenden(email, e.vorname.trim(), e.unternehmen.trim(), token);
        } catch (err) {
          req.log.error(err, "Bestätigungsmail nicht versendet");
          throw new FachFehler("post_fehler");
        }
      } else if (ergebnis === "vorhanden") {
        // Die Antwort bleibt dieselbe; nur die Inhaberin der Adresse erfährt, dass es schon ein Konto gibt
        o.post
          .senden({
            an: email,
            betreff: "Rebell: Für diese E-Mail-Adresse gibt es schon ein Konto",
            text:
              `Hallo\n\nJemand wollte sich mit dieser E-Mail-Adresse bei Rebell registrieren. Für die Adresse gibt es aber schon ein Konto oder eine Registrierung, die auf die Genehmigung wartet.\n\n` +
              `Warst du das? Dann melde dich hier an: ${o.basisUrl}/\nWarst du es nicht? Dann musst du nichts tun.${gruss}`,
          })
          .catch((err) => req.log.error(err, "Hinweis «Konto vorhanden» nicht versendet"));
      }
      return reply.status(202).send({ status: "bestaetigung_gesendet" });
    },
  );

  app.post<{ Body: { token: string } }>(
    "/v1/registrierungen/bestaetigen",
    {
      preHandler: bremse,
      schema: {
        ...oeffentlich,
        summary: "E-Mail-Adresse mit dem Token aus der Bestätigungsmail bestätigen (24 Stunden gültig, einmal verwendbar)",
        body: { type: "object", additionalProperties: false, required: ["token"], properties: { token: { type: "string", minLength: 20, maxLength: 200 } } },
        response: fehler(400, 409, 410, 429),
      },
    },
    async (req) => {
      const r = await registrierungBestaetigen(o.pool, tokenHash(req.body.token));
      if (r.ergebnis === "vorhanden") throw new FachFehler("doppelt", "Für diese E-Mail-Adresse gibt es schon ein Konto");
      if (r.ergebnis !== "bestaetigt") throw new FachFehler("link_ungueltig");
      // Hinweis an die Super-Admins; ein Ausfall des Versands ändert nichts an der Bestätigung
      superAdminEmails(o.pool)
        .then((adressen) =>
          Promise.all(
            adressen.map((an) =>
              o.post.senden({
                an,
                betreff: `Rebell: Neue Registrierung wartet auf Genehmigung (${r.unternehmen})`,
                text: `Eine neue Registrierung wartet auf deine Genehmigung: ${r.unternehmen}, ${r.ort}.\n\nZur Super-Admin-Seite: ${o.basisUrl}/admin${gruss}`,
              }),
            ),
          ),
        )
        .catch((err) => req.log.error(err, "Hinweis an Super-Admins nicht versendet"));
      return { status: "bestaetigt" };
    },
  );

  app.post<{ Body: { email: string } }>(
    "/v1/registrierungen/bestaetigung-neu",
    {
      preHandler: bremse,
      schema: {
        ...oeffentlich,
        summary: "Bestätigungsmail neu anfordern (die Antwort verrät nicht, ob es eine Registrierung gibt)",
        body: { type: "object", additionalProperties: false, required: ["email"], properties: { email: EMAIL } },
        response: fehler(400, 429),
      },
    },
    async (req, reply) => {
      const email = req.body.email.trim().toLowerCase();
      const token = neuesToken();
      const r = await registrierungTokenErneuern(o.pool, email, tokenHash(token));
      if (r) await bestaetigungSenden(email, r.vorname, r.unternehmen, token).catch((err) => req.log.error(err, "Bestätigungsmail nicht versendet"));
      return reply.status(202).send({ status: "bestaetigung_gesendet" });
    },
  );

  app.post<{ Body: { email: string; passwort: string } }>(
    "/v1/registrierungen/stand",
    {
      preHandler: bremse,
      schema: {
        ...oeffentlich,
        summary: "Stand einer offenen Registrierung (nur mit dem richtigen Passwort): email_unbestaetigt oder wartet_auf_genehmigung",
        body: { type: "object", additionalProperties: false, required: ["email", "passwort"], properties: { email: EMAIL, passwort: { type: "string", minLength: 1, maxLength: 128 } } },
        response: fehler(400, 404, 429),
      },
    },
    async (req) => {
      const zeilen = await registrierungStand(o.pool, req.body.email);
      for (const z of zeilen.slice(0, 4)) {
        if (await verifyPassword({ hash: z.passwort_hash, password: req.body.passwort }).catch(() => false)) {
          return { status: z.status === "bestaetigt" ? "wartet_auf_genehmigung" : "email_unbestaetigt" };
        }
      }
      // gleiche Rechenzeit, auch wenn es nichts zu prüfen gab
      if (zeilen.length === 0) await hashPassword(req.body.passwort);
      throw new FachFehler("nicht_gefunden", "Registrierung");
    },
  );

  // ---------------- Betreiber (Super-Admin) ----------------
  /** Nur ein angemeldeter Mensch mit Sitzung: kein API-Schlüssel, kein Aufruf über MCP. */
  const admin = (req: FastifyRequest): string => {
    if (req.absender?.typ !== "benutzer" || req.headers["x-rebell-intern"] !== undefined) throw new FachFehler("keine_berechtigung", "nur Super-Admin mit Anmeldung");
    return req.absender.benutzerId;
  };
  const betreiber = { tags: ["Betreiber"] };
  const RP = { type: "object", required: ["registrierungId"], properties: { registrierungId: Uuid } };

  app.get("/v1/admin/ich", { schema: { ...betreiber, summary: "Ist der angemeldete Benutzer Super-Admin, und ist Zwei-Faktor eingeschaltet?", response: fehler(401) } }, async (req) =>
    req.absender?.typ === "benutzer" && req.headers["x-rebell-intern"] === undefined ? superAdminStand(o.pool, req.absender.benutzerId) : { superAdmin: false, zweiFaktor: false },
  );

  app.get(
    "/v1/admin/registrierungen",
    { schema: { ...betreiber, summary: "Registrierungen mit bestätigter E-Mail, die auf die Genehmigung warten (älteste zuerst)", response: fehler(401, 403) } },
    (req) => registrierungenOffen(o.pool, admin(req)),
  );

  app.post<{ Params: { registrierungId: string } }>(
    "/v1/admin/registrierungen/:registrierungId/genehmigen",
    { schema: { ...betreiber, summary: "Registrierung genehmigen: Mandant, Unternehmen und Inhaber entstehen; die Person kann sich anmelden", params: RP, response: fehler(401, 403, 404, 409) } },
    async (req) => {
      const r = await registrierungGenehmigen(o.pool, admin(req), req.params.registrierungId);
      await o.post
        .senden({
          an: r.email,
          betreff: "Rebell: Dein Konto ist freigeschaltet",
          text:
            `Hallo ${r.vorname}\n\nDeine Registrierung für «${r.unternehmen}» ist genehmigt. Du kannst dich jetzt mit deiner E-Mail-Adresse und deinem Passwort anmelden:\n\n${o.basisUrl}/\n\n` +
            `Beim ersten Anmelden wählst du den Kontenplan und das erste Geschäftsjahr.${gruss}`,
        })
        .catch((err) => req.log.error(err, "Mail «freigeschaltet» nicht versendet"));
      return { status: "genehmigt", mandantId: r.mandantId, unternehmenId: r.unternehmenId };
    },
  );

  app.post<{ Params: { registrierungId: string }; Body?: { begruendung?: string } }>(
    "/v1/admin/registrierungen/:registrierungId/ablehnen",
    {
      schema: {
        ...betreiber,
        summary: "Registrierung ablehnen (Begründung freiwillig); es entsteht nichts, die Person erhält eine Absage",
        params: RP,
        body: { type: "object", additionalProperties: false, properties: { begruendung: { type: "string", maxLength: 1000 } } },
        response: fehler(401, 403, 404, 409),
      },
    },
    async (req) => {
      const grund = req.body?.begruendung?.trim() || undefined;
      const r = await registrierungAblehnen(o.pool, admin(req), req.params.registrierungId, grund);
      await o.post
        .senden({
          an: r.email,
          betreff: "Rebell: Deine Registrierung wurde nicht freigeschaltet",
          text: `Hallo ${r.vorname}\n\nWir haben deine Registrierung für «${r.unternehmen}» geprüft und können sie leider nicht freischalten.${grund ? `\n\nBegründung: ${grund}` : ""}\n\nDeine Angaben löschen wir nach 30 Tagen.${gruss}`,
        })
        .catch((err) => req.log.error(err, "Absage nicht versendet"));
      return { status: "abgelehnt" };
    },
  );
}
