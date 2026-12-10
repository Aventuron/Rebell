import { Dezimal } from "./betrag.js";
import { FachFehler } from "./fehler.js";

/**
 * Zahlungsbedingungen (F10, aus Retos früherem Schema Buha): Tage netto, bis zu zwei Skontostufen, Vorauszahlung,
 * Raten. Die Datenbank prüft dieselben Regeln noch einmal (Checks und rebell.raten_pruefen).
 */
export interface ZahlungsbedingungEingabe {
  kuerzel: string;
  bezeichnung: string;
  tageNetto: number;
  /** höchstens zwei Stufen, Stufe 2 später und mit kleinerem Satz */
  skonto?: { tage: number; prozent: string }[];
  vorauszahlung?: boolean;
  /** Summe genau 100 %, Fälligkeiten aufsteigend */
  raten?: { prozent: string; tage: number }[];
}

const PROZENT = /^\d{1,3}(\.\d{1,2})?$/;
const ungueltig = (detail: string) => new FachFehler("zahlungsbedingung_ungueltig", detail);

export function pruefeZahlungsbedingung(e: ZahlungsbedingungEingabe): void {
  const skonto = e.skonto ?? [];
  if (skonto.length > 2) throw ungueltig("höchstens zwei Skontostufen");
  for (const s of skonto) {
    if (!PROZENT.test(s.prozent) || !new Dezimal(s.prozent).greaterThan(0) || !new Dezimal(s.prozent).lessThan(100)) {
      throw ungueltig(`Skonto ${s.prozent} %: zwischen 0 und 100 %`);
    }
    if (s.tage < 0 || s.tage > e.tageNetto) throw ungueltig(`Skonto nach ${s.tage} Tagen: innerhalb der Zahlungsfrist`);
  }
  const [s1, s2] = skonto;
  if (s1 && s2 && (s2.tage <= s1.tage || !new Dezimal(s2.prozent).lessThan(s1.prozent))) {
    throw ungueltig("Skonto Stufe 2: später als Stufe 1 und mit kleinerem Satz");
  }
  if (e.vorauszahlung && (e.tageNetto !== 0 || skonto.length)) throw ungueltig("Vorauszahlung: sofort fällig, ohne Skonto");
  const raten = e.raten ?? [];
  if (raten.length > 12) throw ungueltig("höchstens 12 Raten");
  if (raten.length) {
    let summe = new Dezimal(0);
    let vorher = -1;
    for (const r of raten) {
      if (!PROZENT.test(r.prozent) || !new Dezimal(r.prozent).greaterThan(0)) throw ungueltig(`Rate ${r.prozent} %`);
      if (r.tage <= vorher) throw ungueltig("Fälligkeiten der Raten aufsteigend");
      vorher = r.tage;
      summe = summe.plus(r.prozent);
    }
    if (!summe.equals(100)) throw ungueltig(`Raten ergeben ${summe.toFixed(2)} % statt 100 %`);
  }
}
