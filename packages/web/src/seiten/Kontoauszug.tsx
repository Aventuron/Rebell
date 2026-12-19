import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { api, kontoText } from "../api.js";
import { betragAnzeigen, datumAnzeigen, heute } from "../eingabe.js";
import { useKonten } from "./konten.js";

/**
 * Sprint 15: Kontoauszug (Kontoblatt) eines Kontos. Konto und Zeitraum stehen in der Adresse, damit die Links aus
 * Saldenliste, Bilanz, Erfolgsrechnung und Kontenplan und der Weg zurück aus einer Buchung funktionieren.
 * Ohne «von» beginnt der Auszug am Beginn des laufenden Geschäftsjahres (das rechnet die API).
 */
const ART: Record<string, string> = { aktiv: "Aktiven", passiv: "Passiven", aufwand: "Aufwand", ertrag: "Ertrag" };
const DATUM = /^\d{4}-\d{2}-\d{2}$/;

export interface KontoauszugSuche {
  konto?: string;
  von?: string;
  bis?: string;
}

/** Angaben aus der Adresse: nur gültige Werte übernehmen */
export function kontoauszugSuche(s: Record<string, unknown>): KontoauszugSuche {
  const text = (w: unknown) => (typeof w === "string" || typeof w === "number" ? String(w) : "");
  const konto = text(s.konto).trim();
  const von = text(s.von);
  const bis = text(s.bis);
  return { ...(konto ? { konto } : {}), ...(DATUM.test(von) ? { von } : {}), ...(DATUM.test(bis) ? { bis } : {}) };
}

export function Kontoauszug() {
  const { u } = useParams({ from: "/u/$u/berichte/kontoauszug" });
  const suche = useSearch({ from: "/u/$u/berichte/kontoauszug" });
  const navigate = useNavigate();
  const konten = useKonten(u);
  const bis = suche.bis ?? heute();
  const nummer = suche.konto;
  const [eingabe, setEingabe] = useState("");
  useEffect(() => setEingabe(""), [nummer]);

  const q = useQuery({
    queryKey: ["kontoauszug", u, nummer, suche.von ?? null, bis],
    queryFn: () => api.kontoauszug(u, nummer!, bis, suche.von),
    enabled: !!nummer && (!suche.von || suche.von <= bis),
    retry: false,
  });
  const a = q.data;
  const von = suche.von ?? a?.von ?? "";

  const setzen = (neu: KontoauszugSuche) => void navigate({ to: "/u/$u/berichte/kontoauszug", params: { u }, search: { ...suche, ...neu }, replace: true });
  const i = nummer ? konten.liste.findIndex((k) => k.nummer === nummer) : -1;
  const vorher = i > 0 ? konten.liste[i - 1] : undefined;
  const naechstes = i >= 0 && i < konten.liste.length - 1 ? konten.liste[i + 1] : undefined;
  const gewaehlt = nummer ? konten.nachNummer.get(nummer) : undefined;

  /** Eingabe im Suchfeld: Nummer (auch «1020 Bank» aus der Vorschlagsliste) oder eindeutiger Name */
  const suchen = (wert: string, fertig: boolean) => {
    setEingabe(wert);
    const w = wert.trim();
    if (!w) return;
    const erste = w.split(/\s+/)[0]!;
    const namen = konten.liste.filter((k) => kontoText(k).toLowerCase().includes(w.toLowerCase()));
    const treffer = konten.nachNummer.get(w) ?? (w.includes(" ") || fertig ? konten.nachNummer.get(erste) : undefined) ?? (fertig && namen.length === 1 ? namen[0] : undefined);
    if (treffer && treffer.nummer !== nummer) setzen({ konto: treffer.nummer });
    else if (fertig) setEingabe("");
  };

  const filter = { konto: nummer ?? "", bis, ...(suche.von ? { von: suche.von } : {}) };
  const spalten = a ? 4 + (a.spalten.mwst ? 1 : 0) + (a.spalten.kostenstelle ? 1 : 0) : 4;

  return (
    <>
      <p className="hinweis brotkrumen">Berichtswesen</p>
      <h1>Kontoauszug</h1>
      <div className="werkzeuge">
        <span className="kontowahl">
          <button type="button" className="zweit" aria-label="Vorheriges Konto" title={vorher ? `Vorheriges Konto: ${vorher.nummer} ${kontoText(vorher)}` : "Vorheriges Konto"} disabled={!vorher} onClick={() => vorher && setzen({ konto: vorher.nummer })}>
            ‹
          </button>
          <label>
            Konto{" "}
            <input
              value={eingabe}
              onChange={(e) => suchen(e.target.value, false)}
              onBlur={(e) => suchen(e.target.value, true)}
              onKeyDown={(e) => {
                if (e.key === "Enter") suchen(e.currentTarget.value, true);
              }}
              placeholder={gewaehlt ? `${gewaehlt.nummer} ${kontoText(gewaehlt)}` : "Nummer oder Name"}
              list="kontoauszug-konten"
              size={32}
              autoComplete="off"
            />
          </label>
          <datalist id="kontoauszug-konten">
            {konten.liste.map((k) => (
              <option key={k.id} value={`${k.nummer} ${kontoText(k)}`} />
            ))}
          </datalist>
          <button type="button" className="zweit" aria-label="Nächstes Konto" title={naechstes ? `Nächstes Konto: ${naechstes.nummer} ${kontoText(naechstes)}` : "Nächstes Konto"} disabled={!naechstes} onClick={() => naechstes && setzen({ konto: naechstes.nummer })}>
            ›
          </button>
        </span>
        <label>
          von <input type="date" value={von} onChange={(e) => DATUM.test(e.target.value) && setzen({ von: e.target.value })} required />
        </label>
        <label>
          bis <input type="date" value={bis} onChange={(e) => DATUM.test(e.target.value) && setzen({ bis: e.target.value })} required />
        </label>
        {a && (
          <span className="export">
            Export:{" "}
            <a href={api.kontoauszugExport(u, filter, "pdf")} download>
              PDF
            </a>{" "}
            <a href={api.kontoauszugExport(u, filter, "csv")} download>
              CSV
            </a>
          </span>
        )}
      </div>

      {!nummer && <p className="hinweis">Konto wählen: Nummer oder Name eingeben.</p>}
      {nummer && suche.von && suche.von > bis && (
        <p className="fehler" role="alert">
          «von» liegt nach «bis».
        </p>
      )}
      {nummer && q.isPending && q.fetchStatus !== "idle" && <p className="hinweis">Laden …</p>}
      {q.isError && (
        <p className="fehler" role="alert">
          {"status" in q.error && q.error.status === 404 ? `Konto ${nummer} nicht gefunden.` : q.error.message}
        </p>
      )}
      {a && !q.isError && (
        <>
          <p>
            <strong>
              {a.konto.nummer} {a.konto.bezeichnung}
            </strong>{" "}
            · {ART[a.konto.art] ?? a.konto.art}
            {a.konto.gesperrt && <span className="marke grau">gesperrt</span>} · {datumAnzeigen(a.von)} bis {datumAnzeigen(a.bis)} · {a.zeilen.length === 1 ? "1 Buchung" : `${a.zeilen.length} Buchungen`}
          </p>
          <div className="tabellenbereich">
            <table className="raster bericht kontoauszug" aria-label="Kontoauszug">
              <thead>
                <tr>
                  <th>Datum</th>
                  <th>Beleg</th>
                  <th>Text</th>
                  <th>Gegenkonto</th>
                  {a.spalten.mwst && <th>MWST</th>}
                  {a.spalten.kostenstelle && <th>Kostenstelle</th>}
                  <th className="zahl">Soll</th>
                  <th className="zahl">Haben</th>
                  <th className="zahl">Saldo</th>
                </tr>
              </thead>
              <tbody>
                <tr className="abschnitt">
                  <td>{datumAnzeigen(a.von)}</td>
                  <td colSpan={spalten + 1}>{a.saldovortrag ? "Saldovortrag" : "Anfangssaldo"}</td>
                  <td className="zahl">{betragAnzeigen(a.anfangssaldo)}</td>
                </tr>
                {a.zeilen.length === 0 && (
                  <tr>
                    <td colSpan={spalten + 3} className="hinweis">
                      Keine Buchungen in diesem Zeitraum.
                    </td>
                  </tr>
                )}
                {a.zeilen.map((z, n) => (
                  <tr key={`${z.buchungId}-${n}`}>
                    <td>{datumAnzeigen(z.datum)}</td>
                    <td className="nummer">
                      <Link to="/u/$u/buchungen/$b" params={{ u, b: z.buchungId }} title="Buchung öffnen">
                        {z.belegnummer ?? "ohne Nr."}
                      </Link>
                    </td>
                    <td>
                      {z.text}
                      {z.storniert && <span className="marke grau">storniert</span>}
                      {z.storno && <span className="marke grau">Storno</span>}
                    </td>
                    <td>{z.gegenkonto ? `${z.gegenkonto.nummer} ${z.gegenkonto.bezeichnung}` : "diverse"}</td>
                    {a.spalten.mwst && <td>{z.mwstCode ?? ""}</td>}
                    {a.spalten.kostenstelle && <td>{z.kostenstelle ? `${z.kostenstelle.nummer} ${z.kostenstelle.bezeichnung}` : ""}</td>}
                    <td className="zahl">{z.soll ? betragAnzeigen(z.soll) : ""}</td>
                    <td className="zahl">{z.haben ? betragAnzeigen(z.haben) : ""}</td>
                    <td className="zahl">{betragAnzeigen(z.saldo)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="abschnitt">
                  <td colSpan={spalten}>Umsatz im Zeitraum</td>
                  <td className="zahl">{betragAnzeigen(a.summeSoll)}</td>
                  <td className="zahl">{betragAnzeigen(a.summeHaben)}</td>
                  <td className="zahl">{betragAnzeigen(a.umsatz)}</td>
                </tr>
                <tr className="total">
                  <td>{datumAnzeigen(a.bis)}</td>
                  <td colSpan={spalten + 1}>Endsaldo</td>
                  <td className="zahl">{betragAnzeigen(a.endsaldo)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
      <p className="hinweis">Nur gebuchte Buchungen; Entwürfe zählen nicht. Saldo = Soll minus Haben.</p>
    </>
  );
}
