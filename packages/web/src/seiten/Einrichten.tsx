import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { api, RECHTSFORMEN, type Unternehmen } from "../api.js";

/** Erstes Anmelden nach der Genehmigung (F11): Rechtsform (aus der Registrierung), Kontenplan, MWST und erstes Geschäftsjahr wählen */
export function Einrichten({ unternehmen }: { unternehmen: Unternehmen }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [fehler, setFehler] = useState("");
  const [laeuft, setLaeuft] = useState(false);
  const jahr = new Date().getFullYear();

  async function absenden(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setFehler("");
    setLaeuft(true);
    try {
      await api.unternehmenEinrichten(unternehmen.id, {
        rechtsform: String(f.get("rechtsform")),
        kontenplan: String(f.get("kontenplan")),
        mwstMethode: String(f.get("mwstMethode")),
        geschaeftsjahrBeginn: `${String(f.get("jahr"))}-${String(f.get("monat")).padStart(2, "0")}-01`,
      });
      await qc.invalidateQueries({ queryKey: ["unternehmen"] });
      await navigate({ to: "/u/$u/journal", params: { u: unternehmen.id } });
    } catch (err) {
      setFehler((err as Error).message);
    } finally {
      setLaeuft(false);
    }
  }

  return (
    <>
      <h1>{unternehmen.name} einrichten</h1>
      <p className="hinweis">Willkommen bei Rebell. Mit diesen Angaben legen wir den Kontenplan und das erste Geschäftsjahr an.</p>
      <form className="formular" onSubmit={absenden}>
        <label>
          Rechtsform
          <select name="rechtsform" required defaultValue={unternehmen.rechtsform ?? ""}>
            <option value="" disabled>
              Bitte wählen …
            </option>
            {RECHTSFORMEN.map((r) => (
              <option key={r.wert} value={r.wert}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Kontenplan (KMU)
          <select name="kontenplan" defaultValue="schlank">
            <option value="schlank">Schlank: die gebräuchlichsten Konten, später erweiterbar</option>
            <option value="vollstaendig">Vollständig: der ganze Kontenrahmen KMU</option>
          </select>
        </label>
        <label>
          Mehrwertsteuer
          <select name="mwstMethode" defaultValue="keine">
            <option value="keine">Nicht mehrwertsteuerpflichtig</option>
            <option value="effektiv">Effektive Methode</option>
            <option value="saldo">Saldosteuersatz</option>
          </select>
        </label>
        <label>
          Erstes Geschäftsjahr beginnt im
          <span className="paar">
            <select name="monat" defaultValue="1" aria-label="Monat">
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i} value={i + 1}>
                  {new Date(2000, i, 1).toLocaleString("de-CH", { month: "long" })}
                </option>
              ))}
            </select>
            <input name="jahr" type="number" min={jahr - 10} max={jahr + 1} defaultValue={jahr} required aria-label="Jahr" />
          </span>
        </label>
        <div className="aktionen">
          <button disabled={laeuft}>Einrichten</button>
        </div>
        <p className="fehler" role="alert">
          {fehler}
        </p>
      </form>
    </>
  );
}
