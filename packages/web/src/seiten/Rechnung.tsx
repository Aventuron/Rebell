import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AlertDialog, Dialog } from "radix-ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { ApiFehler, api, type PartnerTreffer, type RechnungDetail, type RechnungLesung, type RechnungMaske, type RechnungWarnung, type RechnungZeile } from "../api.js";
import { betragAnzeigen, datumAnzeigen, datumLesen, heute } from "../eingabe.js";
import { ibanAnzeigen } from "../partner.js";
import { CONFIDENCE_TEXT, betraegeSumme, lesungZumFeld, rechnungBetragLesen, zeileRechnen } from "../rechnung.js";
import { KontoListe, KostenstellenListe, MwstCodeListe, useKonten, useKostenstellen, useMwstCodes } from "./konten.js";
import { PdfAnsicht } from "./PdfAnsicht.js";
import { STATUS_KLASSE, STATUS_TEXT } from "./Rechnungen.js";

const FELD_TEXT: Record<string, string> = {
  lieferant_name: "Lieferant Name", lieferant_strasse: "Lieferant Strasse", lieferant_hausnummer: "Lieferant Strassen-Nr.", lieferant_plz: "Lieferant PLZ", lieferant_ort: "Lieferant Ort",
  rechnungsnummer: "Rechnungsnummer", rechnungsreferenz: "Rechnungsreferenz", uid: "UID", mwst_id: "MWST-ID", rechnungsdatum: "Rechnungsdatum", waehrung: "Währung",
  nettobetrag: "Nettobetrag", bruttobetrag: "Bruttobetrag", rundungsbetrag: "Rundungsbetrag", mwst_satz: "MWST-Satz", mwst_grundlage: "MWST-Grundlage", mwst_betrag: "MWST-Betrag",
  zahlungsbedingung: "Zahlungsbedingung", faellig_am: "Fällig am", tage_netto: "Tage netto", skonto_prozent: "Skonto %", skonto_tage: "Skonto Tage", iban: "IBAN", bic: "BIC",
  zahlungsreferenz: "Zahlungsreferenz", zahlungsempfaenger: "Zahlungsempfänger", rechnungsinhalt: "Rechnungsinhalt", belegart: "Belegart", rechnungsempfaenger: "Rechnungsempfänger",
  position_wortlaut: "Position", pos_artikelnummer: "Artikelnummer", pos_bezeichnung: "Bezeichnung", pos_anzahl: "Anzahl", pos_mengeneinheit: "Mengeneinheit", pos_preis_exkl: "Preis exkl. MWST",
  pos_preis_inkl: "Preis inkl. MWST", pos_mwst_satz: "MWST-Satz", pos_nettobetrag: "Nettobetrag", pos_bruttobetrag: "Bruttobetrag", pos_mwst_betrag: "MWST", pos_inhalt: "Positionsinhalt",
};
const STAMM_TEXT: Record<string, string> = { name: "Name", strasse: "Strasse", hausnummer: "Hausnummer", plz: "PLZ", ort: "Ort", uid: "UID", mwstNummer: "MWST-Nr." };
const QUELLE_TEXT = { agent: "Atomic-Agent", qr: "QR-Code", gerechnet: "gerechnet" } as const;
const betrag = (b: string | null) => (b === null ? "" : b.startsWith("-") ? `-${betragAnzeigen(b.slice(1))}` : betragAnzeigen(b));

function Confidence({ l }: { l: RechnungLesung }) {
  if (l.nichtGelesen) return <span className="cl t" title={l.grund ?? undefined}>nicht gelesen</span>;
  if (!l.confidence || l.wert === null) return null;
  return (
    <span className={`cl ${l.confidence}`} title={l.grund ?? undefined}>
      {CONFIDENCE_TEXT[l.confidence]}
    </span>
  );
}

interface ZeileForm {
  konto: string;
  text: string;
  netto: string;
  mwstCode: string;
  mwst: string;
  brutto: string;
  kostenstelle: string;
}
interface Form {
  lieferantId: string;
  typ: "rechnung" | "gutschrift";
  rechnungsnummer: string;
  rechnungsreferenz: string;
  rechnungsdatum: string;
  buchungsdatum: string;
  zahlungsbedingungId: string;
  iban: string;
  zahlungsreferenz: string;
  kopftext: string;
  zeilen: ZeileForm[];
}
const zeileForm = (z?: Partial<RechnungZeile>): ZeileForm => ({
  konto: z?.konto ?? "", text: z?.text ?? "", netto: z?.netto ?? "", mwstCode: z?.mwstCode ?? "", mwst: z?.mwst ?? "", brutto: z?.brutto ?? "", kostenstelle: z?.kostenstelle ?? "",
});
const formAus = (r: RechnungDetail): Form => ({
  lieferantId: r.lieferant?.id ?? "", typ: r.typ, rechnungsnummer: r.rechnungsnummer ?? "", rechnungsreferenz: r.rechnungsreferenz ?? "",
  rechnungsdatum: r.rechnungsdatum ? datumAnzeigen(r.rechnungsdatum) : "", buchungsdatum: r.buchungsdatum ? datumAnzeigen(r.buchungsdatum) : datumAnzeigen(heute()),
  zahlungsbedingungId: r.zahlungsbedingungId ?? "", iban: r.iban ? ibanAnzeigen(r.iban) : "", zahlungsreferenz: r.zahlungsreferenz ?? "", kopftext: r.kopftext ?? "",
  zeilen: (r.zeilen.length ? r.zeilen : [undefined]).map(zeileForm),
});
const zeileAus = (z: ZeileForm): RechnungZeile => ({
  konto: z.konto.trim() || null, text: z.text.trim() || null, netto: rechnungBetragLesen(z.netto), mwstCode: z.mwstCode.trim() || null, mwst: rechnungBetragLesen(z.mwst),
  brutto: rechnungBetragLesen(z.brutto), kostenstelle: z.kostenstelle.trim() || null,
});

/** Maske → Eingabe der API; wirft mit einer Meldung, wenn ein Datum oder Betrag nicht lesbar ist */
function maskeAus(f: Form): RechnungMaske {
  const datum = (t: string, name: string) => {
    if (!t.trim()) return null;
    const d = datumLesen(t, heute());
    if (!d) throw new Error(`${name}: kein gültiges Datum`);
    return d;
  };
  f.zeilen.forEach((z, i) => {
    for (const [name, w] of [["Netto", z.netto], ["MWST", z.mwst], ["Brutto", z.brutto]] as const) if (w.trim() && rechnungBetragLesen(w) === null) throw new Error(`Zeile ${i + 1}, ${name}: kein gültiger Betrag`);
  });
  return {
    lieferantId: f.lieferantId || null, typ: f.typ, rechnungsnummer: f.rechnungsnummer.trim() || null, rechnungsreferenz: f.rechnungsreferenz.trim() || null,
    rechnungsdatum: datum(f.rechnungsdatum, "Rechnungsdatum"), buchungsdatum: datum(f.buchungsdatum, "Buchungsdatum"), zahlungsbedingungId: f.zahlungsbedingungId || null,
    iban: f.iban.trim() || null, zahlungsreferenz: f.zahlungsreferenz.trim() || null, kopftext: f.kopftext.trim() || null,
    zeilen: f.zeilen.map(zeileAus).filter((z) => Object.values(z).some((w) => w !== null)),
  };
}

function warnungText(w: RechnungWarnung): string {
  switch (w.art) {
    case "uid_weicht_ab": return "Die UID auf der Rechnung weicht von den Stammdaten des Lieferanten ab.";
    case "mwst_id_weicht_ab": return "Die MWST-ID auf der Rechnung weicht von den Stammdaten des Lieferanten ab.";
    case "zahlungsbedingung":
      return w.grund === "abweichend"
        ? `Die Zahlungsbedingung der Rechnung${w.wortlaut ? ` («${w.wortlaut}»)` : ""} weicht von den Stammdaten des Lieferanten ab.`
        : `Die Zahlungsbedingung der Rechnung${w.wortlaut ? ` («${w.wortlaut}»)` : ""} passt zu keiner Zahlungsbedingung in den Stammdaten.`;
    case "qr_widerspruch": return `${FELD_TEXT[w.feld ?? ""] ?? w.feld}: Der Agent liest «${w.agent}», der QR-Code sagt «${w.qr}». Vorabgefüllt ist der Wert des QR-Codes.`;
    case "fremdwaehrung": return `Die Rechnung lautet auf ${w.waehrung}. Fremdwährungen lassen sich noch nicht buchen; die Rechnung bleibt in der Liste.`;
    case "empfaenger": return `Die Rechnung ist adressiert an «${w.gelesen}». Das passt nicht zu diesem Unternehmen.`;
    case "mwst_nummer_fehlt": return "Die Rechnung weist MWST aus, nennt aber keine MWST-Nummer des Lieferanten. Ohne sie ist der Vorsteuerabzug nicht zulässig.";
    case "summe": return `Die Kontierungszeilen ergeben ${betrag(w.zeilen ?? null)}, die Rechnung lautet auf ${betrag(w.rechnung ?? null)}.`;
    case "rechnungsnummer_doppelt": return "Diese Rechnungsnummer ist bei diesem Lieferanten bereits erfasst. Speichern wird abgelehnt.";
    case "nicht_gelesen": return `Nicht gelesen (Agent ausgefallen): ${(w.felder ?? []).map((f) => FELD_TEXT[f] ?? f).join(", ")}. Diese Felder bitte von Hand ausfüllen oder «Nochmals lesen».`;
    default: return w.art;
  }
}

/**
 * Rechnung prüfen (Sprint 16): links die Maske, rechts das PDF. Jeder gelesene Wert trägt seine Confidence; ein Klick
 * in ein Feld markiert die Fundstelle auf der Rechnung. Oben das Ergebnis des Abgleichs mit den Lieferantenstammdaten.
 * «Als Entwurf speichern» legt die Buchung als Entwurf an; gebucht wird wie immer mit «Freigeben».
 */
export function RechnungPruefen() {
  const { u, r: id } = useParams({ from: "/u/$u/kreditoren/rechnungen/$r" });
  const qc = useQueryClient();
  const gehe = useNavigate();
  const unternehmen = useQuery({ queryKey: ["unternehmen"], queryFn: api.unternehmen });
  const firma = unternehmen.data?.find((x) => x.id === u);
  const abfrage = useQuery({
    queryKey: ["rechnung", u, id],
    queryFn: () => api.rechnung(u, id),
    refetchInterval: (q) => (q.state.data?.status === "wird_gelesen" ? 2000 : false),
  });
  const r = abfrage.data;
  const partner = useQuery({ queryKey: ["partner", u], queryFn: () => api.partner(u) });
  const lieferanten = useMemo(() => (partner.data ?? []).filter((p) => p.lieferant && (p.aktiv || p.id === r?.lieferant?.id)), [partner.data, r?.lieferant?.id]);
  const bedingungen = useQuery({ queryKey: ["zahlungsbedingungen", u], queryFn: () => api.zahlungsbedingungen(u) });
  const konten = useKonten(u);
  const codes = useMwstCodes(u);
  const stellen = useKostenstellen(u);

  const [form, setForm] = useState<Form | null>(null);
  const [stand, setStand] = useState("");
  const [gewaehlt, setGewaehlt] = useState<RechnungLesung | null>(null);
  const [gefunden, setGefunden] = useState(true);
  const [fehler, setFehler] = useState("");
  const [meldung, setMeldung] = useState("");
  const [beschaeftigt, setBeschaeftigt] = useState(false);
  const [art, setArt] = useState<"je_satz" | "je_position" | "frei">("frei");
  const [dialog, setDialog] = useState<"" | "werte" | "lieferant" | "iban">("");

  // Die Maske folgt dem Server, wenn er einen neuen Stand liefert (nach dem Lesen, nach dem Speichern)
  const marke = r ? `${r.id}|${r.status}|${JSON.stringify([r.lieferant?.id, r.rechnungsnummer, r.zeilen, r.zahlungsbedingungId, r.iban, r.faelligAm])}` : "";
  useEffect(() => {
    if (r && marke !== stand) {
      setForm(formAus(r));
      setStand(marke);
    }
  }, [r, marke, stand]);

  if (abfrage.isError) return <p className="fehler" role="alert">{abfrage.error.message}</p>;
  if (!r || !form) return <p className="hinweis">Laden …</p>;

  const darf = firma?.schreiben === true && (r.status === "bereit" || r.status === "fehler");
  const fest = !darf;
  const setze = (teil: Partial<Form>) => setForm((f) => (f ? { ...f, ...teil } : f));
  const neuLaden = () => Promise.all([qc.invalidateQueries({ queryKey: ["rechnung", u, id] }), qc.invalidateQueries({ queryKey: ["rechnungen", u] })]);

  async function ausfuehren(fn: () => Promise<unknown>, ok = "") {
    setFehler("");
    setMeldung("");
    setBeschaeftigt(true);
    try {
      await fn();
      setMeldung(ok);
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setBeschaeftigt(false);
    }
  }
  const speichern = () => ausfuehren(async () => (await api.rechnungAendern(u, id, maskeAus(form)), await neuLaden()), "Zwischenstand gespeichert.");
  const erfassen = () =>
    ausfuehren(async () => {
      const e = await api.rechnungErfassen(u, id, maskeAus(form));
      await Promise.all([neuLaden(), qc.invalidateQueries({ queryKey: ["journal", u] })]);
      if (e.buchungId) await gehe({ to: "/u/$u/buchungen/$b", params: { u, b: e.buchungId } });
    });
  const lieferantWaehlen = (lieferantId: string) => {
    setze({ lieferantId });
    // der Abgleich (IBAN, Stammdaten, Zahlungsbedingung) richtet sich nach dem gewählten Lieferanten
    void ausfuehren(async () => (await api.rechnungAendern(u, id, { ...maskeAus({ ...form, lieferantId }) }), await neuLaden()));
  };

  // ---- Kontierungszeilen ----
  const satzVon = (code: string): string | null => {
    const c = codes.nachCode.get(code.trim());
    return c && c.betragsart !== "ohne" && c.betragsart !== "steuerbetrag" ? c.satz : null;
  };
  const zeileSetzen = (i: number, teil: Partial<ZeileForm>) => {
    setArt("frei");
    setze({ zeilen: form.zeilen.map((z, j) => (j === i ? { ...z, ...teil } : z)) });
  };
  const zeileNachrechnen = (i: number, feld: "netto" | "brutto" | "mwst" | "mwstCode") => {
    const z = form.zeilen[i]!;
    const g = zeileRechnen(zeileAus(z), feld, satzVon(z.mwstCode));
    setze({ zeilen: form.zeilen.map((x, j) => (j === i ? { ...x, netto: g.netto ?? "", mwst: g.mwst ?? "", brutto: g.brutto ?? "" } : x)) });
  };
  /** Gegenkonto gewählt und noch kein MWST-Code in der Zeile: der Code des Kontos, wie in den Buchungsmasken */
  const kontoGewaehlt = (i: number) => {
    const z = form.zeilen[i]!;
    if (z.mwstCode.trim()) return;
    const k = konten.nachNummer.get(z.konto.trim());
    const c = k?.mwst_code_id && k.mwst !== "nein" ? codes.nachId.get(k.mwst_code_id) : undefined;
    if (!c || c.gesperrt) return;
    const mitCode = { ...z, mwstCode: c.code };
    // ein gelesener Steuerbetrag bleibt stehen; sonst rechnet Rebell ihn aus Netto bzw. Brutto
    const g = rechnungBetragLesen(z.mwst) !== null ? zeileAus(mitCode) : zeileRechnen(zeileAus(mitCode), "mwstCode", satzVon(c.code));
    setze({ zeilen: form.zeilen.map((x, j) => (j === i ? { ...mitCode, netto: g.netto ?? "", mwst: g.mwst ?? "", brutto: g.brutto ?? "" } : x)) });
  };
  const vorschlag = (wahl: "je_satz" | "je_position") => {
    setArt(wahl);
    setze({ zeilen: (wahl === "je_satz" ? r.zeilenJeSatz : r.zeilenJePosition).map(zeileForm) });
  };
  const summeZeilen = betraegeSumme(form.zeilen.map((z) => rechnungBetragLesen(z.brutto)));
  const stimmt = r.brutto === null ? null : summeZeilen === r.brutto;

  // ---- Lesungen je Feld ----
  const zuFeld = (feld: string) => lesungZumFeld(r.lesungen, feld);
  const waehlen = (feld: string) => {
    const l = zuFeld(feld);
    if (l) setGewaehlt(l.lesung);
  };
  const feld = (name: string, lesungFeld: string | null, kind: ReactNode, mehr?: ReactNode) => {
    const l = lesungFeld ? zuFeld(lesungFeld) : null;
    return (
      <label className={`feld${l && gewaehlt === l.lesung ? " gewaehlt" : ""}`} onFocus={() => lesungFeld && waehlen(lesungFeld)}>
        <span>
          {name}
          {l?.qr && (
            <span className="qr" title="Im QR-Code der Rechnung enthalten (per Programm gelesen)">
              QR
            </span>
          )}
          {mehr}
          {l && <Confidence l={l.lesung} />}
        </span>
        {kind}
      </label>
    );
  };
  const text = (schluessel: "rechnungsnummer" | "rechnungsreferenz" | "rechnungsdatum" | "buchungsdatum" | "iban" | "zahlungsreferenz" | "kopftext", mehr: object = {}) => (
    <input value={form[schluessel]} onChange={(e) => setze({ [schluessel]: e.target.value })} disabled={fest} {...mehr} />
  );

  const a = r.abgleich;
  const gewaehlterLieferant = lieferanten.find((p) => p.id === form.lieferantId);
  const positionen = [...new Set(r.lesungen.filter((l) => l.position !== null).map((l) => l.position!))].sort((x, y) => x - y);
  const pos = (p: number, f: string) => lesungZumFeld(r.lesungen, f, p)?.lesung ?? null;
  const fundstelle = gewaehlt ? { seite: gewaehlt.seite, wortlaut: gewaehlt.wortlaut ?? (gewaehlt.quelle === "qr" ? null : gewaehlt.wert) } : null;

  return (
    <div className="s16">
      <p className="hinweis brotkrumen">
        Kreditoren ›{" "}
        <Link to="/u/$u/kreditoren/rechnungen" params={{ u }}>
          Buchung erfassen
        </Link>
      </p>
      <h1>
        {r.status === "erfasst" ? "Rechnung" : "Rechnung prüfen"} <span className={`status ${STATUS_KLASSE[r.status]}`}>{STATUS_TEXT[r.status]}</span>
      </h1>
      {r.status === "wird_gelesen" ? (
        <p className="hinweis" role="status">
          Die Rechnung wird gelesen. Das dauert in der Regel weniger als eine Minute; die Seite führt sich selbst nach.
        </p>
      ) : (
        <div className={r.beleg ? "zwei" : "eins"}>
          <div>
            {r.status === "fehler" && (
              <div className="pruefung fehler" role="alert">
                <strong>Lesen gescheitert</strong>
                <p>{r.fehler}</p>
                <p>Du kannst die Rechnung von Hand erfassen oder nochmals lesen lassen.</p>
              </div>
            )}
            {r.status === "erfasst" && r.buchungId && (
              <div className="pruefung ok">
                Erfasst{r.erfasstAm ? ` am ${datumAnzeigen(r.erfasstAm.slice(0, 10))}` : ""}.{" "}
                <Link to="/u/$u/buchungen/$b" params={{ u, b: r.buchungId }}>
                  Zur Buchung
                </Link>
              </div>
            )}

            {a && r.status !== "erfasst" && (
              <>
                {a.ergebnis === "keiner" && (
                  <div className="pruefung fehler abgleich" data-abgleich="keiner">
                    <strong>Lieferant nicht in den Stammdaten</strong>
                    <ul>
                      <li>Weder UID, MWST-ID, IBAN noch Name mit PLZ passen zu einem Lieferanten.</li>
                    </ul>
                    {darf && (
                      <div className="aktionen ohne-abstand">
                        <button type="button" onClick={() => setDialog("lieferant")}>
                          Lieferant anlegen …
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {a.ergebnis === "mehrere" && (
                  <div className="pruefung fehler abgleich" data-abgleich="mehrere">
                    <strong>Mehrere Lieferanten passen</strong>
                    <ul>
                      {a.kandidatenListe.map((k) => (
                        <li key={k.id}>
                          {k.nummer} {k.anzeigename}
                          {k.ort ? `, ${k.ort}` : ""}{" "}
                          {darf && (
                            <button type="button" className="verweis" onClick={() => lieferantWaehlen(k.id)}>
                              wählen
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {(a.ergebnis === "eindeutig" || a.ergebnis === "vermutet") && (
                  <div className={`pruefung ${a.ergebnis === "eindeutig" && a.iban !== "neu" && a.iban !== "fremd" ? "ok" : "warnung"} abgleich`} data-abgleich={a.ergebnis}>
                    <strong>Abgleich mit den Stammdaten</strong>
                    <ul>
                      <li>
                        Lieferant {a.kandidatenListe.find((k) => k.id === a.lieferantId)?.nummer} {a.kandidatenListe.find((k) => k.id === a.lieferantId)?.anzeigename ?? r.lieferant?.anzeigename}{" "}
                        {a.ergebnis === "eindeutig" ? `erkannt über ${a.ueber === "iban" ? "die IBAN" : "die UID oder MWST-ID"}.` : "vermutet über Name und PLZ. Bitte prüfen."}
                      </li>
                      {a.iban === "bekannt" && <li>Die IBAN gehört zu diesem Lieferanten.</li>}
                    </ul>
                  </div>
                )}
                {a.iban === "neu" && a.ergebnis !== "keiner" && (
                  <div className="pruefung fehler abgleich" data-abgleich="iban-neu" role="alert">
                    <strong>Neue IBAN bei bekanntem Lieferanten</strong>
                    <ul>
                      <li>
                        Die Rechnung nennt {r.iban ? ibanAnzeigen(r.iban) : "eine IBAN"}. Sie ist bei keinem Lieferanten hinterlegt
                        {gewaehlterLieferant?.iban ? `; in den Stammdaten steht ${ibanAnzeigen(gewaehlterLieferant.iban)}` : ""}.
                      </li>
                      <li>Geänderte Bankverbindungen sind ein häufiges Betrugsmuster. Prüfe die Änderung beim Lieferanten über einen bekannten Kanal, bevor du sie übernimmst.</li>
                    </ul>
                    {darf && r.lieferant && (
                      <div className="aktionen ohne-abstand">
                        <button type="button" className="zweit" onClick={() => setDialog("iban")}>
                          Neue Bankverbindung erfassen …
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {a.iban === "fremd" && (
                  <div className="pruefung fehler abgleich" data-abgleich="iban-fremd" role="alert">
                    <strong>Die IBAN gehört zu einem anderen Lieferanten</strong>
                    <ul>
                      <li>
                        {r.iban ? ibanAnzeigen(r.iban) : "Die IBAN"} ist hinterlegt bei {a.ibanFremdLieferant ?? "einem anderen Lieferanten"}. Bitte Lieferant und Zahlungsangaben prüfen.
                      </li>
                    </ul>
                  </div>
                )}
                {a.abweichungen.length > 0 && r.lieferant && <Stammdaten u={u} r={r} darf={darf && !beschaeftigt} nachher={neuLaden} />}
              </>
            )}
            {r.status !== "erfasst" && r.warnungen.filter((w) => !["iban_neu", "iban_fremd"].includes(w.art)).length > 0 && (
              <div className="pruefung warnung abgleich" data-warnungen>
                <strong>Hinweise</strong>
                <ul>
                  {r.warnungen
                    .filter((w) => !["iban_neu", "iban_fremd"].includes(w.art))
                    .map((w, i) => (
                      <li key={i} data-warnung={w.art}>
                        {warnungText(w)}
                      </li>
                    ))}
                </ul>
              </div>
            )}

            <h2>Rechnungskopf</h2>
            <div className="feldraster">
              {feld(
                "Lieferant (Kreditoren-ID)",
                "lieferant_name",
                <select value={form.lieferantId} onChange={(e) => lieferantWaehlen(e.target.value)} disabled={fest || beschaeftigt}>
                  <option value="">Bitte wählen …</option>
                  {lieferanten.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nummer} {p.anzeigename}
                    </option>
                  ))}
                </select>,
              )}
              {feld(
                "Typ",
                "belegart",
                <select value={form.typ} onChange={(e) => setze({ typ: e.target.value as Form["typ"] })} disabled={fest}>
                  <option value="rechnung">Rechnung</option>
                  <option value="gutschrift">Gutschrift</option>
                </select>,
              )}
              {feld("Rechnungsnummer", "rechnungsnummer", text("rechnungsnummer", { maxLength: 100 }))}
              {feld("Rechnungsreferenz", "rechnungsreferenz", text("rechnungsreferenz", { maxLength: 200 }))}
              {feld("Rechnungsdatum", "rechnungsdatum", text("rechnungsdatum", { placeholder: "TT.MM.JJJJ", inputMode: "numeric" }))}
              {feld("Buchungsdatum", null, text("buchungsdatum", { placeholder: "TT.MM.JJJJ", inputMode: "numeric" }))}
              {feld(
                "Zahlungsbedingung",
                "zahlungsbedingung",
                <select value={form.zahlungsbedingungId} onChange={(e) => setze({ zahlungsbedingungId: e.target.value })} disabled={fest}>
                  <option value="">keine</option>
                  {(bedingungen.data ?? [])
                    .filter((z) => z.aktiv || z.id === form.zahlungsbedingungId)
                    .map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.kuerzel} · {z.bezeichnung}
                      </option>
                    ))}
                </select>,
              )}
              {feld("Fällig am", "faellig_am", <input value={r.faelligAm ? datumAnzeigen(r.faelligAm) : ""} readOnly disabled title="Aus Rechnungsdatum und Zahlungsbedingung; wird beim Speichern nachgeführt" />)}
              {feld("IBAN", "iban", text("iban", { maxLength: 42, spellCheck: false }))}
              {feld("IBAN-Referenz", "zahlungsreferenz", text("zahlungsreferenz", { maxLength: 100, spellCheck: false }))}
            </div>
            <div className="feldraster einspaltig">{feld("Kopftext", null, text("kopftext", { maxLength: 200 }))}</div>
            {zuFeld("rechnungsinhalt")?.lesung.wert && (
              <p className="hinweis inhalt" onClick={() => waehlen("rechnungsinhalt")}>
                Rechnungsinhalt: «{zuFeld("rechnungsinhalt")!.lesung.wert}»
              </p>
            )}

            <h2>Kontierung</h2>
            {darf && (r.zeilenJeSatz.length > 0 || r.zeilenJePosition.length > 0) && (
              <div className="werkzeuge kontierungsart" role="radiogroup" aria-label="Vorschlag für die Kontierungszeilen">
                <label>
                  <input type="radio" name="kontierungsart" checked={art === "je_satz"} onChange={() => vorschlag("je_satz")} disabled={r.zeilenJeSatz.length === 0} /> Eine Zeile je MWST-Satz
                </label>
                <label>
                  <input type="radio" name="kontierungsart" checked={art === "je_position"} onChange={() => vorschlag("je_position")} disabled={r.zeilenJePosition.length === 0} /> Rechnungspositionen als Zeilen (
                  {r.zeilenJePosition.length})
                </label>
              </div>
            )}
            <div className="tabellenbereich">
              <table className="raster kontierung">
                <thead>
                  <tr>
                    <th>Gegenkonto</th>
                    <th>Positionstext</th>
                    <th className="zahl">Netto</th>
                    <th>MWST-Code</th>
                    <th className="zahl">MWST</th>
                    <th className="zahl">Brutto</th>
                    {firma?.kostenstellen_aktiv && <th>Kostenstelle</th>}
                    {darf && <th aria-label="Zeile entfernen" />}
                  </tr>
                </thead>
                <tbody>
                  {form.zeilen.map((z, i) => (
                    <tr key={i}>
                      <td>
                        <input list="konten" size={6} value={z.konto} onChange={(e) => zeileSetzen(i, { konto: e.target.value })} onBlur={() => kontoGewaehlt(i)} disabled={fest} aria-label={`Zeile ${i + 1} Gegenkonto`} placeholder="Konto" title={konten.name(z.konto)} />
                      </td>
                      <td>
                        <input value={z.text} onChange={(e) => zeileSetzen(i, { text: e.target.value })} disabled={fest} aria-label={`Zeile ${i + 1} Positionstext`} maxLength={200} />
                      </td>
                      <td>
                        <input className="zahl" size={9} value={z.netto} onChange={(e) => zeileSetzen(i, { netto: e.target.value })} onBlur={() => zeileNachrechnen(i, "netto")} disabled={fest} aria-label={`Zeile ${i + 1} Netto`} inputMode="decimal" />
                      </td>
                      <td>
                        <input list="mwst-codes" size={6} value={z.mwstCode} onChange={(e) => zeileSetzen(i, { mwstCode: e.target.value })} onBlur={() => zeileNachrechnen(i, "mwstCode")} disabled={fest} aria-label={`Zeile ${i + 1} MWST-Code`} />
                      </td>
                      <td>
                        <input className="zahl" size={8} value={z.mwst} onChange={(e) => zeileSetzen(i, { mwst: e.target.value })} onBlur={() => zeileNachrechnen(i, "mwst")} disabled={fest} aria-label={`Zeile ${i + 1} MWST`} inputMode="decimal" />
                      </td>
                      <td>
                        <input className="zahl" size={9} value={z.brutto} onChange={(e) => zeileSetzen(i, { brutto: e.target.value })} onBlur={() => zeileNachrechnen(i, "brutto")} disabled={fest} aria-label={`Zeile ${i + 1} Brutto`} inputMode="decimal" />
                      </td>
                      {firma?.kostenstellen_aktiv && (
                        <td>
                          <input list="kostenstellen" size={5} value={z.kostenstelle} onChange={(e) => zeileSetzen(i, { kostenstelle: e.target.value })} disabled={fest} aria-label={`Zeile ${i + 1} Kostenstelle`} />
                        </td>
                      )}
                      {darf && (
                        <td>
                          <button type="button" className="zweit" onClick={() => (setArt("frei"), setze({ zeilen: form.zeilen.length > 1 ? form.zeilen.filter((_, j) => j !== i) : [zeileForm()] }))} aria-label={`Zeile ${i + 1} entfernen`}>
                            ×
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>
                      {darf && (
                        <button type="button" className="zweit" onClick={() => (setArt("frei"), setze({ zeilen: [...form.zeilen, zeileForm({ text: form.kopftext || null })] }))}>
                          Zeile hinzufügen
                        </button>
                      )}
                    </td>
                    <td colSpan={7}>
                      <span className="summen" data-summe>
                        Zeilen brutto <strong>{betrag(summeZeilen)}</strong>
                        {r.brutto !== null && (
                          <>
                            {" "}
                            · Rechnung brutto{" "}
                            <strong>
                              {r.waehrung && r.waehrung !== "CHF" ? `${r.waehrung} ` : ""}
                              {betrag(r.brutto)}
                            </strong>{" "}
                            · <span className={`status ${stimmt ? "gebucht" : "fehlerhaft"}`}>{stimmt ? "stimmt überein" : "weicht ab"}</span>
                          </>
                        )}
                      </span>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <KontoListe konten={konten.liste} />
            <MwstCodeListe liste={codes.liste} tag={datumLesen(form.buchungsdatum, heute()) ?? heute()} />
            {firma?.kostenstellen_aktiv && <KostenstellenListe liste={stellen.liste} />}
            <p className="hinweis">
              Das Gegenkonto wählst du selbst. Netto oder Brutto eingeben, der Rest wird gerechnet; der MWST-Betrag der Rechnung gilt. Gebucht wird an das Sammelkonto Kreditoren des Lieferanten
              {form.typ === "gutschrift" ? " (Gutschrift: umgekehrt)" : ""}.
            </p>

            {positionen.length > 0 && (
              <details className="positionen">
                <summary>Gelesene Rechnungspositionen ({positionen.length})</summary>
                <div className="tabellenbereich">
                  <table className="raster">
                    <thead>
                      <tr>
                        <th>Nr.</th>
                        {["Art.-Nr.", "Bezeichnung", "Anzahl", "Einheit", "Preis exkl.", "Preis inkl.", "MWST-Satz", "Netto", "MWST", "Brutto", "Inhalt"].map((t) => (
                          <th key={t}>{t}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {positionen.map((p) => (
                        <tr key={p} onClick={() => setGewaehlt(pos(p, "position_wortlaut"))} className={gewaehlt && gewaehlt.position === p ? "gewaehlt" : ""}>
                          <td>{p}</td>
                          {["pos_artikelnummer", "pos_bezeichnung", "pos_anzahl", "pos_mengeneinheit", "pos_preis_exkl", "pos_preis_inkl", "pos_mwst_satz", "pos_nettobetrag", "pos_mwst_betrag", "pos_bruttobetrag", "pos_inhalt"].map((f) => {
                            const l = pos(p, f);
                            return (
                              <td key={f} onClick={(e) => l?.wortlaut && (e.stopPropagation(), setGewaehlt(l))}>
                                {l?.wert} {l && (l.confidence === "tief" || l.confidence === "mittel" || l.nichtGelesen) && <Confidence l={l} />}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}

            <p className="ok" role="status">
              {meldung}
            </p>
            <p className="fehler" role="alert">
              {fehler}
            </p>
            <div className="aktionen">
              {darf && (
                <>
                  <button type="button" onClick={() => void erfassen()} disabled={beschaeftigt}>
                    Als Entwurf speichern
                  </button>
                  <button type="button" className="zweit" onClick={() => void speichern()} disabled={beschaeftigt}>
                    Zwischenspeichern
                  </button>
                </>
              )}
              {r.lesungen.length > 0 && (
                <button type="button" className="zweit" onClick={() => setDialog("werte")}>
                  Alle gelesenen Werte
                </button>
              )}
              {darf && r.beleg && (
                <button type="button" className="zweit" onClick={() => void ausfuehren(async () => (await api.rechnungNochmalsLesen(u, id), await neuLaden()))} disabled={beschaeftigt}>
                  Nochmals lesen
                </button>
              )}
              {darf && (
                <AlertDialog.Root>
                  <AlertDialog.Trigger asChild>
                    <button type="button" className="zweit" disabled={beschaeftigt}>
                      Verwerfen
                    </button>
                  </AlertDialog.Trigger>
                  <AlertDialog.Portal>
                    <AlertDialog.Overlay className="overlay" />
                    <AlertDialog.Content className="dialog">
                      <AlertDialog.Title>Rechnung verwerfen?</AlertDialog.Title>
                      <AlertDialog.Description>Die Rechnung verschwindet aus der Eingangsliste. {r.beleg ? "Das PDF bleibt im Belegarchiv." : ""}</AlertDialog.Description>
                      <div className="aktionen">
                        <AlertDialog.Cancel asChild>
                          <button type="button" className="zweit">
                            Abbrechen
                          </button>
                        </AlertDialog.Cancel>
                        <AlertDialog.Action asChild>
                          <button type="button" onClick={() => void ausfuehren(async () => (await api.rechnungVerwerfen(u, id), await neuLaden(), await gehe({ to: "/u/$u/kreditoren/rechnungen", params: { u } })))}>
                            Verwerfen
                          </button>
                        </AlertDialog.Action>
                      </div>
                    </AlertDialog.Content>
                  </AlertDialog.Portal>
                </AlertDialog.Root>
              )}
            </div>
          </div>

          {r.beleg && (
            <div className="pdfspalte">
              <PdfAnsicht quelle={api.belegInhaltLink(u, r.beleg.id)} dateiname={r.beleg.dateiname} fundstelle={fundstelle} onGefunden={setGefunden} />
              <p className="hinweis" data-fundstelle-text role="status">
                {!gewaehlt
                  ? "Klick in ein Feld markiert die Fundstelle auf der Rechnung."
                  : gewaehlt.nichtGelesen
                    ? `${FELD_TEXT[gewaehlt.feld] ?? gewaehlt.feld}: ${gewaehlt.grund ?? "nicht gelesen"}.`
                    : gewaehlt.wert === null
                      ? `${FELD_TEXT[gewaehlt.feld] ?? gewaehlt.feld}: steht laut Atomic-Agent nicht auf der Rechnung.`
                      : `${gefunden && gewaehlt.wortlaut ? "Markiert" : "Fundstelle"}: ${FELD_TEXT[gewaehlt.feld] ?? gewaehlt.feld}, ${
                          gewaehlt.quelle === "qr" ? `aus dem QR-Code${gewaehlt.seite ? ` auf Seite ${gewaehlt.seite}` : ""} gelesen` : gewaehlt.quelle === "gerechnet" ? "von Rebell gerechnet" : `gelesen vom Atomic-Agent «${FELD_TEXT[gewaehlt.feld] ?? gewaehlt.agent}»`
                        }${!gefunden && gewaehlt.wortlaut ? `, Seite ${gewaehlt.seite ?? "?"}: «${gewaehlt.wortlaut}» (im PDF nicht markierbar, z. B. bei einem Scan)` : ""}${
                          gewaehlt.confidence ? `. Confidence ${CONFIDENCE_TEXT[gewaehlt.confidence]}${gewaehlt.grund ? ` (${gewaehlt.grund})` : ""}` : ""
                        }.`}
              </p>
            </div>
          )}
        </div>
      )}

      <Dialog.Root open={dialog === "werte"} onOpenChange={(o) => setDialog(o ? "werte" : "")}>
        <Dialog.Portal>
          <Dialog.Overlay className="overlay" />
          <Dialog.Content className="dialog hoch breit s16" aria-describedby={undefined}>
            <Dialog.Title>Alle gelesenen Werte</Dialog.Title>
            <p className="hinweis">Jeder Wert mit Quelle, Confidence und Fundstelle. Ein Klick auf eine Zeile markiert die Stelle auf der Rechnung. Die Werte bleiben gespeichert, auch wenn du die Maske änderst.</p>
            <div className="tabellenbereich" tabIndex={0} role="group" aria-label="Alle gelesenen Werte, Tabelle">
              <table className="raster lesungen">
                <thead>
                  <tr>
                    <th>Feld</th>
                    <th>Pos.</th>
                    <th>Wert</th>
                    <th>Quelle</th>
                    <th>Confidence</th>
                    <th>Grund</th>
                    <th>Fundstelle</th>
                  </tr>
                </thead>
                <tbody>
                  {r.lesungen.map((l, i) => (
                    <tr key={i} onClick={() => (setGewaehlt(l), setDialog(""))}>
                      <td>
                        {FELD_TEXT[l.feld] ?? l.feld}
                        {l.nr > 0 ? ` ${l.nr + 1}` : ""}
                      </td>
                      <td>{l.position ?? ""}</td>
                      <td>{l.wert ?? (l.nichtGelesen ? "" : "nicht vorhanden")}</td>
                      <td>{QUELLE_TEXT[l.quelle]}</td>
                      <td>
                        <Confidence l={l} />
                      </td>
                      <td>{l.grund}</td>
                      <td>{l.seite ? `S. ${l.seite}${l.wortlaut ? `: «${l.wortlaut}»` : ""}` : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="aktionen">
              <Dialog.Close asChild>
                <button type="button" className="zweit">
                  Schliessen
                </button>
              </Dialog.Close>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {dialog === "lieferant" && <LieferantAnlegen u={u} r={r} zu={() => setDialog("")} nachher={neuLaden} />}
      {dialog === "iban" && r.lieferant && r.iban && <IbanErfassen u={u} r={r} zu={() => setDialog("")} nachher={neuLaden} />}
    </div>
  );
}

/** Vorschlag «Stammdaten aktualisieren» (AK14): je Feld alt und neu, die Person wählt; nie automatisch */
function Stammdaten({ u, r, darf, nachher }: { u: string; r: RechnungDetail; darf: boolean; nachher: () => Promise<unknown> }) {
  const abweichungen = r.abgleich!.abweichungen;
  const [wahl, setWahl] = useState<Set<string>>(new Set());
  const [belassen, setBelassen] = useState(false);
  const [fehler, setFehler] = useState("");
  const [laeuft, setLaeuft] = useState(false);
  if (belassen) return null;
  const quelle: Record<string, string> = { name: "lieferant_name", strasse: "lieferant_strasse", hausnummer: "lieferant_hausnummer", plz: "lieferant_plz", ort: "lieferant_ort", uid: "uid", mwstNummer: "mwst_id" };
  const uebernehmen = async () => {
    setFehler("");
    setLaeuft(true);
    try {
      await api.rechnungStammdaten(u, r.id, [...wahl]);
      setWahl(new Set());
      await nachher();
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setLaeuft(false);
    }
  };
  return (
    <div className="pruefung warnung abgleich" data-abgleich="stammdaten">
      <strong>Stammdaten weichen von der Rechnung ab</strong>
      <p>
        Lieferant {r.lieferant!.nummer} {r.lieferant!.anzeigename} ist erkannt. Sollen die Stammdaten aktualisiert werden?
      </p>
      <table className="raster vergleich">
        <thead>
          <tr>
            <th aria-label="Übernehmen" />
            <th>Feld</th>
            <th>Stammdaten</th>
            <th>Rechnung</th>
            <th>Confidence</th>
          </tr>
        </thead>
        <tbody>
          {abweichungen.map((a) => {
            const l = lesungZumFeld(r.lesungen, quelle[a.feld] ?? "");
            return (
              <tr key={a.feld}>
                <td>
                  <input
                    type="checkbox" checked={wahl.has(a.feld)} disabled={!darf} aria-label={`${STAMM_TEXT[a.feld] ?? a.feld} übernehmen`}
                    onChange={(e) => setWahl((w) => (e.target.checked ? new Set([...w, a.feld]) : new Set([...w].filter((x) => x !== a.feld))))}
                  />
                </td>
                <td>{STAMM_TEXT[a.feld] ?? a.feld}</td>
                <td>{a.alt ?? "(leer)"}</td>
                <td>{a.neu}</td>
                <td>{l && <Confidence l={l.lesung} />}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {darf && (
        <div className="aktionen">
          <button type="button" onClick={() => void uebernehmen()} disabled={wahl.size === 0 || laeuft}>
            {wahl.size === 1 ? "1 Feld aktualisieren" : `${wahl.size} Felder aktualisieren`}
          </button>
          <button type="button" className="zweit" onClick={() => setBelassen(true)}>
            Stammdaten belassen
          </button>
        </div>
      )}
      <p className="fehler" role="alert">
        {fehler}
      </p>
    </div>
  );
}

/** «Lieferant anlegen» (AK13): die gelesenen Werte als Vorschlag; gespeichert wird erst mit der Bestätigung der Person */
function LieferantAnlegen({ u, r, zu, nachher }: { u: string; r: RechnungDetail; zu: () => void; nachher: () => Promise<unknown> }) {
  const qc = useQueryClient();
  const l = (f: string) => lesungZumFeld(r.lesungen, f);
  const w = (f: string) => l(f)?.lesung.wert ?? "";
  const [f, setF] = useState({ name: w("lieferant_name") || w("zahlungsempfaenger"), strasse: w("lieferant_strasse"), hausnummer: w("lieferant_hausnummer"), plz: w("lieferant_plz"), ort: w("lieferant_ort"), uid: w("uid"), mwstNummer: w("mwst_id") });
  const [ibanOk, setIbanOk] = useState(false);
  const [fehler, setFehler] = useState("");
  const [treffer, setTreffer] = useState<PartnerTreffer[] | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const felder: [keyof typeof f, string, string][] = [["name", "Name", "lieferant_name"], ["uid", "UID", "uid"], ["strasse", "Strasse", "lieferant_strasse"], ["hausnummer", "Hausnummer", "lieferant_hausnummer"], ["plz", "PLZ", "lieferant_plz"], ["ort", "Ort", "lieferant_ort"], ["mwstNummer", "MWST-Nr.", "mwst_id"]];
  const anlegen = async (dublettenBestaetigt = false) => {
    setFehler("");
    setLaeuft(true);
    try {
      const t = (s: string) => s.trim() || null;
      const p = await api.partnerAnlegen(u, {
        art: "firma", name: f.name.trim(), strasse: t(f.strasse), hausnummer: t(f.hausnummer), plz: t(f.plz), ort: t(f.ort), uid: t(f.uid), mwstNummer: t(f.mwstNummer), lieferant: true,
        ...(r.zahlungsbedingungId ? { zahlungsbedingungLieferantId: r.zahlungsbedingungId } : {}), ...(dublettenBestaetigt ? { dublettenBestaetigt } : {}),
      });
      if (ibanOk && r.iban) await api.bankverbindungAnlegen(u, p.nummer, { iban: r.iban });
      await api.rechnungAendern(u, r.id, { lieferantId: p.id });
      await Promise.all([qc.invalidateQueries({ queryKey: ["partner", u] }), nachher()]);
      zu();
    } catch (e) {
      if (e instanceof ApiFehler && e.code === "partner_dublette") setTreffer(e.treffer ?? []);
      else setFehler((e as Error).message);
    } finally {
      setLaeuft(false);
    }
  };
  return (
    <Dialog.Root open onOpenChange={(o) => !o && zu()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog hoch breit s16" aria-describedby={undefined}>
          <Dialog.Title>Lieferant anlegen</Dialog.Title>
          <p className="hinweis">Aus der Rechnung gelesen. Bitte prüfen; gespeichert wird erst mit deiner Bestätigung.</p>
          <div className="feldraster">
            {felder.map(([k, name, lf]) => (
              <label className="feld" key={k}>
                <span>
                  {name}
                  {l(lf) && <Confidence l={l(lf)!.lesung} />}
                </span>
                <input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} required={k === "name"} />
              </label>
            ))}
          </div>
          {r.iban && (
            <div className="pruefung fehler ibanpruefung">
              <label className="haken">
                <input type="checkbox" checked={ibanOk} onChange={(e) => setIbanOk(e.target.checked)} />
                <span>
                  Ich habe die IBAN <strong>{ibanAnzeigen(r.iban)}</strong> mit der Rechnung verglichen und erfasse sie als Bankverbindung.
                </span>
              </label>
            </div>
          )}
          {treffer && (
            <div className="pruefung warnung" role="alert">
              <strong>Es gibt bereits einen Geschäftspartner mit gleichem Namen und Ort</strong>
              <ul>
                {treffer.map((t) => (
                  <li key={t.id}>
                    {t.nummer} {t.anzeigename}
                    {t.ort ? `, ${t.ort}` : ""}
                  </li>
                ))}
              </ul>
              <button type="button" className="zweit" onClick={() => void anlegen(true)} disabled={laeuft}>
                Trotzdem anlegen
              </button>
            </div>
          )}
          <p className="fehler" role="alert">
            {fehler}
          </p>
          <div className="aktionen">
            <button type="button" onClick={() => void anlegen()} disabled={laeuft || !f.name.trim()}>
              Lieferant anlegen
            </button>
            <button type="button" className="zweit" onClick={zu}>
              Abbrechen
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Neue Bankverbindung eines bekannten Lieferanten: nur mit ausdrücklicher Bestätigung; die bisherige bleibt in der Historie */
function IbanErfassen({ u, r, zu, nachher }: { u: string; r: RechnungDetail; zu: () => void; nachher: () => Promise<unknown> }) {
  const qc = useQueryClient();
  const [ok, setOk] = useState(false);
  const [fehler, setFehler] = useState("");
  const [laeuft, setLaeuft] = useState(false);
  const erfassen = async () => {
    setFehler("");
    setLaeuft(true);
    try {
      await api.bankverbindungAnlegen(u, r.lieferant!.nummer, { iban: r.iban! });
      await Promise.all([qc.invalidateQueries({ queryKey: ["partner", u] }), nachher()]);
      zu();
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setLaeuft(false);
    }
  };
  return (
    <Dialog.Root open onOpenChange={(o) => !o && zu()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog s16" aria-describedby={undefined}>
          <Dialog.Title>Neue Bankverbindung erfassen</Dialog.Title>
          <p>
            Lieferant {r.lieferant!.nummer} {r.lieferant!.anzeigename}: Die neue IBAN gilt ab heute; die bisherige bleibt in der Historie des Geschäftspartners.
          </p>
          <div className="pruefung fehler ibanpruefung">
            <label className="haken">
              <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />
              <span>
                Ich habe die IBAN <strong>{ibanAnzeigen(r.iban!)}</strong> beim Lieferanten über einen bekannten Kanal bestätigt.
              </span>
            </label>
          </div>
          <p className="fehler" role="alert">
            {fehler}
          </p>
          <div className="aktionen">
            <button type="button" onClick={() => void erfassen()} disabled={!ok || laeuft}>
              Bankverbindung erfassen
            </button>
            <button type="button" className="zweit" onClick={zu}>
              Abbrechen
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
