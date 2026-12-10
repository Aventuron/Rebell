import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { api } from "../api.js";

/** Zwei-Faktor (TOTP) einschalten: Passwort, QR-Code scannen, Code bestätigen (F6 AK4) */
export function Sicherheit() {
  const qc = useQueryClient();
  const sitzung = useQuery({ queryKey: ["sitzung"], queryFn: api.sitzung });
  const [schritt, setSchritt] = useState<"start" | "scannen" | "fertig">("start");
  const [uri, setUri] = useState("");
  const [qr, setQr] = useState("");
  const [ersatz, setErsatz] = useState<string[]>([]);
  const [fehler, setFehler] = useState("");

  useEffect(() => {
    if (uri) void QRCode.toDataURL(uri, { margin: 1, width: 200 }).then(setQr);
  }, [uri]);

  const eingeschaltet = !!sitzung.data?.user.twoFactorEnabled;

  async function einschalten(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFehler("");
    try {
      const r = await api.zweiFaktorEinschalten(String(new FormData(e.currentTarget).get("passwort")));
      setUri(r.totpURI);
      setErsatz(r.backupCodes);
      setSchritt("scannen");
    } catch (err) {
      setFehler((err as Error).message);
    }
  }

  async function bestaetigen(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFehler("");
    try {
      await api.codeBestaetigen(String(new FormData(e.currentTarget).get("code")));
      setSchritt("fertig");
      await qc.invalidateQueries({ queryKey: ["sitzung"] });
    } catch (err) {
      setFehler((err as Error).message);
    }
  }

  async function ausschalten(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFehler("");
    try {
      await api.zweiFaktorAusschalten(String(new FormData(e.currentTarget).get("passwort")));
      setSchritt("start");
      await qc.invalidateQueries({ queryKey: ["sitzung"] });
    } catch (err) {
      setFehler((err as Error).message);
    }
  }

  const geheimnis = uri ? (new URL(uri).searchParams.get("secret") ?? "") : "";

  return (
    <>
      <h1>Sicherheit</h1>
      <h2>Zwei-Faktor-Anmeldung</h2>
      {schritt === "scannen" ? (
        <>
          <p>Scanne den QR-Code mit deiner Authenticator-App (z. B. Microsoft Authenticator, 1Password) und gib den angezeigten Code ein.</p>
          {qr && <img src={qr} alt="QR-Code für die Authenticator-App" width={200} height={200} />}
          <p>
            Ohne Kamera: Schlüssel <code data-testid="geheimnis">{geheimnis}</code>
          </p>
          <p>Ersatzcodes, falls das Telefon fehlt (einmal verwendbar, sicher aufbewahren):</p>
          <ul className="ersatzcodes">
            {ersatz.map((c) => (
              <li key={c}>
                <code>{c}</code>
              </li>
            ))}
          </ul>
          <form onSubmit={bestaetigen}>
            <label htmlFor="code">Code aus der App</label>
            <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required autoFocus />
            <button>Bestätigen und einschalten</button>
          </form>
        </>
      ) : eingeschaltet || schritt === "fertig" ? (
        <>
          <p className="ok" role="status">
            Zwei-Faktor ist eingeschaltet. Bei der Anmeldung fragt Rebell nach dem Code aus der App.
          </p>
          <form onSubmit={ausschalten}>
            <label htmlFor="pw-aus">Ausschalten mit Passwort</label>
            <input id="pw-aus" name="passwort" type="password" autoComplete="current-password" required />
            <button className="zweit">Ausschalten</button>
          </form>
        </>
      ) : (
        <>
          <p>Zwei-Faktor ist ausgeschaltet. Mit Zwei-Faktor braucht die Anmeldung neben dem Passwort einen Code aus einer App auf deinem Telefon.</p>
          <form onSubmit={einschalten}>
            <label htmlFor="pw-ein">Passwort zur Bestätigung</label>
            <input id="pw-ein" name="passwort" type="password" autoComplete="current-password" required />
            <button>Zwei-Faktor einschalten</button>
          </form>
        </>
      )}
      <p className="fehler" role="alert">
        {fehler}
      </p>
    </>
  );
}
