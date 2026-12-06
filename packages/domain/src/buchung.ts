import { Dezimal, istBetrag, istPositiv, summe, type Betrag } from "./betrag.js";
import { FachFehler } from "./fehler.js";

export type Seite = "S" | "H";

export interface ZeileEingabe {
  kontoId: string;
  seite: Seite;
  betrag: Betrag;
  mwstCodeId?: string | null;
  text?: string | null;
  /** F7: Kostenstelle und Geschäftspartner der Zeile (optional; Pflicht-Kostenstelle prüft die Datenbank beim Buchen) */
  kostenstelleId?: string | null;
  geschaeftspartnerId?: string | null;
}

/** Prüft eine Buchung vor dem Buchen. Die Datenbank prüft dasselbe noch einmal. */
export function pruefeBetraege(zeilen: readonly ZeileEingabe[]): void {
  for (const z of zeilen) {
    if (!istBetrag(z.betrag) || !istPositiv(z.betrag)) throw new FachFehler("betrag_ungueltig", String(z.betrag));
  }
}

export function pruefeAusgeglichen(zeilen: readonly ZeileEingabe[]): void {
  if (zeilen.length < 2) throw new FachFehler("zu_wenig_zeilen");
  pruefeBetraege(zeilen);
  const soll = summe(zeilen.filter((z) => z.seite === "S").map((z) => z.betrag));
  const haben = summe(zeilen.filter((z) => z.seite === "H").map((z) => z.betrag));
  if (!new Dezimal(soll).equals(haben)) throw new FachFehler("soll_ungleich_haben", `Soll ${soll}, Haben ${haben}`);
}

/** Gegenbuchung für ein Storno: gleiche Konten und Beträge, Seiten vertauscht. */
export function stornoZeilen<T extends { seite: Seite }>(zeilen: readonly T[]): T[] {
  return zeilen.map((z) => ({ ...z, seite: z.seite === "S" ? "H" : "S" }));
}
