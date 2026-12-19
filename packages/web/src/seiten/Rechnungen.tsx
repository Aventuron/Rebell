import { useRef, useState, type DragEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { api, type Rechnung, type RechnungStatus } from "../api.js";
import { betragAnzeigen, datumAnzeigen } from "../eingabe.js";

export const STATUS_TEXT: Record<RechnungStatus, string> = { wird_gelesen: "wird gelesen", bereit: "bereit zur Prüfung", erfasst: "erfasst", verworfen: "verworfen", fehler: "Fehler" };
export const STATUS_KLASSE: Record<RechnungStatus, string> = { wird_gelesen: "liest", bereit: "entwurf", erfasst: "gebucht", verworfen: "", fehler: "fehlerhaft" };
const zeit = (iso: string) => new Date(iso).toLocaleString("de-CH", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "");
const betrag = (b: string) => (b.startsWith("-") ? `-${betragAnzeigen(b.slice(1))}` : betragAnzeigen(b));

/**
 * Kreditoren › Buchung erfassen (Sprint 16): Eingangsliste der Lieferantenrechnungen. Ein oder mehrere PDF hochladen
 * (je eine Rechnung); gelesen wird im Hintergrund, die Liste zeigt den Stand. Eine Zeile öffnet die Rechnung zur Prüfung.
 */
export function Rechnungen() {
  const { u } = useParams({ from: "/u/$u/kreditoren/rechnungen" });
  const qc = useQueryClient();
  const gehe = useNavigate();
  const unternehmen = useQuery({ queryKey: ["unternehmen"], queryFn: api.unternehmen });
  const firma = unternehmen.data?.find((x) => x.id === u);
  const darf = firma?.schreiben === true;
  const liste = useQuery({
    queryKey: ["rechnungen", u],
    queryFn: () => api.rechnungen(u),
    // solange gelesen wird, die Liste nachführen
    refetchInterval: (q) => (q.state.data?.some((r) => r.status === "wird_gelesen") ? 2000 : false),
  });
  const datei = useRef<HTMLInputElement>(null);
  const [meldungen, setMeldungen] = useState<{ art: "fehler" | "hinweis"; text: string }[]>([]);
  const [zieht, setZieht] = useState(false);
  const [laedt, setLaedt] = useState(0);

  async function hochladen(dateien: File[]) {
    const neu: typeof meldungen = [];
    setMeldungen([]);
    setLaedt(dateien.length);
    for (const f of dateien) {
      try {
        const r = await api.rechnungHochladen(u, f);
        if (r.bereitsVorhanden) neu.push({ art: "hinweis", text: `${f.name}: Dieses PDF steht schon in der Liste; es wurde nicht nochmals gelesen.` });
      } catch (e) {
        neu.push({ art: "fehler", text: `${f.name}: ${(e as Error).message}` });
      }
      setLaedt((n) => n - 1);
      await qc.invalidateQueries({ queryKey: ["rechnungen", u] });
    }
    setMeldungen(neu);
    if (datei.current) datei.current.value = "";
  }
  const fallen = (e: DragEvent) => {
    e.preventDefault();
    setZieht(false);
    if (darf) void hochladen([...e.dataTransfer.files]);
  };
  const ohnePdf = useMutation({
    mutationFn: () => api.rechnungOhnePdf(u),
    onSuccess: (r) => gehe({ to: "/u/$u/kreditoren/rechnungen/$r", params: { u, r: r.id } }),
    onError: (e) => setMeldungen([{ art: "fehler", text: e.message }]),
  });
  const nochmals = useMutation({
    mutationFn: (id: string) => api.rechnungNochmalsLesen(u, id),
    onSettled: () => qc.invalidateQueries({ queryKey: ["rechnungen", u] }),
    onError: (e) => setMeldungen([{ art: "fehler", text: e.message }]),
  });

  const daten = liste.data ?? [];
  const offen = daten.filter((r) => r.status !== "erfasst");
  const bereit = daten.filter((r) => r.status === "bereit").length;
  const hinweis = (r: Rechnung) => {
    if (r.status === "fehler")
      return (
        <>
          {r.fehler}{" "}
          {darf && r.beleg && (
            <button type="button" className="verweis" onClick={() => nochmals.mutate(r.id)} disabled={nochmals.isPending}>
              Nochmals lesen
            </button>
          )}
        </>
      );
    if (r.status === "erfasst" && r.buchungId)
      return (
        <Link to="/u/$u/buchungen/$b" params={{ u, b: r.buchungId }}>
          Buchung
        </Link>
      );
    if (r.status === "bereit" && r.waehrung && r.waehrung !== "CHF") return "Fremdwährung: kann noch nicht gebucht werden";
    if (r.status === "bereit" && r.beleg && !r.lieferant) return "Lieferant nicht erkannt";
    return "";
  };

  return (
    <div className="s16">
      <p className="hinweis brotkrumen">Kreditoren</p>
      <h1>Buchung erfassen</h1>
      {firma && firma.kreditoren_aktiv !== true ? (
        <p className="hinweis">Das Nebenbuch Kreditoren ist nicht aktiv. Der Inhaber schaltet es unter Einstellungen ein.</p>
      ) : (
        <>
          {darf && (
            <div className={`ablage${zieht ? " zieht" : ""}`} onDragOver={(e) => (e.preventDefault(), setZieht(true))} onDragLeave={() => setZieht(false)} onDrop={fallen}>
              <strong>PDF hierher ziehen</strong> oder{" "}
              <button type="button" className="zweit" onClick={() => datei.current?.click()} disabled={laedt > 0}>
                Rechnungen hochladen
              </button>
              <input
                ref={datei} type="file" accept="application/pdf" multiple hidden aria-label="Rechnungen hochladen (PDF)"
                onChange={(e) => e.target.files?.length && void hochladen([...e.target.files])}
              />
              <p className="hinweis">
                Eine Rechnung je PDF, mehrere PDF auf einmal möglich (je höchstens 10 MB und 20 Seiten).
                {firma?.ki_auslesen_aktiv && firma.ki_modell_angebunden !== false && " Die Atomic-Agents lesen jede Rechnung im Hintergrund."}
              </p>
              {firma && !firma.ki_auslesen_aktiv && (
                <p className="warnung" role="note">
                  <strong>Das Auslesen durch KI ist ausgeschaltet.</strong> Rebell liest nur den QR-Code, den Rest erfasst du von Hand. Der Inhaber schaltet es unter «Einstellungen › Unternehmen» ein; danach liest
                  «Nochmals lesen» eine bereits hochgeladene Rechnung neu.
                </p>
              )}
              {firma?.ki_auslesen_aktiv && firma.ki_modell_angebunden === false && (
                <p className="warnung" role="note">
                  <strong>Auf diesem Server ist kein KI-Modell angebunden.</strong> Rebell liest trotz eingeschaltetem Auslesen nur den QR-Code. Bitte beim Betreiber melden.
                </p>
              )}
              {laedt > 0 && (
                <p className="hinweis" role="status">
                  {laedt === 1 ? "1 PDF wird hochgeladen …" : `${laedt} PDF werden hochgeladen …`}
                </p>
              )}
            </div>
          )}
          {meldungen.map((m, i) => (
            <p key={i} className={m.art === "fehler" ? "fehler" : "hinweis"} role={m.art === "fehler" ? "alert" : "status"}>
              {m.text}
            </p>
          ))}
          <div className="aktionen oben">
            {darf && (
              <button type="button" className="zweit" onClick={() => ohnePdf.mutate()} disabled={ohnePdf.isPending}>
                Rechnung ohne PDF erfassen
              </button>
            )}
            <p className="hinweis auswahlstand" role="status">
              {offen.length === 1 ? "1 Rechnung im Eingang" : `${offen.length} Rechnungen im Eingang`}, {bereit} bereit zur Prüfung
            </p>
          </div>
          {daten.length === 0 ? (
            <p className="hinweis">{liste.isLoading ? "Laden …" : "Noch keine Rechnung. Lade ein PDF hoch oder erfasse eine Rechnung von Hand."}</p>
          ) : (
            <div className="tabellenbereich">
              <table className="raster rechnungen">
                <thead>
                  <tr>
                    <th>Hochgeladen</th>
                    <th>Rechnung</th>
                    <th>Lieferant</th>
                    <th>Rechnungsnr.</th>
                    <th>Datum</th>
                    <th className="zahl">Brutto</th>
                    <th>Status</th>
                    <th>Hinweis</th>
                  </tr>
                </thead>
                <tbody>
                  {daten.map((r) => (
                    <tr key={r.id}>
                      <td>{zeit(r.hochgeladenAm)}</td>
                      <td>
                        {r.status === "wird_gelesen" ? (
                          (r.beleg?.dateiname ?? "ohne PDF")
                        ) : (
                          <Link to="/u/$u/kreditoren/rechnungen/$r" params={{ u, r: r.id }}>
                            {r.beleg?.dateiname ?? "ohne PDF"}
                          </Link>
                        )}
                      </td>
                      <td>{r.lieferant ? `${r.lieferant.nummer} ${r.lieferant.anzeigename}` : ""}</td>
                      <td>{r.rechnungsnummer}</td>
                      <td>{r.rechnungsdatum ? datumAnzeigen(r.rechnungsdatum) : ""}</td>
                      <td className="zahl">{r.brutto ? `${r.waehrung ?? ""} ${betrag(r.brutto)}` : ""}</td>
                      <td>
                        <span className={`status ${STATUS_KLASSE[r.status]}`}>{STATUS_TEXT[r.status]}</span>
                      </td>
                      <td>{hinweis(r)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
