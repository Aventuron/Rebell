import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { api, type BerichtAbschnitt, type BerichtArt, type BerichtKonto, type BerichtPosition } from "../api.js";
import { betragAnzeigen, datumAnzeigen, heute } from "../eingabe.js";

/**
 * F8: Bilanz, Erfolgsrechnung und Saldenliste. Standard ist die Mindestgliederung nach OR Art. 959a/959b;
 * «Detail nach Kontengruppen» zeigt zusätzlich die Gruppen des KMU-Kontenrahmens und die Konten (Entscheid Reto).
 */
const TITEL: Record<BerichtArt, string> = { bilanz: "Bilanz", erfolgsrechnung: "Erfolgsrechnung", saldenliste: "Saldenliste" };

export function Berichte() {
  const { u, art: gewaehlt } = useParams({ from: "/u/$u/berichte/$art" });
  // Die Art kommt aus dem Menu (Berichtswesen › Bilanz, Erfolgsrechnung, Saldenliste)
  const art: BerichtArt = gewaehlt === "erfolgsrechnung" || gewaehlt === "saldenliste" ? gewaehlt : "bilanz";
  const [detail, setDetail] = useState(false);
  const [stichtag, setStichtag] = useState(heute());
  const [von, setVon] = useState(`${heute().slice(0, 4)}-01-01`);
  const [bis, setBis] = useState(heute());

  const filter: Record<string, string> = art === "bilanz" ? { stichtag } : art === "erfolgsrechnung" ? { von, bis } : { bis, ...(von ? { von } : {}) };
  const datumGueltig = Object.values(filter).every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));

  return (
    <>
      <p className="hinweis brotkrumen">Berichtswesen</p>
      <h1>{TITEL[art]}</h1>
      <div>
        <div className="werkzeuge">
          {art === "bilanz" ? (
            <label>
              Stichtag <input type="date" value={stichtag} onChange={(e) => setStichtag(e.target.value)} required />
            </label>
          ) : (
            <>
              <label>
                von <input type="date" value={von} onChange={(e) => setVon(e.target.value)} required={art === "erfolgsrechnung"} />
              </label>
              <label>
                bis <input type="date" value={bis} onChange={(e) => setBis(e.target.value)} required />
              </label>
            </>
          )}
          {art !== "saldenliste" && (
            <label>
              <input type="checkbox" checked={detail} onChange={(e) => setDetail(e.target.checked)} /> Detail nach Kontengruppen
            </label>
          )}
          {datumGueltig && (
            <span className="export">
              Export:{" "}
              <a href={api.exportLink(u, art, filter, "pdf", detail)} download>
                PDF
              </a>{" "}
              <a href={api.exportLink(u, art, filter, "csv", detail)} download>
                CSV
              </a>
            </span>
          )}
        </div>

        {datumGueltig && art === "bilanz" && <BilanzAnsicht u={u} stichtag={stichtag} detail={detail} />}
        {datumGueltig && art === "erfolgsrechnung" && <ErAnsicht u={u} von={von} bis={bis} detail={detail} />}
        {datumGueltig && art === "saldenliste" && <SaldenlisteAnsicht u={u} von={von} bis={bis} />}
      </div>
      <p className="hinweis">Nur gebuchte Buchungen; Entwürfe zählen nicht.</p>
    </>
  );
}

/** Sprint 15: Zeitraum, mit dem eine Kontonummer den Kontoauszug öffnet */
interface Auszug {
  u: string;
  von?: string;
  bis: string;
}

/** Kontonummer als Link zum Kontoauszug mit gleichem Zeitraum */
function KontoLink({ nummer, auszug }: { nummer: string; auszug: Auszug }) {
  return (
    <Link to="/u/$u/berichte/kontoauszug" params={{ u: auszug.u }} search={{ konto: nummer, bis: auszug.bis, ...(auszug.von ? { von: auszug.von } : {}) }} title={`Kontoauszug ${nummer} öffnen`}>
      {nummer}
    </Link>
  );
}

function Positionen({ positionen, detail, auszug }: { positionen: BerichtPosition[]; detail: boolean; auszug: Auszug }) {
  return positionen.map((p) => [
    <tr key={p.position} className="position">
      <td>{p.position}</td>
      <td className="zahl">{betragAnzeigen(p.betrag)}</td>
    </tr>,
    ...(detail
      ? p.gruppen.flatMap((g) => [
          <tr key={`${p.position}|${g.gruppe}`} className="gruppe">
            <td>{g.gruppe}</td>
            <td className="zahl">{betragAnzeigen(g.betrag)}</td>
          </tr>,
          ...g.konten.map((k) => (
            <tr key={`${p.position}|${g.gruppe}|${k.nummer}|${k.bezeichnung}`} className="konto">
              <td>
                {k.nummer && (
                  <span className="nummer">
                    <KontoLink nummer={k.nummer} auszug={auszug} />
                  </span>
                )}
                {k.bezeichnung}
              </td>
              <td className="zahl">{betragAnzeigen(k.betrag)}</td>
            </tr>
          )),
        ])
      : []),
  ]);
}

function Seite({ titel, abschnitte, total, detail, auszug }: { titel: string; abschnitte: BerichtAbschnitt[]; total: string; detail: boolean; auszug: Auszug }) {
  return (
    <div className="tabellenbereich"><table className="raster bericht" aria-label={titel}>
      <thead>
        <tr>
          <th>{titel}</th>
          <th className="zahl">CHF</th>
        </tr>
      </thead>
      <tbody>
        {abschnitte.map((a) => [
          <tr key={a.abschnitt} className="abschnitt">
            <td>{a.abschnitt}</td>
            <td className="zahl">{betragAnzeigen(a.betrag)}</td>
          </tr>,
          <Positionen key={`${a.abschnitt}-p`} positionen={a.positionen} detail={detail} auszug={auszug} />,
        ])}
      </tbody>
      <tfoot>
        <tr className="total">
          <td>Total {titel}</td>
          <td className="zahl">{betragAnzeigen(total)}</td>
        </tr>
      </tfoot>
    </table></div>
  );
}

function NichtZugeordnet({ konten }: { konten: BerichtKonto[] }) {
  if (!konten.length) return null;
  return (
    <p className="fehler" role="alert">
      Nicht zugeordnete Konten: {konten.map((k) => `${k.nummer} ${k.bezeichnung} (${betragAnzeigen(k.betrag)})`).join(", ")}
    </p>
  );
}

function BilanzAnsicht({ u, stichtag, detail }: { u: string; stichtag: string; detail: boolean }) {
  const q = useQuery({ queryKey: ["bilanz", u, stichtag], queryFn: () => api.bilanz(u, stichtag) });
  if (q.isPending) return <p className="hinweis">Laden …</p>;
  if (q.isError) return <p className="fehler">{q.error.message}</p>;
  const b = q.data;
  // aus der Bilanz: Beginn des Geschäftsjahres bis Stichtag
  const auszug = { u, von: b.geschaeftsjahrBeginn, bis: b.stichtag };
  return (
    <>
      <p>
        Bilanz per {datumAnzeigen(b.stichtag)} (Geschäftsjahr ab {datumAnzeigen(b.geschaeftsjahrBeginn)})
        {b.summeAktiven === b.summePassiven ? <span className="ok"> · ausgeglichen</span> : <span className="fehler"> · nicht ausgeglichen</span>}
      </p>
      <NichtZugeordnet konten={b.nichtZugeordnet} />
      <div className="bilanz">
        <Seite titel="Aktiven" abschnitte={b.aktiven} total={b.summeAktiven} detail={detail} auszug={auszug} />
        <Seite titel="Passiven" abschnitte={b.passiven} total={b.summePassiven} detail={detail} auszug={auszug} />
      </div>
    </>
  );
}

function ErAnsicht({ u, von, bis, detail }: { u: string; von: string; bis: string; detail: boolean }) {
  const q = useQuery({ queryKey: ["erfolgsrechnung", u, von, bis], queryFn: () => api.erfolgsrechnung(u, von, bis), enabled: von <= bis });
  if (von > bis) return <p className="fehler">«von» liegt nach «bis».</p>;
  if (q.isPending) return <p className="hinweis">Laden …</p>;
  if (q.isError) return <p className="fehler">{q.error.message}</p>;
  const e = q.data;
  return (
    <>
      <p>
        Erfolgsrechnung {datumAnzeigen(e.von)} bis {datumAnzeigen(e.bis)}, Ertrag positiv, Aufwand negativ
      </p>
      <NichtZugeordnet konten={e.nichtZugeordnet} />
      <div className="tabellenbereich"><table className="raster bericht" aria-label="Erfolgsrechnung">
        <thead>
          <tr>
            <th>Position</th>
            <th className="zahl">CHF</th>
          </tr>
        </thead>
        <tbody>
          <Positionen positionen={e.positionen} detail={detail} auszug={{ u, von: e.von, bis: e.bis }} />
        </tbody>
        <tfoot>
          <tr className="total">
            <td>{e.ergebnis.startsWith("-") ? "Jahresverlust" : "Jahresgewinn"}</td>
            <td className="zahl">{betragAnzeigen(e.ergebnis)}</td>
          </tr>
        </tfoot>
      </table></div>
    </>
  );
}

function SaldenlisteAnsicht({ u, von, bis }: { u: string; von: string; bis: string }) {
  const q = useQuery({ queryKey: ["saldenliste", u, von, bis], queryFn: () => api.saldenliste(u, bis, von || undefined) });
  if (q.isPending) return <p className="hinweis">Laden …</p>;
  if (q.isError) return <p className="fehler">{q.error.message}</p>;
  const s = q.data;
  return (
    <div className="tabellenbereich"><table className="raster bericht" aria-label="Saldenliste">
      <thead>
        <tr>
          <th>Konto</th>
          <th>Bezeichnung</th>
          <th className="zahl">Soll</th>
          <th className="zahl">Haben</th>
          <th className="zahl">Saldo</th>
        </tr>
      </thead>
      <tbody>
        {s.zeilen.map((z) => (
          <tr key={z.nummer}>
            <td>
              <KontoLink nummer={z.nummer} auszug={{ u, bis: s.bis, ...(s.von ? { von: s.von } : {}) }} />
            </td>
            <td>{z.bezeichnung}</td>
            <td className="zahl">{betragAnzeigen(z.soll)}</td>
            <td className="zahl">{betragAnzeigen(z.haben)}</td>
            <td className="zahl">{betragAnzeigen(z.saldo)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="total">
          <td colSpan={2}>Total</td>
          <td className="zahl">{betragAnzeigen(s.summeSoll)}</td>
          <td className="zahl">{betragAnzeigen(s.summeHaben)}</td>
          <td className="zahl">{betragAnzeigen(s.summeSaldo)}</td>
        </tr>
      </tfoot>
    </table></div>
  );
}
