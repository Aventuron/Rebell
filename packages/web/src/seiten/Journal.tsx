import { useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { api, type Journalzeile, type Konto, type Status } from "../api.js";
import { betragAnzeigen, betragLesen, datumAnzeigen, datumLesen, heute, summe } from "../eingabe.js";
import { KontoListe, KostenstellenListe, useKonten, useKostenstellen } from "./konten.js";

const STATUS: Record<Status, string> = { entwurf: "Entwurf", gebucht: "gebucht", storniert: "storniert" };

/** Journal im Raster: oben die Erfassungszeile (nur Tastatur), darunter die Buchungen */
export function Journal() {
  const { u } = useParams({ from: "/u/$u/journal" });
  const [filter, setFilter] = useState<Status | "">("");
  const journal = useQuery({ queryKey: ["journal", u, filter], queryFn: () => api.journal(u, filter ? { status: filter } : {}) });
  const zeilen = useMemo(
    () =>
      [...(journal.data?.eintraege ?? [])].sort(
        (a, b) => b.datum.localeCompare(a.datum) || (b.belegnummer ?? "~").localeCompare(a.belegnummer ?? "~") || b.erfasst_am.localeCompare(a.erfasst_am),
      ),
    [journal.data],
  );

  return (
    <>
      <h1>Journal</h1>
      <Erfassung u={u} />
      <div className="werkzeuge">
        <label>
          Anzeigen{" "}
          <select value={filter} onChange={(e) => setFilter(e.target.value as Status | "")}>
            <option value="">alle</option>
            <option value="entwurf">Entwürfe</option>
            <option value="gebucht">gebucht</option>
            <option value="storniert">storniert</option>
          </select>
        </label>
        {journal.data?.weiter && <span className="hinweis">Es werden die ersten 200 Buchungen angezeigt.</span>}
      </div>
      {journal.isError && <p className="fehler">{journal.error.message}</p>}
      <div className="tabellenbereich"><table className="raster" aria-label="Buchungen">
        <thead>
          <tr>
            <th>Datum</th>
            <th>Beleg</th>
            <th>Text</th>
            <th>Soll</th>
            <th>Haben</th>
            <th className="zahl">Betrag</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {zeilen.map((b) => (
            <JournalZeile key={b.id} u={u} b={b} />
          ))}
          {journal.isSuccess && zeilen.length === 0 && (
            <tr>
              <td colSpan={8} className="hinweis">
                Noch keine Buchungen.
              </td>
            </tr>
          )}
        </tbody>
      </table></div>
    </>
  );
}

function JournalZeile({ u, b }: { u: string; b: Journalzeile }) {
  const qc = useQueryClient();
  const freigeben = useMutation({
    mutationFn: () => api.freigeben(u, b.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["journal", u] }),
  });
  const soll = b.zeilen.filter((z) => z.seite === "S");
  const haben = b.zeilen.filter((z) => z.seite === "H");
  const einfach = soll.length === 1 && haben.length === 1;
  return (
    <tr className={b.status} data-id={b.id}>
      <td>{datumAnzeigen(b.datum)}</td>
      <td>{b.belegnummer ?? "–"}</td>
      <td>
        <Link to="/u/$u/buchungen/$b" params={{ u, b: b.id }}>
          {b.text || "(ohne Text)"}
        </Link>
        {b.quelle === "mcp" && <span className="marke">aus Claude</span>}
      </td>
      <td>{einfach ? soll[0]!.kontoNummer : `${soll.length} Konten`}</td>
      <td>{einfach ? haben[0]!.kontoNummer : `${haben.length} Konten`}</td>
      <td className="zahl">{betragAnzeigen(summe(soll.map((z) => z.betrag)))}</td>
      <td><span className={`status ${b.status}`}>{STATUS[b.status]}</span></td>
      <td>
        {b.status === "entwurf" && (
          <button type="button" onClick={() => freigeben.mutate()} disabled={freigeben.isPending} aria-label={`Freigeben: ${b.text}`}>
            Freigeben
          </button>
        )}
        {freigeben.isError && (
          <span className="fehler" role="alert">
            {freigeben.error.message}
          </span>
        )}
      </td>
    </tr>
  );
}

/**
 * Erfassungszeile: Datum, Text, Soll, Haben, Betrag, Enter. Ergibt eine Buchung mit zwei Zeilen als Entwurf.
 * Das Datum bleibt für die nächste Buchung stehen; der Fokus springt zurück auf den Text.
 */
export function Erfassung({ u }: { u: string }) {
  const qc = useQueryClient();
  const konten = useKonten(u);
  const kst = useKostenstellen(u);
  const unternehmen = useQuery({ queryKey: ["unternehmen"], queryFn: api.unternehmen });
  // Kostenstellen gibt es beim Erfassen nur, wenn das Unternehmen sie aktiviert hat (Einstellungen › Unternehmen)
  const kostenstellenAktiv = unternehmen.data?.find((x) => x.id === u)?.kostenstellen_aktiv === true;
  const [kostenstelle, setKostenstelle] = useState("");
  const [bezug, setBezug] = useState(heute());
  const [datum, setDatum] = useState(datumAnzeigen(heute()));
  const [text, setText] = useState("");
  const [soll, setSoll] = useState("");
  const [haben, setHaben] = useState("");
  const [betrag, setBetrag] = useState("");
  const [fehler, setFehler] = useState("");
  const textFeld = useRef<HTMLInputElement>(null);

  const erfassen = useMutation({
    mutationFn: (b: Parameters<typeof api.erfassen>[1]) => api.erfassen(u, b),
    onSuccess: () => {
      setText("");
      setSoll("");
      setHaben("");
      setBetrag("");
      setKostenstelle("");
      textFeld.current?.focus();
      return qc.invalidateQueries({ queryKey: ["journal", u] });
    },
    onError: (e) => setFehler(e.message),
  });

  function speichern(e: FormEvent) {
    e.preventDefault();
    setFehler("");
    const d = datumLesen(datum, bezug);
    if (!d) return setFehler("Datum ungültig (z. B. 1.3.2026)");
    const s = konten.nachNummer.get(soll.trim());
    const h = konten.nachNummer.get(haben.trim());
    if (!s) return setFehler(`Soll-Konto ${soll || "fehlt"} gibt es nicht`);
    if (!h) return setFehler(`Haben-Konto ${haben || "fehlt"} gibt es nicht`);
    if (s.gesperrt || h.gesperrt) return setFehler("Das Konto ist gesperrt");
    const bt = betragLesen(betrag);
    if (!bt) return setFehler("Betrag ungültig (z. B. 49.00)");
    // Kostenstelle gilt für die Zeile, deren Konto eine verlangt (sonst für die Soll-Zeile)
    let ksId: string | null = null;
    if (kostenstellenAktiv && kostenstelle.trim()) {
      const ks = kst.nachNummer.get(kostenstelle.trim());
      if (!ks) return setFehler(`Kostenstelle ${kostenstelle} gibt es nicht`);
      ksId = ks.id;
    }
    // Die Kostenstelle geht an jede Zeile, deren Konto sie verlangt; verlangt sie keines, an die erste Zeile,
    // deren Konto sie erlaubt. Ohne aktivierte Kostenstellen trägt keine Zeile eine.
    const pflicht = (k: Konto) => kostenstellenAktiv && k.kostenstelle === "pflicht";
    const erlaubt = (k: Konto) => kostenstellenAktiv && k.kostenstelle !== "nicht_erlaubt";
    if ((pflicht(s) || pflicht(h)) && !ksId) return setFehler("Dieses Konto verlangt eine Kostenstelle");
    if (ksId && !erlaubt(s) && !erlaubt(h)) return setFehler("Auf diesen Konten ist keine Kostenstelle erlaubt");
    const keinePflicht = !pflicht(s) && !pflicht(h);
    const ksSoll = pflicht(s) || (keinePflicht && erlaubt(s));
    const ksHaben = pflicht(h) || (keinePflicht && !erlaubt(s) && erlaubt(h));
    setBezug(d);
    setDatum(datumAnzeigen(d));
    erfassen.mutate({
      datum: d,
      text: text.trim(),
      zeilen: [
        { kontoId: s.id, seite: "S", betrag: bt, kostenstelleId: ksSoll ? ksId : null },
        { kontoId: h.id, seite: "H", betrag: bt, kostenstelleId: ksHaben ? ksId : null },
      ],
    });
  }

  return (
    <form className="erfassung" onSubmit={speichern} aria-label="Buchung erfassen">
      <label>
        Datum
        <input value={datum} onChange={(e) => setDatum(e.target.value)} autoFocus size={10} />
        <small />
      </label>
      <label className="breit">
        Text
        <input ref={textFeld} value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />
        <small />
      </label>
      <label>
        Soll
        <input value={soll} onChange={(e) => setSoll(e.target.value)} list="konten" size={6} inputMode="numeric" />
        <small>{konten.name(soll)}</small>
      </label>
      <label>
        Haben
        <input value={haben} onChange={(e) => setHaben(e.target.value)} list="konten" size={6} inputMode="numeric" />
        <small>{konten.name(haben)}</small>
      </label>
      <label>
        Betrag
        <input value={betrag} onChange={(e) => setBetrag(e.target.value)} size={10} inputMode="decimal" className="zahl" />
        <small />
      </label>
      {kostenstellenAktiv && kst.liste.length > 0 && (
        <label>
          Kostenstelle
          <input value={kostenstelle} onChange={(e) => setKostenstelle(e.target.value)} list="kostenstellen" size={6} />
          <small>{kst.nachNummer.get(kostenstelle.trim())?.bezeichnung ?? ""}</small>
        </label>
      )}
      <button disabled={erfassen.isPending}>Erfassen (Enter)</button>
      <KontoListe konten={konten.liste} />
      <KostenstellenListe liste={kst.liste} />
      <p className="fehler" role="alert">
        {fehler}
      </p>
    </form>
  );
}
