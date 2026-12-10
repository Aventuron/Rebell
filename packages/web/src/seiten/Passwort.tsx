import { useState, type FormEvent } from "react";
import { api, ApiFehler } from "../api.js";

/** Passwort vergessen: E-Mail-Adresse angeben; die Antwort ist dieselbe, ob es das Konto gibt oder nicht */
export function PasswortVergessen() {
  const [gesendet, setGesendet] = useState(false);
  const [fehler, setFehler] = useState("");
  const [laeuft, setLaeuft] = useState(false);

  async function absenden(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFehler("");
    setLaeuft(true);
    try {
      await api.passwortVergessen(String(new FormData(e.currentTarget).get("email")).trim());
      setGesendet(true);
    } catch (err) {
      setFehler(err instanceof ApiFehler && err.status === 429 ? "Zu viele Anfragen; bitte später nochmals versuchen." : (err as Error).message);
    } finally {
      setLaeuft(false);
    }
  }

  return (
    <main className="anmelden">
      <h1>Passwort vergessen</h1>
      {gesendet ? (
        <>
          <p>Gibt es zu dieser E-Mail-Adresse ein Konto, haben wir dir einen Link gesendet. Er gilt eine Stunde.</p>
          <p className="hinweis">Keine E-Mail erhalten? Schau im Spam-Ordner nach. Wartet deine Registrierung noch auf die Genehmigung, gibt es noch kein Konto.</p>
        </>
      ) : (
        <form onSubmit={absenden}>
          <p className="hinweis">Gib deine E-Mail-Adresse an. Wir senden dir einen Link, über den du ein neues Passwort setzt.</p>
          <label htmlFor="email">E-Mail-Adresse</label>
          <input id="email" name="email" type="email" autoComplete="username" required autoFocus />
          <button disabled={laeuft}>Link senden</button>
        </form>
      )}
      <p className="fehler" role="alert">
        {fehler}
      </p>
      <p className="hinweis">
        <a href="/">Zur Anmeldung</a>
      </p>
    </main>
  );
}

/** Ziel des Links aus der E-Mail: /passwort-neu#token=… */
export function PasswortNeu() {
  // das Token einmal lesen und nicht in der Adresszeile stehen lassen
  const [token] = useState(() => {
    const t = new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
    window.history.replaceState(null, "", window.location.pathname);
    return t;
  });
  const [fertig, setFertig] = useState(false);
  const [fehler, setFehler] = useState("");
  const [laeuft, setLaeuft] = useState(false);

  async function absenden(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setFehler("");
    if (String(f.get("passwort")) !== String(f.get("passwort2"))) return setFehler("Die beiden Passwörter sind nicht gleich.");
    setLaeuft(true);
    try {
      await api.passwortNeu(token, String(f.get("passwort")));
      setFertig(true);
    } catch (err) {
      setFehler(
        err instanceof ApiFehler && err.status === 400
          ? "Der Link ist ungültig, abgelaufen oder wurde schon verwendet. Bitte fordere einen neuen an."
          : (err as Error).message,
      );
    } finally {
      setLaeuft(false);
    }
  }

  return (
    <main className="anmelden">
      <h1>Neues Passwort setzen</h1>
      {fertig ? (
        <p className="ok" role="status">
          Dein neues Passwort ist gespeichert. Du kannst dich jetzt damit anmelden.
        </p>
      ) : !token ? (
        <p className="fehler" role="alert">
          Der Link ist unvollständig. Bitte öffne ihn nochmals aus der E-Mail oder fordere einen neuen an.
        </p>
      ) : (
        <form onSubmit={absenden}>
          <label htmlFor="passwort">Neues Passwort (mindestens 12 Zeichen)</label>
          <input id="passwort" name="passwort" type="password" autoComplete="new-password" minLength={12} maxLength={128} required autoFocus />
          <label htmlFor="passwort2">Neues Passwort wiederholen</label>
          <input id="passwort2" name="passwort2" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
          <button disabled={laeuft}>Passwort speichern</button>
        </form>
      )}
      {!fertig && !!token && (
        <p className="fehler" role="alert">
          {fehler}
        </p>
      )}
      <p className="hinweis">
        <a href="/">Zur Anmeldung</a> · <a href="/passwort-vergessen">Neuen Link anfordern</a>
      </p>
    </main>
  );
}
