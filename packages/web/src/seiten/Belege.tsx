import { useMemo, useRef, useState } from "react";
import { AlertDialog, Dialog } from "radix-ui";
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
  const verknuepfen = useMutation({
    mutationFn: async (gewaehlt: Beleg[]) => {
      for (const b of gewaehlt) await api.belegVerknuepfen(u, b.id, buchungId);
    },
    onSuccess: () => (setFehler(""), neu()),
    onError: (e) => setFehler(e.message),
  });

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
              <AlertDialog.Root>
                <AlertDialog.Trigger asChild>
                  <button type="button" className="zweit" disabled={loesen.isPending} aria-label={`Lösen: ${b.dateiname}`}>
                    Lösen
                  </button>
                </AlertDialog.Trigger>
                <AlertDialog.Portal>
                  <AlertDialog.Overlay className="overlay" />
                  <AlertDialog.Content className="dialog">
                    <AlertDialog.Title>Beleg von der Buchung lösen?</AlertDialog.Title>
                    <AlertDialog.Description>
                      «{b.dateiname}» wird von dieser Buchung gelöst. Der Beleg bleibt im Archiv und lässt sich wieder verknüpfen. Das Lösen steht in der
                      Prüfwert-Kette.
                    </AlertDialog.Description>
                    <div className="aktionen">
                      <AlertDialog.Cancel asChild>
                        <button type="button" className="zweit">
                          Abbrechen
                        </button>
                      </AlertDialog.Cancel>
                      <AlertDialog.Action asChild>
                        <button type="button" onClick={() => loesen.mutate(b.id)}>
                          Lösen
                        </button>
                      </AlertDialog.Action>
                    </div>
                  </AlertDialog.Content>
                </AlertDialog.Portal>
              </AlertDialog.Root>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hinweis">Noch kein Beleg verknüpft.</p>
      )}
      <div className="belegaktionen">
        <label>
          Beleg hochladen (PDF, JPEG, PNG){" "}
          <input
            ref={datei}
            type="file"
            accept="application/pdf,image/jpeg,image/png"
            onChange={(e) => e.target.files?.[0] && hochladen.mutate(e.target.files[0])}
            disabled={hochladen.isPending}
          />
        </label>
        <BelegAuswahl u={u} ohne={(belege.data ?? []).map((b) => b.id)} onWahl={(g) => verknuepfen.mutate(g)} />
      </div>
      <p className="fehler" role="alert">
        {fehler}
      </p>
    </section>
  );
}

/** Auswahlfenster: bestehende Belege des Unternehmens, unverknüpfte zuerst, mit Suche */
export function BelegAuswahl({ u, ohne, onWahl }: { u: string; ohne: string[]; onWahl: (belege: Beleg[]) => void }) {
  const [offen, setOffen] = useState(false);
  const [suche, setSuche] = useState("");
  const [nurFreie, setNurFreie] = useState(false);
  const [gewaehlt, setGewaehlt] = useState<Set<string>>(new Set());
  const alle = useQuery({ queryKey: ["belege", u, "alle"], queryFn: () => api.belege(u), enabled: offen });
  const liste = useMemo(() => {
    const s = suche.trim().toLowerCase();
    return (alle.data ?? [])
      .filter((b) => !ohne.includes(b.id))
      .filter((b) => !nurFreie || b.buchungen.length === 0)
      .filter((b) => !s || b.dateiname.toLowerCase().includes(s) || datumAnzeigen(b.eingegangenAm.slice(0, 10)).includes(s))
      .sort((a, b) => Number(a.buchungen.length > 0) - Number(b.buchungen.length > 0) || b.eingegangenAm.localeCompare(a.eingegangenAm));
  }, [alle.data, ohne, suche, nurFreie]);
  const auf = (o: boolean) => {
    setOffen(o);
    if (o) (setGewaehlt(new Set()), setSuche(""));
  };
  return (
    <Dialog.Root open={offen} onOpenChange={auf}>
      <Dialog.Trigger asChild>
        <button type="button" className="zweit">
          Bestehenden Beleg verknüpfen
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog hoch breit">
          <Dialog.Title>Bestehenden Beleg verknüpfen</Dialog.Title>
          <Dialog.Description>Alle Belege des Unternehmens; Belege ohne Buchung stehen zuoberst. Ein Beleg kann zu mehreren Buchungen gehören.</Dialog.Description>
          <div className="kopfzeile filter">
            <label>
              Suchen
              <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Dateiname oder Datum" autoFocus />
            </label>
            <label className="haken">
              <input type="checkbox" checked={nurFreie} onChange={(e) => setNurFreie(e.target.checked)} /> nur Belege ohne Buchung
            </label>
          </div>
          <div className="tabellenbereich rollbereich"><table className="raster" aria-label="Belege zur Auswahl">
            <thead>
              <tr>
                <th />
                <th>Eingang</th>
                <th>Beleg</th>
                <th className="zahl">Grösse</th>
                <th>Verknüpft</th>
              </tr>
            </thead>
            <tbody>
              {liste.map((b) => (
                <tr key={b.id}>
                  <td>
                    <input
                      type="checkbox" aria-label={`Auswählen: ${b.dateiname}`} checked={gewaehlt.has(b.id)}
                      onChange={(e) => setGewaehlt((g) => { const n = new Set(g); if (e.target.checked) n.add(b.id); else n.delete(b.id); return n; })}
                    />
                  </td>
                  <td>{new Date(b.eingegangenAm).toLocaleDateString("de-CH")}</td>
                  <td>
                    <a href={api.belegInhaltLink(u, b.id)} target="_blank" rel="noopener">
                      {b.dateiname}
                    </a>
                  </td>
                  <td className="zahl">{groesse(b.groesse)}</td>
                  <td>{b.buchungen.length === 0 ? <span className="status entwurf">ohne Buchung</span> : `${b.buchungen.length} ${b.buchungen.length === 1 ? "Buchung" : "Buchungen"}`}</td>
                </tr>
              ))}
              {alle.isSuccess && liste.length === 0 && (
                <tr>
                  <td colSpan={5} className="hinweis">
                    Kein Beleg gefunden.
                  </td>
                </tr>
              )}
            </tbody>
          </table></div>
          <div className="aktionen">
            <Dialog.Close asChild>
              <button type="button" className="zweit">
                Abbrechen
              </button>
            </Dialog.Close>
            <button type="button" disabled={gewaehlt.size === 0} onClick={() => (onWahl((alle.data ?? []).filter((b) => gewaehlt.has(b.id))), auf(false))}>
              {gewaehlt.size > 1 ? `${gewaehlt.size} Belege verknüpfen` : "Verknüpfen"}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/**
 * Belege beim Erfassen mitgeben: hochladen (der Beleg liegt sofort im Archiv) oder einen bestehenden wählen.
 * Verknüpft wird, sobald die Buchung als Entwurf gespeichert ist (belegeVerknuepfen).
 */
export function BelegeBeimErfassen({ u, belege, setBelege }: { u: string; belege: Beleg[]; setBelege: (b: Beleg[]) => void }) {
  const datei = useRef<HTMLInputElement>(null);
  const [fehler, setFehler] = useState("");
  const dazu = (neu: Beleg[]) => setBelege([...belege, ...neu.filter((n) => !belege.some((b) => b.id === n.id))]);
  const hochladen = useMutation({
    mutationFn: (f: File) => api.belegHochladen(u, f),
    onSuccess: (b) => {
      setFehler("");
      if (datei.current) datei.current.value = "";
      dazu([b]);
    },
    onError: (e) => setFehler(e.message),
  });
  return (
    <section className="belege-erfassen" aria-label="Belege">
      <strong>Belege</strong>
      {belege.length === 0 ? (
        <span className="hinweis">Noch kein Beleg gewählt.</span>
      ) : (
        <ul className="marken">
          {belege.map((b) => (
            <li key={b.id}>
              <a href={api.belegInhaltLink(u, b.id)} target="_blank" rel="noopener">
                {b.dateiname}
              </a>{" "}
              <button type="button" className="zweit klein" aria-label={`Entfernen: ${b.dateiname}`} onClick={() => setBelege(belege.filter((x) => x.id !== b.id))}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <label className="knopf zweit">
        Beleg hochladen
        <input ref={datei} type="file" hidden accept="application/pdf,image/jpeg,image/png" onChange={(e) => e.target.files?.[0] && hochladen.mutate(e.target.files[0])} disabled={hochladen.isPending} />
      </label>
      <BelegAuswahl u={u} ohne={belege.map((b) => b.id)} onWahl={dazu} />
      {fehler && (
        <span className="fehler" role="alert">
          {fehler}
        </span>
      )}
    </section>
  );
}

/**
 * Verknüpft die beim Erfassen gewählten Belege mit der gespeicherten Buchung. Die Buchung besteht dann schon:
 * Ein Fehler wird darum nicht geworfen, sondern als Meldung zurückgegeben (leer, wenn alles verknüpft ist).
 */
export async function belegeVerknuepfen(u: string, belege: Beleg[], buchungId: string): Promise<string> {
  const offen: string[] = [];
  for (const b of belege) {
    try {
      await api.belegVerknuepfen(u, b.id, buchungId);
    } catch {
      offen.push(b.dateiname);
    }
  }
  return offen.length === 0 ? "" : `Die Buchung ist gespeichert, aber nicht verknüpft wurde: ${offen.join(", ")}. Bitte in der Buchung unter «Belege» verknüpfen.`;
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
