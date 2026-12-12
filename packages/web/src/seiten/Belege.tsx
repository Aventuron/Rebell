import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { api, type Beleg } from "../api.js";
import { datumAnzeigen } from "../eingabe.js";

const groesse = (b: number) => (b < 1024 ? `${b} B` : b < 1024 * 1024 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
const KANAL: Record<string, string> = { api: "Oberfläche/API", mcp: "Claude (MCP)", oberflaeche: "Oberfläche", import: "Import" };

/** F9: Belege einer Buchung, mit Hochladen (wird gleich verknüpft) und Lösen */
export function BelegeZurBuchung({ u, buchungId }: { u: string; buchungId: string }) {
  const qc = useQueryClient();
  const datei = useRef<HTMLInputElement>(null);
  const [fehler, setFehler] = useState("");
  const belege = useQuery({ queryKey: ["belege", u, buchungId], queryFn: () => api.belege(u, buchungId) });
  const neu = () => qc.invalidateQueries({ queryKey: ["belege", u] });
  const hochladen = useMutation({
    mutationFn: async (f: File) => {
      const b = await api.belegHochladen(u, f);
      if (!b.buchungen.includes(buchungId)) await api.belegVerknuepfen(u, b.id, buchungId);
      return b;
    },
    onSuccess: () => {
      setFehler("");
      if (datei.current) datei.current.value = "";
      return neu();
    },
    onError: (e) => setFehler(e.message),
  });
  const loesen = useMutation({ mutationFn: (id: string) => api.belegLoesen(u, id, buchungId), onSuccess: neu, onError: (e) => setFehler(e.message) });

  return (
    <section aria-label="Belege">
      <h2>Belege</h2>
      {belege.data && belege.data.length > 0 ? (
        <ul className="liste">
          {belege.data.map((b) => (
            <li key={b.id}>
              <a href={api.belegInhaltLink(u, b.id)} target="_blank" rel="noopener">
                {b.dateiname}
              </a>{" "}
              <span className="hinweis">
                {groesse(b.groesse)}, gesperrt bis {datumAnzeigen(b.gesperrtBis)}
              </span>{" "}
              <button type="button" className="zweit" onClick={() => loesen.mutate(b.id)} disabled={loesen.isPending}>
                Lösen
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hinweis">Noch kein Beleg verknüpft.</p>
      )}
      <label>
        Beleg hinzufügen (PDF, JPEG, PNG){" "}
        <input
          ref={datei}
          type="file"
          accept="application/pdf,image/jpeg,image/png"
          onChange={(e) => e.target.files?.[0] && hochladen.mutate(e.target.files[0])}
          disabled={hochladen.isPending}
        />
      </label>
      <p className="fehler" role="alert">
        {fehler}
      </p>
    </section>
  );
}

/** F9: Archiv eines Unternehmens mit Prüfung der Kette, der Siegel, der gesperrten Kopie jedes Glieds und aller Belegdateien */
export function Archiv() {
  const { u } = useParams({ from: "/u/$u/archiv" });
  const belege = useQuery({ queryKey: ["belege", u, "alle"], queryFn: () => api.belege(u) });
  const pruefung = useMutation({ mutationFn: api.archivPruefen });
  const p = pruefung.data;

  return (
    <>
      <h1>Belegarchiv</h1>
      <div className="werkzeuge">
        <button type="button" onClick={() => pruefung.mutate()} disabled={pruefung.isPending}>
          Archiv prüfen
        </button>
        {pruefung.isPending && <span className="hinweis">Prüfe Kette, Siegel und Belege …</span>}
        {pruefung.isError && <span className="fehler">{pruefung.error.message}</span>}
      </div>
      {p && (
        <div className={p.ok ? "pruefung ok" : "pruefung fehler"} role="status">
          <strong>{p.ok ? "Archiv unverändert" : "Abweichungen gefunden"}</strong>: {p.glieder} Glieder der Prüfwert-Kette nachgerechnet,{" "}
          {p.belege.geprueft} Belege mit ihrem Prüfwert verglichen,{" "}
          {p.versiegelung.imSpeicherGeprueft} versiegelte Glieder mit dem gesperrten Speicher verglichen
          {p.versiegelung.letzteAm ? `, letztes Siegel vom ${new Date(p.versiegelung.letzteAm).toLocaleString("de-CH")}` : ""}
          {p.versiegelung.nachgetragen > 0 ? ` (${p.versiegelung.nachgetragen} Glieder bei der Umstellung nachgetragen)` : ""}.
          {p.befunde.length > 0 && (
            <ul>
              {p.befunde.map((b, i) => (
                <li key={i}>
                  {b.nr !== null && `Glied ${b.nr}: `}
                  {b.befund}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {belege.isError && <p className="fehler">{belege.error.message}</p>}
      <div className="tabellenbereich"><table className="raster" aria-label="Belege">
        <thead>
          <tr>
            <th>Eingang</th>
            <th>Beleg</th>
            <th>Kanal</th>
            <th className="zahl">Grösse</th>
            <th>Gesperrt bis</th>
            <th className="zahl">Buchungen</th>
            <th>Prüfwert (SHA-256)</th>
          </tr>
        </thead>
        <tbody>
          {belege.data?.map((b: Beleg) => (
            <tr key={b.id}>
              <td>{new Date(b.eingegangenAm).toLocaleString("de-CH")}</td>
              <td>
                <a href={api.belegInhaltLink(u, b.id)} target="_blank" rel="noopener">
                  {b.dateiname}
                </a>
              </td>
              <td>{KANAL[b.kanal] ?? b.kanal}</td>
              <td className="zahl">{groesse(b.groesse)}</td>
              <td>{datumAnzeigen(b.gesperrtBis)}</td>
              <td className="zahl">{b.buchungen.length}</td>
              <td>
                <code title={b.sha256}>{b.sha256.slice(0, 16)}…</code>
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <p className="hinweis">
        Belege bleiben gesperrt bis zum angegebenen Datum (OR Art. 958f: 10 Jahre ab Ende des Geschäftsjahres) und lassen sich nicht ändern oder
        löschen. Jeder Abruf und jede Verknüpfung steht in der Prüfwert-Kette; jeder Eintrag wird sofort versiegelt.
      </p>
    </>
  );
}
