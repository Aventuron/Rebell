import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { AlertDialog, Dialog } from "radix-ui";
import { api, type Kostenstelle, type KostenstelleEingabe, type KostenstellenSammelAktion, type KostenstellenSammelaktionErgebnis } from "../api.js";
import { datumAnzeigen, datumLesen, gueltigAm as giltAm, heute, imKostenstellenbereich } from "../eingabe.js";

/** Grund, warum die Sammelaktion eine Kostenstelle überspringt, in den Worten der Seite */
function grund(aktion: KostenstellenSammelAktion, code: string, meldung: string): string {
  if (code === "unveraendert") return aktion === "sperren" ? "bereits gesperrt" : aktion === "aktivieren" ? "bereits aktiv" : "bereits so";
  return (({ kostenstelle_bebucht: "bebucht", kostenstelle_gesperrt: "gesperrt", nicht_gefunden: "nicht gefunden" }) as Record<string, string>)[code] ?? meldung;
}

const anzahl = (n: number) => (n === 1 ? "1 Kostenstelle" : `${n} Kostenstellen`);
const ERLEDIGT: Record<KostenstellenSammelAktion, string> = { aendern: "geändert", sperren: "gesperrt", aktivieren: "aktiviert", loeschen: "gelöscht" };
const zeileText = (z: { nummer: string; bezeichnung: string | null }) => `${z.nummer}${z.bezeichnung ? ` ${z.bezeichnung}` : ""}`;
const NUMMER = /^[A-Za-z0-9._-]{1,20}$/;

/** Datum aus einem Eingabefeld: leer ist null, ungültig ist undefined */
function datumFeld(t: string): string | null | undefined {
  if (!t.trim()) return null;
  return datumLesen(t, heute()) ?? undefined;
}

/**
 * Stammdaten › Kostenstellen (Sprint 12, nur Inhaber): die Kostenstellen des Unternehmens in einer Tabelle, gepflegt wie
 * der Kontenplan. Ein Klick auf eine Zeile öffnet die Kostenstelle zum Bearbeiten. Ausgewählt wird mit der Checkbox
 * oder über «Kostenstelle von/bis»; «Ändern», «Sperren», «Aktivieren» und «Löschen» wirken auf die Auswahl.
 * Die Regeln (bebucht: Nummer fest; gesperrt: nur aktivieren) erzwingt die Datenbank. Erklärungen stehen in der Hilfe.
 */
export function Kostenstellen() {
  const { u } = useParams({ from: "/u/$u/kostenstellen" });
  const qc = useQueryClient();
  const unternehmen = useQuery({ queryKey: ["unternehmen"], queryFn: api.unternehmen });
  const firma = unternehmen.data?.find((x) => x.id === u);
  const fuehrt = firma?.kostenstellen_aktiv === true;
  const stellen = useQuery({ queryKey: ["kostenstellen", u], queryFn: () => api.kostenstellen(u), enabled: fuehrt });
  const [suche, setSuche] = useState("");
  const [von, setVon] = useState("");
  const [bis, setBis] = useState("");
  const [gueltigAm, setGueltigAm] = useState("");
  const [status, setStatus] = useState<"alle" | "aktiv" | "gesperrt">("alle");
  const [auswahl, setAuswahl] = useState<Set<string>>(new Set());
  const [bearbeiten, setBearbeiten] = useState<Kostenstelle | "neu" | null>(null);
  const [aendern, setAendern] = useState(false);
  const [loeschen, setLoeschen] = useState<KostenstellenSammelaktionErgebnis | null>(null);
  const [meldung, setMeldung] = useState("");
  const [fehler, setFehler] = useState("");
  const [uebersprungen, setUebersprungen] = useState<string[]>([]);
  const [laeuft, setLaeuft] = useState(false);
  const alleWahl = useRef<HTMLInputElement>(null);

  const neuLaden = () => qc.invalidateQueries({ queryKey: ["kostenstellen", u] });
  const melden = (m: string, f = "", liste: string[] = []) => {
    setMeldung(m);
    setFehler(f);
    setUebersprungen(liste);
  };

  // «Gültig am»: leer zeigt alle; ein Datum zeigt, was an diesem Tag gilt
  const stichtag = gueltigAm.trim() ? datumLesen(gueltigAm, heute()) : "";
  const sichtbar = useMemo(() => {
    const s = suche.trim().toLowerCase();
    return (stellen.data ?? []).filter(
      (k) =>
        (status === "alle" || (status === "gesperrt") === !k.aktiv) &&
        (!stichtag || giltAm(k, stichtag)) &&
        (!s || k.nummer.toLowerCase().includes(s) || k.bezeichnung.toLowerCase().includes(s)),
    );
  }, [stellen.data, suche, status, stichtag]);

  // Die Auswahl umfasst nur angezeigte Kostenstellen
  useEffect(() => {
    setAuswahl((alt) => {
      const bleibt = new Set(sichtbar.filter((k) => alt.has(k.nummer)).map((k) => k.nummer));
      return bleibt.size === alt.size ? alt : bleibt;
    });
  }, [sichtbar]);
  const alle = sichtbar.length > 0 && auswahl.size === sichtbar.length;
  useEffect(() => {
    if (alleWahl.current) alleWahl.current.indeterminate = auswahl.size > 0 && !alle;
  }, [auswahl, alle]);

  const umschalten = (nummer: string) =>
    setAuswahl((alt) => {
      const neu = new Set(alt);
      if (!neu.delete(nummer)) neu.add(nummer);
      return neu;
    });
  const gewaehlt = () => sichtbar.filter((k) => auswahl.has(k.nummer)).map((k) => k.nummer);

  function bereichWaehlen(e: FormEvent) {
    e.preventDefault();
    const [v, b] = [von.trim(), bis.trim()];
    if (!NUMMER.test(v) || !NUMMER.test(b)) return melden("", "Kostenstelle von und bis: je eine Nummer");
    const treffer = sichtbar.filter((k) => imKostenstellenbereich(k.nummer, v, b)).map((k) => k.nummer);
    if (treffer.length === 0) return melden("", `Im Bereich ${v} bis ${b} liegt keine angezeigte Kostenstelle.`);
    setAuswahl((alt) => new Set([...alt, ...treffer]));
    melden(`${anzahl(treffer.length)} im Bereich ${v} bis ${b} ausgewählt.`);
  }

  /** Ergebnis der Sammelaktion als Meldung: was erledigt ist, und je übersprungene Kostenstelle der Grund */
  async function ergebnisZeigen(r: KostenstellenSammelaktionErgebnis) {
    await neuLaden();
    setAuswahl(new Set());
    const ok = r.erledigt.length ? `${anzahl(r.erledigt.length)} ${ERLEDIGT[r.aktion]}: ${r.erledigt.map((x) => x.nummer).join(", ")}.` : "";
    const nein = r.uebersprungen.length ? `${anzahl(r.uebersprungen.length)} übersprungen:` : "";
    melden(ok, nein, r.uebersprungen.map((x) => `${zeileText(x)} (${grund(r.aktion, x.code, x.meldung)})`));
  }

  async function ausfuehren(aktion: KostenstellenSammelAktion, mehr: { gueltigVon?: string | null; gueltigBis?: string | null; nurPruefen?: boolean } = {}): Promise<KostenstellenSammelaktionErgebnis | null> {
    setLaeuft(true);
    try {
      return await api.kostenstellenSammelaktion(u, { aktion, nummern: gewaehlt(), ...mehr });
    } catch (err) {
      melden("", (err as Error).message);
      return null;
    } finally {
      setLaeuft(false);
    }
  }
  async function sofort(aktion: "sperren" | "aktivieren") {
    const r = await ausfuehren(aktion);
    if (r) await ergebnisZeigen(r);
  }
  async function loeschenPruefen() {
    const r = await ausfuehren("loeschen", { nurPruefen: true });
    if (r) setLoeschen(r);
  }
  async function loeschenBestaetigt() {
    setLoeschen(null);
    const r = await ausfuehren("loeschen");
    if (r) await ergebnisZeigen(r);
  }

  if (unternehmen.isSuccess && !fuehrt) {
    return (
      <>
        <p className="hinweis brotkrumen">Stammdaten</p>
        <h1>Kostenstellen</h1>
        <p className="hinweis">
          Dieses Unternehmen führt keine Kostenstellen. Sie werden unter{" "}
          {firma?.inhaber ? (
            <Link to="/u/$u/einstellungen" params={{ u }}>
              Einstellungen › Unternehmen
            </Link>
          ) : (
            "Einstellungen › Unternehmen"
          )}{" "}
          aktiviert.
        </p>
      </>
    );
  }
  if (stellen.isError) return <p className="fehler">{(stellen.error as Error).message}</p>;
  if (!stellen.data) return <p className="hinweis">Laden …</p>;
  const keine = auswahl.size === 0 || laeuft;

  return (
    <>
      <p className="hinweis brotkrumen">Stammdaten</p>
      <h1>Kostenstellen</h1>
      <form className="kopfzeile filter" onSubmit={bereichWaehlen}>
        <label className="breit">
          Suche <input type="search" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Nummer oder Bezeichnung" />
        </label>
        <label>
          Kostenstelle von <input className="kurz" value={von} onChange={(e) => setVon(e.target.value)} maxLength={20} />
        </label>
        <label>
          bis <input className="kurz" value={bis} onChange={(e) => setBis(e.target.value)} maxLength={20} aria-label="Kostenstelle bis" />
        </label>
        <button className="zweit">Bereich auswählen</button>
        <label>
          Gültig am <input value={gueltigAm} onChange={(e) => setGueltigAm(e.target.value)} size={10} aria-invalid={stichtag === null} />
        </label>
        <label>
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="alle">Alle</option>
            <option value="aktiv">Aktiv</option>
            <option value="gesperrt">Gesperrt</option>
          </select>
        </label>
      </form>
      <div className="aktionen oben">
        <button type="button" onClick={() => setBearbeiten("neu")}>
          Kostenstelle anlegen
        </button>
        <button type="button" className="zweit" disabled={keine} onClick={() => setAendern(true)}>
          Ändern
        </button>
        <button type="button" className="zweit" disabled={keine} onClick={() => sofort("sperren")}>
          Sperren
        </button>
        <button type="button" className="zweit" disabled={keine} onClick={() => sofort("aktivieren")}>
          Aktivieren
        </button>
        <button type="button" className="zweit" disabled={keine} onClick={loeschenPruefen}>
          Löschen
        </button>
        <p className="hinweis auswahlstand" aria-live="polite">
          {auswahl.size === 0 ? "Keine Kostenstelle ausgewählt" : `${anzahl(auswahl.size)} ausgewählt`}
        </p>
      </div>
      <p className="ok" role="status">
        {meldung}
      </p>
      <p className="fehler" role="alert">
        {fehler}
      </p>
      {uebersprungen.length > 0 && (
        <ul className="uebersprungen">
          {uebersprungen.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      <div className="tabellenbereich"><table className="raster kontenplan kostenstellen">
        <thead>
          <tr>
            <th className="wahl">
              <label>
                <input
                  ref={alleWahl} type="checkbox" checked={alle} disabled={sichtbar.length === 0} aria-label="Alle angezeigten Kostenstellen auswählen"
                  onChange={() => setAuswahl(alle ? new Set() : new Set(sichtbar.map((k) => k.nummer)))}
                />
              </label>
            </th>
            <th>Nummer</th>
            <th>Bezeichnung</th>
            <th>Gültig von</th>
            <th>Gültig bis</th>
            <th>Kennzeichen</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {sichtbar.map((k) => (
            <tr key={k.id} className={[k.aktiv ? "" : "gesperrt", auswahl.has(k.nummer) ? "gewaehlt" : ""].join(" ").trim() || undefined} onClick={() => setBearbeiten(k)}>
              <td className="wahl" onClick={(e) => e.stopPropagation()}>
                <label>
                  <input type="checkbox" checked={auswahl.has(k.nummer)} onChange={() => umschalten(k.nummer)} aria-label={`Kostenstelle ${k.nummer} auswählen`} />
                </label>
              </td>
              <td className="nummer">
                <button type="button" className="zeilenknopf" aria-label={`Kostenstelle ${k.nummer} bearbeiten`}>
                  {k.nummer}
                </button>
              </td>
              <td>{k.bezeichnung}</td>
              <td className="kurz">{k.gueltigVon ? datumAnzeigen(k.gueltigVon) : ""}</td>
              <td className="kurz">{k.gueltigBis ? datumAnzeigen(k.gueltigBis) : ""}</td>
              <td>{k.bebucht && <span className="marke grau">bebucht</span>}</td>
              <td>
                <span className={`status ${k.aktiv ? "gebucht" : "entwurf"}`}>{k.aktiv ? "Aktiv" : "Gesperrt"}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <p className="hinweis">{stellen.data.length === 0 ? "Noch keine Kostenstelle. Lege die erste mit «Kostenstelle anlegen» an." : `${sichtbar.length} von ${stellen.data.length} Kostenstellen`}</p>
      {bearbeiten && (
        <KostenstelleDialog
          u={u}
          stelle={bearbeiten === "neu" ? null : bearbeiten}
          vergeben={stellen.data}
          schliessen={() => setBearbeiten(null)}
          fertig={async (m) => {
            setBearbeiten(null);
            await neuLaden();
            melden(m);
          }}
        />
      )}
      {aendern && (
        <AendernDialog
          nummern={gewaehlt()}
          schliessen={() => setAendern(false)}
          ausfuehren={async (werte) => {
            setAendern(false);
            const r = await ausfuehren("aendern", werte);
            if (r) await ergebnisZeigen(r);
          }}
        />
      )}
      {loeschen && (
        <AlertDialog.Root open onOpenChange={(o) => !o && setLoeschen(null)}>
          <AlertDialog.Portal>
            <AlertDialog.Overlay className="overlay" />
            <AlertDialog.Content className="dialog hoch">
              <AlertDialog.Title>{loeschen.erledigt.length ? `${anzahl(loeschen.erledigt.length)} löschen?` : "Keine Kostenstelle lässt sich löschen"}</AlertDialog.Title>
              <AlertDialog.Description>
                {loeschen.erledigt.length
                  ? `${loeschen.erledigt.length === 1 ? "Diese Kostenstelle wird" : "Diese Kostenstellen werden"} aus den Stammdaten entfernt. Das Änderungsprotokoll bleibt erhalten.`
                  : "Von den ausgewählten Kostenstellen erfüllt keine die Bedingungen zum Löschen."}
              </AlertDialog.Description>
              {loeschen.erledigt.length > 0 && (
                <div className="rollbereich kurz">
                  <ul aria-label="Wird gelöscht">
                    {loeschen.erledigt.map((x) => (
                      <li key={x.nummer}>{zeileText(x)}</li>
                    ))}
                  </ul>
                </div>
              )}
              {loeschen.uebersprungen.length > 0 && (
                <>
                  <p>
                    <strong>{loeschen.uebersprungen.length === 1 ? "1 Kostenstelle wird übersprungen:" : `${loeschen.uebersprungen.length} Kostenstellen werden übersprungen:`}</strong>
                  </p>
                  <div className="rollbereich kurz">
                    <ul aria-label="Wird übersprungen">
                      {loeschen.uebersprungen.map((x) => (
                        <li key={x.nummer}>
                          {zeileText(x)}: {grund("loeschen", x.code, x.meldung)}
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              )}
              <div className="aktionen">
                <AlertDialog.Cancel asChild>
                  <button type="button" className="zweit">
                    Abbrechen
                  </button>
                </AlertDialog.Cancel>
                <button type="button" disabled={loeschen.erledigt.length === 0} onClick={loeschenBestaetigt}>
                  {loeschen.erledigt.length ? `${anzahl(loeschen.erledigt.length)} löschen` : "Löschen"}
                </button>
              </div>
            </AlertDialog.Content>
          </AlertDialog.Portal>
        </AlertDialog.Root>
      )}
    </>
  );
}

type Wahl = "bleibt" | "setzen" | "leeren";

/** Massenänderung: Gültig von und Gültig bis für alle ausgewählten Kostenstellen; «Nicht ändern» lässt den Wert je Kostenstelle */
function AendernDialog({ nummern, schliessen, ausfuehren }: { nummern: string[]; schliessen: () => void; ausfuehren: (werte: { gueltigVon?: string | null; gueltigBis?: string | null }) => Promise<void> }) {
  const [vonWahl, setVonWahl] = useState<Wahl>("bleibt");
  const [bisWahl, setBisWahl] = useState<Wahl>("bleibt");
  const [von, setVon] = useState("");
  const [bis, setBis] = useState("");
  const [fehler, setFehler] = useState("");
  const n = nummern.length;
  const wert = (name: string, wahl: Wahl, t: string): { ok: boolean; wert?: string | null } => {
    if (wahl === "bleibt") return { ok: true };
    if (wahl === "leeren") return { ok: true, wert: null };
    const d = datumFeld(t);
    if (!d) {
      setFehler(`${name}: Datum ungültig (z. B. 1.1.2027)`);
      return { ok: false };
    }
    return { ok: true, wert: d };
  };
  const feld = (name: string, wahl: Wahl, setWahl: (w: Wahl) => void, t: string, setT: (s: string) => void, fokus: boolean) => (
    <div className="paar">
      <label>
        {name}
        <select value={wahl} onChange={(e) => setWahl(e.target.value as Wahl)} autoFocus={fokus}>
          <option value="bleibt">Nicht ändern</option>
          <option value="setzen">Setzen auf</option>
          <option value="leeren">Leeren</option>
        </select>
      </label>
      <label>
        Datum <input value={wahl === "setzen" ? t : ""} onChange={(e) => setT(e.target.value)} disabled={wahl !== "setzen"} aria-label={`${name}: Datum`} />
      </label>
    </div>
  );
  return (
    <Dialog.Root open onOpenChange={(o) => !o && schliessen()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog hoch">
          <Dialog.Title>{anzahl(n)} ändern</Dialog.Title>
          <Dialog.Description>
            {n === 1 ? `Kostenstelle ${nummern[0]}.` : `Kostenstellen ${nummern[0]} bis ${nummern[n - 1]}.`} Felder auf «Nicht ändern» bleiben, wie sie sind.
          </Dialog.Description>
          <form
            className="formular"
            onSubmit={(e) => {
              e.preventDefault();
              setFehler("");
              const v = wert("Gültig von", vonWahl, von);
              if (!v.ok) return;
              const b = wert("Gültig bis", bisWahl, bis);
              if (!b.ok) return;
              if (v.wert && b.wert && v.wert > b.wert) return setFehler("Gültig von liegt nach Gültig bis");
              void ausfuehren({ ...(v.wert !== undefined ? { gueltigVon: v.wert } : {}), ...(b.wert !== undefined ? { gueltigBis: b.wert } : {}) });
            }}
          >
            {feld("Gültig von", vonWahl, setVonWahl, von, setVon, true)}
            {feld("Gültig bis", bisWahl, setBisWahl, bis, setBis, false)}
            <div className="aktionen">
              <button type="button" className="zweit" onClick={schliessen}>
                Abbrechen
              </button>
              <button disabled={vonWahl === "bleibt" && bisWahl === "bleibt"}>Ändern</button>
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

/** Kostenstelle anlegen (stelle = null) oder bearbeiten. Bebucht: die Nummer ist fest. Gesperrt: nur aktivieren. */
function KostenstelleDialog({ u, stelle, vergeben, schliessen, fertig }: { u: string; stelle: Kostenstelle | null; vergeben: Kostenstelle[]; schliessen: () => void; fertig: (meldung: string) => Promise<void> }) {
  const [nummer, setNummer] = useState(stelle?.nummer ?? "");
  const [bezeichnung, setBezeichnung] = useState(stelle?.bezeichnung ?? "");
  const [von, setVon] = useState(stelle?.gueltigVon ? datumAnzeigen(stelle.gueltigVon) : "");
  const [bis, setBis] = useState(stelle?.gueltigBis ? datumAnzeigen(stelle.gueltigBis) : "");
  const [fehler, setFehler] = useState("");
  const [laeuft, setLaeuft] = useState(false);
  const gesperrt = stelle?.aktiv === false;
  const fest = stelle?.bebucht === true || gesperrt;

  async function senden(arbeit: () => Promise<string>) {
    setFehler("");
    setLaeuft(true);
    try {
      await fertig(await arbeit());
    } catch (err) {
      setFehler((err as Error).message);
      setLaeuft(false);
    }
  }

  function speichern(e: FormEvent) {
    e.preventDefault();
    setFehler("");
    const n = nummer.trim();
    if (!NUMMER.test(n)) return setFehler("Nummer: 1 bis 20 Zeichen aus Buchstaben, Ziffern, Punkt, Bindestrich und Unterstrich");
    if (n !== stelle?.nummer && vergeben.some((k) => k.nummer === n)) return setFehler(`Die Kostenstelle ${n} gibt es bereits`);
    if (!bezeichnung.trim()) return setFehler("Bitte eine Bezeichnung eingeben");
    const gueltigVon = datumFeld(von);
    if (gueltigVon === undefined) return setFehler("Gültig von: Datum ungültig (z. B. 1.1.2027)");
    const gueltigBis = datumFeld(bis);
    if (gueltigBis === undefined) return setFehler("Gültig bis: Datum ungültig (z. B. 31.12.2027)");
    if (gueltigVon && gueltigBis && gueltigVon > gueltigBis) return setFehler("Gültig von liegt nach Gültig bis");
    const e2: KostenstelleEingabe = { bezeichnung: bezeichnung.trim(), gueltigVon, gueltigBis, ...(stelle?.bebucht ? {} : { nummer: n }) };
    void senden(async () => {
      if (stelle) {
        await api.kostenstelleAendern(u, stelle.nummer, e2);
        return `Kostenstelle ${n} ist gespeichert.`;
      }
      await api.kostenstelleAnlegen(u, e2);
      return `Kostenstelle ${n} ist angelegt.`;
    });
  }

  return (
    <Dialog.Root open onOpenChange={(o) => !o && schliessen()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog hoch" aria-describedby={undefined}>
          <Dialog.Title>{stelle ? `Kostenstelle ${stelle.nummer} bearbeiten` : "Kostenstelle anlegen"}</Dialog.Title>
          <form onSubmit={speichern} className="formular">
            <div className="paar schmal-breit">
              <label>
                Nummer
                <input value={nummer} onChange={(e) => setNummer(e.target.value)} maxLength={20} required disabled={fest} autoFocus={!stelle} />
              </label>
              <label>
                Bezeichnung <input value={bezeichnung} onChange={(e) => setBezeichnung(e.target.value)} required maxLength={200} disabled={gesperrt} autoFocus={!!stelle && !gesperrt} />
              </label>
            </div>
            <div className="paar">
              <label>
                Gültig von <input value={von} onChange={(e) => setVon(e.target.value)} disabled={gesperrt} />
              </label>
              <label>
                Gültig bis <input value={bis} onChange={(e) => setBis(e.target.value)} disabled={gesperrt} />
              </label>
            </div>
            <div className="aktionen">
              <button type="button" className="zweit" onClick={schliessen}>
                Abbrechen
              </button>
              {gesperrt ? (
                <button
                  type="button"
                  disabled={laeuft}
                  onClick={() =>
                    void senden(async () => {
                      await api.kostenstelleAendern(u, stelle!.nummer, { aktiv: true });
                      return `Kostenstelle ${stelle!.nummer} ist aktiviert.`;
                    })
                  }
                >
                  Aktivieren
                </button>
              ) : (
                <button disabled={laeuft}>{stelle ? "Speichern" : "Anlegen"}</button>
              )}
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
