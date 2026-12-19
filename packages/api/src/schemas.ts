import { RECHTSFORMEN } from "@rebell/db";
/**
 * JSON-Schemas der REST-API v1. Sie sind die Quelle der OpenAPI-Beschreibung (/v1/openapi.json)
 * und prüfen jede Eingabe. Beträge sind Zeichenketten mit zwei Nachkommastellen, nie Gleitkommazahlen.
 */
export const Uuid = { type: "string", format: "uuid" } as const;
export const Datum = { type: "string", format: "date", description: "JJJJ-MM-TT" } as const;
export const Betrag = {
  type: "string",
  pattern: "^\\d{1,17}\\.\\d{2}$",
  description: "Betrag mit genau zwei Nachkommastellen, als Zeichenkette (z. B. \"1234.50\")",
  examples: ["1234.50"],
} as const;

export const Problem = {
  $id: "Problem",
  type: "object",
  description: "Fehler nach RFC 9457 (Problem Details) mit fachlichem Code",
  properties: {
    type: { type: "string" },
    title: { type: "string" },
    status: { type: "integer" },
    code: { type: "string", examples: ["soll_ungleich_haben", "periode_abgeschlossen"] },
    detail: { type: "string" },
    treffer: {
      type: "array",
      description: "Nur bei partner_dublette: bestehende Geschäftspartner mit gleichem Namen und Ort",
      items: {
        type: "object",
        properties: {
          id: Uuid, nummer: { type: "integer" }, anzeigename: { type: "string" }, strasse: { type: "string", nullable: true }, hausnummer: { type: "string", nullable: true },
          plz: { type: "string", nullable: true }, ort: { type: "string", nullable: true }, kunde: { type: "boolean" }, lieferant: { type: "boolean" }, aktiv: { type: "boolean" },
        },
      },
    },
  },
  required: ["type", "title", "status", "code"],
} as const;

export const Zeile = {
  $id: "Buchungszeile",
  type: "object",
  additionalProperties: false,
  required: ["kontoId", "seite", "betrag"],
  properties: {
    kontoId: Uuid,
    seite: { type: "string", enum: ["S", "H"], description: "S = Soll, H = Haben" },
    betrag: { ...Betrag, description: "Erfasster Betrag. Mit MWST-Code je nach Betragsart des Codes inklusive oder exklusive Steuer; Rebell rechnet die Steuer und ergänzt die Steuerzeile." },
    mwstCodeId: { ...Uuid, nullable: true, description: "MWST-Code (GET …/mwst-codes). Gesperrte Codes und Codes ausserhalb ihrer Gültigkeit am Steuerdatum werden abgelehnt." },
    mwstBetrag: { ...Betrag, nullable: true, description: "Überschreibt den gerechneten Steuerbetrag (z. B. Rappendifferenz zum Beleg). Ohne Angabe gilt der gerechnete Betrag." },
    text: { type: "string", maxLength: 500, nullable: true },
    kostenstelleId: { ...Uuid, nullable: true, description: "Kostenstelle (Pflicht, wenn das Konto es verlangt)" },
    geschaeftspartnerId: { ...Uuid, nullable: true, description: "Kunde oder Lieferant" },
  },
} as const;

export const BuchungEingabe = {
  $id: "BuchungEingabe",
  type: "object",
  additionalProperties: false,
  required: ["datum", "zeilen"],
  properties: {
    datum: Datum,
    belegdatum: { ...Datum, description: "Belegdatum (Rechnungsdatum), Basis für die Fälligkeit. Standard: Buchungsdatum" },
    steuerdatum: { ...Datum, description: "Steuerdatum: bestimmt bei vereinbartem Entgelt die MWST-Periode. Standard: Buchungsdatum" },
    text: { type: "string", maxLength: 500 },
    zeilen: { type: "array", minItems: 1, maxItems: 500, items: { $ref: "Buchungszeile#" } },
    buchen: {
      type: "boolean",
      default: false,
      description: "true bucht sofort (nur wenn der Zugang direkt buchen darf); sonst entsteht ein Entwurf",
    },
  },
} as const;

export const EntwurfAenderung = {
  $id: "EntwurfAenderung",
  type: "object",
  additionalProperties: false,
  properties: {
    datum: Datum,
    belegdatum: Datum,
    steuerdatum: Datum,
    text: { type: "string", maxLength: 500 },
    zeilen: { type: "array", minItems: 1, maxItems: 500, items: { $ref: "Buchungszeile#" } },
  },
} as const;

export const Buchung = {
  $id: "Buchung",
  type: "object",
  properties: {
    id: Uuid,
    unternehmenId: Uuid,
    datum: Datum,
    belegdatum: Datum,
    steuerdatum: Datum,
    belegnummer: { type: "string", nullable: true, description: "Lückenlos pro Unternehmen, vergeben beim Buchen" },
    text: { type: "string" },
    status: { type: "string", enum: ["entwurf", "gebucht", "storniert"] },
    stornoVon: { ...Uuid, nullable: true },
    storniertDurch: { ...Uuid, nullable: true },
    quelle: { type: "string" },
    erfasstVon: { type: "string" },
    erfasstAm: { type: "string", format: "date-time" },
    gebuchtVon: { type: "string", nullable: true },
    gebuchtAm: { type: "string", format: "date-time", nullable: true },
    zeilen: {
      type: "array",
      items: {
        type: "object",
        properties: {
          zeile: { type: "integer" },
          kontoId: Uuid,
          kontoNummer: { type: "string" },
          seite: { type: "string", enum: ["S", "H"] },
          betrag: Betrag,
          mwstCodeId: { ...Uuid, nullable: true },
          mwstCode: { type: "string", nullable: true, description: "Code, z. B. V81" },
          mwstBetrag: { ...Betrag, nullable: true, description: "gebuchter Steuerbetrag der Zeile" },
          mwstGerechnet: { ...Betrag, nullable: true, description: "aus Code und Satz gerechnet; weicht vom gebuchten ab, wenn der Steuerbetrag überschrieben wurde" },
          erfassterBetrag: { ...Betrag, nullable: true, description: "erfasster Betrag, bevor die Steuer heraus- oder dazugerechnet wurde" },
          mwstBezugZeile: { type: "integer", nullable: true, description: "Steuerzeile, von Rebell ergänzt: Nummer der Zeile, zu der sie gehört" },
          text: { type: "string", nullable: true },
          kostenstelleId: { ...Uuid, nullable: true },
          geschaeftspartnerId: { ...Uuid, nullable: true },
        },
      },
    },
  },
} as const;

export const Storno = {
  $id: "StornoEingabe",
  type: "object",
  additionalProperties: false,
  properties: {
    datum: { ...Datum, description: "Standard: Datum der Originalbuchung. Ist deren Periode abgeschlossen, ein Datum in einer offenen Periode." },
    text: { type: "string", maxLength: 500 },
  },
} as const;

export const UnternehmenEingabe = {
  $id: "UnternehmenEingabe",
  type: "object",
  additionalProperties: false,
  required: ["name", "rechtsform", "kontenplan"],
  properties: {
    name: { type: "string", minLength: 1, maxLength: 200 },
    rechtsform: { type: "string", enum: RECHTSFORMEN },
    kontenplan: {
      type: "string",
      enum: ["vollstaendig", "schlank"],
      description: "Vorlage aus dem KMU-Kontenrahmen; danach frei anpassbar",
    },
    mwstMethode: { type: "string", enum: ["keine", "effektiv", "saldo"], default: "keine" },
    uid: { type: "string", pattern: "^CHE-\\d{3}\\.\\d{3}\\.\\d{3}$" },
    mwstNummer: { type: "string" },
    gjBeginnMonat: { type: "integer", minimum: 1, maximum: 12 },
  },
} as const;

const PartnerFelder = {
  art: { type: "string", enum: ["firma", "privatperson"], description: "Standard firma" },
  name: { type: "string", minLength: 1, maxLength: 200, description: "Firma: Firmenname; Privatperson: Nachname" },
  anrede: { type: "string", enum: ["frau", "herr"], nullable: true, description: "nur bei Privatpersonen" },
  vorname: { type: "string", maxLength: 100, nullable: true, description: "nur bei Privatpersonen" },
  zusatz: { type: "string", maxLength: 200, nullable: true },
  strasse: { type: "string", maxLength: 200, nullable: true, description: "ohne Hausnummer" },
  hausnummer: { type: "string", maxLength: 20, nullable: true },
  plz: { type: "string", maxLength: 20, nullable: true, description: "Schweiz und Liechtenstein: vier Ziffern" },
  ort: { type: "string", maxLength: 100, nullable: true },
  land: { type: "string", pattern: "^[A-Za-z]{2}$", description: "Ländercode ISO 3166, Standard CH" },
  email: { type: "string", maxLength: 254, nullable: true },
  telefon: { type: "string", maxLength: 50, nullable: true },
  website: { type: "string", maxLength: 200, nullable: true },
  bemerkung: { type: "string", maxLength: 2000, nullable: true },
  uid: { type: "string", nullable: true, description: "UID CHE-123.456.789 (mit Prüfziffer geprüft); je Unternehmen eindeutig" },
  mwstNummer: { type: "string", maxLength: 50, nullable: true },
  sprache: { type: "string", enum: ["de", "fr", "it", "en"] },
  kunde: { type: "boolean" },
  lieferant: { type: "boolean" },
  zahlungsbedingungKundeId: { ...Uuid, nullable: true, description: "Zahlungsbedingung als Kunde (dieses Unternehmen)" },
  zahlungsbedingungLieferantId: { ...Uuid, nullable: true, description: "Zahlungsbedingung als Lieferant (dieses Unternehmen)" },
  mahnsperre: { type: "boolean", description: "true: dieser Kunde wird nicht gemahnt" },
  sammelkontoKunde: { type: "string", pattern: "^\\d{3,6}$", nullable: true, description: "Kontonummer des Sammelkontos Debitoren für diesen Kunden; ohne Angabe oder null gilt das Standard-Sammelkonto" },
  sammelkontoLieferant: { type: "string", pattern: "^\\d{3,6}$", nullable: true, description: "Kontonummer des Sammelkontos Kreditoren für diesen Lieferanten; ohne Angabe oder null gilt das Standard-Sammelkonto" },
} as const;

const dublettenBestaetigt = { type: "boolean", description: "true: trotz Geschäftspartner mit gleichem Namen und Ort speichern (sonst 409 partner_dublette mit den Treffern)" } as const;

export const PartnerEingabe = {
  $id: "PartnerEingabe",
  type: "object",
  additionalProperties: false,
  required: ["name"],
  properties: {
    ...PartnerFelder,
    dublettenBestaetigt,
    iban: { type: "string", description: "IBAN (ISO 13616, Prüfziffer); nur Menschen, nicht API-Schlüssel oder MCP" },
  },
} as const;

export const PartnerAenderung = {
  $id: "PartnerAenderung",
  type: "object",
  additionalProperties: false,
  properties: { ...PartnerFelder, dublettenBestaetigt, aktiv: { type: "boolean", description: "false sperrt, true aktiviert (nur angemeldete Personen, nicht API-Schlüssel)" } },
} as const;

const KontaktpersonFelder = {
  anrede: { type: "string", enum: ["frau", "herr"], nullable: true },
  vorname: { type: "string", maxLength: 100, nullable: true },
  name: { type: "string", minLength: 1, maxLength: 100 },
  funktion: { type: "string", maxLength: 100, nullable: true },
  email: { type: "string", maxLength: 254, nullable: true },
  telefon: { type: "string", maxLength: 50, nullable: true },
} as const;

export const KontaktpersonEingabe = { $id: "KontaktpersonEingabe", type: "object", additionalProperties: false, properties: KontaktpersonFelder } as const;
export const Kontaktperson = { $id: "Kontaktperson", type: "object", properties: { id: Uuid, ...KontaktpersonFelder } } as const;

export const Partner = {
  $id: "Geschaeftspartner",
  type: "object",
  properties: {
    id: Uuid,
    nummer: { type: "integer", description: "Partnernummer: von Rebell vergeben, fortlaufend je Unternehmen, nie änderbar" },
    ...PartnerFelder,
    anzeigename: { type: "string", description: "Firma: Name; Privatperson: «Name Vorname»" },
    land: { type: "string" },
    aktiv: { type: "boolean", description: "false: gesperrt (nur aktivieren möglich, nicht neu bebuchbar)" },
    iban: { type: "string", nullable: true, description: "aktuell gültige IBAN" },
    bebucht: { type: "boolean", description: "Eine Buchungszeile nennt den Partner (auch im Entwurf und storniert)" },
    kontaktpersonen: { type: "array", items: { $ref: "Kontaktperson#" }, description: "nur beim Lesen eines einzelnen Partners" },
  },
} as const;

export const Kostenstelle = {
  $id: "Kostenstelle",
  type: "object",
  properties: {
    id: Uuid,
    nummer: { type: "string" },
    bezeichnung: { type: "string" },
    aktiv: { type: "boolean", description: "false: gesperrt, lässt sich nicht bebuchen" },
    gueltigVon: { type: "string", format: "date", nullable: true, description: "Erster Tag, an dem sich die Kostenstelle bebuchen lässt; null: ohne Anfang" },
    gueltigBis: { type: "string", format: "date", nullable: true, description: "Letzter Tag, an dem sich die Kostenstelle bebuchen lässt; null: unbefristet" },
    bebucht: { type: "boolean", description: "Eine Buchungszeile nennt die Kostenstelle (auch im Entwurf und storniert): Nummer fest, Löschen nicht möglich" },
  },
} as const;

export const Beleg = {
  $id: "Beleg",
  type: "object",
  properties: {
    id: Uuid,
    unternehmenId: Uuid,
    dateiname: { type: "string" },
    medientyp: { type: "string", enum: ["application/pdf", "image/jpeg", "image/png"] },
    groesse: { type: "integer", description: "Bytes" },
    sha256: { type: "string", description: "Prüfwert SHA-256 des Inhalts (hex)" },
    gesperrtBis: { ...Datum, description: "Ende der Sperrfrist (OR Art. 958f: 10 Jahre ab Ende des Geschäftsjahres)" },
    kanal: { type: "string", description: "Eingangskanal (api, mcp, oberflaeche)" },
    eingegangenAm: { type: "string", format: "date-time" },
    buchungen: { type: "array", items: Uuid, description: "aktuell verknüpfte Buchungen" },
    bereitsVorhanden: { type: "boolean", description: "true: derselbe Inhalt war schon archiviert; es gibt kein zweites Exemplar" },
    verlauf: {
      type: "array",
      description: "Glieder der Prüfwert-Kette zu diesem Beleg (Eingang, Zugriffe, Verknüpfungen)",
      items: {
        type: "object",
        properties: {
          nr: { type: "integer" }, art: { type: "string" }, zeit: { type: "string" }, weg: { type: "string" }, zweck: { type: "string" },
          buchung: Uuid, pruefwert: { type: "string" },
          versiegeltAm: { type: ["string", "null"], description: "Zeitpunkt, zu dem das Glied signiert und im gesperrten Speicher abgelegt wurde" },
          nachgetragen: { type: "boolean", description: "true: Glied aus der Zeit vor der sofortigen Versiegelung, bei der Umstellung nachträglich versiegelt" },
          absender: { type: "object", properties: { typ: { type: "string" }, id: { type: ["string", "null"] }, name: { type: ["string", "null"] } } },
        },
      },
    },
  },
} as const;

export const Pruefbericht = {
  $id: "Pruefbericht",
  type: "object",
  properties: {
    ok: { type: "boolean" },
    glieder: { type: "integer" },
    pruefwert: { type: ["string", "null"], description: "Prüfwert des letzten Glieds (Kopf der Kette)" },
    befunde: { type: "array", items: { type: "object", properties: { nr: { type: ["integer", "null"] }, befund: { type: "string" } } } },
    siegel: { type: "object", description: "Tagessiegel aus der Zeit vor der sofortigen Versiegelung", properties: { anzahl: { type: "integer" }, letztes: { type: ["string", "null"] }, letztesBisNr: { type: ["integer", "null"] } } },
    versiegelung: {
      type: "object",
      description: "Sofortige Versiegelung: jedes Glied ist signiert (Ed25519) und im Speicher mit Objektsperre abgelegt",
      properties: {
        glieder: { type: "integer", description: "Glieder mit Siegel" },
        nachgetragen: { type: "integer", description: "davon bei der Umstellung nachgetragen" },
        letzteAm: { type: ["string", "null"], description: "Zeitpunkt des jüngsten Siegels" },
        imSpeicherGeprueft: { type: "integer", description: "Glieder, die mit dem Objekt im Speicher verglichen wurden (nur mit inhalte=true)" },
      },
    },
    belege: { type: "object", properties: { geprueft: { type: "integer" }, ohneInhalt: { type: "integer" } } },
  },
} as const;

const Skonto = {
  type: "array",
  maxItems: 2,
  description: "Bis zu zwei Skontostufen; Stufe 2 später und mit kleinerem Satz, beide innerhalb der Zahlungsfrist",
  items: {
    type: "object", additionalProperties: false, required: ["tage", "prozent"],
    properties: { tage: { type: "integer", minimum: 0, maximum: 365 }, prozent: { type: "string", pattern: "^\\d{1,2}(\\.\\d{1,2})?$" } },
  },
} as const;
const Raten = {
  type: "array",
  maxItems: 12,
  description: "Raten in Reihenfolge der Fälligkeit; Summe genau 100 %",
  items: {
    type: "object", additionalProperties: false, required: ["prozent", "tage"],
    properties: { prozent: { type: "string", pattern: "^\\d{1,3}(\\.\\d{1,2})?$" }, tage: { type: "integer", minimum: 0, maximum: 3650 } },
  },
} as const;
const ZbFelder = {
  kuerzel: { type: "string", pattern: "^[A-Za-z0-9._-]{1,20}$" },
  bezeichnung: { type: "string", minLength: 1, maxLength: 200 },
  tageNetto: { type: "integer", minimum: 0, maximum: 365 },
  skonto: Skonto,
  vorauszahlung: { type: "boolean" },
  raten: Raten,
} as const;

export const ZahlungsbedingungEingabe = {
  $id: "ZahlungsbedingungEingabe",
  type: "object",
  additionalProperties: false,
  required: ["kuerzel", "bezeichnung", "tageNetto"],
  properties: ZbFelder,
} as const;

export const ZahlungsbedingungAenderung = {
  $id: "ZahlungsbedingungAenderung",
  type: "object",
  additionalProperties: false,
  minProperties: 1,
  properties: { ...ZbFelder, aktiv: { type: "boolean" } },
} as const;

export const Zahlungsbedingung = {
  $id: "Zahlungsbedingung",
  type: "object",
  properties: {
    id: Uuid,
    kuerzel: { type: "string" },
    bezeichnung: { type: "string" },
    tageNetto: { type: "integer" },
    skonto: { type: "array", items: { type: "object", properties: { tage: { type: "integer" }, prozent: { type: "string" } } } },
    vorauszahlung: { type: "boolean" },
    raten: { type: "array", items: { type: "object", properties: { nr: { type: "integer" }, prozent: { type: "string" }, tage: { type: "integer" } } } },
    aktiv: { type: "boolean" },
  },
} as const;

// ---------------- Lieferantenrechnungen (Sprint 16) ----------------
const nText = (max: number, description?: string) => ({ type: ["string", "null"], maxLength: max, ...(description ? { description } : {}) }) as const;
const nBetrag = (description: string) => ({ type: ["string", "null"], pattern: "^-?\\d{1,13}(\\.\\d{1,2})?$", description }) as const;
const RechnungZeile = {
  type: "object",
  additionalProperties: false,
  properties: {
    konto: nText(20, "Gegenkonto (Kontonummer)"),
    text: nText(200, "Positionstext"),
    netto: nBetrag("Nettobetrag"),
    mwstCode: nText(20, "MWST-Code (Stammdaten › Mehrwertsteuer)"),
    mwst: nBetrag("MWST-Betrag; der Betrag der Rechnung gilt, auch wenn er um Rappen vom gerechneten abweicht"),
    brutto: nBetrag("Bruttobetrag"),
    kostenstelle: nText(20, "Nummer der Kostenstelle (wenn Kostenstellen aktiv sind)"),
  },
} as const;
const RechnungMaske = {
  lieferantId: { type: ["string", "null"], format: "uuid", description: "Geschäftspartner mit Rolle Lieferant (Kreditoren-ID)" },
  typ: { type: "string", enum: ["rechnung", "gutschrift"] },
  rechnungsnummer: nText(100),
  rechnungsreferenz: nText(200),
  rechnungsdatum: { type: ["string", "null"], format: "date" },
  buchungsdatum: { type: ["string", "null"], format: "date" },
  waehrung: nText(3, "ISO-Code; gebucht wird nur CHF"),
  netto: nBetrag("Netto der Rechnung"),
  brutto: nBetrag("Rechnungstotal; die Summe der Zeilen wird damit verglichen"),
  zahlungsbedingungId: { type: ["string", "null"], format: "uuid" },
  iban: nText(42, "IBAN, auf die gezahlt wird"),
  zahlungsreferenz: nText(100, "IBAN-Referenz (QR-Referenz oder Creditor Reference)"),
  kopftext: nText(200),
  zeilen: { type: "array", maxItems: 200, items: RechnungZeile, description: "Kontierungszeilen" },
} as const;

export const LieferantenrechnungEingabe = {
  $id: "LieferantenrechnungEingabe",
  type: "object",
  additionalProperties: false,
  description: "Werte der Maske; nur die angegebenen Felder ändern sich. Die gelesenen Werte (Lesungen) bleiben unverändert gespeichert.",
  properties: RechnungMaske,
} as const;

const RechnungFelder = {
  id: Uuid,
  unternehmenId: Uuid,
  status: { type: "string", enum: ["wird_gelesen", "bereit", "erfasst", "verworfen", "fehler"], description: "wird_gelesen: Agents lesen; bereit: zur Prüfung; erfasst: Buchungsentwurf angelegt; fehler: Lesen gescheitert (Grund in fehler)" },
  fehler: { type: ["string", "null"] },
  beleg: { type: ["object", "null"], properties: { id: Uuid, dateiname: { type: "string" } }, description: "PDF im Belegarchiv; null bei Erfassung von Hand" },
  lieferant: { type: ["object", "null"], properties: { id: Uuid, nummer: { type: "integer" }, anzeigename: { type: "string" } } },
  ...Object.fromEntries(Object.entries(RechnungMaske).filter(([k]) => k !== "lieferantId")),
  faelligAm: { type: ["string", "null"], format: "date", description: "aus Rechnungsdatum und Zahlungsbedingung (oder «Zahlbar bis» der Rechnung)" },
  buchungId: { type: ["string", "null"], format: "uuid", description: "Buchungsentwurf bzw. Buchung, sobald erfasst" },
  hochgeladenVon: { type: ["string", "null"] },
  hochgeladenAm: { type: "string", format: "date-time" },
  erfasstAm: { type: ["string", "null"], format: "date-time" },
  bereitsVorhanden: { type: "boolean", description: "true: dasselbe PDF steht schon in der Eingangsliste; es wurde nicht nochmals gelesen" },
} as const;

export const Lieferantenrechnung = { $id: "Lieferantenrechnung", type: "object", properties: RechnungFelder } as const;

export const LieferantenrechnungDetail = {
  $id: "LieferantenrechnungDetail",
  type: "object",
  properties: {
    ...RechnungFelder,
    lesungen: {
      type: "array",
      description: "Alle Werte des letzten Leselaufs: je Feld (und Position) der Wert, die Fundstelle und die Confidence",
      items: {
        type: "object",
        properties: {
          feld: { type: "string", description: "Kopf: lieferant_name, rechnungsnummer, bruttobetrag …; Position: pos_bezeichnung, pos_nettobetrag …" },
          position: { type: ["integer", "null"], description: "Nummer der Rechnungsposition; null auf Kopfebene" },
          nr: { type: "integer", description: "laufende Nummer bei mehreren Werten (IBAN, MWST-Sätze)" },
          wert: { type: ["string", "null"], description: "null: steht nicht auf der Rechnung oder wurde nicht gelesen" },
          wortlaut: { type: ["string", "null"], description: "Fundstelle: die Stelle, wie sie auf der Rechnung steht" },
          seite: { type: ["integer", "null"], description: "Fundstelle: Seite im PDF" },
          quelle: { type: "string", enum: ["agent", "qr", "gerechnet"], description: "agent: Atomic-Agent; qr: QR-Code, per Programm gelesen; gerechnet: von Rebell abgeleitet" },
          agent: { type: ["string", "null"] },
          confidenceAgent: { type: ["string", "null"], enum: ["tief", "mittel", "hoch", null], description: "Einschätzung des Agents" },
          confidence: { type: ["string", "null"], enum: ["tief", "mittel", "hoch", "sehr_hoch", null], description: "nach den Prüfungen von Rebell; sehr_hoch nur mit Bestätigung (Prüfziffer, QR-Code, Summe, Stammdaten)" },
          grund: { type: ["string", "null"], description: "Begründung der Confidence" },
          nichtGelesen: { type: "boolean", description: "true: der Agent ist ausgefallen" },
        },
      },
    },
    abgleich: {
      type: ["object", "null"],
      additionalProperties: true,
      description: "Abgleich mit den Lieferantenstammdaten",
      properties: {
        ergebnis: { type: "string", enum: ["eindeutig", "vermutet", "mehrere", "keiner"] },
        ueber: { type: ["string", "null"], enum: ["uid", "iban", "name_plz", null] },
        lieferantId: { type: ["string", "null"] },
        kandidatenListe: { type: "array", items: { type: "object", properties: { id: Uuid, nummer: { type: "integer" }, anzeigename: { type: "string" }, ort: { type: ["string", "null"] } } } },
        abweichungen: { type: "array", description: "Vorschlag «Stammdaten aktualisieren»", items: { type: "object", properties: { feld: { type: "string" }, alt: { type: ["string", "null"] }, neu: { type: "string" } } } },
        iban: { type: "string", enum: ["bekannt", "neu", "fremd", "keine"], description: "neu: bei keinem Lieferanten hinterlegt (Betrugswarnung); fremd: gehört zu einem anderen Lieferanten" },
        ibanFremdLieferant: { type: ["string", "null"] },
      },
    },
    warnungen: { type: "array", items: { type: "object", additionalProperties: true, properties: { art: { type: "string" } } }, description: "Hinweise; sie verhindern das Erfassen nicht" },
    zeilenJeSatz: { type: "array", items: RechnungZeile, description: "Vorschlag: eine Kontierungszeile je MWST-Satz" },
    zeilenJePosition: { type: "array", items: RechnungZeile, description: "Vorschlag: eine Kontierungszeile je Rechnungsposition" },
  },
} as const;

export const ALLE = [LieferantenrechnungEingabe, Lieferantenrechnung, LieferantenrechnungDetail, ZahlungsbedingungEingabe, ZahlungsbedingungAenderung, Zahlungsbedingung, Beleg, Pruefbericht, Problem, Zeile, BuchungEingabe, EntwurfAenderung, Buchung, Storno, UnternehmenEingabe, PartnerEingabe, PartnerAenderung, KontaktpersonEingabe, Kontaktperson, Partner, Kostenstelle];
