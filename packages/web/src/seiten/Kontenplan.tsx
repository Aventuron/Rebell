import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { AlertDialog, Dialog } from "radix-ui";
import { api, kontoText, type Konto, type KontoArt, type KontoEingabe, type KontoMwst } from "../api.js";

const ART: Record<KontoArt, string> = { aktiv: "Aktiv", passiv: "Passiv", aufwand: "Aufwand", ertrag: "Ertrag" };
const MWST: Record<KontoMwst, string> = { ja: "Ja", nein: "Nein", optional: "Optional" };

/** Art nach der ersten Ziffer der Kontonummer (Vorschlag beim Anlegen) */
const artVorschlag = (nummer: string): KontoArt | "" =>
  (({ "1": "aktiv", "2": "passiv", "3": "ertrag", "4": "aufwand", "5": "aufwand", "6": "aufwand" }) as Record<string, KontoArt>)[nummer.trim()[0] ?? ""] ?? "";

const text = (b: string | { de?: string }) => (typeof b === "string" ? b : (b.de ?? ""));

/**
 * Kontenplan des Unternehmens (Sprint 7, nur Inhaber): alle Konten in einer Tabelle; anlegen, bearbeiten, sperren,
 * aktivieren, löschen und aus dem KMU-Kontenrahmen ergänzen. Die Regeln (bebucht, gesperrt, Systemkonto) erzwingt die
 * Datenbank; die Seite bietet nur an, was erlaubt ist. Erklärungen stehen in der Hilfe, nicht auf der Seite.
 */
export function Kontenplan() {
  const { u } = useParams({ from: "/u/$u/kontenplan" });
  const qc = useQueryClient();
  const konten = useQuery({ queryKey: ["konten", u], queryFn: () => api.konten(u) });
  const codes = useQuery({ queryKey: ["mwst-codes", u], queryFn: () => api.mwstCodes(u) });
  const [suche, setSuche] = useState("");
  const [status, setStatus] = useState<"alle" | "aktiv" | "gesperrt">("alle");
  const [bearbeiten, setBearbeiten] = useState<Konto | "neu" | null>(null);
  const [ergaenzen, setErgaenzen] = useState(false);
  const [meldung, setMeldung] = useState("");
  const [fehler, setFehler] = useState("");

  const neuLaden = () => qc.invalidateQueries({ queryKey: ["konten", u] });
  const melden = (m: string) => {
    setFehler("");
    setMeldung(m);
  };
  const scheitern = (e: Error) => {
    setMeldung("");
    setFehler(e.message);
  };
  const sperre = useMutation({
    mutationFn: (k: Konto) => api.kontoAendern(u, k.nummer, { gesperrt: !k.gesperrt }),
    onSuccess: async (_r, k) => {
      await neuLaden();
      melden(k.gesperrt ? `Konto ${k.nummer} ist wieder aktiv.` : `Konto ${k.nummer} ist gesperrt.`);
    },
    onError: scheitern,
  });
  const loeschen = useMutation({
    mutationFn: (k: Konto) => api.kontoLoeschen(u, k.nummer),
    onSuccess: async (_r, k) => {
      await neuLaden();
      melden(`Konto ${k.nummer} ist gelöscht.`);
    },
    onError: scheitern,
  });

  const codeName = useMemo(() => new Map((codes.data ?? []).map((c) => [c.id, c.kuerzel])), [codes.data]);
  const sichtbar = useMemo(() => {
    const s = suche.trim().toLowerCase();
    return (konten.data ?? []).filter(
      (k) =>
        (status === "alle" || (status === "gesperrt") === k.gesperrt) &&
        (!s || k.nummer.startsWith(s) || kontoText(k).toLowerCase().includes(s) || (k.gruppe ?? "").toLowerCase().includes(s)),
    );
  }, [konten.data, suche, status]);

  if (konten.isError) return <p className="fehler">{(konten.error as Error).message}</p>;
  if (!konten.data) return <p className="hinweis">Laden …</p>;

  return (
    <>
      <h1>Kontenplan</h1>
      <div className="kopfzeile filter">
        <label className="breit">
          Suche <input type="search" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Nummer, Bezeichnung oder Gruppe" />
        </label>
        <label>
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="alle">Alle</option>
            <option value="aktiv">Aktiv</option>
            <option value="gesperrt">Gesperrt</option>
          </select>
        </label>
      </div>
      <div className="aktionen oben">
        <button type="button" onClick={() => setBearbeiten("neu")}>
          Konto anlegen
        </button>
        <button type="button" className="zweit" onClick={() => setErgaenzen(true)}>
          Aus KMU-Kontenrahmen ergänzen
        </button>
      </div>
      <p className="ok" role="status">
        {meldung}
      </p>
      <p className="fehler" role="alert">
        {fehler}
      </p>
      <div className="tabellenbereich"><table className="raster kontenplan">
        <thead>
          <tr>
            <th>Nummer</th>
            <th>Bezeichnung</th>
            <th>Art</th>
            <th>Gruppe</th>
            <th>MWST</th>
            <th>Kostenstelle</th>
            <th>Kennzeichen</th>
            <th>Status</th>
            <th>Aktionen</th>
          </tr>
        </thead>
        <tbody>
          {sichtbar.map((k) => (
            <tr key={k.id} className={k.gesperrt ? "gesperrt" : undefined}>
              <td className="nummer">{k.nummer}</td>
              <td>{kontoText(k)}</td>
              <td>{ART[k.art as KontoArt] ?? k.art}</td>
              <td>{k.gruppe ?? ""}</td>
              <td>
                {MWST[k.mwst ?? "optional"]}
                {k.mwst_code_id && codeName.get(k.mwst_code_id) ? ` (${codeName.get(k.mwst_code_id)})` : ""}
              </td>
              <td>{k.kostenstelle_pflicht ? "Pflicht" : ""}</td>
              <td>
                {k.sammelkonto && <span className="marke">Sammelkonto {k.sammelkonto === "debitoren" ? "Debitoren" : "Kreditoren"}</span>}
                {!k.sammelkonto && k.systemkonto && <span className="marke">MWST-Konto</span>}
                {k.bebucht && <span className="marke grau">bebucht</span>}
              </td>
              <td>
                <span className={`status ${k.gesperrt ? "entwurf" : "gebucht"}`}>{k.gesperrt ? "Gesperrt" : "Aktiv"}</span>
              </td>
              <td className="zeilenaktionen">
                <button type="button" className="zweit klein" disabled={k.gesperrt} onClick={() => setBearbeiten(k)} aria-label={`Konto ${k.nummer} bearbeiten`}>
                  Bearbeiten
                </button>
                <button
                  type="button" className="zweit klein" disabled={sperre.isPending || (!k.gesperrt && k.systemkonto === true)}
                  onClick={() => sperre.mutate(k)} aria-label={`Konto ${k.nummer} ${k.gesperrt ? "aktivieren" : "sperren"}`}
                >
                  {k.gesperrt ? "Aktivieren" : "Sperren"}
                </button>
                <AlertDialog.Root>
                  <AlertDialog.Trigger asChild>
                    <button type="button" className="zweit klein" disabled={k.gesperrt || k.bebucht === true || k.systemkonto === true || k.sammelkonto !== null} aria-label={`Konto ${k.nummer} löschen`}>
                      Löschen
                    </button>
                  </AlertDialog.Trigger>
                  <AlertDialog.Portal>
                    <AlertDialog.Overlay className="overlay" />
                    <AlertDialog.Content className="dialog">
                      <AlertDialog.Title>
                        Konto {k.nummer} {kontoText(k)} löschen?
                      </AlertDialog.Title>
                      <AlertDialog.Description>Das Konto wird aus dem Kontenplan entfernt. Das Änderungsprotokoll bleibt erhalten.</AlertDialog.Description>
                      <div className="aktionen">
                        <AlertDialog.Cancel asChild>
                          <button type="button" className="zweit">
                            Abbrechen
                          </button>
                        </AlertDialog.Cancel>
                        <AlertDialog.Action asChild>
                          <button type="button" onClick={() => loeschen.mutate(k)}>
                            Löschen
                          </button>
                        </AlertDialog.Action>
                      </div>
                    </AlertDialog.Content>
                  </AlertDialog.Portal>
                </AlertDialog.Root>
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <p className="hinweis">
        {sichtbar.length} von {konten.data.length} Konten
      </p>
      {bearbeiten && (
        <KontoDialog
          u={u}
          konto={bearbeiten === "neu" ? null : bearbeiten}
          vergeben={konten.data}
          schliessen={() => setBearbeiten(null)}
          fertig={async (m) => {
            setBearbeiten(null);
            await neuLaden();
            melden(m);
          }}
        />
      )}
      {ergaenzen && (
        <ErgaenzenDialog
          u={u}
          schliessen={() => setErgaenzen(false)}
          fertig={async (n) => {
            setErgaenzen(false);
            await neuLaden();
            melden(n === 1 ? "1 Konto ergänzt." : `${n} Konten ergänzt.`);
          }}
        />
      )}
    </>
  );
}

/** Konto anlegen (konto = null) oder bearbeiten. Bebucht: Nummer und Art sind fest. */
function KontoDialog({ u, konto, vergeben, schliessen, fertig }: { u: string; konto: Konto | null; vergeben: Konto[]; schliessen: () => void; fertig: (meldung: string) => Promise<void> }) {
  const gruppen = useQuery({ queryKey: ["kontengruppen"], queryFn: api.kontengruppen, staleTime: Infinity });
  const codes = useQuery({ queryKey: ["mwst-codes", u], queryFn: () => api.mwstCodes(u) });
  const [nummer, setNummer] = useState(konto?.nummer ?? "");
  const [bezeichnung, setBezeichnung] = useState(konto ? kontoText(konto) : "");
  const [art, setArt] = useState<KontoArt | "">((konto?.art as KontoArt) ?? "");
  const [artGewaehlt, setArtGewaehlt] = useState(konto !== null);
  const [gruppe, setGruppe] = useState(konto?.gruppe ?? "");
  const [mwst, setMwst] = useState<KontoMwst>(konto?.mwst ?? "optional");
  const [mwstCode, setMwstCode] = useState(konto?.mwst_code_id ?? "");
  const [kostenstelle, setKostenstelle] = useState(konto?.kostenstelle_pflicht ?? false);
  const [fehler, setFehler] = useState("");
  const [laeuft, setLaeuft] = useState(false);
  const fest = konto?.bebucht === true;

  const passend = (gruppen.data ?? []).filter((g) => g.art === art).map((g) => g.gruppe);
  // Eine Gruppe ausserhalb des KMU-Kontenrahmens (z. B. aus der Datenübernahme) bleibt wählbar, solange sie nicht ändert
  const auswahl = konto?.gruppe && art === konto.art && !passend.includes(konto.gruppe) ? [konto.gruppe, ...passend] : passend;
  const aktiveCodes = (codes.data ?? []).filter((c) => !c.gesperrt || c.id === konto?.mwst_code_id);

  function nummerSetzen(n: string) {
    setNummer(n);
    if (!artGewaehlt) {
      const v = artVorschlag(n);
      if (v !== art) {
        setArt(v);
        setGruppe("");
      }
    }
  }

  async function speichern(e: FormEvent) {
    e.preventDefault();
    setFehler("");
    if (!/^\d{3,6}$/.test(nummer.trim())) return setFehler("Kontonummer: 3 bis 6 Ziffern");
    if (nummer.trim() !== konto?.nummer && vergeben.some((k) => k.nummer === nummer.trim())) return setFehler(`Die Kontonummer ${nummer.trim()} gibt es bereits`);
    if (!art || !gruppe) return setFehler("Bitte Art und Gruppe wählen");
    const e2: KontoEingabe = { bezeichnung: bezeichnung.trim(), gruppe, mwst, mwstCodeId: mwst === "nein" ? null : mwstCode || null, kostenstellePflicht: kostenstelle };
    if (!fest) {
      e2.nummer = nummer.trim();
      e2.art = art;
    }
    setLaeuft(true);
    try {
      if (konto) {
        await api.kontoAendern(u, konto.nummer, e2);
        await fertig(`Konto ${e2.nummer ?? konto.nummer} ist gespeichert.`);
      } else {
        await api.kontoAnlegen(u, e2);
        await fertig(`Konto ${e2.nummer} ist angelegt.`);
      }
    } catch (err) {
      setFehler((err as Error).message);
      setLaeuft(false);
    }
  }

  return (
    <Dialog.Root open onOpenChange={(o) => !o && schliessen()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog hoch" aria-describedby={undefined}>
          <Dialog.Title>{konto ? `Konto ${konto.nummer} bearbeiten` : "Konto anlegen"}</Dialog.Title>
          <form onSubmit={speichern} className="formular">
            <div className="paar schmal-breit">
              <label>
                Nummer
                <input value={nummer} onChange={(e) => nummerSetzen(e.target.value)} inputMode="numeric" pattern="[0-9]{3,6}" title="3 bis 6 Ziffern" required disabled={fest} autoFocus={!konto} />
              </label>
              <label>
                Bezeichnung <input value={bezeichnung} onChange={(e) => setBezeichnung(e.target.value)} required maxLength={120} autoFocus={!!konto} />
              </label>
            </div>
            <label>
              Art
              <select
                value={art} required disabled={fest}
                onChange={(e) => {
                  setArt(e.target.value as KontoArt);
                  setArtGewaehlt(true);
                  setGruppe("");
                }}
              >
                <option value="" disabled>
                  Bitte wählen …
                </option>
                {Object.entries(ART).map(([w, t]) => (
                  <option key={w} value={w}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Gruppe
              <select value={gruppe} onChange={(e) => setGruppe(e.target.value)} required disabled={!art}>
                <option value="" disabled>
                  Bitte wählen …
                </option>
                {auswahl.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </label>
            <div className="paar">
              <label>
                MWST
                <select name="mwst" value={mwst} onChange={(e) => setMwst(e.target.value as KontoMwst)}>
                  {Object.entries(MWST).map(([w, t]) => (
                    <option key={w} value={w}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                MWST-Code (Vorschlag)
                <select value={mwst === "nein" ? "" : mwstCode} onChange={(e) => setMwstCode(e.target.value)} disabled={mwst === "nein" || aktiveCodes.length === 0}>
                  <option value="">Keiner</option>
                  {aktiveCodes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.kuerzel} {text(c.bezeichnung)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="haken">
              <input type="checkbox" checked={kostenstelle} onChange={(e) => setKostenstelle(e.target.checked)} /> Kostenstelle ist Pflicht
            </label>
            <div className="aktionen">
              <button type="button" className="zweit" onClick={schliessen}>
                Abbrechen
              </button>
              <button disabled={laeuft}>{konto ? "Speichern" : "Anlegen"}</button>
            </div>
            <p className="fehler" role="alert">
              {fehler}
            </p>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Fehlende Konten aus dem vollständigen KMU-Kontenrahmen auswählen und ergänzen */
function ErgaenzenDialog({ u, schliessen, fertig }: { u: string; schliessen: () => void; fertig: (anzahl: number) => Promise<void> }) {
  const vorlage = useQuery({ queryKey: ["konten-vorlage", u], queryFn: () => api.kontenVorlage(u), gcTime: 0 });
  const [gewaehlt, setGewaehlt] = useState<Set<string>>(new Set());
  const [fehler, setFehler] = useState("");
  const [laeuft, setLaeuft] = useState(false);

  const umschalten = (nummer: string) =>
    setGewaehlt((alt) => {
      const neu = new Set(alt);
      if (!neu.delete(nummer)) neu.add(nummer);
      return neu;
    });

  async function ergaenzen() {
    setFehler("");
    setLaeuft(true);
    try {
      const r = await api.kontenErgaenzen(u, [...gewaehlt]);
      await fertig(r.ergaenzt);
    } catch (err) {
      setFehler((err as Error).message);
      setLaeuft(false);
    }
  }

  return (
    <Dialog.Root open onOpenChange={(o) => !o && schliessen()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog hoch breit" aria-describedby={undefined}>
          <Dialog.Title>Aus KMU-Kontenrahmen ergänzen</Dialog.Title>
          {vorlage.isError && <p className="fehler">{(vorlage.error as Error).message}</p>}
          {vorlage.data?.length === 0 && <p className="hinweis">Alle Konten des KMU-Kontenrahmens sind bereits im Kontenplan.</p>}
          {vorlage.data && vorlage.data.length > 0 && (
            <div className="rollbereich">
              <table className="raster">
                <thead>
                  <tr>
                    <th></th>
                    <th>Nummer</th>
                    <th>Bezeichnung</th>
                    <th>Gruppe</th>
                  </tr>
                </thead>
                <tbody>
                  {vorlage.data.map((k) => (
                    <tr key={k.nummer}>
                      <td>
                        <input type="checkbox" checked={gewaehlt.has(k.nummer)} onChange={() => umschalten(k.nummer)} aria-label={`Konto ${k.nummer} ${k.bezeichnung}`} />
                      </td>
                      <td className="nummer">{k.nummer}</td>
                      <td>{k.bezeichnung}</td>
                      <td>{k.gruppe}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="aktionen">
            <button type="button" className="zweit" onClick={schliessen}>
              Abbrechen
            </button>
            <button type="button" disabled={laeuft || gewaehlt.size === 0} onClick={ergaenzen}>
              {gewaehlt.size ? `${gewaehlt.size} ergänzen` : "Ergänzen"}
            </button>
          </div>
          <p className="fehler" role="alert">
            {fehler}
          </p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
