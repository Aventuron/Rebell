import { useEffect, useMemo, useState, type FormEvent } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { AlertDialog } from "radix-ui";
import { api, type Beleg, type Buchung, type Seite } from "../api.js";
import { betragAnzeigen, betragLesen, datumAnzeigen, datumLesen, differenz, heute, summe } from "../eingabe.js";
import { BelegeBeimErfassen, belegeVerknuepfen } from "./Belege.js";
import { KontoListe, KostenstellenListe, MwstCodeListe, mwstCodeGilt, useKonten, useKostenstellen, useMwstCodes } from "./konten.js";

interface ZeileEingabe {
  konto: string;
  seite: Seite;
  betrag: string;
  mwst: string;
  steuer: string;
  kst: string;
  text: string;
}
const leer = (seite: Seite): ZeileEingabe => ({ konto: "", seite, betrag: "", mwst: "", steuer: "", kst: "", text: "" });

/** Hauptbuch › Buchung erfassen erweitert (Sprint 14): ein Beleg mit Kopf (Datum, Text, Belege) und beliebig vielen Zeilen */
export function BuchungErweitert() {
  const { u } = useParams({ from: "/u/$u/buchung-erfassen-erweitert" });
  return (
    <>
      <p className="hinweis brotkrumen">Hauptbuch</p>
      <h1>Buchung erfassen erweitert</h1>
      <BuchungsMaske u={u} />
    </>
  );
}

/**
 * Die erweiterte Maske. Ohne «buchung» erfasst sie eine neue Buchung (gespeichert als Entwurf). Mit einem Entwurf
 * zeigt und ändert sie ihn, mit Freigeben und Löschen. Eine gebuchte oder stornierte Buchung zeigt sie nur an.
 * Gespeichert wird nur, wenn Soll und Haben samt den Steuerzeilen aufgehen.
 */
export function BuchungsMaske({ u, buchung }: { u: string; buchung?: Buchung }) {
  // Gebuchtes und Storniertes zeigt die Maske nur an: Gebuchtes wird nie geändert
  const nurLesen = !!buchung && buchung.status !== "entwurf";
  const entwurf = buchung;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const konten = useKonten(u);
  const kst = useKostenstellen(u);
  const mwstCodes = useMwstCodes(u);
  const unternehmen = useQuery({ queryKey: ["unternehmen"], queryFn: api.unternehmen });
  const erfasst = useMemo(() => (entwurf ? entwurf.zeilen.filter((z) => z.mwstBezugZeile == null) : []), [entwurf]);
  // MWST Ja/Nein je Konto gilt nur bei Unternehmen, die mit MWST abrechnen
  const mwstPflichtig = (unternehmen.data?.find((x) => x.id === u)?.mwst_methode ?? "keine") !== "keine";
  const kostenstellenAktiv = unternehmen.data?.find((x) => x.id === u)?.kostenstellen_aktiv === true;
  const [bezug, setBezug] = useState(entwurf?.datum ?? heute());
  const [datum, setDatum] = useState(datumAnzeigen(entwurf?.datum ?? heute()));
  const [text, setText] = useState(entwurf?.text ?? "");
  const [geaendert, setGeaendert] = useState(false);
  const [zeilen, setZeilen] = useState<ZeileEingabe[]>([leer("S"), leer("H")]);
  const [belege, setBelege] = useState<Beleg[]>([]);
  const [fehler, setFehler] = useState("");
  const [gespeichert, setGespeichert] = useState<Buchung | null>(null);
  const tag = datumLesen(datum, bezug) ?? bezug;
  // Spalten nur, wenn das Unternehmen sie führt, oder wenn der Entwurf schon einen Wert trägt
  const mitKostenstelle = (kostenstellenAktiv && kst.liste.length > 0) || zeilen.some((z) => z.kst.trim() !== "");
  const mitMwst = mwstCodes.liste.length > 0 || zeilen.some((z) => z.mwst.trim() !== "");

  // Bestehender Entwurf: die erfassten Zeilen mit dem erfassten Betrag; die Steuerzeilen ergänzt Rebell beim Speichern neu
  useEffect(() => {
    if (!entwurf) return;
    setZeilen(
      erfasst.map((z) => ({
        konto: z.kontoNummer ?? "",
        seite: z.seite,
        betrag: z.erfassterBetrag ?? z.betrag,
        mwst: z.mwstCode ?? "",
        steuer: z.mwstBetrag && (nurLesen || (z.mwstGerechnet && z.mwstBetrag !== z.mwstGerechnet)) ? z.mwstBetrag : "",
        kst: z.kostenstelleId ? (kst.nachId.get(z.kostenstelleId)?.nummer ?? "") : "",
        text: z.text ?? "",
      })),
    );
    setBezug(entwurf.datum);
    setDatum(datumAnzeigen(entwurf.datum));
    setText(entwurf.text);
    setGeaendert(false);
  }, [entwurf, erfasst, kst.nachId, nurLesen]);

  const aendere = (i: number, feld: keyof ZeileEingabe, wert: string) => {
    setGespeichert(null);
    setGeaendert(true);
    setZeilen((zs) => zs.map((z, j) => (j === i ? { ...z, [feld]: wert, ...(feld === "mwst" ? { steuer: "" } : {}) } : z)));
  };
  /** Konto gewählt: der am Konto hinterlegte MWST-Code wird vorgeschlagen, solange das Feld leer ist */
  const kontoGesetzt = (i: number, wert: string) => {
    const k = konten.nachNummer.get(wert.trim());
    const c = k?.mwst_code_id && k.mwst !== "nein" ? mwstCodes.nachId.get(k.mwst_code_id) : undefined;
    setGespeichert(null);
    setGeaendert(true);
    setZeilen((zs) => zs.map((z, j) => (j === i ? { ...z, konto: wert, mwst: z.mwst || (c && mwstCodeGilt(c, tag) ? c.code : "") } : z)));
  };

  function eingabeLesen() {
    const d = datumLesen(datum, bezug);
    if (!d) throw new Error("Datum ungültig (z. B. 1.3.2026)");
    const ausgabe = zeilen
      .filter((z) => z.konto.trim() || z.betrag.trim())
      .map((z, i) => {
        const k = konten.nachNummer.get(z.konto.trim());
        if (!k) throw new Error(`Zeile ${i + 1}: Konto ${z.konto || "fehlt"} gibt es nicht`);
        if (k.gesperrt) throw new Error(`Zeile ${i + 1}: Konto ${k.nummer} ist gesperrt`);
        const b = betragLesen(z.betrag);
        if (!b) throw new Error(`Zeile ${i + 1}: Betrag ungültig (z. B. 49.00)`);
        const ks = z.kst.trim() ? kst.nachNummer.get(z.kst.trim()) : undefined;
        if (z.kst.trim() && !ks) throw new Error(`Zeile ${i + 1}: Kostenstelle ${z.kst} gibt es nicht`);
        if (kostenstellenAktiv && !ks && k.kostenstelle === "pflicht") throw new Error(`Zeile ${i + 1}: Konto ${k.nummer} verlangt eine Kostenstelle`);
        if (kostenstellenAktiv && ks && k.kostenstelle === "nicht_erlaubt") throw new Error(`Zeile ${i + 1}: Auf Konto ${k.nummer} ist keine Kostenstelle erlaubt`);
        const c = z.mwst.trim() ? mwstCodes.nachCode.get(z.mwst.trim().toUpperCase()) : undefined;
        if (z.mwst.trim() && !c) throw new Error(`Zeile ${i + 1}: MWST-Code ${z.mwst} gibt es nicht`);
        // Ist der Code erlaubt: am Datum wählbar, und das Konto lässt ihn zu oder verlangt ihn (MWST Ja/Nein/Optional)
        if (c && !mwstCodeGilt(c, d)) throw new Error(`Zeile ${i + 1}: MWST-Code ${c.code} ist ${c.gesperrt ? "gesperrt" : `am ${datumAnzeigen(d)} nicht gültig`}`);
        if (mwstPflichtig && c && k.mwst === "nein") throw new Error(`Zeile ${i + 1}: Auf Konto ${k.nummer} ist kein MWST-Code erlaubt`);
        if (mwstPflichtig && !c && k.mwst === "ja") throw new Error(`Zeile ${i + 1}: Konto ${k.nummer} verlangt einen MWST-Code`);
        const st = z.steuer.trim() ? betragLesen(z.steuer) : null;
        if (z.steuer.trim() && !st) throw new Error(`Zeile ${i + 1}: Steuer ungültig (z. B. 8.10)`);
        // Partner der Zeile bleibt erhalten (Erfassung über API oder Claude)
        const vorher = erfasst[i];
        return {
          kontoId: k.id, seite: z.seite, betrag: b, text: z.text.trim() || null, kostenstelleId: ks?.id ?? null, mwstCodeId: c?.id ?? null, ...(st ? { mwstBetrag: st } : {}),
          ...(entwurf ? { geschaeftspartnerId: vorher && vorher.kontoId === k.id ? (vorher.geschaeftspartnerId ?? null) : null } : {}),
        };
      });
    if (ausgabe.length < 2) throw new Error("Eine Buchung braucht mindestens zwei Zeilen");
    return { datum: d, text: text.trim(), zeilen: ausgabe };
  }

  const gelesen = useMemo(() => {
    try {
      return { ok: eingabeLesen(), fehler: "" };
    } catch (e) {
      return { ok: null, fehler: (e as Error).message };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zeilen, datum, text, konten, kst, mwstCodes, mwstPflichtig, kostenstellenAktiv]);
  const mitCode = gelesen.ok?.zeilen.some((z) => z.mwstCodeId) === true;
  const vorschau = useQuery({
    queryKey: ["steuer-vorschau", u, gelesen.ok?.datum, gelesen.ok?.zeilen],
    queryFn: () => api.steuerVorschau(u, { datum: gelesen.ok!.datum, zeilen: gelesen.ok!.zeilen }),
    enabled: mitCode && !nurLesen,
    placeholderData: keepPreviousData,
    retry: false,
  });
  // Gebuchtes: gezeigt wird, was gebucht ist (samt Steuerzeilen), nichts wird neu gerechnet
  const gebucht = useMemo(
    () =>
      nurLesen && buchung && buchung.zeilen.some((z) => z.mwstBezugZeile != null)
        ? {
            zeilen: buchung.zeilen.map((z, i) => ({ ...z, zeile: z.zeile ?? i + 1, kontoNummer: z.kontoNummer ?? "", kontoBezeichnung: konten.name(z.kontoNummer ?? "").replace(`${z.kontoNummer} `, "") })),
            summeSoll: summe(buchung.zeilen.filter((z) => z.seite === "S").map((z) => z.betrag)),
            summeHaben: summe(buchung.zeilen.filter((z) => z.seite === "H").map((z) => z.betrag)),
          }
        : null,
    [nurLesen, buchung, konten],
  );
  const gerechnet = nurLesen ? gebucht : mitCode && vorschau.data && !vorschau.isError ? vorschau.data : null;
  /** Gerechnete Steuer der Eingabezeile i: die Vorschau führt die erfassten Zeilen in derselben Reihenfolge */
  const steuerVon = (i: number) => {
    const nr = zeilen.slice(0, i + 1).filter((z) => z.konto.trim() || z.betrag.trim()).length - 1;
    return nr < 0 ? null : (gerechnet?.zeilen.filter((g) => g.mwstBezugZeile == null)[nr]?.mwstGerechnet ?? null);
  };
  const roh = (s: Seite) => summe(zeilen.filter((z) => z.seite === s).map((z) => betragLesen(z.betrag)).filter((b): b is string => !!b));
  const sollSumme = gerechnet?.summeSoll ?? roh("S");
  const habenSumme = gerechnet?.summeHaben ?? roh("H");
  const ausgeglichen = sollSumme === habenSumme;
  const sollGroesser = Number(sollSumme) > Number(habenSumme);
  const bereit = gelesen.ok !== null && ausgeglichen && (!mitCode || gerechnet !== null);
  /** Warum sich noch nicht speichern lässt (steht neben dem Knopf, sobald etwas erfasst ist) */
  const begonnen = zeilen.some((z) => z.konto.trim() || z.betrag.trim());
  const grund = nurLesen || !begonnen || bereit || (entwurf && !geaendert) ? "" : gelesen.ok === null ? gelesen.fehler : !ausgeglichen ? "Soll und Haben sind nicht gleich" : "";

  const neuLaden = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["journal", u] }),
      qc.invalidateQueries({ queryKey: ["belege", u] }),
      ...(entwurf ? [qc.invalidateQueries({ queryKey: ["buchung", u, entwurf.id] }), qc.invalidateQueries({ queryKey: ["protokoll", u, entwurf.id] })] : []),
    ]);
  const speichern = useMutation({
    mutationFn: async (b: NonNullable<typeof gelesen.ok>) => {
      if (entwurf) return { neu: await api.aendern(u, entwurf.id, b), belegFehler: "" };
      const neu = await api.erfassen(u, b);
      return { neu, belegFehler: await belegeVerknuepfen(u, belege, neu.id) };
    },
    onSuccess: ({ neu, belegFehler }) => {
      setFehler(belegFehler);
      if (!entwurf) {
        setGespeichert(neu);
        setText("");
        setZeilen([leer("S"), leer("H")]);
        setBelege([]);
      }
      return neuLaden();
    },
    onError: (e) => setFehler(e.message),
  });
  const freigeben = useMutation({ mutationFn: () => api.freigeben(u, entwurf!.id), onSuccess: neuLaden, onError: (e) => setFehler(e.message) });
  const loeschen = useMutation({
    mutationFn: () => api.loeschen(u, entwurf!.id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["journal", u] });
      await navigate({ to: "/u/$u/journal", params: { u } });
    },
    onError: (e) => setFehler(e.message),
  });

  function absenden(e: FormEvent) {
    e.preventDefault();
    setFehler("");
    if (!gelesen.ok) return setFehler(gelesen.fehler);
    if (!ausgeglichen) return setFehler("Soll und Haben sind nicht gleich");
    setBezug(gelesen.ok.datum);
    setDatum(datumAnzeigen(gelesen.ok.datum));
    speichern.mutate(gelesen.ok);
  }

  return (
    <>
      <form className="erweitert" onSubmit={absenden} aria-label={nurLesen ? "Buchung" : entwurf ? "Entwurf bearbeiten" : "Buchung erfassen erweitert"}>
        <fieldset className="maske" disabled={nurLesen}>
        <div className="kopfzeile">
          <label>
            Datum <input value={datum} onChange={(e) => (setGeaendert(true), setDatum(e.target.value))} size={10} autoFocus={!entwurf} />
          </label>
          <label className="breit">
            Text <input value={text} onChange={(e) => (setGeaendert(true), setText(e.target.value))} maxLength={500} />
          </label>
        </div>
        {!entwurf && <BelegeBeimErfassen u={u} belege={belege} setBelege={setBelege} />}
        <div className="tabellenbereich"><table className="raster" aria-label="Zeilen">
          <thead>
            <tr>
              <th>Konto</th>
              <th>Soll/Haben</th>
              <th className="zahl">Betrag</th>
              {mitMwst && <th>MWST-Code</th>}
              {mitMwst && <th className="zahl">Steuer</th>}
              {mitKostenstelle && <th>Kostenstelle</th>}
              <th>Text</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {zeilen.map((z, i) => {
              const code = mwstCodes.nachCode.get(z.mwst.trim().toUpperCase());
              const k = konten.nachNummer.get(z.konto.trim());
              return (
                <tr key={i}>
                  <td>
                    <input aria-label={`Konto Zeile ${i + 1}`} value={z.konto} onChange={(e) => kontoGesetzt(i, e.target.value)} list="konten" size={6} inputMode="numeric" />
                    <small>{konten.name(z.konto)}</small>
                  </td>
                  <td>
                    <select aria-label={`Soll/Haben Zeile ${i + 1}`} value={z.seite} onChange={(e) => aendere(i, "seite", e.target.value)}>
                      <option value="S">Soll</option>
                      <option value="H">Haben</option>
                    </select>
                  </td>
                  <td>
                    <input aria-label={`Betrag Zeile ${i + 1}`} className="zahl" value={z.betrag} onChange={(e) => aendere(i, "betrag", e.target.value)} size={10} inputMode="decimal" />
                  </td>
                  {mitMwst && (
                    <td>
                      <input aria-label={`MWST-Code Zeile ${i + 1}`} value={z.mwst} onChange={(e) => aendere(i, "mwst", e.target.value.toUpperCase())} list="mwst-codes" size={7} disabled={mwstPflichtig && k?.mwst === "nein" && !z.mwst} />
                    </td>
                  )}
                  {mitMwst && (
                    <td>
                      <input
                        aria-label={`Steuer Zeile ${i + 1}`} className="zahl" size={8} disabled={!code || code.betragsart === "ohne"}
                        value={z.steuer !== "" ? z.steuer : (code && steuerVon(i) ? betragAnzeigen(steuerVon(i)!) : "")}
                        onChange={(e) => aendere(i, "steuer", e.target.value)}
                      />
                      {(() => {
                        // Von Hand gesetzter Steuerbetrag: die Abweichung zum gerechneten bleibt sichtbar
                        const soll = nurLesen ? (erfasst[i]?.mwstGerechnet ?? null) : steuerVon(i);
                        const ist = z.steuer.trim() ? betragLesen(z.steuer) : null;
                        return soll && ist && betragAnzeigen(soll) !== betragAnzeigen(ist) ? <small className="abweichung">gerechnet {betragAnzeigen(soll)}, Abweichung {betragAnzeigen(differenz(ist, soll))}</small> : null;
                      })()}
                    </td>
                  )}
                  {mitKostenstelle && (
                    <td>
                      <input aria-label={`Kostenstelle Zeile ${i + 1}`} value={z.kst} onChange={(e) => aendere(i, "kst", e.target.value)} list="kostenstellen" size={6} disabled={k?.kostenstelle === "nicht_erlaubt"} />
                    </td>
                  )}
                  <td>
                    <input aria-label={`Text Zeile ${i + 1}`} value={z.text} onChange={(e) => aendere(i, "text", e.target.value)} />
                  </td>
                  <td>
                    {!nurLesen && <button type="button" className="zweit" aria-label={`Zeile ${i + 1} entfernen`} disabled={zeilen.length <= 2} onClick={() => (setGeaendert(true), setZeilen((zs) => zs.filter((_, j) => j !== i)))}>
                      Entfernen
                    </button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td>
                {!nurLesen && (
                  <button type="button" className="zweit" onClick={() => setZeilen((zs) => [...zs, leer(sollGroesser ? "H" : "S")])}>
                    Zeile hinzufügen
                  </button>
                )}
              </td>
              <td colSpan={7}>
                <span className="summen">
                  Soll <strong>{betragAnzeigen(sollSumme)}</strong> · Haben <strong>{betragAnzeigen(habenSumme)}</strong> ·{" "}
                  {ausgeglichen ? (
                    <span className="status gebucht">ausgeglichen</span>
                  ) : (
                    <span className="fehler">Differenz {betragAnzeigen(differenz(sollSumme, habenSumme))} im {sollGroesser ? "Haben" : "Soll"} fehlt</span>
                  )}
                  {mitCode && <span className="hinweis"> (inklusive Steuerzeilen)</span>}
                </span>
              </td>
            </tr>
          </tfoot>
        </table></div>
        </fieldset>
        <KontoListe konten={konten.liste} />
        <KostenstellenListe liste={kst.liste} am={tag} />
        <MwstCodeListe liste={mwstCodes.liste} tag={tag} />
        {gerechnet && (
          <section className="so-wird-gebucht" aria-label={nurLesen ? "So ist gebucht" : "So wird gebucht"}>
            <h2>{nurLesen ? "So ist gebucht" : "So wird gebucht"}</h2>
            <div className="tabellenbereich"><table className="raster" aria-label={nurLesen ? "So ist gebucht" : "So wird gebucht"}>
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
                {gerechnet.zeilen.map((z, i) => (
                  <tr key={i} className={z.mwstBezugZeile != null ? "steuerzeile" : undefined}>
                    <td>
                      {z.kontoNummer} {z.kontoBezeichnung}
                    </td>
                    <td className="zahl">{z.seite === "S" ? betragAnzeigen(z.betrag) : ""}</td>
                    <td className="zahl">{z.seite === "H" ? betragAnzeigen(z.betrag) : ""}</td>
                    <td>{z.mwstBezugZeile != null ? <span className="marke grau">Steuerzeile</span> : (z.mwstCode ?? "")}</td>
                    <td>{z.text}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </section>
        )}
        {!nurLesen && (
        <div className="aktionen">
          <button disabled={!bereit || speichern.isPending || (!!entwurf && !geaendert)} title={bereit ? undefined : "Erst möglich, wenn Soll und Haben aufgehen"}>
            {entwurf ? "Änderungen speichern" : "Als Entwurf speichern"}
          </button>
          {entwurf && !nurLesen && (
            <>
              <button type="button" onClick={() => freigeben.mutate()} disabled={geaendert || freigeben.isPending} title={geaendert ? "Zuerst speichern" : undefined}>
                Freigeben
              </button>
              <AlertDialog.Root>
                <AlertDialog.Trigger asChild>
                  <button type="button" className="zweit">
                    Entwurf löschen
                  </button>
                </AlertDialog.Trigger>
                <AlertDialog.Portal>
                  <AlertDialog.Overlay className="overlay" />
                  <AlertDialog.Content className="dialog">
                    <AlertDialog.Title>Entwurf löschen?</AlertDialog.Title>
                    <AlertDialog.Description>Der Entwurf wird gelöscht. Das Änderungsprotokoll bleibt erhalten.</AlertDialog.Description>
                    <div className="aktionen">
                      <AlertDialog.Cancel asChild>
                        <button type="button" className="zweit">
                          Abbrechen
                        </button>
                      </AlertDialog.Cancel>
                      <AlertDialog.Action asChild>
                        <button type="button" onClick={() => loeschen.mutate()}>
                          Löschen
                        </button>
                      </AlertDialog.Action>
                    </div>
                  </AlertDialog.Content>
                </AlertDialog.Portal>
              </AlertDialog.Root>
            </>
          )}
          {grund && <span className="hinweis grund">{grund}</span>}
        </div>
        )}
        <p className="fehler" role="alert">
          {fehler || (mitCode && vorschau.isError ? vorschau.error.message : "")}
        </p>
        {gespeichert && (
          <p className="pruefung ok" role="status">
            Entwurf gespeichert.{" "}
            <Link to="/u/$u/buchungen/$b" params={{ u, b: gespeichert.id }}>
              Entwurf öffnen
            </Link>{" "}
            oder im{" "}
            <Link to="/u/$u/journal" params={{ u }}>
              Journal
            </Link>{" "}
            freigeben.
          </p>
        )}
      </form>
    </>
  );
}
