import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { gueltigAm } from "../eingabe.js";
import { api, kontoText, type Konto, type Kostenstelle, type MwstCode } from "../api.js";

/** Kontenplan eines Unternehmens, nachschlagbar über die Kontonummer */
export function useKonten(u: string) {
  const q = useQuery({ queryKey: ["konten", u], queryFn: () => api.konten(u), staleTime: 60_000 });
  return useMemo(() => {
    const liste = q.data ?? [];
    const nachNummer = new Map(liste.map((k) => [k.nummer, k]));
    const nachId = new Map(liste.map((k) => [k.id, k]));
    const name = (nummer: string) => {
      const k = nachNummer.get(nummer.trim());
      return k ? kontoText(k) : "";
    };
    return { liste, nachNummer, nachId, name };
  }, [q.data]);
}

/** Kostenstellen eines Unternehmens, nachschlagbar über die Nummer */
export function useKostenstellen(u: string) {
  const q = useQuery({ queryKey: ["kostenstellen", u], queryFn: () => api.kostenstellen(u), staleTime: 60_000 });
  return useMemo(() => {
    const liste = q.data ?? [];
    const nachNummer = new Map(liste.map((k) => [k.nummer, k]));
    const nachId = new Map(liste.map((k) => [k.id, k]));
    return { liste, nachNummer, nachId };
  }, [q.data]);
}

/** Vorschläge beim Erfassen: aktive Kostenstellen; mit «am» nur, was am Buchungsdatum gültig ist (Sprint 12) */
export function KostenstellenListe({ liste, am }: { liste: Kostenstelle[]; am?: string }) {
  return (
    <datalist id="kostenstellen">
      {liste
        .filter((k) => k.aktiv && (!am || gueltigAm(k, am)))
        .map((k) => (
          <option key={k.id} value={k.nummer}>
            {k.bezeichnung}
          </option>
        ))}
    </datalist>
  );
}

/** Vorschläge für Kontonummern (Datalist, gilt für alle Kontofelder mit list="konten") */
export function KontoListe({ konten }: { konten: Konto[] }) {
  return (
    <datalist id="konten">
      {konten
        .filter((k) => !k.gesperrt)
        .map((k) => (
          <option key={k.id} value={k.nummer}>
            {kontoText(k)}
          </option>
        ))}
    </datalist>
  );
}

/** MWST-Codes eines Unternehmens (Stammdaten › Mehrwertsteuer), nachschlagbar über den Code */
export function useMwstCodes(u: string) {
  const q = useQuery({ queryKey: ["mwst-codes", u], queryFn: () => api.mwstCodes(u), staleTime: 60_000 });
  return useMemo(() => {
    const liste = q.data ?? [];
    const nachCode = new Map(liste.map((c) => [c.code, c]));
    const nachId = new Map(liste.map((c) => [c.id, c]));
    return { liste, nachCode, nachId };
  }, [q.data]);
}

/** Ist der Code am Tag wählbar: nicht gesperrt und innerhalb seiner Gültigkeit */
export const mwstCodeGilt = (c: MwstCode, tag: string) => !c.gesperrt && (!c.gueltigVon || c.gueltigVon <= tag) && (!c.gueltigBis || c.gueltigBis >= tag);

/** Vorschläge für MWST-Codes (Datalist, gilt für Felder mit list="mwst-codes"): was am Tag wählbar ist */
export function MwstCodeListe({ liste, tag }: { liste: MwstCode[]; tag: string }) {
  return (
    <datalist id="mwst-codes">
      {liste
        .filter((c) => mwstCodeGilt(c, tag))
        .map((c) => (
          <option key={c.id} value={c.code}>
            {c.bezeichnung}
          </option>
        ))}
    </datalist>
  );
}

/**
 * Einzeilige Erfassung (Soll, Haben, Betrag): Zu welcher der beiden Zeilen gehört der MWST-Code?
 * Steuerbetrag-Codes zur Zeile auf dem Steuerkonto; sonst entscheidet die MWST-Einstellung der Konten («nein»
 * scheidet aus, «ja» geht vor), dann das Erfolgskonto vor dem Bilanzkonto, zuletzt der Typ (Umsatzsteuer im Haben).
 */
export function mwstSeite(soll: Konto, haben: Konto, c: MwstCode): "S" | "H" {
  if (c.betragsart === "steuerbetrag") {
    const steuerkonto = c.vorsteuerKonto ?? c.umsatzsteuerKonto;
    if (haben.nummer === steuerkonto && soll.nummer !== steuerkonto) return "H";
    if (soll.nummer === steuerkonto) return "S";
  }
  const m = (k: Konto) => k.mwst ?? "optional";
  if ((m(soll) === "nein") !== (m(haben) === "nein")) return m(soll) === "nein" ? "H" : "S";
  if ((m(soll) === "ja") !== (m(haben) === "ja")) return m(soll) === "ja" ? "S" : "H";
  const erfolg = (k: Konto) => k.art === "aufwand" || k.art === "ertrag";
  if (erfolg(soll) !== erfolg(haben)) return erfolg(soll) ? "S" : "H";
  return c.typ === "umsatzsteuer" ? "H" : "S";
}
