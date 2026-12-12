import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, useLocation, useNavigate, useParams } from "@tanstack/react-router";
import { api, ApiFehler } from "../api.js";
import { Einrichten } from "./Einrichten.js";
import { KundenMenu, UnternehmensMenu } from "./Menu.js";
import { Kurzbefehle, useDarstellung } from "./Darstellung.js";

/** Rahmen: Anmeldung prüfen, Unternehmenswahl und Navigation */
export function Rahmen() {
  const sitzung = useQuery({ queryKey: ["sitzung"], queryFn: api.sitzung });
  // Registrieren und der Link aus der Bestätigungsmail brauchen keine Anmeldung (F11)
  const pfad = useLocation({ select: (l) => l.pathname });
  if (pfad === "/registrieren" || pfad.startsWith("/registrieren/") || pfad === "/passwort-vergessen" || pfad === "/passwort-neu" || pfad === "/profil/email-bestaetigen") return <Outlet />;
  if (sitzung.isPending) return <p className="hinweis">Laden …</p>;
  if (sitzung.isError) return <p className="fehler">{sitzung.error.message}</p>;
  if (!sitzung.data) return <Anmelden />;
  return <Angemeldet name={sitzung.data.user.name} pfad={pfad} />;
}

function Angemeldet({ name, pfad }: { name: string; pfad: string }) {
  // Nach der Registrierung zuerst das Unternehmen einrichten (F11), egal auf welcher Seite die Person gerade steht;
  // nur «Sicherheit» bleibt erreichbar.
  const unternehmen = useQuery({ queryKey: ["unternehmen"], queryFn: api.unternehmen });
  const { u } = useParams({ strict: false }) as { u?: string };
  const neu = pfad === "/sicherheit" || pfad === "/profil" ? undefined : unternehmen.data?.find((x) => x.eingerichtet === false);
  // die im Profil gespeicherte Ansicht und Dichte gelten, sobald die Person angemeldet ist
  useDarstellung();
  // Tablet: das Menu links ist eingeklappt und öffnet über den Knopf im Kopf; ein Seitenwechsel schliesst es wieder
  const [menuOffen, setMenuOffen] = useState(false);
  useEffect(() => setMenuOffen(false), [pfad]);
  const mitMenu = Boolean(u && !neu);
  return (
    <>
      <Kopf name={name} menu={mitMenu ? { offen: menuOffen, umschalten: () => setMenuOffen((x) => !x) } : undefined} />
      <div className="gestell">
        {u && !neu && <UnternehmensMenu u={u} offen={menuOffen} />}
        <main>{neu ? <Einrichten unternehmen={neu} /> : <Outlet />}</main>
      </div>
      {u && !neu && <Kurzbefehle u={u} inhaber={unternehmen.data?.find((x) => x.id === u)?.inhaber === true} />}
    </>
  );
}

function Kopf({ name, menu }: { name: string; menu?: { offen: boolean; umschalten: () => void } | undefined }) {
  const navigate = useNavigate();
  const params = useParams({ strict: false }) as { u?: string };
  const unternehmen = useQuery({ queryKey: ["unternehmen"], queryFn: api.unternehmen });
  return (
    <header>
      {menu && (
        <button type="button" className="menuschalter" aria-expanded={menu.offen} aria-controls="unternehmens-menu" onClick={menu.umschalten}>
          Menu
        </button>
      )}
      <Link to="/" className="wortmarke" aria-label="Rebell, zur Startseite">
        rebell
      </Link>
      <label className="unternehmenswahl">
        <span className="unsichtbar">Unternehmen</span>
        <select
          value={params.u ?? ""}
          onChange={(e) => e.target.value && void navigate({ to: "/u/$u/journal", params: { u: e.target.value } })}
        >
          <option value="">Unternehmen wählen …</option>
          {unternehmen.data?.filter((x) => x.eingerichtet !== false).map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
      <KundenMenu name={name} />
    </header>
  );
}

function Anmelden() {
  const qc = useQueryClient();
  const [schritt, setSchritt] = useState<"passwort" | "code">("passwort");
  const [fehler, setFehler] = useState("");
  const [laeuft, setLaeuft] = useState(false);

  const fertig = () => qc.invalidateQueries({ queryKey: ["sitzung"] });

  async function passwort(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setFehler("");
    setLaeuft(true);
    const email = String(f.get("email"));
    const pw = String(f.get("passwort"));
    try {
      const r = await api.anmelden(email, pw);
      if (r.twoFactorRedirect) setSchritt("code");
      else await fertig();
    } catch (err) {
      // Registriert, aber noch nicht aktiv? Dann sagen, was fehlt (F11 AK3)
      const stand = await api.registrierungStand(email, pw).catch(() => null);
      if (stand?.status === "email_unbestaetigt") setFehler("E-Mail noch nicht bestätigt: Bitte öffne den Link in der E-Mail, die wir dir gesendet haben.");
      else if (stand?.status === "wartet_auf_genehmigung") setFehler("Wartet auf Genehmigung: Deine Registrierung wird geprüft. Du bekommst eine E-Mail, sobald dein Konto freigeschaltet ist.");
      else setFehler(err instanceof ApiFehler && err.status === 401 ? "E-Mail-Adresse oder Passwort ist falsch." : (err as Error).message);
    } finally {
      setLaeuft(false);
    }
  }

  async function code(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setFehler("");
    try {
      await api.codeBestaetigen(String(f.get("code")));
      await fertig();
    } catch (err) {
      setFehler((err as Error).message);
    }
  }

  return (
    <main className="anmelden">
      <span className="wortmarke" aria-hidden="true">
        rebell
      </span>
      <h1>Bei Rebell anmelden</h1>
      {schritt === "passwort" ? (
        <form onSubmit={passwort}>
          <label htmlFor="email">E-Mail</label>
          <input id="email" name="email" type="email" autoComplete="username" required autoFocus />
          <label htmlFor="passwort">Passwort</label>
          <input id="passwort" name="passwort" type="password" autoComplete="current-password" required />
          <button disabled={laeuft}>Anmelden</button>
        </form>
      ) : (
        <form onSubmit={code}>
          <label htmlFor="code">Code aus der Authenticator-App</label>
          <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required autoFocus />
          <button>Bestätigen</button>
        </form>
      )}
      <p className="fehler" role="alert">
        {fehler}
      </p>
      <p className="hinweis">
        <Link to="/passwort-vergessen">Passwort vergessen?</Link>
      </p>
      <p className="hinweis">
        Noch kein Konto? <Link to="/registrieren">Registrieren</Link>
      </p>
    </main>
  );
}
