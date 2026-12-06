import { Dezimal, betrag, type Betrag } from "./betrag.js";

export interface MwstPosition {
  /** Satz in Prozent, z. B. "8.1" */
  satz: string;
  /** Betrag der Position, inklusive oder exklusive MWST je nach `inklusive` */
  betrag: Betrag;
}

export interface MwstErgebnis {
  satz: string;
  basis: Betrag;
  steuer: Betrag;
}

/**
 * MWST pro Beleg und Steuersatz (Entscheid Reto, 6.12.2026): Positionen mit gleichem Satz
 * werden zuerst summiert, die Steuer wird einmal pro Satz auf den Rappen gerundet.
 */
export function mwstProBelegUndSatz(positionen: readonly MwstPosition[], inklusive: boolean): MwstErgebnis[] {
  const nachSatz = new Map<string, InstanceType<typeof Dezimal>>();
  for (const p of positionen) {
    const schluessel = new Dezimal(p.satz).toString();
    nachSatz.set(schluessel, (nachSatz.get(schluessel) ?? new Dezimal(0)).plus(p.betrag));
  }
  return [...nachSatz.entries()].map(([satz, summe]) => {
    const s = new Dezimal(satz).dividedBy(100);
    const steuer = inklusive ? summe.times(s).dividedBy(s.plus(1)) : summe.times(s);
    const steuerGerundet = betrag(steuer);
    return {
      satz,
      basis: inklusive ? betrag(summe.minus(steuerGerundet)) : betrag(summe),
      steuer: steuerGerundet,
    };
  });
}
