import type { FastifyInstance, FastifyRequest } from "fastify";
import mercurius from "mercurius";
import { FachFehler } from "@rebell/domain";
import { alsFachFehler, buchungenListe, buchungLesen, kontenListe, mwstCodesListe, kontoSaldo, kostenstellenListe, kontaktpersonen, partnerListe, zahlungsbedingungenListe, protokollBuchung, profilLesen, saldenliste, bilanz, erfolgsrechnung, kontoauszug, rechnungLesen, rechnungenListe, type RechnungStatus, type Rebell } from "@rebell/db";

/**
 * GraphQL, nur lesend (F5): dieselben Rechte wie REST und MCP, weil jede Abfrage im Kontext
 * des angemeldeten Absenders (Benutzer oder API-Schlüssel) unter Row-Level Security läuft.
 * Schreiben geht ausschliesslich über REST /v1 und MCP.
 */
declare module "mercurius" {
  interface MercuriusContext {
    req: FastifyRequest;
  }
}

const schema = /* GraphQL */ `
  "Betrag in CHF als Zeichenkette mit zwei Nachkommastellen, z. B. \\"120.50\\""
  scalar Betrag
  "Datum JJJJ-MM-TT"
  scalar Datum
  scalar JSON

  enum Status { entwurf gebucht storniert }
  enum Seite { S H }

  type Unternehmen {
    id: ID! name: String! rechtsform: String
    strasse: String strasseNr: String plz: String ort: String "ISO 3166-1, zweistellig" land: String
    uid: String mwstNummer: String mwstMethode: String! kostenstellenAktiv: Boolean! debitorenAktiv: Boolean! kreditorenAktiv: Boolean! waehrung: String!
  }
  "Profil des angemeldeten Benutzers"
  type Profil { vorname: String! name: String! email: String! "neue Adresse, die auf die Bestätigung wartet" emailNeu: String "Ansicht der Oberfläche: system, hell oder retro" ansicht: String! "Dichte der Seiten: uebersichtlich oder kompakt" dichte: String! }
  type Konto { id: ID! nummer: String! bezeichnung: String! art: String! gruppe: String gesperrt: Boolean! sammelkonto: String sammelkontoStandard: Boolean! kostenstelle: String! mwst: String! mwstCodeId: ID bebucht: Boolean! systemkonto: Boolean! }
  type Kostenstelle { id: ID! nummer: String! bezeichnung: String! aktiv: Boolean! gueltigVon: String gueltigBis: String bebucht: Boolean! }
  type Kontaktperson { id: ID! anrede: String vorname: String name: String! funktion: String email: String telefon: String }
  type Geschaeftspartner {
    id: ID! "Partnernummer: von Rebell vergeben, fortlaufend je Unternehmen" nummer: Int! art: String! anrede: String vorname: String name: String!
    "Firma: Name; Privatperson: Name Vorname" anzeigename: String!
    zusatz: String strasse: String hausnummer: String plz: String ort: String land: String!
    email: String telefon: String website: String bemerkung: String
    uid: String mwstNummer: String sprache: String! kunde: Boolean! lieferant: Boolean! "false: gesperrt" aktiv: Boolean! "aktuell gültige IBAN" iban: String
    zahlungsbedingungKundeId: ID zahlungsbedingungLieferantId: ID mahnsperre: Boolean!
    "Kontonummer des hinterlegten Sammelkontos Debitoren bzw. Kreditoren" sammelkontoKunde: String sammelkontoLieferant: String
    "Eine Buchungszeile nennt den Partner" bebucht: Boolean!
    kontaktpersonen: [Kontaktperson!]!
  }
  type Skonto { tage: Int! prozent: String! }
  type Rate { nr: Int! prozent: String! tage: Int! }
  type Zahlungsbedingung { id: ID! kuerzel: String! bezeichnung: String! tageNetto: Int! skonto: [Skonto!]! vorauszahlung: Boolean! raten: [Rate!]! aktiv: Boolean! }
  type KontoKurz { id: ID! nummer: String! bezeichnung: String! art: String! }
  type Saldo { konto: KontoKurz! soll: Betrag! haben: Betrag! saldo: Betrag! }
  type Buchungszeile {
    zeile: Int! kontoId: ID! kontoNummer: String! seite: Seite! betrag: Betrag!
    mwstCodeId: ID "MWST-Code, z. B. V81" mwstCode: String "gebuchter Steuerbetrag" mwstBetrag: Betrag "aus Code und Satz gerechnet" mwstGerechnet: Betrag
    "erfasster Betrag vor der Steuerrechnung" erfassterBetrag: Betrag "Steuerzeile: Nummer der Zeile, zu der sie gehört" mwstBezugZeile: Int
    text: String kostenstelleId: ID geschaeftspartnerId: ID
  }
  "Steuercode der Stammdaten › Mehrwertsteuer: fester Satz, Konten als Kontonummern, Ziffern des MWST-Abrechnungsformulars"
  type MwstCode {
    id: ID! code: String! bezeichnung: String! satz: String! typ: String! betragsart: String! umsatzsteuerKonto: String vorsteuerKonto: String
    ziffer1: String ziffer2: String gueltigVon: Datum gueltigBis: Datum gesperrt: Boolean! "eine Buchungszeile nennt den Code" verwendet: Boolean!
  }
  type Buchung {
    id: ID! unternehmenId: ID! datum: Datum! "Datum auf dem Beleg" belegdatum: Datum! "bestimmt bei vereinbartem Entgelt die MWST-Periode" steuerdatum: Datum!
    belegnummer: String text: String! status: Status!
    stornoVon: ID storniertDurch: ID quelle: String! erfasstAm: String! gebuchtAm: String
    zeilen: [Buchungszeile!]!
    "Änderungsprotokoll (F4)"
    protokoll: [Protokolleintrag!]!
  }
  type Buchungskopf { id: ID! datum: Datum! belegdatum: Datum! steuerdatum: Datum! belegnummer: String text: String! status: Status! }
  type Buchungsseite { eintraege: [Buchungskopf!]! "Cursor für die nächste Seite" weiter: ID }
  type Absender { typ: String! id: ID name: String }
  type Protokolleintrag { id: ID! tabelle: String! aktion: String! vorher: JSON nachher: JSON absender: Absender! weg: String! zeitpunkt: String! }

  "F8 Berichte: nur gebuchte (und stornierte samt Gegenbuchung) Buchungen, keine Entwürfe"
  type BerichtKonto { nummer: String! bezeichnung: String! betrag: Betrag! }
  type BerichtGruppe { gruppe: String! betrag: Betrag! konten: [BerichtKonto!]! }
  type BerichtPosition { position: String! betrag: Betrag! gruppen: [BerichtGruppe!]! }
  type BerichtAbschnitt { abschnitt: String! betrag: Betrag! positionen: [BerichtPosition!]! }
  type Bilanz {
    unternehmen: String! stichtag: Datum! geschaeftsjahrBeginn: Datum!
    aktiven: [BerichtAbschnitt!]! passiven: [BerichtAbschnitt!]! summeAktiven: Betrag! summePassiven: Betrag!
    gewinnLaufend: Betrag! gewinnVorjahre: Betrag! nichtZugeordnet: [BerichtKonto!]!
  }
  "Beträge als Erfolgswirkung: Ertrag positiv, Aufwand negativ"
  type Erfolgsrechnung { unternehmen: String! von: Datum! bis: Datum! positionen: [BerichtPosition!]! ergebnis: Betrag! nichtZugeordnet: [BerichtKonto!]! }
  type SaldenlisteZeile { nummer: String! bezeichnung: String! art: String! gruppe: String soll: Betrag! haben: Betrag! saldo: Betrag! }
  type Saldenliste { unternehmen: String! von: Datum bis: Datum! zeilen: [SaldenlisteZeile!]! summeSoll: Betrag! summeHaben: Betrag! summeSaldo: Betrag! }
  type KontoauszugBezug { nummer: String! bezeichnung: String! }
  type KontoauszugKonto { nummer: String! bezeichnung: String! art: String! gesperrt: Boolean! }
  type KontoauszugSpalten { mwst: Boolean! kostenstelle: Boolean! }
  "gegenkonto ist null, wenn die Gegenseite der Buchung mehrere Konten nennt"
  type KontoauszugZeile { buchungId: ID! datum: Datum! belegnummer: String text: String! gegenkonto: KontoauszugBezug mwstCode: String kostenstelle: KontoauszugBezug soll: Betrag haben: Betrag saldo: Betrag! storniert: Boolean! storno: Boolean! }
  "Kontoauszug eines Kontos; Saldo = Soll minus Haben, nur gebuchte Buchungen"
  type Kontoauszug { unternehmen: String! konto: KontoauszugKonto! von: Datum! bis: Datum! saldovortrag: Boolean! spalten: KontoauszugSpalten! anfangssaldo: Betrag! zeilen: [KontoauszugZeile!]! summeSoll: Betrag! summeHaben: Betrag! umsatz: Betrag! endsaldo: Betrag! }

  type Query {
    "Unternehmen, für die der Zugang eine Rolle hat"
    unternehmen: [Unternehmen!]!
    "Vorname, Name und E-Mail-Adresse des angemeldeten Benutzers (nicht für API-Schlüssel)"
    profil: Profil!
    konten(unternehmenId: ID!): [Konto!]!
    saldo(unternehmenId: ID!, kontonummer: String!, bis: Datum): Saldo!
    buchungen(unternehmenId: ID!, status: Status, von: Datum, bis: Datum, nach: ID, anzahl: Int): Buchungsseite!
    buchung(id: ID!): Buchung!
    "Steuercodes (Stammdaten › Mehrwertsteuer)"
    mwstCodes(unternehmenId: ID!): [MwstCode!]!
    kostenstellen(unternehmenId: ID!): [Kostenstelle!]!
    zahlungsbedingungen(unternehmenId: ID!): [Zahlungsbedingung!]!
    "Eingangsliste der Lieferantenrechnungen (Kreditoren › Buchung erfassen), neueste zuerst"
    lieferantenrechnungen(unternehmenId: ID!, status: RechnungStatus): [Lieferantenrechnung!]!
    "Eine Lieferantenrechnung mit allen gelesenen Werten, Abgleich und Warnungen"
    lieferantenrechnung(unternehmenId: ID!, id: ID!): Lieferantenrechnung!
    geschaeftspartner(unternehmenId: ID!, suche: String, rolle: PartnerRolle): [Geschaeftspartner!]!
    saldenliste(unternehmenId: ID!, von: Datum, bis: Datum!): Saldenliste!
    bilanz(unternehmenId: ID!, stichtag: Datum!): Bilanz!
    erfolgsrechnung(unternehmenId: ID!, von: Datum!, bis: Datum!): Erfolgsrechnung!
    "ohne von: ab Beginn des Geschäftsjahres, in dem bis liegt"
    kontoauszug(unternehmenId: ID!, konto: String!, von: Datum, bis: Datum!): Kontoauszug!
  }
  enum PartnerRolle { kunde lieferant }
  enum RechnungStatus { wird_gelesen bereit erfasst verworfen fehler }
  type RechnungBeleg { id: ID! dateiname: String! }
  type RechnungLieferant { id: ID! nummer: Int! anzeigename: String! }
  type RechnungZeile { konto: String text: String netto: Betrag mwstCode: String mwst: Betrag brutto: Betrag kostenstelle: String }
  "Gelesener Wert: Atomic-Agent, QR-Code (per Programm) oder gerechnet; mit Fundstelle und Confidence"
  type RechnungLesung {
    feld: String! position: Int nr: Int! wert: String wortlaut: String seite: Int quelle: String! agent: String
    confidenceAgent: String confidence: String grund: String nichtGelesen: Boolean!
  }
  type Lieferantenrechnung {
    id: ID! unternehmenId: ID! status: RechnungStatus! fehler: String beleg: RechnungBeleg lieferant: RechnungLieferant typ: String!
    rechnungsnummer: String rechnungsreferenz: String rechnungsdatum: Datum buchungsdatum: Datum waehrung: String netto: Betrag brutto: Betrag
    zahlungsbedingungId: ID faelligAm: Datum iban: String zahlungsreferenz: String kopftext: String zeilen: [RechnungZeile!]!
    buchungId: ID hochgeladenVon: String hochgeladenAm: String! erfasstAm: String
    "nur bei der einzelnen Rechnung"
    lesungen: [RechnungLesung!]
    "Abgleich mit den Lieferantenstammdaten (nur bei der einzelnen Rechnung)"
    abgleich: JSON
    warnungen: JSON
    zeilenJeSatz: [RechnungZeile!]
    zeilenJePosition: [RechnungZeile!]
  }
`;

const text = (b: unknown) => (typeof b === "object" && b !== null && "de" in b ? String((b as { de: unknown }).de) : String(b ?? ""));

export async function graphqlAnbinden(app: FastifyInstance, rebell: Rebell): Promise<void> {
  const als = <T>(req: FastifyRequest, fn: Parameters<Rebell["als"]>[2]) => rebell.als(req.absender!, "api", fn) as Promise<T>;
  const ausfuehren = async <T>(req: FastifyRequest, fn: Parameters<Rebell["als"]>[2]): Promise<T> => {
    try {
      return await als<T>(req, fn);
    } catch (e) {
      const f = alsFachFehler(e);
      if (f instanceof FachFehler) throw new mercurius.ErrorWithProps(f.code, { code: f.code, ...(f.detail ? { detail: f.detail } : {}) });
      throw e;
    }
  };
  type Ctx = { req: FastifyRequest };

  await app.register(mercurius, {
    schema,
    path: "/v1/graphql",
    graphiql: false,
    queryDepth: 7,
    context: (req) => ({ req }),
    resolvers: {
      Query: {
        unternehmen: (_: unknown, __: unknown, { req }: Ctx) =>
          ausfuehren(req, async (trx) =>
            (await trx.selectFrom("rebell.unternehmen").select(["id", "name", "rechtsform", "strasse", "strasse_nr", "plz", "ort", "land", "uid", "mwst_nummer", "mwst_methode", "kostenstellen_aktiv", "debitoren_aktiv", "kreditoren_aktiv", "waehrung"]).orderBy("name").execute()).map(
              (u) => ({ ...u, strasseNr: u.strasse_nr, mwstNummer: u.mwst_nummer, mwstMethode: u.mwst_methode, kostenstellenAktiv: u.kostenstellen_aktiv, debitorenAktiv: u.debitoren_aktiv, kreditorenAktiv: u.kreditoren_aktiv }),
            ),
          ),
        profil: (_: unknown, __: unknown, { req }: Ctx) => ausfuehren(req, (trx, k) => profilLesen(trx, k)),
        konten: (_: unknown, a: { unternehmenId: string }, { req }: Ctx) =>
          ausfuehren(req, async (trx, k) =>
            (await kontenListe(trx, k, a.unternehmenId)).map((kt) => ({ ...kt, bezeichnung: text(kt.bezeichnung), mwstCodeId: kt.mwst_code_id, sammelkontoStandard: kt.sammelkonto_standard })),
          ),
        mwstCodes: (_: unknown, a: { unternehmenId: string }, { req }: Ctx) => ausfuehren(req, (trx, k) => mwstCodesListe(trx, k, a.unternehmenId)),
        kostenstellen: (_: unknown, a: { unternehmenId: string }, { req }: Ctx) => ausfuehren(req, (trx, k) => kostenstellenListe(trx, k, a.unternehmenId)),
        zahlungsbedingungen: (_: unknown, a: { unternehmenId: string }, { req }: Ctx) => ausfuehren(req, (trx, k) => zahlungsbedingungenListe(trx, k, a.unternehmenId)),
        lieferantenrechnungen: (_: unknown, a: { unternehmenId: string; status?: RechnungStatus }, { req }: Ctx) =>
          ausfuehren(req, (trx, k) => rechnungenListe(trx, k, a.unternehmenId, a.status ? { status: a.status, mitVerworfenen: a.status === "verworfen" } : {})),
        lieferantenrechnung: (_: unknown, a: { unternehmenId: string; id: string }, { req }: Ctx) => ausfuehren(req, (trx, k) => rechnungLesen(trx, k, a.unternehmenId, a.id)),
        geschaeftspartner: (_: unknown, a: { unternehmenId: string; suche?: string; rolle?: "kunde" | "lieferant" }, { req }: Ctx) =>
          ausfuehren(req, async (trx, k) =>
            (await partnerListe(trx, k, a.unternehmenId, { ...(a.suche ? { suche: a.suche } : {}), ...(a.rolle ? { rolle: a.rolle } : {}) })).map((p) => ({ ...p, unternehmenId: a.unternehmenId })),
          ),
        saldo: (_: unknown, a: { unternehmenId: string; kontonummer: string; bis?: string }, { req }: Ctx) =>
          ausfuehren(req, async (trx, k) => {
            const s = await kontoSaldo(trx, k, a.unternehmenId, a.kontonummer, a.bis);
            return { ...s, konto: { ...s.konto, bezeichnung: text(s.konto.bezeichnung) } };
          }),
        buchungen: (_: unknown, a: { unternehmenId: string; status?: "entwurf" | "gebucht" | "storniert"; von?: string; bis?: string; nach?: string; anzahl?: number }, { req }: Ctx) =>
          ausfuehren(req, (trx, k) => buchungenListe(trx, k, a.unternehmenId, a)),
        buchung: (_: unknown, a: { id: string }, { req }: Ctx) => ausfuehren(req, (trx, k) => buchungLesen(trx, k, a.id)),
        saldenliste: (_: unknown, a: { unternehmenId: string; von?: string; bis: string }, { req }: Ctx) =>
          ausfuehren(req, (trx, k) => saldenliste(trx, k, a.unternehmenId, { bis: a.bis, ...(a.von ? { von: a.von } : {}) })),
        kontoauszug: (_: unknown, a: { unternehmenId: string; konto: string; von?: string; bis: string }, { req }: Ctx) =>
          ausfuehren(req, (trx, k) => kontoauszug(trx, k, a.unternehmenId, { konto: a.konto, bis: a.bis, ...(a.von ? { von: a.von } : {}) })),
        bilanz: (_: unknown, a: { unternehmenId: string; stichtag: string }, { req }: Ctx) => ausfuehren(req, (trx, k) => bilanz(trx, k, a.unternehmenId, a.stichtag)),
        erfolgsrechnung: (_: unknown, a: { unternehmenId: string; von: string; bis: string }, { req }: Ctx) =>
          ausfuehren(req, (trx, k) => erfolgsrechnung(trx, k, a.unternehmenId, a.von, a.bis)),
      },
      Buchung: {
        protokoll: (b: { id: string }, _: unknown, { req }: Ctx) => ausfuehren(req, (trx, k) => protokollBuchung(trx, k, b.id)),
      },
      Geschaeftspartner: {
        kontaktpersonen: (p: { id: string; unternehmenId: string }, _: unknown, { req }: Ctx) => ausfuehren(req, (trx, k) => kontaktpersonen(trx, k, p.unternehmenId, p.id)),
      },
    },
  });
}
