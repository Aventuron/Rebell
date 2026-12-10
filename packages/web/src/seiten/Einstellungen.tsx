import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { api } from "../api.js";

const METHODE: Record<string, string> = { keine: "nicht MWST-pflichtig", effektiv: "effektive Methode", saldo: "Saldosteuersatz" };

/** Angaben des Unternehmens (nur Inhaber): Name, UID, MWST-Nummer, MWST-Methode */
export function Einstellungen() {
  const { u } = useParams({ from: "/u/$u/einstellungen" });
  const qc = useQueryClient();
  const unternehmen = useQuery({ queryKey: ["unternehmen"], queryFn: api.unternehmen });
  const x = unternehmen.data?.find((y) => y.id === u);
  const [meldung, setMeldung] = useState("");
  const [fehler, setFehler] = useState("");

  if (!x) return <p className="hinweis">Laden …</p>;

  async function speichern(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFehler("");
    setMeldung("");
    const f = new FormData(e.currentTarget);
    try {
      await api.unternehmenAendern(u, {
        name: String(f.get("name")),
        uid: String(f.get("uid") ?? "") || null,
        mwstNummer: String(f.get("mwst") ?? "") || null,
        mwstMethode: String(f.get("methode")),
      });
      await qc.invalidateQueries({ queryKey: ["unternehmen"] });
      setMeldung("Gespeichert.");
    } catch (err) {
      setFehler((err as Error).message);
    }
  }

  return (
    <>
      <h1>Einstellungen</h1>
      <form onSubmit={speichern} className="formular" key={x.id}>
        <label>
          Name <input name="name" defaultValue={x.name} required maxLength={200} />
        </label>
        <label>
          UID <input name="uid" defaultValue={x.uid ?? ""} placeholder="CHE-123.456.789" />
        </label>
        <label>
          MWST-Nummer <input name="mwst" defaultValue={x.mwst_nummer ?? ""} placeholder="CHE-123.456.789 MWST" />
        </label>
        <label>
          MWST-Methode
          <select name="methode" defaultValue={x.mwst_methode}>
            {Object.entries(METHODE).map(([w, t]) => (
              <option key={w} value={w}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <p className="hinweis">Die MWST-Methode lässt sich nur wechseln, solange nichts mit MWST gebucht ist. Ändern darf nur der Inhaber.</p>
        <button>Speichern</button>
        <p className="ok" role="status">
          {meldung}
        </p>
        <p className="fehler" role="alert">
          {fehler}
        </p>
      </form>
    </>
  );
}
