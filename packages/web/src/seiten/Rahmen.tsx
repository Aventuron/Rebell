import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, useNavigate, useParams } from "@tanstack/react-router";
import { api } from "../api.js";

/** Rahmen: Anmeldung prüfen, Unternehmenswahl und Navigation */
export function Rahmen() {
  const sitzung = useQuery({ queryKey: ["sitzung"], queryFn: api.sitzung });
  if (sitzung.isPending) return <p className="hinweis">Laden …</p>;
  if (sitzung.isError) return <p className="fehler">{sitzung.error.message}</p>;
  if (!sitzung.data) return <Anmelden />;
  return (
    <>
      <Kopf name={sitzung.data.user.name} />
      <main>
        <Outlet />
      </main>
    </>
  );
}

function Kopf({ name }: { name: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const params = useParams({ strict: false }) as { u?: string };
  const unternehmen = useQuery({ queryKey: ["unternehmen"], queryFn: api.unternehmen });
  const abmelden = useMutation({
    mutationFn: api.abmelden,
    onSuccess: () => {
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "sitzung" });
      qc.setQueryData(["sitzung"], null);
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
          {unternehmen.data?.map((x) => (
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
    try {
      const r = await api.anmelden(String(f.get("email")), String(f.get("passwort")));
      if (r.twoFactorRedirect) setSchritt("code");
      else await fertig();
    } catch (err) {
      setFehler((err as Error).message);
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
        Eingeladen, aber noch kein Konto? <a href="/anmelden">Konto anlegen</a>
      </p>
    </main>
  );
}
