import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { AlertDialog, Dialog } from "radix-ui";
import { ApiFehler, api, type Anrede, type Kontaktperson, type Partner, type PartnerArt, type PartnerEingabe, type PartnerSammelaktionErgebnis, type PartnerTreffer } from "../api.js";
import { datumAnzeigen, datumLesen, heute } from "../eingabe.js";
import { LAENDER, ibanAnzeigen, landName, partnerSuche } from "../partner.js";
import { useKonten } from "./konten.js";

type Aktion = "sperren" | "aktivieren";

/** Grund, warum die Sammelaktion einen Partner überspringt, in den Worten der Seite */
function grund(aktion: Aktion, code: string, meldung: string): string {
  if (code === "unveraendert") return aktion === "sperren" ? "bereits gesperrt" : "bereits aktiv";
  return (({ partner_gesperrt: "gesperrt", nicht_gefunden: "nicht gefunden" }) as Record<string, string>)[code] ?? meldung;
}

const anzahl = (n: number) => (n === 1 ? "1 Geschäftspartner" : `${n} Geschäftspartner`);
const ERLEDIGT: Record<Aktion, string> = { sperren: "gesperrt", aktivieren: "aktiviert" };
const SPRACHEN = [
  ["de", "Deutsch"],
  ["fr", "Französisch"],
  ["it", "Italienisch"],
  ["en", "Englisch"],
] as const;
const ANREDE: Record<Anrede, string> = { frau: "Frau", herr: "Herr" };
const STAND = { gueltig: "Gültig", kuenftig: "Künftig", abgeloest: "abgelöst" } as const;
const leer = (t: string) => t.trim() || null;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Stammdaten › Geschäftspartner (Sprint 13): Kunden und Lieferanten des Unternehmens in einer Liste. Ein Klick auf eine
 * Zeile öffnet den Partner zum Bearbeiten (einen Knopf «Ändern» gibt es nicht, Entscheid Reto). Ausgewählt wird mit der
 * Checkbox oder über «Partner von/bis»; «Sperren» und «Aktivieren» wirken auf die Auswahl. Löschen gibt es nicht.
 * Die Partnernummer vergibt Rebell. Lesende sehen die Liste und die Angaben ohne Aktionen. Die Regeln erzwingt die Datenbank.
 */
export function Geschaeftspartner() {
  const { u } = useParams({ from: "/u/$u/geschaeftspartner" });
  const qc = useQueryClient();
  const unternehmen = useQuery({ queryKey: ["unternehmen"], queryFn: api.unternehmen });
  const firma = unternehmen.data?.find((x) => x.id === u);
  const darf = firma?.schreiben === true;
  const partner = useQuery({ queryKey: ["partner", u], queryFn: () => api.partner(u) });
  const [suche, setSuche] = useState("");
  const [von, setVon] = useState("");
  const [bis, setBis] = useState("");
  const [rolle, setRolle] = useState<"alle" | "kunde" | "lieferant">("alle");
  const [status, setStatus] = useState<"alle" | "aktiv" | "gesperrt">("alle");
  const [auswahl, setAuswahl] = useState<Set<number>>(new Set());
  const [offen, setOffen] = useState<number | "neu" | null>(null);
  const [meldung, setMeldung] = useState("");
  const [fehler, setFehler] = useState("");
  const [uebersprungen, setUebersprungen] = useState<string[]>([]);
  const [laeuft, setLaeuft] = useState(false);
  const alleWahl = useRef<HTMLInputElement>(null);

  const neuLaden = () => qc.invalidateQueries({ queryKey: ["partner", u] });
  const melden = (m: string, f = "", liste: string[] = []) => {
    setMeldung(m);
    setFehler(f);
    setUebersprungen(liste);
  };

  const sichtbar = useMemo(
    () =>
      (partner.data ?? []).filter(
        (p) => (status === "alle" || (status === "gesperrt") === !p.aktiv) && (rolle === "alle" || (rolle === "kunde" ? p.kunde : p.lieferant)) && partnerSuche(p, suche),
      ),
    [partner.data, suche, status, rolle],
  );

  // Die Auswahl umfasst nur angezeigte Partner
  useEffect(() => {
    setAuswahl((alt) => {
      const bleibt = new Set(sichtbar.filter((p) => alt.has(p.nummer)).map((p) => p.nummer));
      return bleibt.size === alt.size ? alt : bleibt;
    });
  }, [sichtbar]);
  const alle = sichtbar.length > 0 && auswahl.size === sichtbar.length;
  useEffect(() => {
    if (alleWahl.current) alleWahl.current.indeterminate = auswahl.size > 0 && !alle;
  }, [auswahl, alle]);

  const umschalten = (nummer: number) =>
    setAuswahl((alt) => {
      const neu = new Set(alt);
      if (!neu.delete(nummer)) neu.add(nummer);
      return neu;
    });

  function bereichWaehlen(e: FormEvent) {
    e.preventDefault();
    const [v, b] = [von.trim(), bis.trim()];
    if (!/^\d{1,9}$/.test(v) || !/^\d{1,9}$/.test(b)) return melden("", "Partner von und bis: je eine Partnernummer");
    const treffer = sichtbar.filter((p) => p.nummer >= Number(v) && p.nummer <= Number(b)).map((p) => p.nummer);
    if (treffer.length === 0) return melden("", `Im Bereich ${v} bis ${b} liegt kein angezeigter Geschäftspartner.`);
    setAuswahl((alt) => new Set([...alt, ...treffer]));
    melden(`${anzahl(treffer.length)} im Bereich ${v} bis ${b} ausgewählt.`);
  }

  /** Ergebnis der Sammelaktion als Meldung: was erledigt ist, und je übersprungenen Partner der Grund */
  async function ergebnisZeigen(aktion: Aktion, r: PartnerSammelaktionErgebnis) {
    await neuLaden();
    setAuswahl(new Set());
    const ok = r.erledigt.length ? `${anzahl(r.erledigt.length)} ${ERLEDIGT[aktion]}: ${r.erledigt.map((x) => x.nummer).join(", ")}.` : "";
    const nein = r.uebersprungen.length ? `${anzahl(r.uebersprungen.length)} übersprungen:` : "";
    melden(ok, nein, r.uebersprungen.map((x) => `${x.nummer}${x.anzeigename ? ` ${x.anzeigename}` : ""} (${grund(aktion, x.code, x.meldung)})`));
  }

  async function sofort(aktion: Aktion) {
    setLaeuft(true);
    try {
      await ergebnisZeigen(aktion, await api.partnerSammelaktion(u, { aktion, nummern: sichtbar.filter((p) => auswahl.has(p.nummer)).map((p) => p.nummer) }));
    } catch (err) {
      melden("", (err as Error).message);
    } finally {
      setLaeuft(false);
    }
  }

  if (partner.isError) return <p className="fehler">{(partner.error as Error).message}</p>;
  if (!partner.data || !unternehmen.data) return <p className="hinweis">Laden …</p>;
  const keine = auswahl.size === 0 || laeuft;

  return (
    <>
      <p className="hinweis brotkrumen">Stammdaten</p>
      <h1>Geschäftspartner</h1>
      <form className="kopfzeile filter" onSubmit={bereichWaehlen}>
        <label className="breit">
          Suche <input type="search" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Nummer, Name, Ort, UID oder E-Mail" />
        </label>
        {darf && (
          <>
            <label>
              Partner von <input className="kurz" value={von} onChange={(e) => setVon(e.target.value)} maxLength={9} inputMode="numeric" />
            </label>
            <label>
              bis <input className="kurz" value={bis} onChange={(e) => setBis(e.target.value)} maxLength={9} inputMode="numeric" aria-label="Partner bis" />
            </label>
            <button className="zweit">Bereich auswählen</button>
          </>
        )}
        <label>
          Rolle
          <select value={rolle} onChange={(e) => setRolle(e.target.value as typeof rolle)}>
            <option value="alle">Alle</option>
            <option value="kunde">Kunde</option>
            <option value="lieferant">Lieferant</option>
          </select>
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
      {darf && (
        <div className="aktionen oben">
          <button type="button" onClick={() => setOffen("neu")}>
            Geschäftspartner anlegen
          </button>
          <button type="button" className="zweit" disabled={keine} onClick={() => sofort("sperren")}>
            Sperren
          </button>
          <button type="button" className="zweit" disabled={keine} onClick={() => sofort("aktivieren")}>
            Aktivieren
          </button>
          <p className="hinweis auswahlstand" aria-live="polite">
            {auswahl.size === 0 ? "Kein Geschäftspartner ausgewählt" : `${anzahl(auswahl.size)} ausgewählt`}
          </p>
        </div>
      )}
      <p className="ok" role="status">
        {meldung}
      </p>
      <p className="fehler" role="alert">
        {fehler}
      </p>
      {uebersprungen.length > 0 && (
        <ul className="uebersprungen">
          {uebersprungen.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      <div className="tabellenbereich">
        <table className="raster kontenplan partner">
          <thead>
            <tr>
              {darf && (
                <th className="wahl">
                  <label>
                    <input
                      ref={alleWahl} type="checkbox" checked={alle} disabled={sichtbar.length === 0} aria-label="Alle angezeigten Geschäftspartner auswählen"
                      onChange={() => setAuswahl(alle ? new Set() : new Set(sichtbar.map((p) => p.nummer)))}
                    />
                  </label>
                </th>
              )}
              <th>Nummer</th>
              <th>Name</th>
              <th>Ort</th>
              <th>Rolle</th>
              <th>UID</th>
              <th>Kennzeichen</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {sichtbar.map((p) => (
              <tr key={p.id} className={[p.aktiv ? "" : "gesperrt", auswahl.has(p.nummer) ? "gewaehlt" : ""].join(" ").trim() || undefined} onClick={() => setOffen(p.nummer)}>
                {darf && (
                  <td className="wahl" onClick={(e) => e.stopPropagation()}>
                    <label>
                      <input type="checkbox" checked={auswahl.has(p.nummer)} onChange={() => umschalten(p.nummer)} aria-label={`Geschäftspartner ${p.nummer} auswählen`} />
                    </label>
                  </td>
                )}
                <td className="nummer">
                  <button type="button" className="zeilenknopf" aria-label={`Geschäftspartner ${p.nummer} ${darf ? "bearbeiten" : "anzeigen"}`}>
                    {p.nummer}
                  </button>
                </td>
                <td>{p.anzeigename}</td>
                <td>{p.ort}</td>
                <td className="rollen">
                  {p.kunde && <span className="marke">Kunde</span>}
                  {p.lieferant && <span className="marke">Lieferant</span>}
                </td>
                <td className="nummer">{p.uid}</td>
                <td>{p.bebucht && <span className="marke grau">bebucht</span>}</td>
                <td>
                  <span className={`status ${p.aktiv ? "gebucht" : "entwurf"}`}>{p.aktiv ? "Aktiv" : "Gesperrt"}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hinweis">
        {partner.data.length === 0
          ? darf
            ? "Noch kein Geschäftspartner. Lege den ersten mit «Geschäftspartner anlegen» an."
            : "Noch kein Geschäftspartner."
          : `${sichtbar.length} von ${partner.data.length} Geschäftspartnern`}
      </p>
      {offen !== null && (
        <PartnerDialog
          key={offen}
          u={u}
          nummer={offen === "neu" ? null : offen}
          darf={darf}
          debitoren={firma?.debitoren_aktiv === true}
          kreditoren={firma?.kreditoren_aktiv === true}
          schliessen={() => {
            setOffen(null);
            void neuLaden();
          }}
          fertig={async (m, weiter) => {
            setOffen(weiter ?? null);
            await neuLaden();
            melden(m);
          }}
        />
      )}
    </>
  );
}

interface Werte {
  art: PartnerArt;
  anrede: "" | Anrede;
  vorname: string;
  name: string;
  zusatz: string;
  sprache: string;
  strasse: string;
  hausnummer: string;
  plz: string;
  ort: string;
  land: string;
  email: string;
  telefon: string;
  website: string;
  uid: string;
  mwstNummer: string;
  kunde: boolean;
  lieferant: boolean;
  sammelkontoKunde: string;
  sammelkontoLieferant: string;
  zahlungsbedingungKundeId: string;
  zahlungsbedingungLieferantId: string;
  mahnsperre: boolean;
  bemerkung: string;
}

const werteVon = (p: Partner | null): Werte => ({
  art: p?.art ?? "firma",
  anrede: p?.anrede ?? "",
  vorname: p?.vorname ?? "",
  name: p?.name ?? "",
  zusatz: p?.zusatz ?? "",
  sprache: p?.sprache ?? "de",
  strasse: p?.strasse ?? "",
  hausnummer: p?.hausnummer ?? "",
  plz: p?.plz ?? "",
  ort: p?.ort ?? "",
  land: p?.land ?? "CH",
  email: p?.email ?? "",
  telefon: p?.telefon ?? "",
  website: p?.website ?? "",
  uid: p?.uid ?? "",
  mwstNummer: p?.mwstNummer ?? "",
  kunde: p?.kunde ?? true,
  lieferant: p?.lieferant ?? false,
  sammelkontoKunde: p?.sammelkontoKunde ?? "",
  sammelkontoLieferant: p?.sammelkontoLieferant ?? "",
  zahlungsbedingungKundeId: p?.zahlungsbedingungKundeId ?? "",
  zahlungsbedingungLieferantId: p?.zahlungsbedingungLieferantId ?? "",
  mahnsperre: p?.mahnsperre ?? false,
  bemerkung: p?.bemerkung ?? "",
});

/** Lädt den Partner mit seinen Kontaktpersonen und zeigt dann das Formular; «nummer» null legt an */
function PartnerDialog(props: { u: string; nummer: number | null; darf: boolean; debitoren: boolean; kreditoren: boolean; schliessen: () => void; fertig: (meldung: string, weiter?: number) => Promise<void> }) {
  const p = useQuery({ queryKey: ["partner", props.u, props.nummer], queryFn: () => api.partnerLesen(props.u, props.nummer!), enabled: props.nummer !== null, gcTime: 0 });
  const titel = props.nummer === null ? "Geschäftspartner anlegen" : `Geschäftspartner ${props.nummer} ${props.darf ? "bearbeiten" : ""}`.trim();
  return (
    <Dialog.Root open onOpenChange={(o) => !o && props.schliessen()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog hoch breit" aria-describedby={undefined}>
          <Dialog.Title>{titel}</Dialog.Title>
          {props.nummer !== null && p.isError ? (
            <p className="fehler" role="alert">
              {(p.error as Error).message}
            </p>
          ) : props.nummer !== null && !p.data ? (
            <p className="hinweis">Laden …</p>
          ) : (
            <PartnerFormular {...props} partner={p.data ?? null} neuLaden={() => p.refetch()} />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function PartnerFormular({
  u, partner, darf, debitoren, kreditoren, schliessen, fertig, neuLaden,
}: {
  u: string; partner: Partner | null; darf: boolean; debitoren: boolean; kreditoren: boolean; schliessen: () => void; fertig: (meldung: string, weiter?: number) => Promise<void>; neuLaden: () => Promise<unknown>;
}) {
  const [w, setW] = useState<Werte>(() => werteVon(partner));
  const [fehler, setFehler] = useState("");
  const [laeuft, setLaeuft] = useState(false);
  const [dublette, setDublette] = useState<PartnerTreffer[] | null>(null);
  const [kontakt, setKontakt] = useState<Kontaktperson | "neu" | null>(null);
  const [bank, setBank] = useState(false);
  const konten = useKonten(u);
  const bedingungen = useQuery({ queryKey: ["zahlungsbedingungen", u], queryFn: () => api.zahlungsbedingungen(u) });
  const banken = useQuery({ queryKey: ["bankverbindungen", u, partner?.nummer], queryFn: () => api.bankverbindungen(u, partner!.nummer), enabled: !!partner });
  const gesperrt = partner?.aktiv === false;
  const fest = !darf || gesperrt;
  const privat = w.art === "privatperson";
  const setze = <K extends keyof Werte>(k: K, v: Werte[K]) => setW((alt) => ({ ...alt, [k]: v }));
  const text = (k: { [K in keyof Werte]: Werte[K] extends string ? K : never }[keyof Werte]) => ({ value: w[k] as string, onChange: (e: { target: { value: string } }) => setze(k, e.target.value as never) });

  /** Sammelkonten der Art: nicht gesperrte, dazu das heute gewählte */
  const sammelkonten = (art: "debitoren" | "kreditoren", gewaehlt: string) => konten.liste.filter((k) => k.sammelkonto === art && (!k.gesperrt || k.nummer === gewaehlt));
  const standard = (art: "debitoren" | "kreditoren") => konten.liste.find((k) => k.sammelkonto === art && k.sammelkonto_standard);
  const zahlungsbedingungen = (gewaehlt: string) => (bedingungen.data ?? []).filter((z) => z.aktiv || z.id === gewaehlt);

  function eingabe(): PartnerEingabe | string {
    if (!w.name.trim()) return privat ? "Bitte den Namen eingeben" : "Bitte den Firmennamen eingeben";
    if (!w.kunde && !w.lieferant) return "Ein Geschäftspartner ist Kunde, Lieferant oder beides";
    if (w.email.trim() && !EMAIL.test(w.email.trim())) return "E-Mail: Adresse ungültig";
    if (w.plz.trim() && (w.land === "CH" || w.land === "LI") && !/^\d{4}$/.test(w.plz.trim())) return "PLZ: vier Ziffern (Schweiz und Liechtenstein)";
    const e: PartnerEingabe = {
      art: w.art, name: w.name.trim(), zusatz: leer(w.zusatz), sprache: w.sprache,
      strasse: leer(w.strasse), hausnummer: leer(w.hausnummer), plz: leer(w.plz), ort: leer(w.ort), land: w.land,
      email: leer(w.email), telefon: leer(w.telefon), website: leer(w.website), uid: leer(w.uid), mwstNummer: leer(w.mwstNummer), bemerkung: leer(w.bemerkung),
      kunde: w.kunde, lieferant: w.lieferant,
    };
    if (privat) Object.assign(e, { anrede: w.anrede || null, vorname: leer(w.vorname) });
    if (w.kunde) {
      Object.assign(e, { zahlungsbedingungKundeId: w.zahlungsbedingungKundeId || null, mahnsperre: w.mahnsperre });
      if (debitoren && w.sammelkontoKunde) e.sammelkontoKunde = w.sammelkontoKunde;
    }
    if (w.lieferant) {
      e.zahlungsbedingungLieferantId = w.zahlungsbedingungLieferantId || null;
      if (kreditoren && w.sammelkontoLieferant) e.sammelkontoLieferant = w.sammelkontoLieferant;
    }
    return e;
  }

  async function speichern(bestaetigt = false) {
    setFehler("");
    const e = eingabe();
    if (typeof e === "string") return setFehler(e);
    setDublette(null);
    setLaeuft(true);
    try {
      if (partner) {
        await api.partnerAendern(u, partner.nummer, { ...e, ...(bestaetigt ? { dublettenBestaetigt: true } : {}) });
        await fertig(`Geschäftspartner ${partner.nummer} ist gespeichert.`);
      } else {
        const neu = await api.partnerAnlegen(u, { ...e, ...(bestaetigt ? { dublettenBestaetigt: true } : {}) });
        // Kontaktpersonen und Bankverbindungen gibt es erst am angelegten Partner: der Partner bleibt offen
        await fertig(`Geschäftspartner ${neu.nummer} ist angelegt.`, neu.nummer);
      }
    } catch (err) {
      setLaeuft(false);
      if (err instanceof ApiFehler && err.code === "partner_dublette" && err.treffer) return setDublette(err.treffer);
      setFehler((err as Error).message);
    }
  }

  async function aktivieren() {
    setFehler("");
    setLaeuft(true);
    try {
      await api.partnerAendern(u, partner!.nummer, { aktiv: true });
      await fertig(`Geschäftspartner ${partner!.nummer} ist aktiviert.`);
    } catch (err) {
      setLaeuft(false);
      setFehler((err as Error).message);
    }
  }

  async function kontaktEntfernen(k: Kontaktperson) {
    setFehler("");
    try {
      await api.kontaktpersonEntfernen(u, partner!.nummer, k.id);
      await neuLaden();
    } catch (err) {
      setFehler((err as Error).message);
    }
  }

  const kontaktName = (k: Kontaktperson) => [k.anrede ? ANREDE[k.anrede] : "", k.vorname, k.name].filter(Boolean).join(" ");

  return (
    <>
      <form
        className="formular"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void speichern();
        }}
      >
        {gesperrt && <p className="hinweis">Dieser Geschäftspartner ist gesperrt. Er lässt sich aktivieren, aber nicht ändern.</p>}
        <fieldset className="ohne-rahmen" disabled={fest}>
          <div className="paar schmal-breit">
            <label>
              Nummer <input value={partner ? String(partner.nummer) : ""} placeholder="vergibt Rebell" disabled />
            </label>
            <label>
              Art
              <select value={w.art} onChange={(e) => setze("art", e.target.value as PartnerArt)} autoFocus={!partner}>
                <option value="firma">Firma</option>
                <option value="privatperson">Privatperson</option>
              </select>
            </label>
          </div>
          {privat ? (
            <>
              <div className="paar schmal-breit">
                <label>
                  Anrede
                  <select value={w.anrede} onChange={(e) => setze("anrede", e.target.value as Werte["anrede"])}>
                    <option value="">Keine</option>
                    <option value="frau">Frau</option>
                    <option value="herr">Herr</option>
                  </select>
                </label>
                <label>
                  Vorname <input {...text("vorname")} maxLength={100} />
                </label>
              </div>
              <label>
                Name <input {...text("name")} maxLength={200} required />
              </label>
            </>
          ) : (
            <label>
              Name <input {...text("name")} maxLength={200} required />
            </label>
          )}
          <div className="paar">
            <label>
              Zusatz <input {...text("zusatz")} maxLength={200} />
            </label>
            <label>
              Sprache
              <select {...text("sprache")}>
                {SPRACHEN.map(([wert, name]) => (
                  <option key={wert} value={wert}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <h3>Adresse und Kontakt</h3>
          <div className="paar breit-schmal">
            <label>
              Strasse <input {...text("strasse")} maxLength={200} />
            </label>
            <label>
              Nr. <input {...text("hausnummer")} maxLength={20} aria-label="Hausnummer" />
            </label>
          </div>
          <div className="paar schmal-breit">
            <label>
              PLZ <input {...text("plz")} maxLength={20} />
            </label>
            <label>
              Ort <input {...text("ort")} maxLength={100} />
            </label>
          </div>
          <div className="paar">
            <label>
              Land
              <select {...text("land")}>
                {!LAENDER.includes(w.land) && <option value={w.land}>{landName(w.land)}</option>}
                {LAENDER.map((l) => (
                  <option key={l} value={l}>
                    {landName(l)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              E-Mail <input type="email" {...text("email")} maxLength={254} />
            </label>
          </div>
          <div className="paar">
            <label>
              Telefon <input type="tel" {...text("telefon")} maxLength={50} />
            </label>
            <label>
              Website <input {...text("website")} maxLength={200} />
            </label>
          </div>
          <div className="paar">
            <label>
              UID <input {...text("uid")} placeholder="CHE-123.456.789" maxLength={20} />
            </label>
            <label>
              MWST-Nummer <input {...text("mwstNummer")} maxLength={50} />
            </label>
          </div>

          <h3>Rollen in diesem Unternehmen</h3>
          <div className="paar rollen">
            <div className="spalte">
              <label className="haken">
                <input type="checkbox" checked={w.kunde} onChange={(e) => setze("kunde", e.target.checked)} /> Kunde
              </label>
              {w.kunde && (
                <>
                  {debitoren && (
                    <label>
                      Sammelkonto Debitoren
                      <select value={w.sammelkontoKunde || standard("debitoren")?.nummer || ""} onChange={(e) => setze("sammelkontoKunde", e.target.value)}>
                        {sammelkonten("debitoren", w.sammelkontoKunde).map((k) => (
                          <option key={k.nummer} value={k.nummer}>
                            {k.nummer} {typeof k.bezeichnung === "string" ? k.bezeichnung : (k.bezeichnung.de ?? "")}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    Zahlungsbedingung als Kunde
                    <select {...text("zahlungsbedingungKundeId")}>
                      <option value="">Keine</option>
                      {zahlungsbedingungen(w.zahlungsbedingungKundeId).map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.kuerzel} · {z.bezeichnung}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="haken">
                    <input type="checkbox" checked={w.mahnsperre} onChange={(e) => setze("mahnsperre", e.target.checked)} /> Mahnsperre
                  </label>
                </>
              )}
            </div>
            <div className="spalte">
              <label className="haken">
                <input type="checkbox" checked={w.lieferant} onChange={(e) => setze("lieferant", e.target.checked)} /> Lieferant
              </label>
              {w.lieferant && (
                <>
                  {kreditoren && (
                    <label>
                      Sammelkonto Kreditoren
                      <select value={w.sammelkontoLieferant || standard("kreditoren")?.nummer || ""} onChange={(e) => setze("sammelkontoLieferant", e.target.value)}>
                        {sammelkonten("kreditoren", w.sammelkontoLieferant).map((k) => (
                          <option key={k.nummer} value={k.nummer}>
                            {k.nummer} {typeof k.bezeichnung === "string" ? k.bezeichnung : (k.bezeichnung.de ?? "")}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    Zahlungsbedingung als Lieferant
                    <select {...text("zahlungsbedingungLieferantId")}>
                      <option value="">Keine</option>
                      {zahlungsbedingungen(w.zahlungsbedingungLieferantId).map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.kuerzel} · {z.bezeichnung}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
            </div>
          </div>
        </fieldset>

        {partner ? (
          <>
            <h3 id="kontaktpersonen-titel">Kontaktpersonen</h3>
            {(partner.kontaktpersonen ?? []).length > 0 ? (
              <div className="tabellenbereich">
                <table className="raster kontaktpersonen" aria-labelledby="kontaktpersonen-titel">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Funktion</th>
                      <th>E-Mail</th>
                      <th>Telefon</th>
                      {!fest && <th><span className="unsichtbar">Aktion</span></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {partner.kontaktpersonen!.map((k) => (
                      <tr key={k.id}>
                        <td>
                          {fest ? (
                            kontaktName(k)
                          ) : (
                            <button type="button" className="zeilenknopf" aria-label={`Kontaktperson ${kontaktName(k)} bearbeiten`} onClick={() => setKontakt(k)}>
                              {kontaktName(k)}
                            </button>
                          )}
                        </td>
                        <td>{k.funktion}</td>
                        <td>{k.email}</td>
                        <td>{k.telefon}</td>
                        {!fest && (
                          <td>
                            <button type="button" className="zweit" aria-label={`Kontaktperson ${kontaktName(k)} entfernen`} onClick={() => void kontaktEntfernen(k)}>
                              Entfernen
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="hinweis">Keine Kontaktperson.</p>
            )}
            {!fest && (
              <div className="aktionen">
                <button type="button" className="zweit" onClick={() => setKontakt("neu")}>
                  Kontaktperson hinzufügen
                </button>
              </div>
            )}

            <h3 id="bankverbindungen-titel">Bankverbindungen</h3>
            {(banken.data ?? []).length > 0 ? (
              <div className="tabellenbereich">
                <table className="raster bankverbindungen" aria-labelledby="bankverbindungen-titel">
                  <thead>
                    <tr>
                      <th>IBAN</th>
                      <th>Gültig ab</th>
                      <th>Erfasst von</th>
                      <th>Stand</th>
                    </tr>
                  </thead>
                  <tbody>
                    {banken.data!.map((b) => (
                      <tr key={b.id}>
                        <td className="nummer">{ibanAnzeigen(b.iban)}</td>
                        <td>{datumAnzeigen(b.gueltigAb)}</td>
                        <td>{b.erfasstVon}</td>
                        <td>{b.stand === "abgeloest" ? <span className="marke grau">{STAND[b.stand]}</span> : <span className={`status ${b.stand === "gueltig" ? "gebucht" : "entwurf"}`}>{STAND[b.stand]}</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="hinweis">{banken.isError ? (banken.error as Error).message : "Keine Bankverbindung."}</p>
            )}
            {!fest && (
              <div className="aktionen">
                <button type="button" className="zweit" onClick={() => setBank(true)}>
                  Bankverbindung erfassen
                </button>
              </div>
            )}
          </>
        ) : (
          <p className="hinweis">Kontaktpersonen und Bankverbindungen lassen sich erfassen, sobald der Geschäftspartner angelegt ist.</p>
        )}

        <fieldset className="ohne-rahmen" disabled={fest}>
          <label>
            Bemerkung <textarea {...text("bemerkung")} maxLength={2000} rows={2} />
          </label>
        </fieldset>
        <div className="aktionen">
          <button type="button" className="zweit" onClick={schliessen}>
            {darf ? "Abbrechen" : "Schliessen"}
          </button>
          {darf &&
            (gesperrt ? (
              <button type="button" disabled={laeuft} onClick={() => void aktivieren()}>
                Aktivieren
              </button>
            ) : (
              <button disabled={laeuft}>{partner ? "Speichern" : "Anlegen"}</button>
            ))}
        </div>
        <p className="fehler" role="alert">
          {fehler}
        </p>
      </form>
      {dublette && (
        <AlertDialog.Root open onOpenChange={(o) => !o && setDublette(null)}>
          <AlertDialog.Portal>
            <AlertDialog.Overlay className="overlay oben" />
            <AlertDialog.Content className="dialog hoch oben">
              <AlertDialog.Title>Diesen Geschäftspartner gibt es vielleicht schon</AlertDialog.Title>
              <AlertDialog.Description>
                {dublette.length === 1 ? "Ein Geschäftspartner hat" : `${dublette.length} Geschäftspartner haben`} den gleichen Namen und Ort. Ein angelegter Geschäftspartner lässt sich nicht löschen, nur sperren.
              </AlertDialog.Description>
              <div className="rollbereich kurz">
                <ul aria-label="Geschäftspartner mit gleichem Namen und Ort">
                  {dublette.map((t) => (
                    <li key={t.id}>
                      {t.nummer} {t.anzeigename}
                      {t.ort ? `, ${t.ort}` : ""} ({[t.kunde ? "Kunde" : "", t.lieferant ? "Lieferant" : ""].filter(Boolean).join(", ")}
                      {t.aktiv ? "" : ", gesperrt"})
                    </li>
                  ))}
                </ul>
              </div>
              <div className="aktionen">
                <AlertDialog.Cancel asChild>
                  <button type="button" className="zweit">
                    Abbrechen
                  </button>
                </AlertDialog.Cancel>
                <button type="button" onClick={() => void speichern(true)}>
                  {partner ? "Trotzdem speichern" : "Trotzdem anlegen"}
                </button>
              </div>
            </AlertDialog.Content>
          </AlertDialog.Portal>
        </AlertDialog.Root>
      )}
      {kontakt && partner && (
        <KontaktDialog
          u={u}
          nummer={partner.nummer}
          kontakt={kontakt === "neu" ? null : kontakt}
          schliessen={() => setKontakt(null)}
          fertig={async () => {
            setKontakt(null);
            await neuLaden();
          }}
        />
      )}
      {bank && partner && (
        <BankDialog
          u={u}
          nummer={partner.nummer}
          schliessen={() => setBank(false)}
          fertig={async () => {
            setBank(false);
            await banken.refetch();
          }}
        />
      )}
    </>
  );
}

/** Kontaktperson hinzufügen (kontakt = null) oder ändern */
function KontaktDialog({ u, nummer, kontakt, schliessen, fertig }: { u: string; nummer: number; kontakt: Kontaktperson | null; schliessen: () => void; fertig: () => Promise<void> }) {
  const [anrede, setAnrede] = useState<"" | Anrede>(kontakt?.anrede ?? "");
  const [vorname, setVorname] = useState(kontakt?.vorname ?? "");
  const [name, setName] = useState(kontakt?.name ?? "");
  const [funktion, setFunktion] = useState(kontakt?.funktion ?? "");
  const [email, setEmail] = useState(kontakt?.email ?? "");
  const [telefon, setTelefon] = useState(kontakt?.telefon ?? "");
  const [fehler, setFehler] = useState("");
  const [laeuft, setLaeuft] = useState(false);

  async function speichern(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    setFehler("");
    if (!name.trim()) return setFehler("Bitte den Namen eingeben");
    if (email.trim() && !EMAIL.test(email.trim())) return setFehler("E-Mail: Adresse ungültig");
    const b = { anrede: anrede || null, vorname: leer(vorname), name: name.trim(), funktion: leer(funktion), email: leer(email), telefon: leer(telefon) };
    setLaeuft(true);
    try {
      if (kontakt) await api.kontaktpersonAendern(u, nummer, kontakt.id, b);
      else await api.kontaktpersonAnlegen(u, nummer, b);
      await fertig();
    } catch (err) {
      setLaeuft(false);
      setFehler((err as Error).message);
    }
  }

  return (
    <Dialog.Root open onOpenChange={(o) => !o && schliessen()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay oben" />
        <Dialog.Content className="dialog hoch oben" aria-describedby={undefined}>
          <Dialog.Title>{kontakt ? "Kontaktperson bearbeiten" : "Kontaktperson hinzufügen"}</Dialog.Title>
          <form className="formular" noValidate onSubmit={speichern}>
            <div className="paar schmal-breit">
              <label>
                Anrede
                <select value={anrede} onChange={(e) => setAnrede(e.target.value as "" | Anrede)} autoFocus>
                  <option value="">Keine</option>
                  <option value="frau">Frau</option>
                  <option value="herr">Herr</option>
                </select>
              </label>
              <label>
                Vorname <input value={vorname} onChange={(e) => setVorname(e.target.value)} maxLength={100} />
              </label>
            </div>
            <label>
              Name <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
            </label>
            <label>
              Funktion <input value={funktion} onChange={(e) => setFunktion(e.target.value)} maxLength={100} />
            </label>
            <div className="paar">
              <label>
                E-Mail <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} />
              </label>
              <label>
                Telefon <input type="tel" value={telefon} onChange={(e) => setTelefon(e.target.value)} maxLength={50} />
              </label>
            </div>
            <div className="aktionen">
              <button type="button" className="zweit" onClick={schliessen}>
                Abbrechen
              </button>
              <button disabled={laeuft}>{kontakt ? "Speichern" : "Hinzufügen"}</button>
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

/** Neue IBAN ab Datum: bestehende Bankverbindungen bleiben, die neue löst sie ab ihrem Datum ab */
function BankDialog({ u, nummer, schliessen, fertig }: { u: string; nummer: number; schliessen: () => void; fertig: () => Promise<void> }) {
  const [iban, setIban] = useState("");
  const [ab, setAb] = useState(datumAnzeigen(heute()));
  const [fehler, setFehler] = useState("");
  const [laeuft, setLaeuft] = useState(false);

  async function speichern(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    setFehler("");
    if (!iban.trim()) return setFehler("Bitte die IBAN eingeben");
    const gueltigAb = datumLesen(ab, heute());
    if (!gueltigAb) return setFehler("Gültig ab: Datum ungültig (z. B. 1.1.2027)");
    setLaeuft(true);
    try {
      await api.bankverbindungAnlegen(u, nummer, { iban: iban.trim(), gueltigAb });
      await fertig();
    } catch (err) {
      setLaeuft(false);
      setFehler((err as Error).message);
    }
  }

  return (
    <Dialog.Root open onOpenChange={(o) => !o && schliessen()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay oben" />
        <Dialog.Content className="dialog hoch oben">
          <Dialog.Title>Bankverbindung erfassen</Dialog.Title>
          <Dialog.Description>Eine erfasste Bankverbindung lässt sich nicht mehr ändern. Eine neue IBAN löst die bisherige ab ihrem Datum ab.</Dialog.Description>
          <form className="formular" noValidate onSubmit={speichern}>
            <label>
              IBAN <input value={iban} onChange={(e) => setIban(e.target.value)} maxLength={42} autoFocus required />
            </label>
            <label>
              Gültig ab <input value={ab} onChange={(e) => setAb(e.target.value)} />
            </label>
            <div className="aktionen">
              <button type="button" className="zweit" onClick={schliessen}>
                Abbrechen
              </button>
              <button disabled={laeuft}>Erfassen</button>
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
