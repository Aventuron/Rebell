import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { api, type Beleg, type Journalzeile, type Konto, type Status, type SteuerVorschau, type Zeile } from "../api.js";
import { betragAnzeigen, betragLesen, datumAnzeigen, datumLesen, differenz, heute, summe } from "../eingabe.js";
import { KontoListe, KostenstellenListe, MwstCodeListe, mwstCodeGilt, mwstSeite, useKonten, useKostenstellen, useMwstCodes } from "./konten.js";
import { BelegeBeimErfassen, belegeVerknuepfen } from "./Belege.js";
import { BETRAGSART, satzText } from "./Mehrwertsteuer.js";

const STATUS: Record<Status, string> = { entwurf: "Entwurf", gebucht: "gebucht", storniert: "storniert" };

/** Journal im Raster: die Buchungen mit Filter. Erfasst wird unter Hauptbuch › Buchung erfassen einfach/erweitert (Sprint 14). */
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
            <th>MWST</th>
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
              <td colSpan={9} className="hinweis">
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
  // Die Steuerzeilen, die Rebell ergänzt hat, zählen für «Soll» und «Haben» nicht mit; der Betrag ist die ganze Sollsumme
  const erfasst = b.zeilen.filter((z) => z.mwstBezugZeile == null);
  const soll = erfasst.filter((z) => z.seite === "S");
  const haben = erfasst.filter((z) => z.seite === "H");
  const codes = [...new Set(erfasst.map((z) => z.mwstCode).filter((c): c is string => !!c))];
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
      <td>{soll.length === 1 ? soll[0]!.kontoNummer : `${soll.length} Konten`}</td>
      <td>{haben.length === 1 ? haben[0]!.kontoNummer : `${haben.length} Konten`}</td>
      <td>{codes.join(", ")}</td>
      <td className="zahl">{betragAnzeigen(summe(b.zeilen.filter((z) => z.seite === "S").map((z) => z.betrag)))}</td>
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
  const mwstPflichtig = (unternehmen.data?.find((x) => x.id === u)?.mwst_methode ?? "keine") !== "keine";
  const [kostenstelle, setKostenstelle] = useState("");
  const [bezug, setBezug] = useState(heute());
  const [datum, setDatum] = useState(datumAnzeigen(heute()));
  const [text, setText] = useState("");
  const [soll, setSoll] = useState("");
  const [haben, setHaben] = useState("");
  const [betrag, setBetrag] = useState("");
  const [fehler, setFehler] = useState("");
  const textFeld = useRef<HTMLInputElement>(null);
  const [belege, setBelege] = useState<Beleg[]>([]);
  // Sprint 11: MWST-Code der Buchung und Steuerbetrag (leer: der gerechnete gilt)
  const mwstCodes = useMwstCodes(u);
  const [mwst, setMwst] = useState("");
  const [mwstGewaehlt, setMwstGewaehlt] = useState(false);
  const [steuer, setSteuer] = useState("");
  const tag = datumLesen(datum, bezug) ?? bezug;
  const sollKonto = konten.nachNummer.get(soll.trim());
  const habenKonto = konten.nachNummer.get(haben.trim());
  // Vorschlag: der am Konto hinterlegte Code (Erfolgskonto vor Bilanzkonto), solange das Feld nicht von Hand gesetzt ist
  const vorschlag = useMemo(() => {
    const erfolg = (k?: Konto) => !!k && (k.art === "aufwand" || k.art === "ertrag");
    const quelle = [sollKonto, habenKonto].sort((a, b) => Number(erfolg(b)) - Number(erfolg(a))).find((k) => k?.mwst_code_id && k.mwst !== "nein");
    const c = quelle?.mwst_code_id ? mwstCodes.nachId.get(quelle.mwst_code_id) : undefined;
    return c && mwstCodeGilt(c, tag) ? c.code : "";
  }, [sollKonto, habenKonto, mwstCodes.nachId, tag]);
  useEffect(() => {
    if (!mwstGewaehlt) setMwst(vorschlag);
  }, [vorschlag, mwstGewaehlt]);
  const code = mwstCodes.nachCode.get(mwst.trim().toUpperCase());
  const betragGelesen = betragLesen(betrag);
  const steuerGelesen = steuer.trim() ? betragLesen(steuer) : null;
  /** Die Zeile mit dem MWST-Code, wie sie an die API geht */
  const codeZeile = (): Zeile | null => {
    if (!code || !sollKonto || !habenKonto || !betragGelesen) return null;
    const seite = mwstSeite(sollKonto, habenKonto, code);
    return { kontoId: (seite === "S" ? sollKonto : habenKonto).id, seite, betrag: betragGelesen, mwstCodeId: code.id, ...(steuerGelesen ? { mwstBetrag: steuerGelesen } : {}) };
  };
  const zuRechnen = codeZeile();
  const vorschau = useQuery({
    queryKey: ["steuer-vorschau", u, tag, zuRechnen],
    queryFn: () => api.steuerVorschau(u, { datum: tag, zeilen: [zuRechnen!] }),
    enabled: zuRechnen !== null,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const gezeigt = zuRechnen && vorschau.data && !vorschau.isError ? vorschau.data : null;
  /** Gegenzeile zur gerechneten Buchung: gleicht Soll und Haben aus */
  const gegenzeile = (v: SteuerVorschau, z: Zeile) => ({
    konto: z.seite === "S" ? habenKonto! : sollKonto!,
    seite: (z.seite === "S" ? "H" : "S") as "S" | "H",
    betrag: differenz(v.summeSoll, v.summeHaben),
  });
  const steuerzeile = gezeigt?.zeilen.find((z) => z.mwstCode && z.mwstBezugZeile == null);
  const gerechnet = steuerzeile?.mwstGerechnet ?? null;
  const gebucht = steuerzeile?.mwstBetrag ?? null;
  const steuerkonto = gezeigt?.zeilen.find((z) => z.mwstBezugZeile != null)?.kontoNummer;

  const erfassen = useMutation({
    mutationFn: async (b: Parameters<typeof api.erfassen>[1] & { mitSteuer?: { zeile: Zeile; kostenstelleId: (seite: "S" | "H") => string | null } }) => {
      const neu = await anlegen(b);
      return belegeVerknuepfen(u, belege, neu.id);
    },
    onSuccess: (belegFehler) => {
      setFehler(belegFehler);
      setBelege([]);
      setText("");
      setSoll("");
      setHaben("");
      setBetrag("");
      setKostenstelle("");
      setMwst("");
      setMwstGewaehlt(false);
      setSteuer("");
      textFeld.current?.focus();
      return Promise.all([qc.invalidateQueries({ queryKey: ["journal", u] }), qc.invalidateQueries({ queryKey: ["belege", u] })]);
    },
    onError: (e) => setFehler(e.message),
  });
  async function anlegen(b: Parameters<typeof api.erfassen>[1] & { mitSteuer?: { zeile: Zeile; kostenstelleId: (seite: "S" | "H") => string | null } }) {
      const { mitSteuer, ...buchung } = b;
      if (!mitSteuer) return api.erfassen(u, buchung);
      // Mit MWST-Code: Rebell rechnet die Steuer; die Gegenzeile trägt, was Soll und Haben ausgleicht
      const v = await api.steuerVorschau(u, { datum: buchung.datum, zeilen: [mitSteuer.zeile] });
      const g = gegenzeile(v, mitSteuer.zeile);
      const zeilen: Zeile[] = [
        { ...mitSteuer.zeile, kostenstelleId: mitSteuer.kostenstelleId(mitSteuer.zeile.seite) },
        { kontoId: g.konto.id, seite: g.seite, betrag: g.betrag, kostenstelleId: mitSteuer.kostenstelleId(g.seite) },
      ];
      return api.erfassen(u, { ...buchung, zeilen: zeilen.sort((x, y) => (x.seite === y.seite ? 0 : x.seite === "S" ? -1 : 1)) });
  }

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
    // MWST-Code: muss es geben und am Buchungsdatum wählbar sein; die Konten müssen ihn zulassen oder verlangen
    if (mwst.trim() && !code) return setFehler(`MWST-Code ${mwst.trim()} gibt es nicht`);
    if (code && !mwstCodeGilt(code, d)) return setFehler(code.gesperrt ? `MWST-Code ${code.code} ist gesperrt` : `MWST-Code ${code.code} ist am ${datumAnzeigen(d)} nicht gültig`);
    // Sprint 14: ist der Code auf den Konten erlaubt (MWST Ja/Nein/Optional je Konto; nur bei MWST-pflichtigen Unternehmen)
    if (mwstPflichtig) {
      const zeileMitCode = code ? (mwstSeite(s, h, code) === "S" ? s : h) : null;
      if (zeileMitCode && zeileMitCode.mwst === "nein") return setFehler(`Auf den Konten ${s.nummer} und ${h.nummer} ist kein MWST-Code erlaubt`);
      const verlangt = [s, h].filter((k) => k.mwst === "ja" && k !== zeileMitCode);
      if (verlangt.length > 0)
        return setFehler(code ? `Konto ${verlangt[0]!.nummer} verlangt ebenfalls einen MWST-Code: bitte unter «Buchung erfassen erweitert» erfassen` : `Konto ${verlangt[0]!.nummer} verlangt einen MWST-Code`);
    }
    if (steuer.trim() && !steuerGelesen) return setFehler("Steuer ungültig (z. B. 8.10)");
    if (steuerGelesen && !code) return setFehler("Steuer ohne MWST-Code");
    setBezug(d);
    setDatum(datumAnzeigen(d));
    if (code) {
      const seite = mwstSeite(s, h, code);
      return erfassen.mutate({
        datum: d,
        text: text.trim(),
        zeilen: [],
        mitSteuer: {
          zeile: { kontoId: (seite === "S" ? s : h).id, seite, betrag: bt, mwstCodeId: code.id, ...(steuerGelesen ? { mwstBetrag: steuerGelesen } : {}) },
          kostenstelleId: (x) => ((x === "S" ? ksSoll : ksHaben) ? ksId : null),
        },
      });
    }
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
      {mwstCodes.liste.length > 0 && (
        <>
          <label>
            MWST-Code
            <input
              value={mwst} list="mwst-codes" size={8}
              onChange={(e) => {
                setMwst(e.target.value.toUpperCase());
                setMwstGewaehlt(true);
                setSteuer("");
              }}
            />
            <small>{code ? (code.bezeichnung.includes("%") ? code.bezeichnung : `${code.bezeichnung} ${satzText(code.satz)}`) : ""}</small>
          </label>
          <label>
            Steuer
            <input
              value={steuer !== "" ? steuer : gerechnet && code?.betragsart !== "ohne" ? betragAnzeigen(gerechnet) : ""}
              onChange={(e) => setSteuer(e.target.value)} size={9} inputMode="decimal" className="zahl" disabled={!code || code.betragsart === "ohne"}
            />
            <small>
              {gerechnet && gebucht && gerechnet !== gebucht ? (
                <>
                  gerechnet {betragAnzeigen(gerechnet)} <span className="marke">Abweichung {betragAnzeigen(differenz(gebucht, gerechnet))}</span>
                </>
              ) : code && gezeigt && code.betragsart !== "ohne" ? (
                `${BETRAGSART[code.betragsart].toLowerCase()}${steuerkonto ? `, auf ${steuerkonto}` : ""}`
              ) : (
                ""
              )}
            </small>
          </label>
        </>
      )}
      {kostenstellenAktiv && kst.liste.length > 0 && (
        <label>
          Kostenstelle
          <input value={kostenstelle} onChange={(e) => setKostenstelle(e.target.value)} list="kostenstellen" size={6} />
          <small>{kst.nachNummer.get(kostenstelle.trim())?.bezeichnung ?? ""}</small>
        </label>
      )}
      <BelegeBeimErfassen u={u} belege={belege} setBelege={setBelege} />
      <button disabled={erfassen.isPending}>Erfassen (Enter)</button>
      <KontoListe konten={konten.liste} />
      <KostenstellenListe liste={kst.liste} am={tag} />
      <MwstCodeListe liste={mwstCodes.liste} tag={tag} />
      <p className="fehler" role="alert">
        {fehler || (zuRechnen && vorschau.isError ? vorschau.error.message : "")}
      </p>
      {gezeigt && zuRechnen && (
        <section className="so-wird-gebucht" aria-label="So wird gebucht">
          <h2>So wird gebucht</h2>
          <div className="tabellenbereich"><table className="raster" aria-label="So wird gebucht">
            <thead>
              <tr>
                <th>Konto</th>
                <th className="zahl">Soll</th>
                <th className="zahl">Haben</th>
                <th>MWST-Code</th>
                <th>Text</th>
              </tr>
            </thead>
            <tbody>
              {[
                ...gezeigt.zeilen.map((z) => ({ konto: `${z.kontoNummer} ${z.kontoBezeichnung}`, seite: z.seite, betrag: z.betrag, code: z.mwstBezugZeile == null ? (z.mwstCode ?? "") : "", text: z.text ?? "" })),
                (({ konto, seite, betrag }) => ({ konto: `${konto.nummer} ${konten.name(konto.nummer)}`, seite, betrag, code: "", text: "" }))(gegenzeile(gezeigt, zuRechnen)),
              ].map((z, i) => (
                <tr key={i}>
                  <td>{z.konto}</td>
                  <td className="zahl">{z.seite === "S" ? betragAnzeigen(z.betrag) : ""}</td>
                  <td className="zahl">{z.seite === "H" ? betragAnzeigen(z.betrag) : ""}</td>
                  <td>{z.code}</td>
                  <td>{z.text}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </section>
      )}
    </form>
  );
}
