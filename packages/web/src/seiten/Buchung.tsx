import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { Dialog } from "radix-ui";
import { api, type Buchung } from "../api.js";
import { datumAnzeigen, datumLesen, heute } from "../eingabe.js";
import { BelegeZurBuchung } from "./Belege.js";
import { BuchungsMaske } from "./BuchungErweitert.js";

const WEG: Record<string, string> = { api: "API", mcp: "Claude (MCP)", system: "System" };

/** Eine Buchung in der erweiterten Maske: ein Entwurf lässt sich ändern, freigeben, löschen; Gebuchtes ist nur lesbar und lässt sich stornieren */
export function BuchungSeite() {
  const { u, b } = useParams({ from: "/u/$u/buchungen/$b" });
  const buchung = useQuery({ queryKey: ["buchung", u, b], queryFn: () => api.buchung(u, b) });
  const protokoll = useQuery({ queryKey: ["protokoll", u, b], queryFn: () => api.protokoll(u, b) });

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
      <BuchungsMaske u={u} buchung={x} />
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
