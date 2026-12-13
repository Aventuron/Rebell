import { Dezimal, betrag, istBetrag, type Betrag } from "./betrag.js";
import { FachFehler } from "./fehler.js";
import type { ZeileEingabe } from "./buchung.js";

export type MwstTyp = "umsatzsteuer" | "vorsteuer" | "bezugsteuer" | "andere";
export type Betragsart = "inklusive" | "exklusive" | "steuerbetrag" | "ohne";

/** Was die Steuerrechnung von einem MWST-Code wissen muss (Stammdaten › Mehrwertsteuer) */
export interface SteuerCode {
  id: string;
  kuerzel: string;
  /** Satz in Prozent, z. B. "8.10" */
  satz: string;
  typ: MwstTyp;
  betragsart: Betragsart;
  /** Hauptbuchkonto, auf das die Steuer gebucht wird */
  kontoId: string | null;
  /** nur Typ bezugsteuer: Vorsteuerkonto der Gegenseite; null: die Gegenseite geht auf das Konto der Zeile */
  gegenkontoId: string | null;
}

/** Erfasste Zeile: «betrag» ist der erfasste Betrag (inklusive oder exklusive Steuer, je nach Betragsart des Codes) */
export interface SteuerEingabe extends ZeileEingabe {
  /** überschreibt den gerechneten Steuerbetrag (z. B. Rappendifferenz zur Rechnung des Lieferanten) */
  mwstBetrag?: string | null;
}

export interface SteuerZeile extends ZeileEingabe {
  /** gebuchter Steuerbetrag der Zeile */
  mwstBetrag?: string | null;
  /** aus Code und Satz gerechneter Steuerbetrag (weicht vom gebuchten ab, wenn er überschrieben wurde) */
  mwstGerechnet?: string | null;
  /** erfasster Betrag der Zeile, bevor die Steuer herausgerechnet oder dazugerechnet wurde */
  mwstEingabe?: string | null;
  /** Steuerzeile: Nummer der Zeile (ab 1), zu der sie gehört */
  mwstBezugZeile?: number | null;
}

/** Satz ohne überflüssige Nullen: "8.10" wird "8.1" */
export function satzAnzeigen(satz: string): string {
  return new Dezimal(satz).toString();
}

/**
 * Rechnet die Steuer aus den MWST-Codes der Zeilen und ergänzt die Steuerzeilen (Sprint 11, Entscheide Reto 13.12.2026).
 *
 * - inklusive: Der erfasste Betrag enthält die Steuer; die Zeile wird netto, die Steuer geht auf das Hauptbuchkonto.
 * - exklusive: Die Steuer kommt zum erfassten Betrag dazu.
 * - steuerbetrag: Die Zeile lautet direkt auf das Hauptbuchkonto des Codes, der ganze Betrag ist Steuer.
 * - ohne: Es wird nichts gerechnet (Saldosteuersatz, frühere Codes).
 * - Typ bezugsteuer: geschuldete Steuer auf der Gegenseite der Zeile im Hauptbuchkonto; die Vorsteuer auf der Seite
 *   der Zeile im Gegenkonto, ohne Gegenkonto auf dem Konto der Zeile selbst.
 *
 * Die Steuer wird je Code und Seite einmal gerechnet: Beträge summieren, einmal auf den Rappen runden, auf die
 * Zeilen verteilen (Entscheid Reto 6.12.2026: Rundung je Beleg und Satz). Die Steuerzeile steht sonst auf derselben
 * Seite wie die Zeile mit dem Code: Skonto, Gutschriften und Korrekturen brauchen so keine Sonderregel.
 * Die Steuerzeilen folgen nach den erfassten Zeilen; deren Nummern bleiben gleich.
 */
export function steuerzeilenRechnen(zeilen: readonly SteuerEingabe[], codes: ReadonlyMap<string, SteuerCode>): SteuerZeile[] {
  const aus: SteuerZeile[] = zeilen.map((z) => ({ ...z }));
  // Gruppen je Code und Seite: Nummern der Zeilen (ab 0)
  const gruppen = new Map<string, number[]>();
  zeilen.forEach((z, i) => {
    if (!z.mwstCodeId) {
      if (z.mwstBetrag != null) throw new FachFehler("ungueltige_eingabe", `Zeile ${i + 1}: Steuerbetrag ohne MWST-Code`);
      return;
    }
    const c = codes.get(z.mwstCodeId);
    if (!c) throw new FachFehler("mwst_code_fremd");
    if (!istBetrag(z.betrag) || !new Dezimal(z.betrag).greaterThan(0)) throw new FachFehler("betrag_ungueltig", String(z.betrag));
    if (z.mwstBetrag != null && (!istBetrag(z.mwstBetrag) || new Dezimal(z.mwstBetrag).lessThan(0))) throw new FachFehler("betrag_ungueltig", `Steuerbetrag ${z.mwstBetrag}`);
    if (c.betragsart === "ohne") {
      if (z.mwstBetrag != null) throw new FachFehler("ungueltige_eingabe", `Zeile ${i + 1}: Code ${c.kuerzel} rechnet keine Steuer`);
      aus[i] = { ...z, mwstBetrag: null };
      return;
    }
    if (c.betragsart === "steuerbetrag") {
      if (z.kontoId !== c.kontoId) throw new FachFehler("mwst_konto_falsch", `Zeile ${i + 1}: Code ${c.kuerzel} bucht direkt auf sein Hauptbuchkonto`);
      if (z.mwstBetrag != null && z.mwstBetrag !== z.betrag) throw new FachFehler("ungueltige_eingabe", `Zeile ${i + 1}: Bei Code ${c.kuerzel} ist der Betrag der Zeile die Steuer`);
      aus[i] = { ...z, mwstBetrag: z.betrag, mwstGerechnet: z.betrag, mwstEingabe: z.betrag };
      return;
    }
    const schluessel = `${c.id}|${z.seite}`;
    gruppen.set(schluessel, [...(gruppen.get(schluessel) ?? []), i]);
  });

  const steuerzeilen: SteuerZeile[] = [];
  for (const nummern of gruppen.values()) {
    const erste = zeilen[nummern[0]!]!;
    const c = codes.get(erste.mwstCodeId!)!;
    const s = new Dezimal(c.satz);
    const anteil = (b: InstanceType<typeof Dezimal>) => (c.betragsart === "inklusive" ? b.times(s).dividedBy(s.plus(100)) : b.times(s).dividedBy(100));
    const summe = nummern.reduce((x, i) => x.plus(zeilen[i]!.betrag), new Dezimal(0));
    const gesamt = new Dezimal(betrag(anteil(summe)));
    // Verteilung auf die Zeilen: je Zeile gerundet, die Rundungsdifferenz trägt die letzte Zeile
    const gerechnet = nummern.map((i) => new Dezimal(betrag(anteil(new Dezimal(zeilen[i]!.betrag)))));
    const rest = gesamt.minus(gerechnet.reduce((x, y) => x.plus(y), new Dezimal(0)));
    gerechnet[gerechnet.length - 1] = gerechnet[gerechnet.length - 1]!.plus(rest);

    let gebucht = new Dezimal(0);
    nummern.forEach((i, j) => {
      const z = zeilen[i]!;
      const steuer = z.mwstBetrag != null ? new Dezimal(z.mwstBetrag) : gerechnet[j]!;
      let netto = new Dezimal(z.betrag);
      if (c.betragsart === "inklusive") netto = netto.minus(steuer);
      else if (c.typ === "bezugsteuer" && !c.gegenkontoId) netto = netto.plus(steuer);
      if (!netto.greaterThan(0)) throw new FachFehler("betrag_ungueltig", `Zeile ${i + 1}: Steuerbetrag ${betrag(steuer)} ist nicht kleiner als der Betrag`);
      aus[i] = { ...z, betrag: betrag(netto), mwstBetrag: betrag(steuer), mwstGerechnet: betrag(gerechnet[j]!), mwstEingabe: z.betrag };
      gebucht = gebucht.plus(steuer);
    });
    if (!gebucht.greaterThan(0)) continue;
    if (!c.kontoId) throw new FachFehler("ungueltige_eingabe", `Code ${c.kuerzel} hat kein Hauptbuchkonto`);
    const steuerzeile = (kontoId: string, seite: "S" | "H", text: string): SteuerZeile => ({
      kontoId, seite, betrag: betrag(gebucht), mwstCodeId: c.id, mwstBezugZeile: nummern[0]! + 1, text,
    });
    const gegenseite = erste.seite === "S" ? "H" : "S";
    if (c.typ === "bezugsteuer") {
      steuerzeilen.push(steuerzeile(c.kontoId, gegenseite, `Bezugsteuer ${c.kuerzel} ${satzAnzeigen(c.satz)}%`));
      if (c.gegenkontoId) steuerzeilen.push(steuerzeile(c.gegenkontoId, erste.seite, `Vorsteuer auf Bezugsteuer ${c.kuerzel} ${satzAnzeigen(c.satz)}%`));
    } else {
      steuerzeilen.push(steuerzeile(c.kontoId, erste.seite, `Steuer ${c.kuerzel} ${satzAnzeigen(c.satz)}%`));
    }
  }
  return [...aus, ...steuerzeilen];
}
