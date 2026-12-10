import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, kontoText, type Konto, type Kostenstelle } from "../api.js";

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

export function KostenstellenListe({ liste }: { liste: Kostenstelle[] }) {
  return (
    <datalist id="kostenstellen">
      {liste
        .filter((k) => k.aktiv)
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
