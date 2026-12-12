/**
 * K8 Datenübernahme, Teil 1: Kontenplan und Saldovorträge aus einem Banana-Export (Excel oder Text).
 * Kein Direktimport der Banana-Datei (.ac2), siehe Intent K8.
 *
 * Banana exportiert «Excel» als XML-Tabelle (SpreadsheetML 2003) mit den Blättern Konten, Totalsummen,
 * MWSTCodes und Journal; «Text» als Tabelle mit Tabulator. Vorzeichen in Banana: Soll positiv, Haben negativ.
 */
import { betrag, Dezimal, type Betrag } from "./betrag.js";
import { FachFehler } from "./fehler.js";

export type KontoArt = "aktiv" | "passiv" | "aufwand" | "ertrag";

export interface QuellKonto {
  /** Kontonummer in Banana (auch D1, K3 für Einzelkonten von Kunden und Lieferanten) */
  nummer: string;
  bezeichnung: string;
  /** Basisklasse in Banana: 1 Aktiven, 2 Passiven, 3 Aufwand, 4 Ertrag */
  klasse: 1 | 2 | 3 | 4;
  /** Gruppe, in der Banana das Konto summiert */
  gruppe: string;
  waehrung: string;
  /** Eröffnungssaldo zum Beginn des Geschäftsjahrs, Soll positiv */
  eroeffnung: Betrag;
  /** Saldo zum Zeitpunkt des Exports, Soll positiv */
  saldo: Betrag;
}

export interface QuellExport {
  format: "banana-excel" | "banana-text";
  konten: QuellKonto[];
}

const SPALTEN = {
  nummer: ["Konto", "Account"],
  bezeichnung: ["Beschreibung", "Description"],
  klasse: ["BKlasse", "BClass"],
  gruppe: ["Gr"],
  waehrung: ["Währung", "Currency"],
  eroeffnung: ["Eröffnung", "Opening"],
  saldo: ["Saldo", "Balance"],
} as const;
type Spalte = keyof typeof SPALTEN;
const KOPFNAMEN = new Set<string>(Object.values(SPALTEN).flat());

const entitaeten: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function xmlText(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : entitaeten[e.toLowerCase()]!,
  );
}

/** Zeilen des Blatts «Konten» (bzw. «Accounts») aus einer XML-Tabelle */
function xmlKontenZeilen(xml: string): string[][] {
  const blatt = /<(?:ss:)?Worksheet\b[^>]*\bss:Name="(?:Konten|Accounts)"[^>]*>([\s\S]*?)<\/(?:ss:)?Worksheet>/.exec(xml);
  if (!blatt) throw new FachFehler("export_ungueltig", "Blatt «Konten» fehlt");
  const zeilen: string[][] = [];
  for (const z of blatt[1]!.matchAll(/<(?:ss:)?Row\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:ss:)?Row>)/g)) {
    const werte: string[] = [];
    for (const c of (z[1] ?? "").matchAll(/<(?:ss:)?Cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:ss:)?Cell>)/g)) {
      const index = /\bss:Index="(\d+)"/.exec(c[1]!);
      if (index) while (werte.length < Number(index[1]) - 1) werte.push("");
      const daten = /<(?:ss:)?Data\b[^>]*>([\s\S]*?)<\/(?:ss:)?Data>/.exec(c[2] ?? "");
      werte.push(daten ? xmlText(daten[1]!.replace(/<[^>]+>/g, "")).trim() : "");
    }
    zeilen.push(werte);
  }
  return zeilen;
}

/** Zeilen eines Text-Exports (Tabulator, sonst Semikolon), Anführungszeichen nach RFC 4180 */
function textZeilen(text: string): string[][] {
  const erste = text.split(/\r?\n/, 1)[0] ?? "";
  const trenner = erste.includes("\t") ? "\t" : ";";
  const zeilen: string[][] = [];
  let feld = "";
  let zeile: string[] = [];
  let inAnf = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inAnf) {
      if (ch === '"' && text[i + 1] === '"') (feld += '"'), i++;
      else if (ch === '"') inAnf = false;
      else feld += ch;
    } else if (ch === '"' && feld === "") inAnf = true;
    else if (ch === trenner) zeile.push(feld.trim()), (feld = "");
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      zeile.push(feld.trim());
      zeilen.push(zeile);
      zeile = [];
      feld = "";
    } else feld += ch;
  }
  if (feld || zeile.length) zeile.push(feld.trim()), zeilen.push(zeile);
  return zeilen;
}

function zahl(wert: string | undefined, wo: string): Betrag {
  const w = (wert ?? "").replace(/['’\s]/g, "");
  if (w === "") return "0.00";
  if (!/^-?\d+(\.\d+)?$/.test(w)) throw new FachFehler("export_ungueltig", `${wo}: «${wert}» ist kein Betrag`);
  return betrag(w);
}

/**
 * Liest die Konten (mit Eröffnung und Saldo) aus einem Banana-Export. Gruppen, Totale und
 * Kostenstellen (Nummer beginnt mit «.», «,» oder «;») werden übergangen.
 */
export function bananaExportLesen(inhalt: string): QuellExport {
  const text = inhalt.replace(/^﻿/, "");
  const istXml = /^\s*<\?xml|<(?:ss:)?Workbook\b/.test(text.slice(0, 2000));
  const zeilen = istXml ? xmlKontenZeilen(text) : textZeilen(text);
  const kopfIndex = zeilen.findIndex((z) => (["nummer", "eroeffnung", "gruppe", "klasse"] as Spalte[]).every((s) => SPALTEN[s].some((n) => z.includes(n))));
  if (kopfIndex < 0) throw new FachFehler("export_ungueltig", "Spalten Konto, BKlasse, Gr und Eröffnung nicht gefunden");
  const kopf = zeilen[kopfIndex]!;
  const pos = Object.fromEntries(
    (Object.keys(SPALTEN) as Spalte[]).map((s) => [s, SPALTEN[s].map((n) => kopf.indexOf(n)).find((i) => i >= 0) ?? -1]),
  ) as Record<Spalte, number>;
  const konten: QuellKonto[] = [];
  const gesehen = new Set<string>();
  for (const [i, z] of zeilen.slice(kopfIndex + 1).entries()) {
    const nummer = z[pos.nummer] ?? "";
    if (!nummer || KOPFNAMEN.has(nummer) || /^[.,;]/.test(nummer)) continue;
    const klasse = Number(z[pos.klasse] ?? "");
    if (![1, 2, 3, 4].includes(klasse)) continue;
    if (gesehen.has(nummer)) throw new FachFehler("export_ungueltig", `Konto ${nummer} kommt doppelt vor`);
    gesehen.add(nummer);
    const wo = `Konto ${nummer} (Zeile ${kopfIndex + i + 2})`;
    konten.push({
      nummer,
      bezeichnung: z[pos.bezeichnung] ?? "",
      klasse: klasse as QuellKonto["klasse"],
      gruppe: z[pos.gruppe] ?? "",
      waehrung: (pos.waehrung >= 0 && z[pos.waehrung]) || "CHF",
      eroeffnung: zahl(z[pos.eroeffnung], wo),
      saldo: pos.saldo >= 0 ? zahl(z[pos.saldo], wo) : "0.00",
    });
  }
  if (konten.length === 0) throw new FachFehler("export_ungueltig", "keine Konten gefunden");
  return { format: istXml ? "banana-excel" : "banana-text", konten };
}

// ---------------------------------------------------------------------------
// Zuordnung zum KMU-Kontenrahmen
// ---------------------------------------------------------------------------
export interface ZielKonto {
  nummer: string;
  bezeichnung: string;
  art: KontoArt;
  gruppe: string | null;
  sammelkonto: "debitoren" | "kreditoren" | null;
  /** true: Standard-Sammelkonto seiner Art im Unternehmen (Sprint 9) */
  sammelkontoStandard?: boolean;
  /** true: gibt es im Unternehmen schon; false: nur in der Vorlage */
  vorhanden: boolean;
}

export type Aktion = "gleich" | "anlegen" | "sammelkonto" | "zuordnen" | "weglassen";

export interface Zuordnung {
  quelle: QuellKonto;
  aktion: Aktion;
  /** Konto in Rebell (leer bei «weglassen») */
  ziel: string | null;
  art: KontoArt;
  gruppe: string | null;
  /** Gesetzt, wenn die Zuordnung unklar ist; die Übernahme verlangt dann einen Entscheid */
  rueckfrage: string | null;
}

/** Entscheid des Benutzers zu einem Konto aus der Quelle */
export type Entscheid = { aktion: "anlegen"; gruppe?: string } | { aktion: "zuordnen"; ziel: string } | { aktion: "weglassen" };

const ART: Record<QuellKonto["klasse"], KontoArt> = { 1: "aktiv", 2: "passiv", 3: "aufwand", 4: "ertrag" };
const gruppenCode = (g: string | null) => (g ?? "").split(" ")[0] ?? "";
const istBilanz = (a: KontoArt) => a === "aktiv" || a === "passiv";

/**
 * Gruppe der Vorlage für ein neues Konto: die Gruppe aus Banana, wenn es sie im KMU-Kontenrahmen gibt,
 * sonst die Gruppe mit den ersten Ziffern der Kontonummer (Bilanz drei, Erfolgsrechnung zwei). Sonst keine.
 */
function gruppeFuer(q: QuellKonto, ziele: ZielKonto[]): string | null {
  const art = ART[q.klasse];
  const mitCode = (code: string) => ziele.find((z) => z.gruppe && gruppenCode(z.gruppe) === code && z.art === art)?.gruppe ?? null;
  return (q.gruppe ? mitCode(q.gruppe) : null) ?? mitCode(q.nummer.slice(0, istBilanz(art) ? 3 : 2));
}

/**
 * Schlägt für jedes Konto der Quelle ein Konto in Rebell vor. Sicher sind: gleiche Nummer und Art
 * (bei Bilanzkonten auch gleiche Gruppe), Einzelkonten von Kunden und Lieferanten auf das Sammelkonto,
 * neue Konten in einer eindeutig bestimmbaren Gruppe. Alles andere wird zur Rückfrage.
 */
export function zuordnungVorschlagen(quelle: QuellKonto[], ziele: ZielKonto[], entscheide: Record<string, Entscheid> = {}): Zuordnung[] {
  const nachNummer = new Map(ziele.map((z) => [z.nummer, z]));
  // Einzelkonten gehen auf das Standard-Sammelkonto der Art; ohne Standard auf ein vorhandenes, sonst auf jenes der Vorlage
  const sammel = (s: "debitoren" | "kreditoren") =>
    ziele.find((z) => z.sammelkonto === s && z.vorhanden && z.sammelkontoStandard) ?? ziele.find((z) => z.sammelkonto === s && z.vorhanden) ?? ziele.find((z) => z.sammelkonto === s);
  return quelle.map((q): Zuordnung => {
    const art = ART[q.klasse];
    const e = entscheide[q.nummer];
    if (e?.aktion === "weglassen") {
      return { quelle: q, aktion: "weglassen", ziel: null, art, gruppe: null, rueckfrage: new Dezimal(q.eroeffnung).isZero() ? null : "Konto mit Eröffnungssaldo kann nicht weggelassen werden" };
    }
    if (e?.aktion === "zuordnen") {
      const z = nachNummer.get(e.ziel);
      if (!z) return { quelle: q, aktion: "zuordnen", ziel: e.ziel, art, gruppe: null, rueckfrage: `Konto ${e.ziel} gibt es im KMU-Kontenrahmen nicht` };
      const rueckfrage = istBilanz(z.art) !== istBilanz(art) ? `Konto ${e.ziel} ist ${z.art}, in Banana ${art}` : null;
      return { quelle: q, aktion: "zuordnen", ziel: z.nummer, art: z.art, gruppe: z.gruppe, rueckfrage };
    }
    if (e?.aktion === "anlegen") {
      const gibtEs = nachNummer.get(q.nummer);
      if (gibtEs) {
        // schon im Unternehmen oder in der Vorlage: dasselbe Konto, sofern die Art passt
        const rueckfrage = gibtEs.art === art ? null : `Konto ${q.nummer} gibt es schon als ${gibtEs.art}: einem anderen Konto zuordnen`;
        return { quelle: q, aktion: "gleich", ziel: gibtEs.nummer, art: gibtEs.art, gruppe: gibtEs.gruppe, rueckfrage };
      }
      const gruppe = e.gruppe ?? gruppeFuer(q, ziele);
      const rueckfrage = !/^\d{3,6}$/.test(q.nummer) ? "Nummer passt nicht (3 bis 6 Ziffern): einem Konto zuordnen" : gruppe ? null : "Gruppe angeben";
      return { quelle: q, aktion: "anlegen", ziel: q.nummer, art, gruppe, rueckfrage };
    }

    // Vorschlag ohne Entscheid
    if (!/^\d+$/.test(q.nummer)) {
      if (q.klasse === 1 || q.klasse === 2) {
        const s = sammel(q.klasse === 1 ? "debitoren" : "kreditoren");
        if (s) return { quelle: q, aktion: "sammelkonto", ziel: s.nummer, art: s.art, gruppe: s.gruppe, rueckfrage: null };
      }
      return { quelle: q, aktion: "zuordnen", ziel: null, art, gruppe: null, rueckfrage: "Konto ohne Nummer: einem Konto zuordnen" };
    }
    const gleich = nachNummer.get(q.nummer);
    if (gleich) {
      let rueckfrage: string | null = null;
      if (gleich.art !== art) rueckfrage = `In Banana ${art}, im KMU-Kontenrahmen ${gleich.art} («${gleich.bezeichnung}»)`;
      else if (istBilanz(art) && q.gruppe && gleich.gruppe && /^\d+$/.test(q.gruppe) && gruppenCode(gleich.gruppe).slice(0, 2) !== q.gruppe.slice(0, 2)) {
        rueckfrage = `In Banana Gruppe ${q.gruppe}, im KMU-Kontenrahmen ${gleich.gruppe} («${gleich.bezeichnung}»)`;
      }
      return { quelle: q, aktion: "gleich", ziel: gleich.nummer, art: gleich.art, gruppe: gleich.gruppe, rueckfrage };
    }
    const gruppe = gruppeFuer(q, ziele);
    const rueckfrage = !/^\d{3,6}$/.test(q.nummer)
      ? "Nummer passt nicht (3 bis 6 Ziffern): einem Konto zuordnen"
      : gruppe
        ? null
        : "Keine passende Gruppe im KMU-Kontenrahmen: Gruppe angeben oder zuordnen";
    return { quelle: q, aktion: "anlegen", ziel: q.nummer, art, gruppe, rueckfrage };
  });
}

// ---------------------------------------------------------------------------
// Saldovorträge und Abstimmung
// ---------------------------------------------------------------------------
export interface Vortrag {
  zeilen: { nummer: string; seite: "S" | "H"; betrag: Betrag }[];
  summeSoll: Betrag;
  summeHaben: Betrag;
  /** Soll minus Haben; muss null sein */
  differenz: Betrag;
}

/** Saldovorträge je Konto in Rebell aus den Eröffnungssalden der Quelle (nur Bilanzkonten) */
export function saldovortrag(zuordnung: Zuordnung[]): Vortrag {
  const je = new Map<string, InstanceType<typeof Dezimal>>();
  for (const z of zuordnung) {
    if (!z.ziel || z.aktion === "weglassen" || z.quelle.klasse > 2) continue;
    je.set(z.ziel, (je.get(z.ziel) ?? new Dezimal(0)).plus(z.quelle.eroeffnung));
  }
  const zeilen: Vortrag["zeilen"] = [];
  let soll = new Dezimal(0);
  let haben = new Dezimal(0);
  for (const [nummer, s] of [...je].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (s.isZero()) continue;
    if (s.greaterThan(0)) (soll = soll.plus(s)), zeilen.push({ nummer, seite: "S", betrag: betrag(s) });
    else (haben = haben.plus(s.negated())), zeilen.push({ nummer, seite: "H", betrag: betrag(s.negated()) });
  }
  return { zeilen, summeSoll: betrag(soll), summeHaben: betrag(haben), differenz: betrag(soll.minus(haben)) };
}

export interface AbstimmungKonto {
  nummer: string;
  /** Konten der Quelle, die in dieses Konto fliessen */
  quellKonten: string[];
  /** Eröffnung laut Quelle, Soll positiv */
  quelle: Betrag;
  /** Saldo in Rebell zum Beginn des Geschäftsjahrs, Soll positiv */
  rebell: Betrag;
  differenz: Betrag;
}

/** Vergleicht je Konto in Rebell die Eröffnung der Quelle mit dem Saldo in Rebell. */
export function abstimmen(zuordnung: Zuordnung[], rebellSaldo: (nummer: string) => Betrag): { konten: AbstimmungKonto[]; differenzen: number } {
  const je = new Map<string, { quelle: InstanceType<typeof Dezimal>; quellKonten: string[] }>();
  for (const z of zuordnung) {
    if (!z.ziel || z.aktion === "weglassen" || z.quelle.klasse > 2) continue;
    const e = je.get(z.ziel) ?? { quelle: new Dezimal(0), quellKonten: [] };
    e.quelle = e.quelle.plus(z.quelle.eroeffnung);
    e.quellKonten.push(z.quelle.nummer);
    je.set(z.ziel, e);
  }
  const konten = [...je]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([nummer, e]) => {
      const rebell = rebellSaldo(nummer);
      return { nummer, quellKonten: e.quellKonten, quelle: betrag(e.quelle), rebell, differenz: betrag(new Dezimal(rebell).minus(e.quelle)) };
    });
  return { konten, differenzen: konten.filter((k) => k.differenz !== "0.00").length };
}
