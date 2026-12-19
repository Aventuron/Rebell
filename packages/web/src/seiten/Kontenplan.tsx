import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { AlertDialog, Dialog } from "radix-ui";
import { api, kontoText, type Konto, type KontoArt, type KontoEingabe, type KontoKostenstelle, type KontoMwst, type SammelAktion, type SammelaktionEingabe, type SammelaktionErgebnis, type Sammelkonto } from "../api.js";
import { imKontobereich } from "../eingabe.js";

const ART: Record<KontoArt, string> = { aktiv: "Aktiv", passiv: "Passiv", aufwand: "Aufwand", ertrag: "Ertrag" };
const MWST: Record<KontoMwst, string> = { ja: "Ja", nein: "Nein", optional: "Optional" };
const KOSTENSTELLE: Record<KontoKostenstelle, string> = { pflicht: "Pflicht", nicht_erlaubt: "Nicht erlaubt", optional: "Optional" };

/** Art nach der ersten Ziffer der Kontonummer (Vorschlag beim Anlegen) */
const artVorschlag = (nummer: string): KontoArt | "" =>
  (({ "1": "aktiv", "2": "passiv", "3": "ertrag", "4": "aufwand", "5": "aufwand", "6": "aufwand" }) as Record<string, KontoArt>)[nummer.trim()[0] ?? ""] ?? "";

const text = (b: string | { de?: string }) => (typeof b === "string" ? b : (b.de ?? ""));

const SAMMEL: Record<Sammelkonto, string> = { debitoren: "Debitoren", kreditoren: "Kreditoren" };

/** Grund, warum die Sammelaktion ein Konto überspringt, in den Worten der Seite */
function grund(aktion: SammelAktion, code: string, meldung: string): string {
  if (code === "unveraendert") return aktion === "sperren" ? "bereits gesperrt" : aktion === "aktivieren" ? "bereits aktiv" : "hat diese Werte schon";
  return (
    ({
      konto_bebucht: "bebucht",
      konto_gesperrt: "gesperrt, zuerst aktivieren",
      konto_systemkonto: "MWST-Konto",
      sammelkonto_standard: "Standard-Sammelkonto",
      sammelkonto_verwendet: "Kunden oder Lieferanten verweisen darauf",
      nicht_gefunden: "nicht gefunden",
    }) as Record<string, string>
  )[code] ?? meldung;
}

const anzahl = (n: number) => (n === 1 ? "1 Konto" : `${n} Konten`);
const ERLEDIGT: Record<SammelAktion, string> = { sperren: "gesperrt", aktivieren: "aktiviert", loeschen: "gelöscht", aendern: "geändert" };
const zeileText = (z: { nummer: string; bezeichnung: string | null }) => `${z.nummer}${z.bezeichnung ? ` ${z.bezeichnung}` : ""}`;

/**
 * Kontenplan des Unternehmens (Sprint 7 und 9, nur Inhaber): alle Konten in einer Tabelle. Ein Klick auf eine Zeile
 * öffnet das Konto zum Bearbeiten. Konten werden mit der Checkbox oder über «Konto von/bis» ausgewählt; «Ändern»,
 * «Sperren», «Aktivieren» und «Löschen» wirken auf die Auswahl (Sammelaktion der API). Die Regeln (bebucht, gesperrt,
 * MWST-Konto, Sammelkonto) erzwingt die Datenbank; was nicht geht, wird übersprungen und mit Grund gemeldet.
 * Erklärungen stehen in der Hilfe, nicht auf der Seite.
 */
export function Kontenplan() {
  const { u } = useParams({ from: "/u/$u/kontenplan" });
  const qc = useQueryClient();
  const konten = useQuery({ queryKey: ["konten", u], queryFn: () => api.konten(u) });
  const codes = useQuery({ queryKey: ["mwst-codes", u], queryFn: () => api.mwstCodes(u) });
  // Die Kostenstelle je Konto erscheint nur, wenn das Unternehmen die Kostenstellen aktiviert hat
  const unternehmen = useQuery({ queryKey: ["unternehmen"], queryFn: api.unternehmen });
  const mitKostenstelle = unternehmen.data?.find((x) => x.id === u)?.kostenstellen_aktiv === true;
  const [suche, setSuche] = useState("");
  const [status, setStatus] = useState<"alle" | "aktiv" | "gesperrt">("alle");
  const [von, setVon] = useState("");
  const [bis, setBis] = useState("");
  const [auswahl, setAuswahl] = useState<Set<string>>(new Set());
  const [bearbeiten, setBearbeiten] = useState<Konto | "neu" | null>(null);
  const [ergaenzen, setErgaenzen] = useState(false);
  const [aendern, setAendern] = useState(false);
  const [loeschen, setLoeschen] = useState<SammelaktionErgebnis | null>(null);
  const [meldung, setMeldung] = useState("");
  const [fehler, setFehler] = useState("");
  const [uebersprungen, setUebersprungen] = useState<string[]>([]);
  const [laeuft, setLaeuft] = useState(false);
  const alleWahl = useRef<HTMLInputElement>(null);

  const neuLaden = () => qc.invalidateQueries({ queryKey: ["konten", u] });
  const melden = (m: string, f = "", liste: string[] = []) => {
    setMeldung(m);
    setFehler(f);
    setUebersprungen(liste);
  };

  const codeName = useMemo(() => new Map((codes.data ?? []).map((c) => [c.id, c.code])), [codes.data]);
  const sichtbar = useMemo(() => {
    const s = suche.trim().toLowerCase();
    return (konten.data ?? []).filter(
      (k) =>
        (status === "alle" || (status === "gesperrt") === k.gesperrt) &&
        (!s || k.nummer.startsWith(s) || kontoText(k).toLowerCase().includes(s) || (k.gruppe ?? "").toLowerCase().includes(s)),
    );
  }, [konten.data, suche, status]);

  // Die Auswahl umfasst nur angezeigte Konten: wer Suche oder Filter ändert, behält, was noch zu sehen ist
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

  function bereichWaehlen(e: FormEvent) {
    e.preventDefault();
    const [v, b] = [von.trim(), bis.trim()];
    if (!/^\d{1,6}$/.test(v) || !/^\d{1,6}$/.test(b)) return melden("", "Konto von und bis: je 1 bis 6 Ziffern");
    const treffer = sichtbar.filter((k) => imKontobereich(k.nummer, v, b)).map((k) => k.nummer);
    if (treffer.length === 0) return melden("", `Im Bereich ${v} bis ${b} liegt kein angezeigtes Konto.`);
    setAuswahl((alt) => new Set([...alt, ...treffer]));
    melden(`${anzahl(treffer.length)} im Bereich ${v} bis ${b} ausgewählt.`);
  }

  /** Ergebnis der Sammelaktion als Meldung: was erledigt ist, und je übersprungenes Konto der Grund */
  async function ergebnisZeigen(r: SammelaktionErgebnis) {
    await neuLaden();
    setAuswahl(new Set());
    const ok = r.erledigt.length ? `${anzahl(r.erledigt.length)} ${ERLEDIGT[r.aktion]}: ${r.erledigt.map((x) => x.nummer).join(", ")}.` : "";
    const nein = r.uebersprungen.length ? `${anzahl(r.uebersprungen.length)} übersprungen:` : "";
    melden(ok, nein, r.uebersprungen.map((x) => `${zeileText(x)} (${grund(r.aktion, x.code, x.meldung)})`));
  }

  async function ausfuehren(e: SammelaktionEingabe): Promise<SammelaktionErgebnis | null> {
    setLaeuft(true);
    try {
      return await api.kontenSammelaktion(u, e);
    } catch (err) {
      melden("", (err as Error).message);
      return null;
    } finally {
      setLaeuft(false);
    }
  }

  const nummern = () => sichtbar.filter((k) => auswahl.has(k.nummer)).map((k) => k.nummer);
  async function sofort(aktion: "sperren" | "aktivieren") {
    const r = await ausfuehren({ aktion, nummern: nummern() });
    if (r) await ergebnisZeigen(r);
  }
  // Löschen: zuerst prüfen (nichts wird gespeichert), dann die Rückfrage mit beiden Listen
  async function loeschenPruefen() {
    const r = await ausfuehren({ aktion: "loeschen", nummern: nummern(), nurPruefen: true });
    if (r) setLoeschen(r);
  }
  async function loeschenBestaetigt() {
    setLoeschen(null);
    const r = await ausfuehren({ aktion: "loeschen", nummern: nummern() });
    if (r) await ergebnisZeigen(r);
  }

  if (konten.isError) return <p className="fehler">{(konten.error as Error).message}</p>;
  if (!konten.data) return <p className="hinweis">Laden …</p>;
  const keine = auswahl.size === 0 || laeuft;

  return (
    <>
      <h1>Kontenplan</h1>
      <form className="kopfzeile filter" onSubmit={bereichWaehlen}>
        <label className="breit">
          Suche <input type="search" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Nummer, Bezeichnung oder Gruppe" />
        </label>
        <label>
          Konto von <input className="kurz" value={von} onChange={(e) => setVon(e.target.value)} inputMode="numeric" maxLength={6} />
        </label>
        <label>
          bis <input className="kurz" value={bis} onChange={(e) => setBis(e.target.value)} inputMode="numeric" maxLength={6} aria-label="Konto bis" />
        </label>
        <button className="zweit">Bereich auswählen</button>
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
          Konto anlegen
        </button>
        <button type="button" className="zweit" onClick={() => setErgaenzen(true)}>
          Aus KMU-Kontenrahmen ergänzen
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
          {auswahl.size === 0 ? "Kein Konto ausgewählt" : `${anzahl(auswahl.size)} ausgewählt`}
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
          {uebersprungen.map((z) => (
            <li key={z}>{z}</li>
          ))}
        </ul>
      )}
      <div className="tabellenbereich"><table className="raster kontenplan">
        <thead>
          <tr>
            <th className="wahl">
              <input
                ref={alleWahl} type="checkbox" checked={alle} disabled={sichtbar.length === 0} aria-label="Alle angezeigten Konten auswählen"
                onChange={() => setAuswahl(alle ? new Set() : new Set(sichtbar.map((k) => k.nummer)))}
              />
            </th>
            <th>Nummer</th>
            <th>Bezeichnung</th>
            <th>Art</th>
            <th>Gruppe</th>
            <th>MWST</th>
            {mitKostenstelle && <th>Kostenstelle</th>}
            <th>Kennzeichen</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {sichtbar.map((k) => (
            <tr key={k.id} className={[k.gesperrt ? "gesperrt" : "", auswahl.has(k.nummer) ? "gewaehlt" : ""].join(" ").trim() || undefined} onClick={() => setBearbeiten(k)}>
              <td className="wahl" onClick={(e) => e.stopPropagation()}>
                <label>
                  <input type="checkbox" checked={auswahl.has(k.nummer)} onChange={() => umschalten(k.nummer)} aria-label={`Konto ${k.nummer} auswählen`} />
                </label>
              </td>
              <td className="nummer">
                <button type="button" className="zeilenknopf" aria-label={`Konto ${k.nummer} ${k.gesperrt ? "ansehen" : "bearbeiten"}`}>
                  {k.nummer}
                </button>
              </td>
              <td>{kontoText(k)}</td>
              <td>{ART[k.art as KontoArt] ?? k.art}</td>
              <td>{k.gruppe ?? ""}</td>
              <td>
                {MWST[k.mwst ?? "optional"]}
                {k.mwst_code_id && codeName.get(k.mwst_code_id) ? ` (${codeName.get(k.mwst_code_id)})` : ""}
              </td>
              {mitKostenstelle && <td className="kurz">{KOSTENSTELLE[k.kostenstelle ?? "optional"]}</td>}
              <td>
                {k.sammelkonto && <span className="marke">Sammelkonto {SAMMEL[k.sammelkonto as Sammelkonto] ?? k.sammelkonto}</span>}
                {k.sammelkonto_standard && <span className="marke">Standard</span>}
                {k.systemkonto && <span className="marke">MWST-Konto</span>}
                {k.bebucht && <span className="marke grau">bebucht</span>}
              </td>
              <td>
                <span className={`status ${k.gesperrt ? "entwurf" : "gebucht"}`}>{k.gesperrt ? "Gesperrt" : "Aktiv"}</span>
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
          mitKostenstelle={mitKostenstelle}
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
      {aendern && (
        <AendernDialog
          nummern={nummern()}
          mitKostenstelle={mitKostenstelle}
          schliessen={() => setAendern(false)}
          ausfuehren={async (werte) => {
            setAendern(false);
            const r = await ausfuehren({ aktion: "aendern", nummern: nummern(), ...werte });
            if (r) await ergebnisZeigen(r);
          }}
        />
      )}
      {loeschen && (
        <AlertDialog.Root open onOpenChange={(o) => !o && setLoeschen(null)}>
          <AlertDialog.Portal>
            <AlertDialog.Overlay className="overlay" />
            <AlertDialog.Content className="dialog hoch">
              <AlertDialog.Title>{loeschen.erledigt.length ? `${anzahl(loeschen.erledigt.length)} löschen?` : "Kein Konto lässt sich löschen"}</AlertDialog.Title>
              <AlertDialog.Description>
                {loeschen.erledigt.length
                  ? `${loeschen.erledigt.length === 1 ? "Dieses Konto wird" : "Diese Konten werden"} aus dem Kontenplan entfernt. Das Änderungsprotokoll bleibt erhalten.`
                  : "Von den ausgewählten Konten erfüllt keines die Bedingungen zum Löschen."}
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
                    <strong>{loeschen.uebersprungen.length === 1 ? "1 Konto wird übersprungen:" : `${loeschen.uebersprungen.length} Konten werden übersprungen:`}</strong>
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

/** Massenänderung: MWST und Pflicht-Kostenstelle für alle ausgewählten Konten; «Nicht ändern» lässt den Wert je Konto */
function AendernDialog({ nummern, mitKostenstelle, schliessen, ausfuehren }: { nummern: string[]; mitKostenstelle: boolean; schliessen: () => void; ausfuehren: (werte: { mwst?: KontoMwst; kostenstelle?: KontoKostenstelle }) => Promise<void> }) {
  const [mwst, setMwst] = useState<KontoMwst | "">("");
  const [kostenstelle, setKostenstelle] = useState<KontoKostenstelle | "">("");
  const n = nummern.length;
  return (
    <Dialog.Root open onOpenChange={(o) => !o && schliessen()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog hoch">
          <Dialog.Title>{anzahl(n)} ändern</Dialog.Title>
          <Dialog.Description>
            {n === 1 ? `Konto ${nummern[0]}.` : `Konten ${nummern[0]} bis ${nummern[n - 1]}.`} Felder auf «Nicht ändern» bleiben, wie sie sind.
          </Dialog.Description>
          <form
            className="formular"
            onSubmit={(e) => {
              e.preventDefault();
              void ausfuehren({ ...(mwst ? { mwst } : {}), ...(kostenstelle ? { kostenstelle } : {}) });
            }}
          >
            <label>
              MWST
              <select value={mwst} onChange={(e) => setMwst(e.target.value as KontoMwst | "")} autoFocus>
                <option value="">Nicht ändern</option>
                {Object.entries(MWST).map(([w, t]) => (
                  <option key={w} value={w}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            {mitKostenstelle && (
              <label>
                Kostenstelle
                <select value={kostenstelle} onChange={(e) => setKostenstelle(e.target.value as KontoKostenstelle | "")}>
                  <option value="">Nicht ändern</option>
                  {Object.entries(KOSTENSTELLE).map(([w, t]) => (
                    <option key={w} value={w}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="aktionen">
              <button type="button" className="zweit" onClick={schliessen}>
                Abbrechen
              </button>
              <button disabled={!mwst && !kostenstelle}>{anzahl(n)} ändern</button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Konto anlegen (konto = null) oder bearbeiten. Bebucht: Nummer, Art und Sammelkonto sind fest. Gesperrt: nur ansehen. */
function KontoDialog({ u, konto, mitKostenstelle, vergeben, schliessen, fertig }: { u: string; konto: Konto | null; mitKostenstelle: boolean; vergeben: Konto[]; schliessen: () => void; fertig: (meldung: string) => Promise<void> }) {
  const gruppen = useQuery({ queryKey: ["kontengruppen"], queryFn: api.kontengruppen, staleTime: Infinity });
  const codes = useQuery({ queryKey: ["mwst-codes", u], queryFn: () => api.mwstCodes(u) });
  const [nummer, setNummer] = useState(konto?.nummer ?? "");
  const [bezeichnung, setBezeichnung] = useState(konto ? kontoText(konto) : "");
  const [art, setArt] = useState<KontoArt | "">((konto?.art as KontoArt) ?? "");
  const [artGewaehlt, setArtGewaehlt] = useState(konto !== null);
  const [gruppe, setGruppe] = useState(konto?.gruppe ?? "");
  const [mwst, setMwst] = useState<KontoMwst>(konto?.mwst ?? "optional");
  const [mwstCode, setMwstCode] = useState(konto?.mwst_code_id ?? "");
  // Neues Konto: leer heisst Vorgabe nach der Art (Bilanz «Nicht erlaubt», Erfolgsrechnung «Pflicht»)
  const [kostenstelle, setKostenstelle] = useState<KontoKostenstelle | "">(konto?.kostenstelle ?? "");
  const [sammel, setSammel] = useState<Sammelkonto | "">((konto?.sammelkonto as Sammelkonto | null) ?? "");
  const [standard, setStandard] = useState(konto?.sammelkonto_standard ?? false);
  const [fehler, setFehler] = useState("");
  const [laeuft, setLaeuft] = useState(false);
  const kostenstelleWert: KontoKostenstelle = kostenstelle || (art === "aufwand" || art === "ertrag" ? "pflicht" : "nicht_erlaubt");
  const fest = konto?.bebucht === true;
  const nurLesen = konto?.gesperrt === true;
  // Debitoren nur an Aktivkonten, Kreditoren nur an Passivkonten
  const sammelMoeglich: Sammelkonto | "" = art === "aktiv" ? "debitoren" : art === "passiv" ? "kreditoren" : "";
  const sammelWert = sammel && sammel === sammelMoeglich ? sammel : "";
  const istStandard = konto?.sammelkonto_standard === true && sammelWert === konto.sammelkonto;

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
    const e2: KontoEingabe = { bezeichnung: bezeichnung.trim(), gruppe, mwst, mwstCodeId: mwst === "nein" ? null : mwstCode || null, ...(mitKostenstelle ? { kostenstelle: kostenstelleWert } : {}) };
    if (!fest) {
      e2.nummer = nummer.trim();
      e2.art = art;
      if ((sammelWert || null) !== (konto?.sammelkonto ?? null)) e2.sammelkonto = sammelWert || null;
    }
    // Den Standard gibt ein Konto nur ab, indem ein anderes Standard wird: gesendet wird nur das Setzen
    if (sammelWert && standard && !istStandard) e2.sammelkontoStandard = true;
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
          <Dialog.Title>{konto ? (nurLesen ? `Konto ${konto.nummer} (gesperrt)` : `Konto ${konto.nummer} bearbeiten`) : "Konto anlegen"}</Dialog.Title>
          {/* Sprint 15: aus dem Kontenplan zum Kontoauszug (die Nummer in der Tabelle öffnet dieses Fenster) */}
          {konto && (
            <p>
              <Link to="/u/$u/berichte/kontoauszug" params={{ u }} search={{ konto: konto.nummer }}>
                Kontoauszug öffnen
              </Link>
            </p>
          )}
          <form onSubmit={speichern} className="formular">
           <fieldset className="ohne-rahmen" disabled={nurLesen}>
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
                      {c.code} {c.bezeichnung}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {mitKostenstelle && (
              <label>
                Kostenstelle
                <select name="kostenstelle" value={kostenstelleWert} onChange={(e) => setKostenstelle(e.target.value as KontoKostenstelle)}>
                  {Object.entries(KOSTENSTELLE).map(([w, t]) => (
                    <option key={w} value={w}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="paar">
              <label>
                Sammelkonto
                <select name="sammelkonto" value={sammelWert} onChange={(e) => setSammel(e.target.value as Sammelkonto | "")} disabled={fest || !sammelMoeglich}>
                  <option value="">Kein Sammelkonto</option>
                  {sammelMoeglich && <option value={sammelMoeglich}>{SAMMEL[sammelMoeglich]}</option>}
                </select>
              </label>
              <label className="haken unten">
                <input type="checkbox" checked={!!sammelWert && (standard || istStandard)} onChange={(e) => setStandard(e.target.checked)} disabled={!sammelWert || istStandard} /> Standard für{" "}
                {SAMMEL[sammelWert || sammelMoeglich || "debitoren"]}
              </label>
            </div>
           </fieldset>
            <div className="aktionen">
              <button type="button" className="zweit" onClick={schliessen}>
                {nurLesen ? "Schliessen" : "Abbrechen"}
              </button>
              {!nurLesen && <button disabled={laeuft}>{konto ? "Speichern" : "Anlegen"}</button>}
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
