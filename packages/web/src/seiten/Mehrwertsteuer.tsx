import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { AlertDialog, Dialog } from "radix-ui";
import { api, kontoText, type Betragsart, type MwstCode, type MwstCodeEingabe, type MwstSammelAktion, type MwstSammelaktionErgebnis, type MwstTyp } from "../api.js";
import { datumAnzeigen, datumLesen, heute } from "../eingabe.js";
import { useKonten } from "./konten.js";

export const MWST_TYP: Record<MwstTyp, string> = { umsatzsteuer: "Umsatzsteuer", vorsteuer: "Vorsteuer", bezugsteuer: "Bezugsteuer", andere: "Andere" };
export const BETRAGSART: Record<Betragsart, string> = { inklusive: "Inklusive", exklusive: "Exklusive", steuerbetrag: "Steuerbetrag", ohne: "Ohne Steuerbuchung" };

/** Satz ohne überflüssige Nullen: "8.10" wird "8.1%" */
export const satzText = (satz: string) => `${Number(satz).toFixed(2).replace(/0$/, "")}%`;

/** Grund, warum die Sammelaktion einen Code überspringt, in den Worten der Seite */
function grund(aktion: MwstSammelAktion, fehler: string, meldung: string): string {
  if (fehler === "unveraendert") return aktion === "sperren" ? "bereits gesperrt" : "bereits aktiv";
  return (
    ({
      mwst_code_verwendet: "verwendet",
      nicht_gefunden: "nicht gefunden",
      ungueltige_eingabe: "zuerst den Satz eintragen",
    }) as Record<string, string>
  )[fehler] ?? meldung;
}

const anzahl = (n: number) => (n === 1 ? "1 Code" : `${n} Codes`);
const ERLEDIGT: Record<MwstSammelAktion, string> = { sperren: "gesperrt", aktivieren: "aktiviert", loeschen: "gelöscht" };
const zeileText = (z: { code: string; bezeichnung: string | null }) => `${z.code}${z.bezeichnung ? ` ${z.bezeichnung}` : ""}`;

/**
 * Stammdaten › Mehrwertsteuer (Sprint 11, nur Inhaber): die Steuercodes des Unternehmens in einer Tabelle, gepflegt wie
 * der Kontenplan. Ein Klick auf eine Zeile öffnet den Code zum Bearbeiten; «Sperren», «Aktivieren» und «Löschen»
 * wirken auf die Auswahl. Die Regeln (verwendet: Code, Satz, Typ und Betragsart fest) erzwingt die Datenbank.
 * Erklärungen stehen in der Hilfe, nicht auf der Seite.
 */
export function Mehrwertsteuer() {
  const { u } = useParams({ from: "/u/$u/mehrwertsteuer" });
  const qc = useQueryClient();
  const unternehmen = useQuery({ queryKey: ["unternehmen"], queryFn: api.unternehmen });
  const firma = unternehmen.data?.find((x) => x.id === u);
  const codes = useQuery({ queryKey: ["mwst-codes", u], queryFn: () => api.mwstCodes(u) });
  const [suche, setSuche] = useState("");
  const [typ, setTyp] = useState<MwstTyp | "">("");
  const [gueltigAm, setGueltigAm] = useState(datumAnzeigen(heute()));
  const [status, setStatus] = useState<"alle" | "aktiv" | "gesperrt">("alle");
  const [auswahl, setAuswahl] = useState<Set<string>>(new Set());
  const [bearbeiten, setBearbeiten] = useState<MwstCode | "neu" | null>(null);
  const [loeschen, setLoeschen] = useState<MwstSammelaktionErgebnis | null>(null);
  const [meldung, setMeldung] = useState("");
  const [fehler, setFehler] = useState("");
  const [uebersprungen, setUebersprungen] = useState<string[]>([]);
  const [laeuft, setLaeuft] = useState(false);
  const alleWahl = useRef<HTMLInputElement>(null);

  const neuLaden = () => Promise.all([qc.invalidateQueries({ queryKey: ["mwst-codes", u] }), qc.invalidateQueries({ queryKey: ["konten", u] })]);
  const melden = (m: string, f = "", liste: string[] = []) => {
    setMeldung(m);
    setFehler(f);
    setUebersprungen(liste);
  };

  // «Gültig am»: leer zeigt alle; ein Datum zeigt, was an diesem Tag gilt
  const stichtag = gueltigAm.trim() ? datumLesen(gueltigAm, heute()) : "";
  const sichtbar = useMemo(() => {
    const s = suche.trim().toLowerCase();
    // Reihenfolge wie in der Vorgabe: nach Typ (Umsatzsteuer, Bezugsteuer, Vorsteuer, Andere), darin nach Code
    const rang = (c: MwstCode) => ["umsatzsteuer", "bezugsteuer", "vorsteuer", "andere"].indexOf(c.typ);
    return [...(codes.data ?? [])].sort((a, b) => rang(a) - rang(b) || a.code.localeCompare(b.code, "de")).filter(
      (c) =>
        (status === "alle" || (status === "gesperrt") === c.gesperrt) &&
        (!typ || c.typ === typ) &&
        (!stichtag || ((!c.gueltigVon || c.gueltigVon <= stichtag) && (!c.gueltigBis || c.gueltigBis >= stichtag))) &&
        (!s ||
          c.code.toLowerCase().includes(s) ||
          c.bezeichnung.toLowerCase().includes(s) ||
          [c.umsatzsteuerKonto, c.vorsteuerKonto, c.ziffer1, c.ziffer2].some((x) => x?.startsWith(s))),
    );
  }, [codes.data, suche, status, typ, stichtag]);

  // Die Auswahl umfasst nur angezeigte Codes
  useEffect(() => {
    setAuswahl((alt) => {
      const bleibt = new Set(sichtbar.filter((c) => alt.has(c.code)).map((c) => c.code));
      return bleibt.size === alt.size ? alt : bleibt;
    });
  }, [sichtbar]);
  const alle = sichtbar.length > 0 && auswahl.size === sichtbar.length;
  useEffect(() => {
    if (alleWahl.current) alleWahl.current.indeterminate = auswahl.size > 0 && !alle;
  }, [auswahl, alle]);

  const umschalten = (code: string) =>
    setAuswahl((alt) => {
      const neu = new Set(alt);
      if (!neu.delete(code)) neu.add(code);
      return neu;
    });

  async function ergebnisZeigen(r: MwstSammelaktionErgebnis) {
    await neuLaden();
    setAuswahl(new Set());
    const ok = r.erledigt.length ? `${anzahl(r.erledigt.length)} ${ERLEDIGT[r.aktion]}: ${r.erledigt.map((x) => x.code).join(", ")}.` : "";
    const nein = r.uebersprungen.length ? `${anzahl(r.uebersprungen.length)} übersprungen:` : "";
    melden(ok, nein, r.uebersprungen.map((x) => `${zeileText(x)} (${grund(r.aktion, x.fehler, x.meldung)})`));
  }

  async function ausfuehren(aktion: MwstSammelAktion, nurPruefen = false): Promise<MwstSammelaktionErgebnis | null> {
    setLaeuft(true);
    try {
      return await api.mwstCodesSammelaktion(u, { aktion, codes: sichtbar.filter((c) => auswahl.has(c.code)).map((c) => c.code), ...(nurPruefen ? { nurPruefen } : {}) });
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
    const r = await ausfuehren("loeschen", true);
    if (r) setLoeschen(r);
  }
  async function loeschenBestaetigt() {
    setLoeschen(null);
    const r = await ausfuehren("loeschen");
    if (r) await ergebnisZeigen(r);
  }
  async function ergaenzen() {
    setLaeuft(true);
    try {
      const r = await api.mwstCodesErgaenzen(u);
      await neuLaden();
      melden(r.angelegt.length ? `${anzahl(r.angelegt.length)} ergänzt: ${r.angelegt.join(", ")}.` : "Alle Codes der Vorgabe sind bereits vorhanden.");
    } catch (err) {
      melden("", (err as Error).message);
    } finally {
      setLaeuft(false);
    }
  }

  // Sprint 12: Ohne MWST-Pflicht fehlt die Seite im Menu; wer sie über die Adresse aufruft, sieht nur, wo die Methode gewählt wird
  if (firma && firma.mwst_methode === "keine") {
    return (
      <>
        <p className="hinweis brotkrumen">Stammdaten</p>
        <h1>Mehrwertsteuer</h1>
        <p className="hinweis">
          Dieses Unternehmen ist nicht MWST-pflichtig. Die MWST-Methode wird unter{" "}
          {firma.inhaber ? (
            <Link to="/u/$u/einstellungen" params={{ u }}>
              Einstellungen › Unternehmen
            </Link>
          ) : (
            "Einstellungen › Unternehmen"
          )}{" "}
          gewählt.
        </p>
      </>
    );
  }
  if (codes.isError) return <p className="fehler">{(codes.error as Error).message}</p>;
  if (!codes.data) return <p className="hinweis">Laden …</p>;
  const keine = auswahl.size === 0 || laeuft;

  return (
    <>
      <p className="hinweis brotkrumen">Stammdaten</p>
      <h1>Mehrwertsteuer</h1>
      <form className="kopfzeile filter" onSubmit={(e) => e.preventDefault()}>
        <label className="breit">
          Suche <input type="search" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Code, Bezeichnung, Konto oder Ziffer" />
        </label>
        <label>
          Typ
          <select value={typ} onChange={(e) => setTyp(e.target.value as MwstTyp | "")}>
            <option value="">Alle</option>
            {Object.entries(MWST_TYP).map(([w, t]) => (
              <option key={w} value={w}>
                {t}
              </option>
            ))}
          </select>
        </label>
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
          Code anlegen
        </button>
        <button type="button" className="zweit" disabled={laeuft} onClick={ergaenzen}>
          Aus Vorgabe ergänzen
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
          {auswahl.size === 0 ? "Kein Code ausgewählt" : `${anzahl(auswahl.size)} ausgewählt`}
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
      <div className="tabellenbereich"><table className="raster kontenplan mwstcodes">
        <thead>
          <tr>
            <th className="wahl">
              <input
                ref={alleWahl} type="checkbox" checked={alle} disabled={sichtbar.length === 0} aria-label="Alle angezeigten Codes auswählen"
                onChange={() => setAuswahl(alle ? new Set() : new Set(sichtbar.map((c) => c.code)))}
              />
            </th>
            <th>Code</th>
            <th>Bezeichnung</th>
            <th className="zahl">Satz</th>
            <th>Typ</th>
            <th>Betragsart</th>
            <th>Umsatzsteuerkonto</th>
            <th>Vorsteuerkonto</th>
            <th>Ziffer 1</th>
            <th>Ziffer 2</th>
            <th>Gültig von</th>
            <th>Gültig bis</th>
            <th>Kennzeichen</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {sichtbar.map((c) => (
            <tr key={c.id} className={[c.gesperrt ? "gesperrt" : "", auswahl.has(c.code) ? "gewaehlt" : ""].join(" ").trim() || undefined} onClick={() => setBearbeiten(c)}>
              <td className="wahl" onClick={(e) => e.stopPropagation()}>
                <label>
                  <input type="checkbox" checked={auswahl.has(c.code)} onChange={() => umschalten(c.code)} aria-label={`Code ${c.code} auswählen`} />
                </label>
              </td>
              <td className="nummer">
                <button type="button" className="zeilenknopf" aria-label={`Code ${c.code} bearbeiten`}>
                  {c.code}
                </button>
              </td>
              <td>{c.bezeichnung}</td>
              <td className="zahl">{satzText(c.satz)}</td>
              <td className="kurz">{MWST_TYP[c.typ] ?? c.typ}</td>
              <td className="kurz">{BETRAGSART[c.betragsart] ?? c.betragsart}</td>
              <td className="kurz">{c.umsatzsteuerKonto ?? ""}</td>
              <td className="kurz">{c.vorsteuerKonto ?? ""}</td>
              <td className="kurz">{c.ziffer1 ?? ""}</td>
              <td className="kurz">{c.ziffer2 ?? ""}</td>
              <td className="kurz">{c.gueltigVon ? datumAnzeigen(c.gueltigVon) : ""}</td>
              <td className="kurz">{c.gueltigBis ? datumAnzeigen(c.gueltigBis) : ""}</td>
              <td>{c.verwendet && <span className="marke grau">verwendet</span>}</td>
              <td>
                <span className={`status ${c.gesperrt ? "entwurf" : "gebucht"}`}>{c.gesperrt ? "Gesperrt" : "Aktiv"}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <p className="hinweis">
        {codes.data.length === 0 ? "Dieses Unternehmen hat keine MWST-Codes. Sie entstehen, sobald unter «Einstellungen › Unternehmen» eine MWST-Methode gewählt ist." : `${sichtbar.length} von ${codes.data.length} Codes`}
      </p>
      {bearbeiten && (
        <CodeDialog
          u={u}
          code={bearbeiten === "neu" ? null : bearbeiten}
          vergeben={codes.data}
          schliessen={() => setBearbeiten(null)}
          fertig={async (m) => {
            setBearbeiten(null);
            await neuLaden();
            melden(m);
          }}
        />
      )}
      {loeschen && (
        <AlertDialog.Root open onOpenChange={(o) => !o && setLoeschen(null)}>
          <AlertDialog.Portal>
            <AlertDialog.Overlay className="overlay" />
            <AlertDialog.Content className="dialog hoch">
              <AlertDialog.Title>{loeschen.erledigt.length ? `${anzahl(loeschen.erledigt.length)} löschen?` : "Kein Code lässt sich löschen"}</AlertDialog.Title>
              <AlertDialog.Description>
                {loeschen.erledigt.length
                  ? `${loeschen.erledigt.length === 1 ? "Dieser Code wird" : "Diese Codes werden"} aus den Stammdaten entfernt. Das Änderungsprotokoll bleibt erhalten.`
                  : "Von den ausgewählten Codes erfüllt keiner die Bedingungen zum Löschen."}
              </AlertDialog.Description>
              {loeschen.erledigt.length > 0 && (
                <div className="rollbereich kurz">
                  <ul aria-label="Wird gelöscht">
                    {loeschen.erledigt.map((x) => (
                      <li key={x.code}>{zeileText(x)}</li>
                    ))}
                  </ul>
                </div>
              )}
              {loeschen.uebersprungen.length > 0 && (
                <>
                  <p>
                    <strong>{loeschen.uebersprungen.length === 1 ? "1 Code wird übersprungen:" : `${loeschen.uebersprungen.length} Codes werden übersprungen:`}</strong>
                  </p>
                  <div className="rollbereich kurz">
                    <ul aria-label="Wird übersprungen">
                      {loeschen.uebersprungen.map((x) => (
                        <li key={x.code}>
                          {zeileText(x)}: {grund("loeschen", x.fehler, x.meldung)}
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

/** Code anlegen (code = null) oder bearbeiten. Verwendet: Code, Satz, Typ und Betragsart sind fest. */
function CodeDialog({ u, code, vergeben, schliessen, fertig }: { u: string; code: MwstCode | null; vergeben: MwstCode[]; schliessen: () => void; fertig: (meldung: string) => Promise<void> }) {
  const konten = useKonten(u);
  const [kuerzel, setKuerzel] = useState(code?.code ?? "");
  const [bezeichnung, setBezeichnung] = useState(code?.bezeichnung ?? "");
  const [satz, setSatz] = useState(code ? satzText(code.satz).replace("%", "") : "");
  const [typ, setTyp] = useState<MwstTyp>(code?.typ ?? "umsatzsteuer");
  const [betragsart, setBetragsart] = useState<Betragsart>(code?.betragsart ?? "inklusive");
  const [ust, setUst] = useState(code?.umsatzsteuerKonto ?? "");
  const [vst, setVst] = useState(code?.vorsteuerKonto ?? "");
  const [ziffer1, setZiffer1] = useState(code?.ziffer1 ?? "");
  const [ziffer2, setZiffer2] = useState(code?.ziffer2 ?? "");
  const [von, setVon] = useState(code?.gueltigVon ? datumAnzeigen(code.gueltigVon) : "");
  const [bis, setBis] = useState(code?.gueltigBis ? datumAnzeigen(code.gueltigBis) : "");
  const [fehler, setFehler] = useState("");
  const [laeuft, setLaeuft] = useState(false);
  const fest = code?.verwendet === true;
  // Welche Konten der Typ verlangt: Umsatzsteuer nur das erste, Vorsteuer nur das zweite, Bezugsteuer beide, Andere eines
  const ustMoeglich = typ !== "vorsteuer";
  const vstMoeglich = typ !== "umsatzsteuer";
  // Bezugsteuer rechnet immer auf den Nettobetrag
  const betragsartWert: Betragsart = typ === "bezugsteuer" ? "exklusive" : betragsart;
  const kontoWahl = (gewaehlt: string) => konten.liste.filter((k) => !k.gesperrt || k.nummer === gewaehlt);

  async function speichern(e: FormEvent) {
    e.preventDefault();
    setFehler("");
    const k = kuerzel.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9-]{0,9}$/.test(k)) return setFehler("Code: 1 bis 10 Zeichen aus Grossbuchstaben, Ziffern und Bindestrich");
    if (k !== code?.code && vergeben.some((c) => c.code === k)) return setFehler(`Den Code ${k} gibt es bereits`);
    const s = satz.trim().replace(",", ".").replace(/%$/, "").trim();
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(s) || Number(s) > 100) return setFehler("Satz: 0 bis 100 mit höchstens zwei Nachkommastellen");
    for (const [name, z] of [["Ziffer 1", ziffer1], ["Ziffer 2", ziffer2]] as const) {
      if (z.trim() && !/^\d{3}$/.test(z.trim())) return setFehler(`${name}: drei Ziffern`);
    }
    const datum = (name: string, t: string): string | null | undefined => {
      if (!t.trim()) return null;
      const d = datumLesen(t, heute());
      if (!d) setFehler(`${name}: Datum ungültig (z. B. 1.1.2024)`);
      return d ?? undefined;
    };
    const gueltigVon = datum("Gültig von", von);
    if (gueltigVon === undefined) return;
    const gueltigBis = datum("Gültig bis", bis);
    if (gueltigBis === undefined) return;
    if (gueltigVon && gueltigBis && gueltigVon > gueltigBis) return setFehler("Gültig von liegt nach Gültig bis");
    const u1 = ustMoeglich ? ust : "";
    const v1 = vstMoeglich ? vst : "";
    if (typ === "umsatzsteuer" && !u1) return setFehler("Bitte das Umsatzsteuerkonto wählen");
    if (typ === "vorsteuer" && !v1) return setFehler("Bitte das Vorsteuerkonto wählen");
    if (typ === "bezugsteuer" && !u1) return setFehler("Bitte das Umsatzsteuerkonto wählen");
    if (typ === "andere" && !!u1 === !!v1) return setFehler("Typ Andere: genau eines der beiden Konten wählen");
    const e2: MwstCodeEingabe = {
      bezeichnung: bezeichnung.trim(), umsatzsteuerKonto: u1 || null, vorsteuerKonto: v1 || null, ziffer1: ziffer1.trim() || null, ziffer2: ziffer2.trim() || null, gueltigVon, gueltigBis,
      ...(fest ? {} : { code: k, satz: s, typ, betragsart: betragsartWert }),
    };
    setLaeuft(true);
    try {
      if (code) {
        await api.mwstCodeAendern(u, code.code, e2);
        await fertig(`Code ${e2.code ?? code.code} ist gespeichert.`);
      } else {
        await api.mwstCodeAnlegen(u, e2);
        await fertig(`Code ${k} ist angelegt.`);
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
          <Dialog.Title>{code ? `Code ${code.code} bearbeiten` : "Code anlegen"}</Dialog.Title>
          <form onSubmit={speichern} className="formular">
            <div className="paar schmal-breit">
              <label>
                Code
                <input value={kuerzel} onChange={(e) => setKuerzel(e.target.value.toUpperCase())} maxLength={10} required disabled={fest} autoFocus={!code} />
              </label>
              <label>
                Bezeichnung <input value={bezeichnung} onChange={(e) => setBezeichnung(e.target.value)} required maxLength={120} autoFocus={!!code} />
              </label>
            </div>
            <div className="paar">
              <label>
                Satz in % <input value={satz} onChange={(e) => setSatz(e.target.value)} inputMode="decimal" required disabled={fest} />
              </label>
              <label>
                Typ
                <select name="typ" value={typ} onChange={(e) => setTyp(e.target.value as MwstTyp)} disabled={fest}>
                  {Object.entries(MWST_TYP).map(([w, t]) => (
                    <option key={w} value={w}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Betragsart
              <select name="betragsart" value={betragsartWert} onChange={(e) => setBetragsart(e.target.value as Betragsart)} disabled={fest || typ === "bezugsteuer"}>
                {Object.entries(BETRAGSART)
                  .filter(([w]) => w !== "ohne" || betragsartWert === "ohne")
                  .map(([w, t]) => (
                    <option key={w} value={w}>
                      {t}
                    </option>
                  ))}
              </select>
            </label>
            <div className="paar">
              <label>
                Umsatzsteuerkonto
                <select name="umsatzsteuerKonto" value={ustMoeglich ? ust : ""} onChange={(e) => setUst(e.target.value)} disabled={!ustMoeglich}>
                  <option value="">Keines</option>
                  {kontoWahl(ust).map((k) => (
                    <option key={k.id} value={k.nummer}>
                      {k.nummer} {kontoText(k)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Vorsteuerkonto
                <select name="vorsteuerKonto" value={vstMoeglich ? vst : ""} onChange={(e) => setVst(e.target.value)} disabled={!vstMoeglich}>
                  <option value="">Keines</option>
                  {kontoWahl(vst).map((k) => (
                    <option key={k.id} value={k.nummer}>
                      {k.nummer} {kontoText(k)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="paar">
              <label>
                Ziffer 1 <input value={ziffer1} onChange={(e) => setZiffer1(e.target.value)} inputMode="numeric" maxLength={3} />
              </label>
              <label>
                Ziffer 2 <input value={ziffer2} onChange={(e) => setZiffer2(e.target.value)} inputMode="numeric" maxLength={3} />
              </label>
            </div>
            <div className="paar">
              <label>
                Gültig von <input value={von} onChange={(e) => setVon(e.target.value)} />
              </label>
              <label>
                Gültig bis <input value={bis} onChange={(e) => setBis(e.target.value)} />
              </label>
            </div>
            <div className="aktionen">
              <button type="button" className="zweit" onClick={schliessen}>
                Abbrechen
              </button>
              <button disabled={laeuft}>{code ? "Speichern" : "Anlegen"}</button>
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
