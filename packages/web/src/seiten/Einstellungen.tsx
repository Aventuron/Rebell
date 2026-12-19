import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { api, RECHTSFORMEN } from "../api.js";
import { laender } from "./Registrieren.js";

const METHODE: Record<string, string> = { keine: "nicht MWST-pflichtig", effektiv: "effektive Methode", saldo: "Saldosteuersatz" };

/**
 * Angaben des Unternehmens (nur Inhaber): alle Unternehmensfelder der Registrierung (Name, Rechtsform, Adresse),
 * dazu UID, MWST-Nummer und MWST-Methode. Die Regeln dazu stehen in der Dokumentation und in der Hilfe, nicht auf der Seite.
 */
export function Einstellungen() {
  const { u } = useParams({ from: "/u/$u/einstellungen" });
  const qc = useQueryClient();
  const unternehmen = useQuery({ queryKey: ["unternehmen"], queryFn: api.unternehmen });
  const x = unternehmen.data?.find((y) => y.id === u);
  const liste = useMemo(laender, []);
  const [landWahl, setLandWahl] = useState<{ id: string; land: string } | null>(null);
  const [meldung, setMeldung] = useState("");
  const [fehler, setFehler] = useState("");
  // Sprint 12: Nach dem Aktivieren verlangen die Erfolgskonten eine Kostenstelle; ohne Kostenstelle lässt sich dort nichts buchen
  const [ohneKostenstelle, setOhneKostenstelle] = useState(false);

  if (!x) return <p className="hinweis">Laden …</p>;
  const land = landWahl?.id === x.id ? landWahl.land : (x.land ?? "CH");

  async function speichern(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFehler("");
    setMeldung("");
    setOhneKostenstelle(false);
    const f = new FormData(e.currentTarget);
    const t = (n: string) => String(f.get(n) ?? "").trim();
    try {
      await api.unternehmenAendern(u, {
        name: t("name"),
        rechtsform: t("rechtsform"),
        strasse: t("strasse"),
        strasseNr: t("strasseNr"),
        plz: t("plz"),
        ort: t("ort"),
        land,
        uid: t("uid") || null,
        mwstNummer: t("mwst") || null,
        mwstMethode: t("methode"),
        kostenstellenAktiv: f.get("kostenstellen") === "on",
        debitorenAktiv: f.get("debitoren") === "on",
        kreditorenAktiv: f.get("kreditoren") === "on",
        kiAuslesenAktiv: f.get("kiAuslesen") === "on",
      });
      await qc.invalidateQueries({ queryKey: ["unternehmen"] });
      setMeldung("Gespeichert.");
      if (f.get("kostenstellen") === "on") setOhneKostenstelle((await qc.fetchQuery({ queryKey: ["kostenstellen", u], queryFn: () => api.kostenstellen(u) })).length === 0);
    } catch (err) {
      setFehler((err as Error).message);
    }
  }

  return (
    <>
      <h1>Einstellungen</h1>
      <form onSubmit={speichern} className="formular" key={x.id}>
        <label>
          Unternehmen <input name="name" defaultValue={x.name} autoComplete="organization" required maxLength={200} />
        </label>
        <label>
          Rechtsform
          <select name="rechtsform" defaultValue={x.rechtsform ?? ""} required>
            {!x.rechtsform && (
              <option value="" disabled>
                Bitte wählen …
              </option>
            )}
            {RECHTSFORMEN.map((r) => (
              <option key={r.wert} value={r.wert}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <div className="paar breit-schmal">
          <label>
            Strasse <input name="strasse" defaultValue={x.strasse ?? ""} autoComplete="address-line1" required maxLength={200} />
          </label>
          <label>
            Strasse Nr. <input name="strasseNr" defaultValue={x.strasse_nr ?? ""} required maxLength={20} />
          </label>
        </div>
        <div className="paar schmal-breit">
          <label>
            PLZ
            <input
              name="plz" defaultValue={x.plz ?? ""} autoComplete="postal-code" required maxLength={12}
              {...(land === "CH" ? { inputMode: "numeric" as const, pattern: "[0-9]{4}", title: "Vier Ziffern" } : {})}
            />
          </label>
          <label>
            Ort <input name="ort" defaultValue={x.ort ?? ""} autoComplete="address-level2" required maxLength={100} />
          </label>
        </div>
        <label>
          Land
          <select name="land" autoComplete="country" value={land} onChange={(e) => setLandWahl({ id: x.id, land: e.target.value })} required>
            {liste.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          UID <input name="uid" defaultValue={x.uid ?? ""} placeholder="CHE-123.456.789" />
        </label>
        <label>
          MWST-Nummer <input name="mwst" defaultValue={x.mwst_nummer ?? ""} placeholder="CHE-123.456.789 MWST" />
        </label>
        <label>
          MWST-Methode
          <select name="methode" defaultValue={x.mwst_methode}>
            {Object.entries(METHODE).map(([w, t]) => (
              <option key={w} value={w}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="haken">
          <input type="checkbox" name="kostenstellen" defaultChecked={x.kostenstellen_aktiv === true} /> Kostenstellen aktivieren
        </label>
        <label className="haken">
          <input type="checkbox" name="debitoren" defaultChecked={x.debitoren_aktiv === true} /> Debitoren aktivieren
        </label>
        <label className="haken">
          <input type="checkbox" name="kreditoren" defaultChecked={x.kreditoren_aktiv === true} /> Kreditoren aktivieren
        </label>
        <label className="haken">
          <input type="checkbox" name="kiAuslesen" defaultChecked={x.ki_auslesen_aktiv === true} aria-describedby="ki-auslesen-hinweis" /> Rechnungen durch KI auslesen
        </label>
        <p className="hinweis" id="ki-auslesen-hinweis">
          Eingeschaltet: Hochgeladene Lieferantenrechnungen (PDF) werden zum Auslesen an die API von Anthropic in den USA übermittelt; Anthropic verwendet die Inhalte nicht zum Trainieren von Modellen.
          Ausgeschaltet: keine Übermittlung; Rebell liest nur den QR-Code, den Rest erfasst du von Hand.
        </p>
        {x.ki_modell_angebunden === false && (
          <p className="warnung" role="note">
            Auf diesem Server ist kein KI-Modell angebunden: Auch eingeschaltet liest Rebell nur den QR-Code. Bitte beim Betreiber melden.
          </p>
        )}
        <button>Speichern</button>
        <p className="ok" role="status">
          {meldung}
        </p>
        {ohneKostenstelle && (
          <p className="hinweis" data-hinweis="kostenstelle-fehlt">
            Es gibt noch keine Kostenstelle. Lege die erste unter{" "}
            <Link to="/u/$u/kostenstellen" params={{ u }}>
              Stammdaten › Kostenstellen
            </Link>{" "}
            an.
          </p>
        )}
        <p className="fehler" role="alert">
          {fehler}
        </p>
      </form>
    </>
  );
}
