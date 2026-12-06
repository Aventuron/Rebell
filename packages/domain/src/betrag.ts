import { Decimal } from "decimal.js";

/** Beträge sind Zeichenketten mit genau zwei Nachkommastellen ("1234.50"), nie Gleitkommazahlen. */
export type Betrag = string;

const BETRAG = /^-?\d{1,17}\.\d{2}$/;

export const Dezimal = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export function istBetrag(wert: unknown): wert is Betrag {
  return typeof wert === "string" && BETRAG.test(wert);
}

export function betrag(wert: Decimal.Value): Betrag {
  return new Dezimal(wert).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

export function summe(betraege: readonly Betrag[]): Betrag {
  return betrag(betraege.reduce((s, b) => s.plus(b), new Dezimal(0)));
}

export function istPositiv(b: Betrag): boolean {
  return new Dezimal(b).greaterThan(0);
}
