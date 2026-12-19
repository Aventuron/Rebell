import { Dezimal, betrag, type Betrag } from "./betrag.js";

/**
 * F8 Saldenliste, Bilanz und Erfolgsrechnung.
 * Gliederung (Entscheid Reto, 6.12.2026): Mindestgliederung nach OR Art. 959a (Bilanz) und 959b Abs. 2
 * (Erfolgsrechnung, Gesamtkostenverfahren) als Standard; Detail nach den Gruppen des KMU-Kontenrahmens umschaltbar.
 * Die Zuordnung der Konten folgt den Nummernbereichen des KMU-Kontenrahmens.
 */

export interface KontoSaldo {
  nummer: string;
  bezeichnung: string;
  art: "aktiv" | "passiv" | "aufwand" | "ertrag";
  gruppe: string | null;
  soll: Betrag;
  haben: Betrag;
}

type Stelle = { abschnitt: string; position: string };

/** Abschnitte und Positionen in der Reihenfolge des Gesetzes */
export const BILANZ_AKTIVEN: { abschnitt: string; positionen: string[] }[] = [
  {
    abschnitt: "Umlaufvermögen",
    positionen: [
      "Flüssige Mittel und kurzfristig gehaltene Aktiven mit Börsenkurs",
      "Forderungen aus Lieferungen und Leistungen",
      "Übrige kurzfristige Forderungen",
      "Vorräte und nicht fakturierte Dienstleistungen",
      "Aktive Rechnungsabgrenzungen",
    ],
  },
  {
    abschnitt: "Anlagevermögen",
    positionen: ["Finanzanlagen", "Beteiligungen", "Sachanlagen", "Immaterielle Werte", "Nicht einbezahltes Grund-, Gesellschafter- oder Stiftungskapital"],
  },
];

export const BILANZ_PASSIVEN: { abschnitt: string; positionen: string[] }[] = [
  {
    abschnitt: "Kurzfristiges Fremdkapital",
    positionen: [
      "Verbindlichkeiten aus Lieferungen und Leistungen",
      "Kurzfristige verzinsliche Verbindlichkeiten",
      "Übrige kurzfristige Verbindlichkeiten",
      "Passive Rechnungsabgrenzungen",
    ],
  },
  {
    abschnitt: "Langfristiges Fremdkapital",
    positionen: ["Langfristige verzinsliche Verbindlichkeiten", "Übrige langfristige Verbindlichkeiten", "Rückstellungen sowie vom Gesetz vorgesehene ähnliche Positionen"],
  },
  {
    abschnitt: "Eigenkapital",
    positionen: [
      "Grund-, Gesellschafter- oder Stiftungskapital",
      "Gesetzliche Kapitalreserve",
      "Gesetzliche Gewinnreserve",
      "Freiwillige Gewinnreserven oder kumulierte Verluste",
      "Eigene Kapitalanteile (Minusposten)",
    ],
  },
];

export const ER_POSITIONEN = [
  "Nettoerlöse aus Lieferungen und Leistungen",
  "Bestandesänderungen an unfertigen und fertigen Erzeugnissen sowie an nicht fakturierten Dienstleistungen",
  "Materialaufwand",
  "Personalaufwand",
  "Übriger betrieblicher Aufwand",
  "Abschreibungen und Wertberichtigungen auf Positionen des Anlagevermögens",
  "Finanzaufwand und Finanzertrag",
  "Betrieblicher Nebenerfolg",
  "Betriebsfremder Aufwand und betriebsfremder Ertrag",
  "Ausserordentlicher, einmaliger oder periodenfremder Aufwand und Ertrag",
  "Direkte Steuern",
];

/** Vierstellige Kennzahl des Kontos für die Bereiche (z. B. "10200" → 1020, "102" → 1020) */
function kennzahl(nummer: string): number {
  return Number(nummer.slice(0, 4).padEnd(4, "0"));
}

const bereich = (n: number, tabelle: [number, number, string][]) => tabelle.find(([von, bis]) => n >= von && n <= bis)?.[2];

const AKTIV: [number, number, string][] = [
  [1000, 1099, "Flüssige Mittel und kurzfristig gehaltene Aktiven mit Börsenkurs"],
  [1100, 1139, "Forderungen aus Lieferungen und Leistungen"],
  [1140, 1199, "Übrige kurzfristige Forderungen"],
  [1200, 1299, "Vorräte und nicht fakturierte Dienstleistungen"],
  [1300, 1399, "Aktive Rechnungsabgrenzungen"],
  [1400, 1479, "Finanzanlagen"],
  [1480, 1499, "Beteiligungen"],
  [1500, 1699, "Sachanlagen"],
  [1700, 1799, "Immaterielle Werte"],
  [1800, 1899, "Nicht einbezahltes Grund-, Gesellschafter- oder Stiftungskapital"],
];

const PASSIV: [number, number, string][] = [
  [2000, 2099, "Verbindlichkeiten aus Lieferungen und Leistungen"],
  [2100, 2199, "Kurzfristige verzinsliche Verbindlichkeiten"],
  [2200, 2299, "Übrige kurzfristige Verbindlichkeiten"],
  [2300, 2399, "Passive Rechnungsabgrenzungen"],
  [2400, 2499, "Langfristige verzinsliche Verbindlichkeiten"],
  [2500, 2599, "Übrige langfristige Verbindlichkeiten"],
  [2600, 2799, "Rückstellungen sowie vom Gesetz vorgesehene ähnliche Positionen"],
  [2800, 2899, "Grund-, Gesellschafter- oder Stiftungskapital"],
  [2900, 2949, "Gesetzliche Kapitalreserve"],
  [2950, 2959, "Gesetzliche Gewinnreserve"],
  [2960, 2979, "Freiwillige Gewinnreserven oder kumulierte Verluste"],
  [2980, 2999, "Eigene Kapitalanteile (Minusposten)"],
];

const ERFOLG: [number, number, string][] = [
  [3000, 3899, ER_POSITIONEN[0]!],
  [3900, 3999, ER_POSITIONEN[1]!],
  [4000, 4999, ER_POSITIONEN[2]!],
  [5000, 5999, ER_POSITIONEN[3]!],
  [6000, 6799, ER_POSITIONEN[4]!],
  [6800, 6899, ER_POSITIONEN[5]!],
  [6900, 6999, ER_POSITIONEN[6]!],
  [7000, 7999, ER_POSITIONEN[7]!],
  [8000, 8499, ER_POSITIONEN[8]!],
  [8500, 8899, ER_POSITIONEN[9]!],
  [8900, 8999, ER_POSITIONEN[10]!],
];

/** Stelle eines Kontos in Bilanz oder Erfolgsrechnung; null für Abschlusskonten (9xxx) */
export function stelle(k: Pick<KontoSaldo, "nummer" | "art">, einzelfirma = false): Stelle | null {
  const n = kennzahl(k.nummer);
  if (k.art === "aktiv" || k.art === "passiv") {
    const pos = n < 2000 ? bereich(n, AKTIV) : bereich(n, PASSIV);
    if (!pos) return null;
    // Einzelfirma: Eigenkapital und Privat zusammen als Eigenkapital
    if (einzelfirma && n >= 2800 && n <= 2999) return { abschnitt: "Eigenkapital", position: "Eigenkapital" };
    const abschnitt = [...BILANZ_AKTIVEN, ...BILANZ_PASSIVEN].find((a) => a.positionen.includes(pos))!.abschnitt;
    return { abschnitt, position: pos };
  }
  const pos = bereich(n, ERFOLG);
  return pos ? { abschnitt: "Erfolgsrechnung", position: pos } : null;
}

// ---------------------------------------------------------------------------
// Zusammenstellen
// ---------------------------------------------------------------------------
export interface BerichtKonto {
  nummer: string;
  bezeichnung: string;
  betrag: Betrag;
}
export interface BerichtGruppe {
  gruppe: string;
  betrag: Betrag;
  konten: BerichtKonto[];
}
export interface BerichtPosition {
  position: string;
  betrag: Betrag;
  gruppen: BerichtGruppe[];
}
export interface BerichtAbschnitt {
  abschnitt: string;
  betrag: Betrag;
  positionen: BerichtPosition[];
}

const D = (b: Betrag) => new Dezimal(b);
const summeVon = (xs: Betrag[]) => betrag(xs.reduce((s, x) => s.plus(x), new Dezimal(0)));

/** Saldo aus Sicht der Seite: Aktiven und Aufwand Soll minus Haben, Passiven und Ertrag Haben minus Soll */
export function saldo(k: KontoSaldo): Betrag {
  return k.art === "aktiv" || k.art === "aufwand" ? betrag(D(k.soll).minus(k.haben)) : betrag(D(k.haben).minus(k.soll));
}

/** Erfolgswirkung: Ertrag positiv, Aufwand negativ */
export function erfolg(k: KontoSaldo): Betrag {
  return betrag(D(k.haben).minus(k.soll));
}

function gliedern(
  vorlage: { abschnitt: string; positionen: string[] }[],
  eintraege: { stelle: Stelle; gruppe: string; konto: BerichtKonto }[],
): BerichtAbschnitt[] {
  return vorlage.map((a) => {
    const positionen = a.positionen
      .map((p) => {
        const hier = eintraege.filter((e) => e.stelle.abschnitt === a.abschnitt && e.stelle.position === p);
        const gruppenNamen = [...new Set(hier.map((e) => e.gruppe))];
        const gruppen = gruppenNamen.map((g) => {
          const konten = hier.filter((e) => e.gruppe === g).map((e) => e.konto);
          return { gruppe: g, betrag: summeVon(konten.map((k) => k.betrag)), konten };
        });
        return { position: p, betrag: summeVon(gruppen.map((g) => g.betrag)), gruppen };
      })
      .filter((p) => p.gruppen.length > 0);
    return { abschnitt: a.abschnitt, betrag: summeVon(positionen.map((p) => p.betrag)), positionen };
  });
}

export interface Bilanz {
  aktiven: BerichtAbschnitt[];
  passiven: BerichtAbschnitt[];
  summeAktiven: Betrag;
  summePassiven: Betrag;
  /** Gewinn (positiv) oder Verlust (negativ) aus noch nicht abgeschlossenen Erfolgskonten */
  gewinnLaufend: Betrag;
  gewinnVorjahre: Betrag;
  /** Konten, die keiner Position zugeordnet werden konnten (sollte leer sein) */
  nichtZugeordnet: BerichtKonto[];
}

/**
 * Bilanz zu einem Stichtag. Die Erfolgskonten sind noch nicht abgeschlossen: ihr Saldo erscheint als
 * Jahresgewinn oder -verlust im Eigenkapital (laufendes Geschäftsjahr und nicht abgeschlossene Vorjahre getrennt).
 * Damit gilt Aktiven = Passiven, solange jede Buchung ausgeglichen ist.
 */
export function bilanzErstellen(
  bestand: KontoSaldo[],
  ergebnis: { laufend: Betrag; vorjahre: Betrag },
  einzelfirma = false,
): Bilanz {
  const eintraege: { stelle: Stelle; gruppe: string; konto: BerichtKonto; seite: "A" | "P" }[] = [];
  const nichtZugeordnet: BerichtKonto[] = [];
  for (const k of bestand) {
    if (k.art !== "aktiv" && k.art !== "passiv") continue;
    const s = stelle(k, einzelfirma);
    const konto = { nummer: k.nummer, bezeichnung: k.bezeichnung, betrag: saldo(k) };
    if (konto.betrag === "0.00") continue;
    if (!s) {
      nichtZugeordnet.push(konto);
      continue;
    }
    // Ein Aktivkonto im Passivbereich (oder umgekehrt) zählt mit umgekehrtem Vorzeichen auf der Seite seines Bereichs
    const seite = kennzahl(k.nummer) < 2000 ? "A" : "P";
    const b = (seite === "A") === (k.art === "aktiv") ? konto.betrag : betrag(D(konto.betrag).negated());
    eintraege.push({ stelle: s, gruppe: k.gruppe ?? "Ohne Gruppe", konto: { ...konto, betrag: b }, seite });
  }
  const ekPosition = einzelfirma ? "Eigenkapital" : "Freiwillige Gewinnreserven oder kumulierte Verluste";
  const ekGruppe = "Ergebnis (Erfolgskonten noch nicht abgeschlossen)";
  if (ergebnis.vorjahre !== "0.00") {
    eintraege.push({
      stelle: { abschnitt: "Eigenkapital", position: ekPosition }, gruppe: ekGruppe, seite: "P",
      konto: { nummer: "", bezeichnung: "Gewinn oder Verlust nicht abgeschlossener Vorjahre", betrag: ergebnis.vorjahre },
    });
  }
  if (ergebnis.laufend !== "0.00") {
    eintraege.push({
      stelle: { abschnitt: "Eigenkapital", position: ekPosition }, gruppe: ekGruppe, seite: "P",
      konto: { nummer: "", bezeichnung: "Jahresgewinn oder Jahresverlust (laufendes Geschäftsjahr)", betrag: ergebnis.laufend },
    });
  }
  const passivVorlage = einzelfirma
    ? BILANZ_PASSIVEN.map((a) => (a.abschnitt === "Eigenkapital" ? { abschnitt: "Eigenkapital", positionen: ["Eigenkapital"] } : a))
    : BILANZ_PASSIVEN;
  const aktiven = gliedern(BILANZ_AKTIVEN, eintraege.filter((e) => e.seite === "A"));
  const passiven = gliedern(passivVorlage, eintraege.filter((e) => e.seite === "P"));
  return {
    aktiven,
    passiven,
    summeAktiven: summeVon(aktiven.map((a) => a.betrag)),
    summePassiven: summeVon(passiven.map((a) => a.betrag)),
    gewinnLaufend: ergebnis.laufend,
    gewinnVorjahre: ergebnis.vorjahre,
    nichtZugeordnet,
  };
}

export interface Erfolgsrechnung {
  positionen: BerichtPosition[];
  /** Jahresgewinn (positiv) oder Jahresverlust (negativ) */
  ergebnis: Betrag;
  nichtZugeordnet: BerichtKonto[];
}

/** Erfolgsrechnung im Gesamtkostenverfahren; Beträge als Erfolgswirkung (Ertrag positiv, Aufwand negativ) */
export function erfolgsrechnungErstellen(bewegung: KontoSaldo[]): Erfolgsrechnung {
  const eintraege: { stelle: Stelle; gruppe: string; konto: BerichtKonto }[] = [];
  const nichtZugeordnet: BerichtKonto[] = [];
  for (const k of bewegung) {
    if (k.art !== "aufwand" && k.art !== "ertrag") continue;
    const konto = { nummer: k.nummer, bezeichnung: k.bezeichnung, betrag: erfolg(k) };
    if (konto.betrag === "0.00") continue;
    const s = stelle(k);
    if (!s) nichtZugeordnet.push(konto);
    else eintraege.push({ stelle: s, gruppe: k.gruppe ?? "Ohne Gruppe", konto });
  }
  const [abschnitt] = gliedern([{ abschnitt: "Erfolgsrechnung", positionen: ER_POSITIONEN }], eintraege);
  const alle = [...abschnitt!.positionen.map((p) => p.betrag), ...nichtZugeordnet.map((k) => k.betrag)];
  return { positionen: abschnitt!.positionen, ergebnis: summeVon(alle), nichtZugeordnet };
}

/** Summe der Erfolgswirkung aller Erfolgskonten (für das Ergebnis in der Bilanz) */
export function ergebnisAus(bewegung: KontoSaldo[]): Betrag {
  return summeVon(bewegung.filter((k) => k.art === "aufwand" || k.art === "ertrag").map(erfolg));
}

export interface SaldenlisteZeile extends KontoSaldo {
  /** Soll minus Haben */
  saldo: Betrag;
}

export function saldenlisteErstellen(bewegung: KontoSaldo[]): { zeilen: SaldenlisteZeile[]; summeSoll: Betrag; summeHaben: Betrag; summeSaldo: Betrag } {
  const zeilen = bewegung
    .filter((k) => k.soll !== "0.00" || k.haben !== "0.00")
    .map((k) => ({ ...k, saldo: betrag(D(k.soll).minus(k.haben)) }))
    .sort((a, b) => a.nummer.localeCompare(b.nummer));
  return {
    zeilen,
    summeSoll: summeVon(zeilen.map((z) => z.soll)),
    summeHaben: summeVon(zeilen.map((z) => z.haben)),
    summeSaldo: summeVon(zeilen.map((z) => z.saldo)),
  };
}

/**
 * Sprint 15: Kontoauszug (Kontoblatt des Hauptbuchs). Eine Zeile je Buchungszeile des Kontos,
 * mit laufendem Saldo. Saldo wie in der Saldenliste: Soll minus Haben.
 */
export interface KontoauszugBewegung {
  buchungId: string;
  datum: string;
  belegnummer: string | null;
  /** Zeilentext, sonst Buchungstext */
  text: string;
  /** Gegenkonto, wenn die Gegenseite der Buchung genau ein Konto nennt; sonst null («diverse») */
  gegenkonto: { nummer: string; bezeichnung: string } | null;
  mwstCode: string | null;
  kostenstelle: { nummer: string; bezeichnung: string } | null;
  seite: "S" | "H";
  betrag: Betrag;
  /** die Buchung wurde storniert */
  storniert: boolean;
  /** die Buchung ist die Stornobuchung einer anderen */
  storno: boolean;
}

export interface KontoauszugZeile extends Omit<KontoauszugBewegung, "seite" | "betrag"> {
  soll: Betrag | null;
  haben: Betrag | null;
  /** Saldo nach dieser Zeile */
  saldo: Betrag;
}

export function kontoauszugErstellen(anfangssaldo: Betrag, bewegungen: KontoauszugBewegung[]): { anfangssaldo: Betrag; zeilen: KontoauszugZeile[]; summeSoll: Betrag; summeHaben: Betrag; umsatz: Betrag; endsaldo: Betrag } {
  let lauf = D(anfangssaldo);
  let soll = new Dezimal(0);
  let haben = new Dezimal(0);
  const zeilen = bewegungen.map(({ seite, betrag: b, ...z }) => {
    if (seite === "S") soll = soll.plus(b);
    else haben = haben.plus(b);
    lauf = seite === "S" ? lauf.plus(b) : lauf.minus(b);
    return { ...z, soll: seite === "S" ? betrag(b) : null, haben: seite === "H" ? betrag(b) : null, saldo: betrag(lauf) };
  });
  return { anfangssaldo: betrag(anfangssaldo), zeilen, summeSoll: betrag(soll), summeHaben: betrag(haben), umsatz: betrag(soll.minus(haben)), endsaldo: betrag(lauf) };
}
