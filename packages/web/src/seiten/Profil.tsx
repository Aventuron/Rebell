import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api.js";
import { ANSICHTEN, ANSICHT_TITEL, DICHTEN, DICHTE_TITEL, type Ansicht, type Dichte } from "../darstellung.js";
import { useDarstellung } from "./Darstellung.js";

/**
 * Profil der angemeldeten Person (Sprint 5): Vorname, Name und E-Mail-Adresse aus der Registrierung.
 * Die E-Mail-Adresse wechselt erst, wenn die neue Adresse über den Link in der E-Mail bestätigt ist.
 */
export function Profil() {
  const qc = useQueryClient();
  const profil = useQuery({ queryKey: ["profil"], queryFn: api.profil });
  const [meldung, setMeldung] = useState("");
  const [fehler, setFehler] = useState("");
  const [emailMeldung, setEmailMeldung] = useState("");
  const [emailFehler, setEmailFehler] = useState("");
  const [laeuft, setLaeuft] = useState(false);

  if (profil.isPending) return <p className="hinweis">Laden …</p>;
  if (profil.isError) return <p className="fehler">{profil.error.message}</p>;
  const p = profil.data;

  async function speichern(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFehler("");
    setMeldung("");
    const f = new FormData(e.currentTarget);
    try {
      await api.profilAendern({ vorname: String(f.get("vorname") ?? "").trim(), name: String(f.get("name") ?? "").trim() });
      // der Name steht auch in der Kopfzeile
      await Promise.all([qc.invalidateQueries({ queryKey: ["profil"] }), qc.invalidateQueries({ queryKey: ["sitzung"] })]);
      setMeldung("Gespeichert.");
    } catch (err) {
      setFehler((err as Error).message);
    }
  }

  async function emailAendern(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setEmailFehler("");
    setEmailMeldung("");
    const formular = e.currentTarget;
    const f = new FormData(formular);
    setLaeuft(true);
    try {
      const r = await api.emailAendern({ email: String(f.get("email") ?? "").trim(), passwort: String(f.get("passwort") ?? "") });
      formular.reset();
      await qc.invalidateQueries({ queryKey: ["profil"] });
      setEmailMeldung(`Wir haben eine E-Mail an ${r.email} gesendet. Öffne den Link darin innert 24 Stunden.`);
    } catch (err) {
      setEmailFehler((err as Error).message);
    } finally {
      setLaeuft(false);
    }
  }

  return (
    <>
      <h1>Profil</h1>
      <form onSubmit={speichern} className="formular">
        <div className="paar">
          <label>
            Vorname <input name="vorname" defaultValue={p.vorname} autoComplete="given-name" required maxLength={100} />
          </label>
          <label>
            Name <input name="name" defaultValue={p.name} autoComplete="family-name" required maxLength={100} />
          </label>
        </div>
        <button>Speichern</button>
        <p className="ok" role="status">
          {meldung}
        </p>
        <p className="fehler" role="alert">
          {fehler}
        </p>
      </form>

      <DarstellungWahl />

      <h2>E-Mail-Adresse</h2>
      <form onSubmit={emailAendern} className="formular">
        <label>
          Aktuelle E-Mail-Adresse <input value={p.email} readOnly aria-readonly="true" />
        </label>
        {p.emailNeu && (
          <p className="hinweis" role="note">
            Wartet auf Bestätigung: <strong>{p.emailNeu}</strong>
          </p>
        )}
        <label>
          Neue E-Mail-Adresse <input name="email" type="email" autoComplete="email" required maxLength={254} />
        </label>
        <label>
          Aktuelles Passwort <input name="passwort" type="password" autoComplete="current-password" required maxLength={128} />
        </label>
        <button disabled={laeuft}>E-Mail-Adresse ändern</button>
        <p className="ok" role="status">
          {emailMeldung}
        </p>
        <p className="fehler" role="alert">
          {emailFehler}
        </p>
      </form>
    </>
  );
}

/** Ziel des Links aus der E-Mail an die neue Adresse: /profil/email-bestaetigen#token=… (auch ohne Anmeldung) */
export function EmailWechselBestaetigen() {
  const qc = useQueryClient();
  const [stand, setStand] = useState<"laeuft" | "ok" | "fehler">("laeuft");
  const [text, setText] = useState("");
  const gestartet = useRef(false);

  useEffect(() => {
    if (gestartet.current) return;
    gestartet.current = true;
    const token = new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
    // das Token nicht in der Adresszeile und im Verlauf stehen lassen
    window.history.replaceState(null, "", window.location.pathname);
    api.emailWechselBestaetigen(token).then(
      (r) => {
        setText(r.email);
        setStand("ok");
        void qc.invalidateQueries({ queryKey: ["profil"] });
        void qc.invalidateQueries({ queryKey: ["sitzung"] });
      },
      (err: Error) => {
        setText(err.message);
        setStand("fehler");
      },
    );
  }, [qc]);

  return (
    <main className="anmelden">
      {stand === "laeuft" && <p className="hinweis">E-Mail-Adresse wird bestätigt …</p>}
      {stand === "ok" && (
        <>
          <h1>Neue E-Mail-Adresse bestätigt</h1>
          <p>
            Du meldest dich ab jetzt mit <strong>{text}</strong> an. Passwort und Zwei-Faktor bleiben gleich.
          </p>
        </>
      )}
      {stand === "fehler" && (
        <>
          <h1>Bestätigung nicht möglich</h1>
          <p className="fehler" role="alert">
            {text}
          </p>
          <p>Der Link gilt 24 Stunden und nur einmal. Verlange die Änderung sonst im Profil nochmals.</p>
        </>
      )}
      <p className="hinweis">
        <a href="/">Zu Rebell</a>
      </p>
    </main>
  );
}

/** Ansicht und Dichte der Oberfläche (Sprint 8): wirkt sofort und gilt für diese Person auf jedem Gerät */
function DarstellungWahl() {
  const { darstellung, waehlen, fehler } = useDarstellung();
  return (
    <>
      <h2>Darstellung</h2>
      <div className="formular">
        <div className="paar">
          <label>
            Ansicht{" "}
            <select value={darstellung.ansicht} onChange={(e) => waehlen({ ansicht: e.target.value as Ansicht })}>
              {ANSICHTEN.map((a) => (
                <option key={a} value={a}>
                  {ANSICHT_TITEL[a]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Dichte{" "}
            <select value={darstellung.dichte} onChange={(e) => waehlen({ dichte: e.target.value as Dichte })}>
              {DICHTEN.map((d) => (
                <option key={d} value={d}>
                  {DICHTE_TITEL[d]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="fehler" role="alert">
          {fehler ? "Die Darstellung liess sich nicht speichern." : ""}
        </p>
      </div>
    </>
  );
}
