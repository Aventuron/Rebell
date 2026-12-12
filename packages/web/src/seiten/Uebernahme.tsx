import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { api, ApiFehler, type UebernahmeEntscheid, type UebernahmeErgebnis, type UebernahmeVorschau, type UebernahmeZuordnung } from "../api.js";
import { betragAnzeigen } from "../eingabe.js";

const AKTION: Record<UebernahmeZuordnung["aktion"], string> = {
  gleich: "gleiches Konto",
  anlegen: "neu anlegen",
  sammelkonto: "auf Sammelkonto",
  zuordnen: "zuordnen",
  weglassen: "weglassen",
};

/** Datei als Base64 (ohne Präfix «data:…;base64,») */
const base64 = (f: File) =>
  new Promise<string>((ok, fehler) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ""));
    r.onerror = () => fehler(r.error);
    r.readAsDataURL(f);
  });

const vorjahr = () => `${new Date().getFullYear() - 1}-01-01`;

/** K8 Teil 1: Kontenplan und Saldovorträge aus einem Banana-Export übernehmen, mit Abstimmung je Konto */
export function Uebernahme() {
  const { u } = useParams({ from: "/u/$u/uebernahme" });
  const qc = useQueryClient();
  const [inhalt, setInhalt] = useState<{ name: string; b64: string } | null>(null);
  const [entscheide, setEntscheide] = useState<Record<string, UebernahmeEntscheid>>({});
  const [beginn, setBeginn] = useState(vorjahr);
  const [alle, setAlle] = useState(false);
  const [ergebnis, setErgebnis] = useState<UebernahmeErgebnis | null>(null);

  const vorschau = useMutation({
    mutationFn: (a: { b64: string; e: Record<string, UebernahmeEntscheid> }) => api.uebernahmeVorschau(u, a.b64, a.e),
  });
  const v: UebernahmeVorschau | undefined = vorschau.data;
  const entscheiden = (nummer: string, e: UebernahmeEntscheid | null) => {
    const neu = { ...entscheide };
    if (e) neu[nummer] = e;
    else delete neu[nummer];
    setEntscheide(neu);
    if (inhalt) vorschau.mutate({ b64: inhalt.b64, e: neu });
  };
  const uebernehmen = useMutation({
    mutationFn: () => api.uebernehmen(u, { inhaltBase64: inhalt!.b64, beginn, entscheide }),
    onSuccess: (r) => {
      setErgebnis(r);
      return qc.invalidateQueries();
    },
  });
  const gjEroeffnen = useMutation({ mutationFn: () => api.geschaeftsjahrEroeffnen(u, beginn), onSuccess: () => uebernehmen.reset() });

  const dateiWaehlen = async (f: File | undefined) => {
    setErgebnis(null);
    uebernehmen.reset();
    if (!f) return;
    const b64 = await base64(f);
    setInhalt({ name: f.name, b64 });
    setEntscheide({});
    vorschau.mutate({ b64, e: {} });
  };

  const zeilen = v ? v.konten.filter((k) => alle || k.rueckfrage || entscheide[k.quelle.nummer] || k.aktion === "anlegen" || k.quelle.eroeffnung !== "0.00") : [];
  const bereit = v && v.rueckfragen === 0 && v.vortrag.differenz === "0.00" && !ergebnis;
  const fehlerCode = uebernahme_fehler(uebernehmen.error);

  return (
    <>
      <h1>Datenübernahme aus Banana</h1>
      <p className="hinweis">
        Exportiere in Banana die Buchhaltung als Excel-Datei (oder als Text) und wähle sie hier. Übernommen werden der Kontenplan und die
        Eröffnungssalden als Saldovortrag am ersten Tag des Geschäftsjahrs. Die Banana-Datei (.ac2) selbst wird nicht gelesen.
      </p>
      <div className="erfassung">
        <label className="breit">
          Banana-Export (Excel oder Text)
          <input type="file" accept=".xls,.xml,.txt,.csv,.tsv" onChange={(e) => void dateiWaehlen(e.target.files?.[0])} />
        </label>
        <label>
          Geschäftsjahr beginnt am
          <input type="date" value={beginn} onChange={(e) => setBeginn(e.target.value)} />
        </label>
      </div>
      {vorschau.isPending && <p className="hinweis">Lese den Export …</p>}
      {vorschau.isError && (
        <p className="fehler" role="alert">
          {vorschau.error.message}
        </p>
      )}

      {v && !ergebnis && (
        <>
          <div className={v.rueckfragen === 0 && v.vortrag.differenz === "0.00" ? "pruefung ok" : "pruefung fehler"} role="status">
            <strong>{v.konten.length} Konten gelesen</strong>: {v.konten.filter((k) => k.aktion === "anlegen").length} neu anzulegen,{" "}
            {v.konten.filter((k) => k.aktion === "sammelkonto").length} Einzelkonten auf Sammelkonten.{" "}
            {v.rueckfragen > 0 ? `${v.rueckfragen} Rückfragen offen: bitte unten entscheiden.` : "Keine Rückfragen."} Vortrag Soll{" "}
            {betragAnzeigen(v.vortrag.summeSoll)}, Haben {betragAnzeigen(v.vortrag.summeHaben)}
            {v.vortrag.differenz !== "0.00" && `, Differenz ${betragAnzeigen(v.vortrag.differenz)}: die Eröffnung in Banana geht nicht auf`}.
          </div>
          <div className="werkzeuge">
            <label>
              <input type="checkbox" checked={alle} onChange={(e) => setAlle(e.target.checked)} /> Alle Konten zeigen
            </label>
            <button type="button" className="export" disabled={!bereit || uebernehmen.isPending} onClick={() => uebernehmen.mutate()}>
              Übernehmen
            </button>
          </div>
          {uebernehmen.isError && (
            <p className="fehler" role="alert">
              {uebernehmen.error.message}{" "}
              {fehlerCode === "keine_periode" && (
                <button type="button" className="zweit" onClick={() => gjEroeffnen.mutate()} disabled={gjEroeffnen.isPending}>
                  Geschäftsjahr ab {beginn} eröffnen
                </button>
              )}
            </p>
          )}
          <div className="tabellenbereich"><table className="raster" aria-label="Zuordnung">
            <thead>
              <tr>
                <th>Banana</th>
                <th>Bezeichnung</th>
                <th className="zahl">Eröffnung</th>
                <th>Rebell</th>
                <th>Entscheid</th>
              </tr>
            </thead>
            <tbody>
              {zeilen.map((k) => (
                <Zeile key={k.quelle.nummer} k={k} gruppen={v.gruppen} entscheid={entscheide[k.quelle.nummer]} entscheiden={entscheiden} />
              ))}
            </tbody>
          </table></div>
          {!alle && (
            <p className="hinweis">Gezeigt: Konten mit Rückfrage, Eröffnungssaldo oder Neuanlage. Konten mit gleicher Nummer ohne Saldo sind ausgeblendet.</p>
          )}
        </>
      )}

      {ergebnis && (
        <>
          <div className="pruefung ok" role="status">
            <strong>Übernommen</strong>: {ergebnis.angelegt.length} Konten angelegt
            {ergebnis.buchung && `, Saldovortrag mit Beleg ${ergebnis.buchung.belegnummer ?? "–"} gebucht`}. Alle Konten stimmen mit Banana überein.{" "}
            <Link to="/u/$u/berichte/$art" params={{ u, art: "saldenliste" }}>
              Zur Bilanz
            </Link>
          </div>
          <div className="tabellenbereich"><table className="raster" aria-label="Abstimmung">
            <thead>
              <tr>
                <th>Konto</th>
                <th>aus Banana</th>
                <th className="zahl">Banana</th>
                <th className="zahl">Rebell</th>
                <th className="zahl">Differenz</th>
              </tr>
            </thead>
            <tbody>
              {ergebnis.abstimmung.map((a) => (
                <tr key={a.nummer}>
                  <td>{a.nummer}</td>
                  <td>{a.quellKonten.join(", ")}</td>
                  <td className="zahl">{betragAnzeigen(a.quelle)}</td>
                  <td className="zahl">{betragAnzeigen(a.rebell)}</td>
                  <td className={a.differenz === "0.00" ? "zahl ok" : "zahl fehler"}>{betragAnzeigen(a.differenz)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </>
      )}
    </>
  );
}

const uebernahme_fehler = (e: unknown) => (e instanceof ApiFehler ? e.code : null);

function Zeile({
  k,
  gruppen,
  entscheid,
  entscheiden,
}: {
  k: UebernahmeZuordnung;
  gruppen: UebernahmeVorschau["gruppen"];
  entscheid: UebernahmeEntscheid | undefined;
  entscheiden: (nummer: string, e: UebernahmeEntscheid | null) => void;
}) {
  const [ziel, setZiel] = useState("");
  const n = k.quelle.nummer;
  const passend = gruppen.filter((g) => g.art === k.art);
  const zuordnen = () => /^\d{3,6}$/.test(ziel) && entscheiden(n, { aktion: "zuordnen", ziel });
  return (
    <tr className={k.rueckfrage ? "entwurf" : undefined}>
      <td>{n}</td>
      <td>{k.quelle.bezeichnung}</td>
      <td className="zahl">{k.quelle.eroeffnung === "0.00" ? "" : betragAnzeigen(k.quelle.eroeffnung)}</td>
      <td>
        {k.ziel ?? "–"} <span className="hinweis">({AKTION[k.aktion]}{k.gruppe ? `, ${k.gruppe}` : ""})</span>
        {k.rueckfrage && <div className="fehler">{k.rueckfrage}</div>}
      </td>
      <td>
        <select
          aria-label={`Entscheid ${n}`}
          value={entscheid?.aktion === "anlegen" ? `anlegen:${entscheid.gruppe ?? ""}` : (entscheid?.aktion ?? "")}
          onChange={(e) => {
            const w = e.target.value;
            if (!w) entscheiden(n, null);
            else if (w === "weglassen") entscheiden(n, { aktion: "weglassen" });
            else if (w.startsWith("anlegen:")) entscheiden(n, { aktion: "anlegen", gruppe: w.slice(8) || undefined });
          }}
        >
          <option value="">Vorschlag</option>
          {passend.map((g) => (
            <option key={g.gruppe} value={`anlegen:${g.gruppe}`}>
              anlegen in {g.gruppe}
            </option>
          ))}
          <option value="weglassen">weglassen</option>
          {entscheid?.aktion === "zuordnen" && <option value="zuordnen">zuordnen auf {entscheid.ziel}</option>}
        </select>{" "}
        <input
          aria-label={`Zuordnen ${n} auf Konto`}
          placeholder="Konto"
          size={6}
          value={ziel}
          onChange={(e) => setZiel(e.target.value.trim())}
          onKeyDown={(e) => e.key === "Enter" && zuordnen()}
        />{" "}
        <button type="button" className="zweit" onClick={zuordnen} disabled={!/^\d{3,6}$/.test(ziel)}>
          Zuordnen
        </button>
      </td>
    </tr>
  );
}
