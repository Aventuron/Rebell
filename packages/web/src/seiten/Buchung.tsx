import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { AlertDialog, Dialog } from "radix-ui";
import { api, type Buchung, type Seite } from "../api.js";
import { betragAnzeigen, betragLesen, datumAnzeigen, datumLesen, heute, summe } from "../eingabe.js";
import { BelegeZurBuchung } from "./Belege.js";
import { KontoListe, KostenstellenListe, useKonten, useKostenstellen } from "./konten.js";

const WEG: Record<string, string> = { api: "API", mcp: "Claude (MCP)", system: "System" };

/** Eine Buchung: Entwurf prüfen, ändern, freigeben oder löschen; Gebuchtes nur stornieren */
export function BuchungSeite() {
  const { u, b } = useParams({ from: "/u/$u/buchungen/$b" });
  const buchung = useQuery({ queryKey: ["buchung", u, b], queryFn: () => api.buchung(u, b) });
  const protokoll = useQuery({ queryKey: ["protokoll", u, b], queryFn: () => api.protokoll(u, b) });
  const konten = useKonten(u);

  if (buchung.isPending) return <p className="hinweis">Laden …</p>;
  if (buchung.isError) return <p className="fehler">{buchung.error.message}</p>;
  const x = buchung.data;

  return (
    <>
      <p>
        <Link to="/u/$u/journal" params={{ u }}>
          ← Journal
        </Link>
      </p>
      <h1>
        {x.status === "entwurf" ? "Entwurf" : `Beleg ${x.belegnummer}`} <span className={`status ${x.status}`}>{x.status}</span>
      </h1>
      {x.stornoVon && (
        <p className="hinweis">
          Storno von{" "}
          <Link to="/u/$u/buchungen/$b" params={{ u, b: x.stornoVon }}>
            dieser Buchung
          </Link>
        </p>
      )}
      {x.storniertDurch && (
        <p className="hinweis">
          Storniert durch{" "}
          <Link to="/u/$u/buchungen/$b" params={{ u, b: x.storniertDurch }}>
            Gegenbuchung
          </Link>
        </p>
      )}
      {x.status === "entwurf" ? <EntwurfBearbeiten u={u} x={x} konten={konten} /> : <Ansicht x={x} konten={konten} />}
      {x.status === "gebucht" && !x.storniertDurch && <Stornieren u={u} x={x} />}

      <BelegeZurBuchung u={u} buchungId={x.id} />

      <h2>Änderungsprotokoll</h2>
      <div className="tabellenbereich"><table className="raster" aria-label="Änderungsprotokoll">
        <thead>
          <tr>
            <th>Zeitpunkt</th>
            <th>Was</th>
            <th>Wer</th>
            <th>Weg</th>
          </tr>
        </thead>
        <tbody>
          {protokoll.data?.map((p) => (
            <tr key={p.id}>
              <td>{new Date(p.zeitpunkt).toLocaleString("de-CH")}</td>
              <td>
                {p.tabelle} {p.aktion}
              </td>
              <td>{p.absender.name ?? p.absender.typ}</td>
              <td>{WEG[p.weg] ?? p.weg}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </>
  );
}

type Konten = ReturnType<typeof useKonten>;

function Ansicht({ x, konten }: { x: Buchung; konten: Konten }) {
  return (
    <>
      <dl className="kopf">
        <dt>Datum</dt>
        <dd>{datumAnzeigen(x.datum)}</dd>
        <dt>Text</dt>
        <dd>{x.text}</dd>
      </dl>
      <div className="tabellenbereich"><table className="raster" aria-label="Zeilen">
        <thead>
          <tr>
            <th>Konto</th>
            <th className="zahl">Soll</th>
            <th className="zahl">Haben</th>
            <th>Text</th>
          </tr>
        </thead>
        <tbody>
          {x.zeilen.map((z) => (
            <tr key={z.zeile}>
              <td>
                {z.kontoNummer} {konten.name(z.kontoNummer ?? "")}
              </td>
              <td className="zahl">{z.seite === "S" ? betragAnzeigen(z.betrag) : ""}</td>
              <td className="zahl">{z.seite === "H" ? betragAnzeigen(z.betrag) : ""}</td>
              <td>{z.text}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </>
  );
}

interface ZeileEingabe {
  konto: string;
  kst: string;
  soll: string;
  haben: string;
  text: string;
}

function EntwurfBearbeiten({ u, x, konten }: { u: string; x: Buchung; konten: Konten }) {
  const qc = useQueryClient();
  const kst = useKostenstellen(u);
  const unternehmen = useQuery({ queryKey: ["unternehmen"], queryFn: api.unternehmen });
  const navigate = useNavigate();
  const [datum, setDatum] = useState(datumAnzeigen(x.datum));
  const [text, setText] = useState(x.text);
  const [zeilen, setZeilen] = useState<ZeileEingabe[]>([]);
  // Kostenstelle je Zeile nur, wenn das Unternehmen die Kostenstellen aktiviert hat, oder wenn der Entwurf schon eine trägt
  const mitKostenstelle = unternehmen.data?.find((y) => y.id === u)?.kostenstellen_aktiv === true || zeilen.some((z) => z.kst.trim() !== "");
  const [fehler, setFehler] = useState("");
  const [geaendert, setGeaendert] = useState(false);

  useEffect(() => {
    setZeilen(
      x.zeilen.map((z) => ({
        konto: z.kontoNummer ?? "",
        kst: z.kostenstelleId ? (kst.nachId.get(z.kostenstelleId)?.nummer ?? "") : "",
        soll: z.seite === "S" ? z.betrag : "",
        haben: z.seite === "H" ? z.betrag : "",
        text: z.text ?? "",
      })),
    );
    setDatum(datumAnzeigen(x.datum));
    setText(x.text);
    setGeaendert(false);
  }, [x, kst.nachId]);

  const neuLaden = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["buchung", u, x.id] }),
      qc.invalidateQueries({ queryKey: ["protokoll", u, x.id] }),
      qc.invalidateQueries({ queryKey: ["journal", u] }),
    ]);

  const speichern = useMutation({
    mutationFn: (b: Parameters<typeof api.aendern>[2]) => api.aendern(u, x.id, b),
    onSuccess: neuLaden,
    onError: (e) => setFehler(e.message),
  });
  const freigeben = useMutation({ mutationFn: () => api.freigeben(u, x.id), onSuccess: neuLaden, onError: (e) => setFehler(e.message) });
  const loeschen = useMutation({
    mutationFn: () => api.loeschen(u, x.id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["journal", u] });
      await navigate({ to: "/u/$u/journal", params: { u } });
    },
    onError: (e) => setFehler(e.message),
  });

  const aendere = (i: number, feld: keyof ZeileEingabe, wert: string) => {
    setGeaendert(true);
    setZeilen((zs) => zs.map((z, j) => (j === i ? { ...z, [feld]: wert } : z)));
  };

  function eingabeLesen() {
    const d = datumLesen(datum, x.datum);
    if (!d) throw new Error("Datum ungültig (z. B. 1.3.2026)");
    const ausgabe = zeilen
      .filter((z) => z.konto.trim() || z.soll.trim() || z.haben.trim())
      .map((z, i) => {
        const k = konten.nachNummer.get(z.konto.trim());
        if (!k) throw new Error(`Zeile ${i + 1}: Konto ${z.konto || "fehlt"} gibt es nicht`);
        const s = z.soll.trim() ? betragLesen(z.soll) : null;
        const h = z.haben.trim() ? betragLesen(z.haben) : null;
        if ((s === null) === (h === null)) throw new Error(`Zeile ${i + 1}: genau einen Betrag in Soll oder Haben`);
        const seite: Seite = s ? "S" : "H";
        const ks = z.kst.trim() ? kst.nachNummer.get(z.kst.trim()) : undefined;
        if (z.kst.trim() && !ks) throw new Error(`Zeile ${i + 1}: Kostenstelle ${z.kst} gibt es nicht`);
        // Partner der Zeile bleibt erhalten (Erfassung über API oder Claude)
        const vorher = x.zeilen[i];
        return {
          kontoId: k.id, seite, betrag: (s ?? h)!, text: z.text.trim() || null, kostenstelleId: ks?.id ?? null,
          geschaeftspartnerId: vorher && vorher.kontoId === k.id ? (vorher.geschaeftspartnerId ?? null) : null,
        };
      });
    return { datum: d, text: text.trim(), zeilen: ausgabe };
  }

  function absenden(e: FormEvent) {
    e.preventDefault();
    setFehler("");
    try {
      speichern.mutate(eingabeLesen());
    } catch (err) {
      setFehler((err as Error).message);
    }
  }

  const sollSumme = summe(zeilen.map((z) => betragLesen(z.soll)).filter((b): b is string => !!b));
  const habenSumme = summe(zeilen.map((z) => betragLesen(z.haben)).filter((b): b is string => !!b));

  return (
    <form onSubmit={absenden} aria-label="Entwurf bearbeiten">
      <div className="kopfzeile">
        <label>
          Datum <input value={datum} onChange={(e) => (setGeaendert(true), setDatum(e.target.value))} size={10} />
        </label>
        <label className="breit">
          Text <input value={text} onChange={(e) => (setGeaendert(true), setText(e.target.value))} maxLength={500} />
        </label>
      </div>
      <div className="tabellenbereich"><table className="raster" aria-label="Zeilen">
        <thead>
          <tr>
            <th>Konto</th>
            <th className="zahl">Soll</th>
            <th className="zahl">Haben</th>
            {mitKostenstelle && <th>Kostenstelle</th>}
            <th>Text</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {zeilen.map((z, i) => (
            <tr key={i}>
              <td>
                <input aria-label={`Konto Zeile ${i + 1}`} value={z.konto} onChange={(e) => aendere(i, "konto", e.target.value)} list="konten" size={6} />
                <small> {konten.name(z.konto)}</small>
              </td>
              <td>
                <input aria-label={`Soll Zeile ${i + 1}`} className="zahl" value={z.soll} onChange={(e) => aendere(i, "soll", e.target.value)} size={10} />
              </td>
              <td>
                <input aria-label={`Haben Zeile ${i + 1}`} className="zahl" value={z.haben} onChange={(e) => aendere(i, "haben", e.target.value)} size={10} />
              </td>
              {mitKostenstelle && (
                <td>
                  <input aria-label={`Kostenstelle Zeile ${i + 1}`} value={z.kst} onChange={(e) => aendere(i, "kst", e.target.value)} list="kostenstellen" size={6} />
                </td>
              )}
              <td>
                <input aria-label={`Text Zeile ${i + 1}`} value={z.text} onChange={(e) => aendere(i, "text", e.target.value)} />
              </td>
              <td>
                <button type="button" className="zweit" onClick={() => (setGeaendert(true), setZeilen((zs) => zs.filter((_, j) => j !== i)))}>
                  Entfernen
                </button>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>
              <button type="button" className="zweit" onClick={() => setZeilen((zs) => [...zs, { konto: "", kst: "", soll: "", haben: "", text: "" }])}>
                Zeile hinzufügen
              </button>
            </td>
            <td className="zahl">{betragAnzeigen(sollSumme)}</td>
            <td className="zahl">{betragAnzeigen(habenSumme)}</td>
            <td colSpan={3}>{sollSumme === habenSumme ? "ausgeglichen" : <span className="fehler">Soll und Haben sind nicht gleich</span>}</td>
          </tr>
        </tfoot>
      </table></div>
      <KontoListe konten={konten.liste} />
      <KostenstellenListe liste={kst.liste} />
      <div className="aktionen">
        <button disabled={!geaendert || speichern.isPending}>Änderungen speichern</button>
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
      </div>
      <p className="fehler" role="alert">
        {fehler}
      </p>
    </form>
  );
}

function Stornieren({ u, x }: { u: string; x: Buchung }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [offen, setOffen] = useState(false);
  const [datum, setDatum] = useState(datumAnzeigen(heute()));
  const [fehler, setFehler] = useState("");
  const storno = useMutation({
    mutationFn: (d: string) => api.stornieren(u, x.id, { datum: d }),
    onSuccess: async (s) => {
      setOffen(false);
      await qc.invalidateQueries({ queryKey: ["journal", u] });
      await qc.invalidateQueries({ queryKey: ["buchung", u, x.id] });
      await navigate({ to: "/u/$u/buchungen/$b", params: { u, b: s.id } });
    },
    onError: (e) => setFehler(e.message),
  });

  function absenden(e: FormEvent) {
    e.preventDefault();
    const d = datumLesen(datum, x.datum);
    if (!d) return setFehler("Datum ungültig (z. B. 1.3.2026)");
    setFehler("");
    storno.mutate(d);
  }

  return (
    <Dialog.Root open={offen} onOpenChange={setOffen}>
      <Dialog.Trigger asChild>
        <button type="button">Stornieren</button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog">
          <Dialog.Title>Buchung stornieren</Dialog.Title>
          <Dialog.Description>Gebuchtes wird nie geändert. Das Storno ist eine Gegenbuchung mit eigener Belegnummer.</Dialog.Description>
          <form onSubmit={absenden}>
            <label>
              Datum des Stornos <input value={datum} onChange={(e) => setDatum(e.target.value)} size={10} autoFocus />
            </label>
            <div className="aktionen">
              <Dialog.Close asChild>
                <button type="button" className="zweit">
                  Abbrechen
                </button>
              </Dialog.Close>
              <button disabled={storno.isPending}>Stornieren</button>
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
