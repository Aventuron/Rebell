import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { api, RECHTSFORMEN, type RegistrierungOffen } from "../api.js";

const zeit = (iso: string) => new Date(iso).toLocaleString("de-CH", { dateStyle: "short", timeStyle: "short" });
const RECHTSFORM: Record<string, string> = Object.fromEntries(RECHTSFORMEN.map((r) => [r.wert, r.name]));
const landName = (code: string) => new Intl.DisplayNames(["de-CH"], { type: "region" }).of(code) ?? code;

/** Super-Admin-Seite (F11): Registrierungen genehmigen oder ablehnen. Nur für Super-Admins mit Zwei-Faktor. */
export function Admin() {
  const ich = useQuery({ queryKey: ["admin", "ich"], queryFn: api.adminIch });
  if (ich.isPending) return <p className="hinweis">Laden …</p>;
  if (ich.isError) return <p className="fehler">{ich.error.message}</p>;
  if (!ich.data.superAdmin)
    return (
      <>
        <h1>Super-Admin</h1>
        <p className="fehler" role="alert">
          Kein Zugriff: Diese Seite ist nur für Super-Admins.
        </p>
      </>
    );
  if (!ich.data.zweiFaktor)
    return (
      <>
        <h1>Super-Admin</h1>
        <p>
          Diese Seite verlangt die Zwei-Faktor-Anmeldung. Schalte sie unter <Link to="/sicherheit">Sicherheit</Link> ein und melde dich danach neu an.
        </p>
      </>
    );
  return <Registrierungen />;
}

function Registrierungen() {
  const qc = useQueryClient();
  const liste = useQuery({ queryKey: ["admin", "registrierungen"], queryFn: api.adminRegistrierungen });
  const [ablehnen, setAblehnen] = useState<RegistrierungOffen | null>(null);
  const [grund, setGrund] = useState("");
  const [meldung, setMeldung] = useState("");
  const fertig = async (text: string) => {
    setMeldung(text);
    setAblehnen(null);
    setGrund("");
    await qc.invalidateQueries({ queryKey: ["admin", "registrierungen"] });
  };
  const genehmigen = useMutation({
    mutationFn: (r: RegistrierungOffen) => api.registrierungGenehmigen(r.id),
    onSuccess: (_d, r) => fertig(`Genehmigt: ${r.unternehmen} (${r.email}). Die Person hat eine E-Mail erhalten.`),
  });
  const absage = useMutation({
    mutationFn: (r: RegistrierungOffen) => api.registrierungAblehnen(r.id, grund),
    onSuccess: (_d, r) => fertig(`Abgelehnt: ${r.unternehmen} (${r.email}). Die Person hat eine Absage erhalten.`),
  });
  const fehler = genehmigen.error?.message ?? absage.error?.message ?? "";

  return (
    <>
      <h1>Super-Admin</h1>
      <h2>Registrierungen zur Genehmigung</h2>
      <p className="ok" role="status">
        {meldung}
      </p>
      <p className="fehler" role="alert">
        {fehler}
      </p>
      {liste.isPending && <p className="hinweis">Laden …</p>}
      {liste.isError && <p className="fehler">{liste.error.message}</p>}
      {liste.data?.length === 0 && <p className="hinweis">Keine offenen Registrierungen.</p>}
      {!!liste.data?.length && (
        <div className="tabellenbereich"><table className="raster">
          <thead>
            <tr>
              <th>Bestätigt am</th>
              <th>Person</th>
              <th>E-Mail-Adresse</th>
              <th>Unternehmen</th>
              <th>Rechtsform</th>
              <th>Adresse</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {liste.data.map((r) => (
              <tr key={r.id}>
                <td>{zeit(r.bestaetigtAm)}</td>
                <td>
                  {r.vorname} {r.name}
                </td>
                <td>{r.email}</td>
                <td>{r.unternehmen}</td>
                <td>{RECHTSFORM[r.rechtsform ?? ""] ?? "offen"}</td>
                <td>
                  {r.strasse} {r.strasseNr}, {r.plz} {r.ort}, {landName(r.land)}
                </td>
                <td>
                  <div className="aktionen ohne-abstand">
                    <button type="button" disabled={genehmigen.isPending} onClick={() => genehmigen.mutate(r)} aria-label={`${r.unternehmen} genehmigen`}>
                      Genehmigen
                    </button>
                    <button type="button" className="zweit" onClick={() => setAblehnen(r)} aria-label={`${r.unternehmen} ablehnen`}>
                      Ablehnen
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
      {ablehnen && (
        <form
          className="formular"
          onSubmit={(e) => {
            e.preventDefault();
            absage.mutate(ablehnen);
          }}
        >
          <h2>
            {ablehnen.unternehmen} ablehnen ({ablehnen.email})
          </h2>
          <label>
            Begründung (freiwillig, steht in der Absage)
            <textarea value={grund} onChange={(e) => setGrund(e.target.value)} maxLength={1000} rows={3} autoFocus />
          </label>
          <div className="aktionen">
            <button disabled={absage.isPending}>Ablehnung senden</button>
            <button type="button" className="zweit" onClick={() => setAblehnen(null)}>
              Abbrechen
            </button>
          </div>
        </form>
      )}
    </>
  );
}
