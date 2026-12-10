import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, useLocation, useNavigate, useParams } from "@tanstack/react-router";
import { api, ApiFehler } from "../api.js";
import { Einrichten } from "./Einrichten.js";

/** Rahmen: Anmeldung prüfen, Unternehmenswahl und Navigation */
export function Rahmen() {
  const sitzung = useQuery({ queryKey: ["sitzung"], queryFn: api.sitzung });
  // Registrieren und der Link aus der Bestätigungsmail brauchen keine Anmeldung (F11)
  const pfad = useLocation({ select: (l) => l.pathname });
  if (pfad === "/registrieren" || pfad.startsWith("/registrieren/") || pfad === "/passwort-vergessen" || pfad === "/passwort-neu") return <Outlet />;
  if (sitzung.isPending) return <p className="hinweis">Laden …</p>;
  if (sitzung.isError) return <p className="fehler">{sitzung.error.message}</p>;
  if (!sitzung.data) return <Anmelden />;
  return <Angemeldet name={sitzung.data.user.name} pfad={pfad} />;
}

function Angemeldet({ name, pfad }: { name: string; pfad: string }) {
  // Nach der Registrierung zuerst das Unternehmen einrichten (F11), egal auf welcher Seite die Person gerade steht;
  // nur «Sicherheit» bleibt erreichbar.
  const unternehmen = useQuery({ queryKey: ["unternehmen"], queryFn: api.unternehmen });
  const neu = pfad === "/sicherheit" ? undefined : unternehmen.data?.find((x) => x.eingerichtet === false);
  return (
    <>
      <Kopf name={name} />
      <main>{neu ? <Einrichten unternehmen={neu} /> : <Outlet />}</main>
    </>
  );
}

function Kopf({ name }: { name: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const params = useParams({ strict: false }) as { u?: string };
  const unternehmen = useQuery({ queryKey: ["unternehmen"], queryFn: api.unternehmen });
  const admin = useQuery({ queryKey: ["admin", "ich"], queryFn: api.adminIch });
  const abmelden = useMutation({
    mutationFn: api.abmelden,
    onSuccess: () => {
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "sitzung" });
      qc.setQueryData(["sitzung"], null);
      // zurück auf die Startseite, damit die nächste Anmeldung nicht auf der Seite der vorherigen Person landet
      void navigate({ to: "/" });
    },
  });
  return (
    <header>
      <strong>Rebell</strong>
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
      <nav>
        {params.u && (
          <Link to="/u/$u/journal" params={{ u: params.u }}>
            Journal
          </Link>
        )}
        {params.u && (
          <Link to="/u/$u/berichte" params={{ u: params.u }}>
            Berichte
          </Link>
        )}
        {params.u && (
          <Link to="/u/$u/archiv" params={{ u: params.u }}>
            Archiv
          </Link>
        )}
        {params.u && (
          <Link to="/u/$u/uebernahme" params={{ u: params.u }}>
            Übernahme
          </Link>
        )}
        {params.u && (
          <Link to="/u/$u/einstellungen" params={{ u: params.u }}>
            Einstellungen
          </Link>
        )}
        <Link to="/sicherheit">Sicherheit</Link>
        {admin.data?.superAdmin && <Link to="/admin">Super-Admin</Link>}
      </nav>
      <span className="wer">{name}</span>
      <button type="button" className="zweit" onClick={() => abmelden.mutate()}>
        Abmelden
      </button>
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
