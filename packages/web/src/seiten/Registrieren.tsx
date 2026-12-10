import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { api, RECHTSFORMEN } from "../api.js";

/** Länder nach ISO 3166-1; dieselbe Liste prüft die API. Die Namen kommen aus dem Browser (Deutsch, Schweiz). */
const CODES =
  "CH LI DE AT FR IT AD AE AF AG AI AL AM AO AQ AR AS AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CI CK CL CM CN CO CR CU CV CW CX CY CZ DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(
    " ",
  );

export function laender(): { code: string; name: string }[] {
  const namen = new Intl.DisplayNames(["de-CH"], { type: "region" });
  const alle = CODES.map((code) => ({ code, name: namen.of(code) ?? code }));
  // Schweiz und Nachbarländer zuerst, der Rest nach Namen
  return [...alle.slice(0, 6), ...alle.slice(6).sort((a, b) => a.name.localeCompare(b.name, "de-CH"))];
}

/** Registrieren (F11): Person, Unternehmen mit Rechtsform und Adresse, Passwort; danach Bestätigung per E-Mail und Genehmigung durch den Betreiber */
export function Registrieren() {
  const liste = useMemo(laender, []);
  const [land, setLand] = useState("CH");
  const [fehler, setFehler] = useState("");
  const [laeuft, setLaeuft] = useState(false);
  const [gesendetAn, setGesendetAn] = useState("");
  const [nochmal, setNochmal] = useState("");

  async function absenden(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const t = (n: string) => String(f.get(n) ?? "").trim();
    setFehler("");
    if (String(f.get("passwort")) !== String(f.get("passwort2"))) return setFehler("Die beiden Passwörter sind nicht gleich.");
    setLaeuft(true);
    try {
      await api.registrieren({
        vorname: t("vorname"), name: t("name"), email: t("email"), passwort: String(f.get("passwort")), unternehmen: t("unternehmen"), rechtsform: t("rechtsform"),
        strasse: t("strasse"), strasseNr: t("strasseNr"), plz: t("plz"), ort: t("ort"), land,
      });
      setGesendetAn(t("email"));
    } catch (err) {
      setFehler((err as Error).message);
    } finally {
      setLaeuft(false);
    }
  }

  async function neuSenden() {
    setNochmal("");
    try {
      await api.bestaetigungNeu(gesendetAn);
      setNochmal("Wir haben die E-Mail nochmals gesendet.");
    } catch (err) {
      setNochmal((err as Error).message);
    }
  }

  if (gesendetAn)
    return (
      <main className="anmelden">
        <h1>Bitte bestätige deine E-Mail-Adresse</h1>
        <p>
          Wir haben eine E-Mail an <strong>{gesendetAn}</strong> gesendet. Öffne den Link darin innert 24 Stunden.
        </p>
        <p>Danach prüfen wir deine Registrierung. Sobald sie genehmigt ist, bekommst du eine E-Mail und kannst dich anmelden.</p>
        <p className="hinweis">
          Keine E-Mail erhalten? Schau im Spam-Ordner nach oder{" "}
          <button type="button" className="zweit" onClick={() => void neuSenden()}>
            E-Mail nochmals senden
          </button>
        </p>
        <p className="ok" role="status">
          {nochmal}
        </p>
        <p className="hinweis">
          <a href="/">Zur Anmeldung</a>
        </p>
      </main>
    );

  return (
    <main className="anmelden registrieren">
      <h1>Bei Rebell registrieren</h1>
      <form onSubmit={absenden}>
        <fieldset>
          <legend>Person</legend>
          <div className="paar">
            <div>
              <label htmlFor="vorname">Vorname</label>
              <input id="vorname" name="vorname" autoComplete="given-name" maxLength={100} required autoFocus />
            </div>
            <div>
              <label htmlFor="name">Name</label>
              <input id="name" name="name" autoComplete="family-name" maxLength={100} required />
            </div>
          </div>
          <label htmlFor="email">E-Mail-Adresse</label>
          <input id="email" name="email" type="email" autoComplete="username" maxLength={254} required />
          <label htmlFor="passwort">Passwort (mindestens 12 Zeichen)</label>
          <input id="passwort" name="passwort" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
          <label htmlFor="passwort2">Passwort wiederholen</label>
          <input id="passwort2" name="passwort2" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
        </fieldset>
        <fieldset>
          <legend>Unternehmen</legend>
          <label htmlFor="unternehmen">Unternehmen</label>
          <input id="unternehmen" name="unternehmen" autoComplete="organization" maxLength={200} required />
          <label htmlFor="rechtsform">Rechtsform</label>
          <select id="rechtsform" name="rechtsform" required defaultValue="">
            <option value="" disabled>
              Bitte wählen …
            </option>
            {RECHTSFORMEN.map((r) => (
              <option key={r.wert} value={r.wert}>
                {r.name}
              </option>
            ))}
          </select>
          <div className="paar breit-schmal">
            <div>
              <label htmlFor="strasse">Strasse</label>
              <input id="strasse" name="strasse" autoComplete="address-line1" maxLength={200} required />
            </div>
            <div>
              <label htmlFor="strasseNr">Strasse Nr.</label>
              <input id="strasseNr" name="strasseNr" maxLength={20} required />
            </div>
          </div>
          <div className="paar schmal-breit">
            <div>
              <label htmlFor="plz">PLZ</label>
              <input
                id="plz" name="plz" autoComplete="postal-code" maxLength={12} required
                {...(land === "CH" ? { inputMode: "numeric" as const, pattern: "[0-9]{4}", title: "Vier Ziffern" } : {})}
              />
            </div>
            <div>
              <label htmlFor="ort">Ort</label>
              <input id="ort" name="ort" autoComplete="address-level2" maxLength={100} required />
            </div>
          </div>
          <label htmlFor="land">Land</label>
          <select id="land" name="land" autoComplete="country" value={land} onChange={(e) => setLand(e.target.value)} required>
            {liste.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
        </fieldset>
        <button disabled={laeuft}>Registrieren</button>
      </form>
      <p className="fehler" role="alert">
        {fehler}
      </p>
      <p className="hinweis">
        Schon ein Konto? <a href="/">Anmelden</a>
      </p>
    </main>
  );
}

/** Ziel des Links aus der Bestätigungsmail: /registrieren/bestaetigen#token=… */
export function EmailBestaetigen() {
  const [stand, setStand] = useState<"laeuft" | "ok" | "fehler">("laeuft");
  const [fehler, setFehler] = useState("");
  const gestartet = useRef(false);

  useEffect(() => {
    if (gestartet.current) return;
    gestartet.current = true;
    const token = new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
    // das Token nicht in der Adresszeile und im Verlauf stehen lassen
    window.history.replaceState(null, "", window.location.pathname);
    api.emailBestaetigen(token).then(
      () => setStand("ok"),
      (err: Error) => {
        setFehler(err.message);
        setStand("fehler");
      },
    );
  }, []);

  return (
    <main className="anmelden">
      {stand === "laeuft" && <p className="hinweis">E-Mail-Adresse wird bestätigt …</p>}
      {stand === "ok" && (
        <>
          <h1>E-Mail-Adresse bestätigt</h1>
          <p>Danke. Wir prüfen jetzt deine Registrierung. Sobald sie genehmigt ist, bekommst du eine E-Mail und kannst dich anmelden.</p>
        </>
      )}
      {stand === "fehler" && (
        <>
          <h1>Bestätigung nicht möglich</h1>
          <p className="fehler" role="alert">
            {fehler}
          </p>
          <p>
            Der Link gilt 24 Stunden und nur einmal. Hast du ihn schon geöffnet, ist deine Adresse bereits bestätigt. Sonst registriere dich bitte{" "}
            <a href="/registrieren">nochmals</a>.
          </p>
        </>
      )}
      <p className="hinweis">
        <a href="/">Zur Anmeldung</a>
      </p>
    </main>
  );
}
