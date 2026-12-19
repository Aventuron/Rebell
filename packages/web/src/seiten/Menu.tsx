import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, linkOptions, useLocation, useNavigate, useParams } from "@tanstack/react-router";
import { DropdownMenu } from "radix-ui";
import { api } from "../api.js";
import { Erfassung } from "./Journal.js";
import { ANSICHTEN, ANSICHT_TITEL, DICHTEN, DICHTE_TITEL, type Ansicht, type Dichte } from "../darstellung.js";
import { useDarstellung } from "./Darstellung.js";

/**
 * Menu-Führung (Sprint 4, Vorgabe Reto): links das Menu des gewählten Unternehmens, oben rechts das Menu des Kunden
 * (gilt für alle seine Unternehmen). Punkte ohne fertige Seite führen auf einen Platzhalter.
 */

/** Seiten, die es noch nicht gibt : Schlüssel in der Adresse, Bereich und Titel */
export const PLATZHALTER = {
  "debitoren-buchung": ["Debitoren", "Buchung erfassen"],
  "debitoren-offene-posten": ["Debitoren", "Offene Posten"],
  "debitoren-mahnlauf": ["Debitoren", "Mahnlauf"],
  "kreditoren-buchung": ["Kreditoren", "Buchung erfassen"],
  "kreditoren-offene-posten": ["Kreditoren", "Offene Posten"],
  "bank-belege-erfassen": ["Bank & Kasse", "Bankbelege erfassen"],
  "mwst-abrechnung": ["Mehrwertsteuer", "MwSt. Abrechnung"],
  "mwst-vergangene": ["Mehrwertsteuer", "Vergangene MwSt. Abrechnungen"],
  "mwst-umsatzabstimmung": ["Mehrwertsteuer", "MwSt. Umsatzabstimmung"],
  jahresrechnung: ["Berichtswesen", "Jahresrechnung"],
  debitorenbelege: ["Dokumentenarchiv", "Debitorenbelege"],
  kreditorenbelege: ["Dokumentenarchiv", "Kreditorenbelege"],
  bankbelege: ["Dokumentenarchiv", "Bankbelege"],
} as const satisfies Record<string, readonly [string, string]>;
type PlatzhalterSeite = keyof typeof PLATZHALTER;

const GLOBAL = { abo: "Abo", zahlungsmethoden: "Zahlungsmethoden" } as const;

const platz = (u: string, seite: PlatzhalterSeite) => ({ id: seite as string, titel: PLATZHALTER[seite][1], ziel: linkOptions({ to: "/u/$u/bald/$seite", params: { u, seite } }) });
const bericht = (u: string, art: string, titel: string) => ({ id: art, titel, ziel: linkOptions({ to: "/u/$u/berichte/$art", params: { u, art } }) });

/**
 * Sprint 12: Was das Unternehmen nicht führt, zeigt das Menu nicht. «debitoren», «kreditoren» und «kostenstellen» sind
 * die Schalter unter Einstellungen › Unternehmen; «mwst» gilt, wenn eine MWST-Methode gewählt ist (effektiv oder Saldo).
 */
export type Schalter = "debitoren" | "kreditoren" | "mwst" | "kostenstellen";
interface Punkt {
  id: string;
  titel: string;
  wenn?: Schalter;
  /** nur für Inhaber des Unternehmens */
  nurInhaber?: boolean;
  ziel: { to: string; params: Record<string, string> };
}
interface Gruppe {
  titel: string;
  nurInhaber?: boolean;
  wenn?: Schalter;
  punkte: Punkt[];
}

/** Die Schalter eines Unternehmens, wie das Menu sie braucht */
export function schalterVon(firma: { debitoren_aktiv?: boolean; kreditoren_aktiv?: boolean; kostenstellen_aktiv?: boolean; mwst_methode?: string } | undefined): Record<Schalter, boolean> {
  return {
    debitoren: firma?.debitoren_aktiv === true,
    kreditoren: firma?.kreditoren_aktiv === true,
    kostenstellen: firma?.kostenstellen_aktiv === true,
    mwst: firma?.mwst_methode === "effektiv" || firma?.mwst_methode === "saldo",
  };
}

/**
 * Aufbau des Unternehmens-Menus; «nurInhaber» zeigt die Gruppe nur Inhabern des Unternehmens.
 * Jeder Punkt hat einen festen Schlüssel «id» (klein, Ziffern, Bindestrich; nie ändern, er steht bei den Favoriten
 * der Benutzer). Ein neuer Punkt hier bekommt Stern und Favoriten-Eintrag von selbst.
 */
function gruppen(u: string): Gruppe[] {
  return [
    {
      titel: "Hauptbuch",
      punkte: [
        { id: "journal", titel: "Journal", ziel: linkOptions({ to: "/u/$u/journal", params: { u } }) },
        { id: "buchung-erfassen", titel: "Buchung erfassen einfach", ziel: linkOptions({ to: "/u/$u/buchung-erfassen", params: { u } }) },
        { id: "buchung-erfassen-erweitert", titel: "Buchung erfassen erweitert", ziel: linkOptions({ to: "/u/$u/buchung-erfassen-erweitert", params: { u } }) },
      ],
    },
    { titel: "Debitoren", wenn: "debitoren", punkte: [platz(u, "debitoren-buchung"), platz(u, "debitoren-offene-posten"), platz(u, "debitoren-mahnlauf")] },
    { titel: "Kreditoren", wenn: "kreditoren", punkte: [
        // Schlüssel aus Sprint 10 (damals Platzhalter) bleibt, damit gesetzte Favoriten gültig bleiben
        { id: "kreditoren-buchung", titel: "Buchung erfassen", ziel: linkOptions({ to: "/u/$u/kreditoren/rechnungen", params: { u } }) },
        platz(u, "kreditoren-offene-posten"),
      ] },
    { titel: "Bank & Kasse", punkte: [platz(u, "bank-belege-erfassen")] },
    { titel: "Mehrwertsteuer", wenn: "mwst", punkte: [platz(u, "mwst-abrechnung"), platz(u, "mwst-vergangene"), platz(u, "mwst-umsatzabstimmung")] },
    {
      titel: "Berichtswesen",
      punkte: [bericht(u, "bilanz", "Bilanz"), bericht(u, "erfolgsrechnung", "Erfolgsrechnung"), bericht(u, "saldenliste", "Saldenliste"), { id: "kontoauszug", titel: "Kontoauszug", ziel: linkOptions({ to: "/u/$u/berichte/kontoauszug", params: { u } }) }, platz(u, "jahresrechnung")],
    },
    {
      titel: "Dokumentenarchiv",
      punkte: [{ id: "hauptbuchbelege", titel: "Hauptbuchbelege", ziel: linkOptions({ to: "/u/$u/archiv", params: { u } }) }, { ...platz(u, "debitorenbelege"), wenn: "debitoren" }, { ...platz(u, "kreditorenbelege"), wenn: "kreditoren" }, platz(u, "bankbelege")],
    },
    {
      titel: "Stammdaten",
      // Sprint 13: Geschäftspartner pflegen auch Buchhalter (Lesende sehen die Liste); die übrigen Stammdaten nur Inhaber
      punkte: [
        { id: "einstellungen-kontenplan", titel: "Kontenplan", nurInhaber: true, ziel: linkOptions({ to: "/u/$u/kontenplan", params: { u } }) },
        // Schlüssel aus Sprint 10 (damals Platzhalter) bleibt, damit gesetzte Favoriten gültig bleiben
        { id: "stammdaten-mwst", titel: "Mehrwertsteuer", wenn: "mwst", nurInhaber: true, ziel: linkOptions({ to: "/u/$u/mehrwertsteuer", params: { u } }) },
        { id: "stammdaten-geschaeftspartner", titel: "Geschäftspartner", ziel: linkOptions({ to: "/u/$u/geschaeftspartner", params: { u } }) },
        { id: "stammdaten-kostenstellen", titel: "Kostenstellen", wenn: "kostenstellen", nurInhaber: true, ziel: linkOptions({ to: "/u/$u/kostenstellen", params: { u } }) },
      ],
    },
    {
      titel: "Einstellungen",
      nurInhaber: true,
      punkte: [
        { id: "einstellungen-unternehmen", titel: "Unternehmen", ziel: linkOptions({ to: "/u/$u/einstellungen", params: { u } }) },
        { id: "datenuebernahme", titel: "Datenübernahme", ziel: linkOptions({ to: "/u/$u/uebernahme", params: { u } }) },
      ],
    },
  ];
}

/** Adresse eines Menupunkts, um die Gruppe der gerade offenen Seite zu finden */
const adresse = (ziel: { to: string; params: Record<string, string> }) => ziel.to.replace(/\$(\w+)/g, (_, n: string) => encodeURIComponent(ziel.params[n] ?? ""));

/**
 * Senkrechtes Menu links: alles, was das gewählte Unternehmen betrifft. Eigener Scroll-Bereich; die Gruppen sind
 * zugeklappt, offen ist nur die Gruppe der gerade gezeigten Seite und was der Benutzer selbst aufklappt.
 */
export function UnternehmensMenu({ u, offen: menuOffen = false }: { u: string; offen?: boolean }) {
  const unternehmen = useQuery({ queryKey: ["unternehmen"], queryFn: api.unternehmen });
  const firma = unternehmen.data?.find((x) => x.id === u);
  const inhaber = firma?.inhaber === true;
  // Debitoren, Kreditoren, Mehrwertsteuer und Kostenstellen erscheinen nur, wenn das Unternehmen sie führt
  const an = schalterVon(firma);
  const pfad = useLocation({ select: (l) => l.pathname });
  const alle = gruppen(u);
  const aktiv = alle.find((g) => g.punkte.some((p) => adresse(p.ziel) === pfad))?.titel;
  const [offen, setOffen] = useState<ReadonlySet<string>>(() => new Set(aktiv ? [aktiv] : []));
  useEffect(() => {
    if (aktiv) setOffen((alt) => (alt.has(aktiv) ? alt : new Set(alt).add(aktiv)));
  }, [aktiv]);
  const umschalten = (titel: string, auf: boolean) =>
    setOffen((alt) => {
      if (alt.has(titel) === auf) return alt;
      const neu = new Set(alt);
      if (auf) neu.add(titel);
      else neu.delete(titel);
      return neu;
    });
  // Favoriten des Benutzers (Stern neben jedem Punkt), gleich für alle seine Unternehmen
  const qc = useQueryClient();
  const favoriten = useQuery({ queryKey: ["favoriten"], queryFn: api.favoriten });
  const stern = useMutation({
    mutationFn: (v: { id: string; an: boolean }) => api.favoritSetzen(v.id, v.an),
    onSuccess: (liste) => qc.setQueryData(["favoriten"], liste),
  });
  const sichtbar = alle
    .filter((g) => (!g.nurInhaber || inhaber) && (!g.wenn || an[g.wenn]))
    .map((g) => ({ ...g, punkte: g.punkte.filter((p) => (!p.wenn || an[p.wenn]) && (!p.nurInhaber || inhaber)) }))
    .filter((g) => g.punkte.length > 0);
  const gewaehlt = new Set(favoriten.data ?? []);
  const punkte = sichtbar.flatMap((g) => g.punkte.map((p) => ({ ...p, gruppe: g.titel })));
  const mehrfach = new Set(punkte.filter((p) => punkte.some((q) => q !== p && q.titel === p.titel)).map((p) => p.titel));
  const Stern = ({ id, name }: { id: string; name: string }) => (
    <button
      type="button"
      className="stern"
      aria-pressed={gewaehlt.has(id)}
      aria-label={`Favorit: ${name}`}
      title={gewaehlt.has(id) ? "Aus den Favoriten entfernen" : "Zu den Favoriten"}
      disabled={!favoriten.isSuccess || stern.isPending}
      onClick={() => stern.mutate({ id, an: !gewaehlt.has(id) })}
    >
      {gewaehlt.has(id) ? "★" : "☆"}
    </button>
  );
  const eigene = punkte.filter((p) => gewaehlt.has(p.id));
  return (
    <nav id="unternehmens-menu" className={menuOffen ? "seitenmenu offen" : "seitenmenu"} aria-label="Unternehmens-Menu">
      <Link to="/u/$u/home" params={{ u }} className="home">
        Home
      </Link>
      <details open={offen.has("Favoriten")} onToggle={(e) => umschalten("Favoriten", e.currentTarget.open)}>
        <summary>Favoriten</summary>
        {eigene.length === 0 ? (
          <p className="hinweis leer">Noch keine Favoriten. Wähle sie mit dem Stern neben einem Menupunkt.</p>
        ) : (
          <ul aria-label="Favoriten">
            {eigene.map((p) => {
              const name = mehrfach.has(p.titel) ? `${p.titel} (${p.gruppe})` : p.titel;
              return (
                <li key={p.id}>
                  <Link {...p.ziel}>{name}</Link>
                  <Stern id={p.id} name={name} />
                </li>
              );
            })}
          </ul>
        )}
      </details>
      {sichtbar.map((g) => (
        <details key={g.titel} open={offen.has(g.titel)} onToggle={(e) => umschalten(g.titel, e.currentTarget.open)}>
          <summary>{g.titel}</summary>
          <ul aria-label={g.titel}>
            {g.punkte.map((p) => (
              <li key={p.id}>
                <Link {...p.ziel}>{p.titel}</Link>
                <Stern id={p.id} name={mehrfach.has(p.titel) ? `${p.titel} (${g.titel})` : p.titel} />
              </li>
            ))}
          </ul>
        </details>
      ))}
    </nav>
  );
}

/** Waagrechtes Menu oben rechts, von links: Super-Admin, globale Einstellungen des Kunden (nur Inhaber), ganz rechts der Benutzer */
export function KundenMenu({ name }: { name: string }) {
  const unternehmen = useQuery({ queryKey: ["unternehmen"], queryFn: api.unternehmen });
  const admin = useQuery({ queryKey: ["admin", "ich"], queryFn: api.adminIch });
  const qc = useQueryClient();
  const navigate = useNavigate();
  const abmelden = useMutation({
    mutationFn: api.abmelden,
    onSuccess: () => {
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "sitzung" });
      qc.setQueryData(["sitzung"], null);
      // zurück auf die Startseite, damit die nächste Anmeldung nicht auf der Seite der vorherigen Person landet
      void navigate({ to: "/" });
    },
  });
  const kundenAdmin = unternehmen.data?.some((x) => x.inhaber) === true;
  const { darstellung, waehlen } = useDarstellung();
  const punkt = (
    <span className="punkt" aria-hidden="true">
      <DropdownMenu.ItemIndicator>●</DropdownMenu.ItemIndicator>
    </span>
  );
  return (
    <nav className="kundenmenu" aria-label="Kunden-Menu">
      {admin.data?.superAdmin && <Link to="/admin">Super-Admin</Link>}
      {kundenAdmin && (
        <DropdownMenu.Root>
          <DropdownMenu.Trigger className="menuknopf">Globale Einstellungen ▾</DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content className="aufklappmenu" align="end" sideOffset={4}>
              {Object.entries(GLOBAL).map(([seite, titel]) => (
                <DropdownMenu.Item asChild key={seite}>
                  <Link to="/global/$seite" params={{ seite }}>
                    {titel}
                  </Link>
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      )}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger className="menuknopf">{name} ▾</DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="aufklappmenu" align="end" sideOffset={4}>
            <DropdownMenu.Item asChild>
              <Link to="/profil">Profil</Link>
            </DropdownMenu.Item>
            <DropdownMenu.Item asChild>
              <Link to="/sicherheit">Sicherheit</Link>
            </DropdownMenu.Item>
            <DropdownMenu.Separator className="trenner" />
            <DropdownMenu.Label className="gruppentitel">Ansicht</DropdownMenu.Label>
            <DropdownMenu.RadioGroup value={darstellung.ansicht} onValueChange={(v) => waehlen({ ansicht: v as Ansicht })}>
              {ANSICHTEN.map((a) => (
                <DropdownMenu.RadioItem key={a} value={a} onSelect={(e) => e.preventDefault()}>
                  {punkt}
                  {ANSICHT_TITEL[a]}
                </DropdownMenu.RadioItem>
              ))}
            </DropdownMenu.RadioGroup>
            <DropdownMenu.Label className="gruppentitel">Dichte</DropdownMenu.Label>
            <DropdownMenu.RadioGroup value={darstellung.dichte} onValueChange={(v) => waehlen({ dichte: v as Dichte })}>
              {DICHTEN.map((d) => (
                <DropdownMenu.RadioItem key={d} value={d} onSelect={(e) => e.preventDefault()}>
                  {punkt}
                  {DICHTE_TITEL[d]}
                </DropdownMenu.RadioItem>
              ))}
            </DropdownMenu.RadioGroup>
            <DropdownMenu.Separator className="trenner" />
            <DropdownMenu.Item onSelect={() => abmelden.mutate()}>Abmelden</DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </nav>
  );
}

function Bald({ bereich, titel }: { bereich: string; titel: string }) {
  return (
    <>
      <p className="hinweis brotkrumen">{bereich}</p>
      <h1>{titel}</h1>
      <p className="hinweis">Platzhalter: Diese Seite ist noch nicht gebaut. Sie folgt in einem späteren Sprint.</p>
    </>
  );
}

/** Platzhalter für einen Punkt des Unternehmens-Menus */
export function Platzhalter() {
  const { seite } = useParams({ from: "/u/$u/bald/$seite" });
  const eintrag = (PLATZHALTER as Record<string, readonly [string, string]>)[seite];
  if (!eintrag) return <p className="fehler">Diese Seite gibt es nicht.</p>;
  return <Bald bereich={eintrag[0]} titel={eintrag[1]} />;
}

/** Platzhalter für die globalen Einstellungen des Kunden (Abo, Zahlungsmethoden) */
export function GlobalPlatzhalter() {
  const { seite } = useParams({ from: "/global/$seite" });
  const titel = (GLOBAL as Record<string, string>)[seite];
  if (!titel) return <p className="fehler">Diese Seite gibt es nicht.</p>;
  return <Bald bereich="Globale Einstellungen" titel={titel} />;
}

/** Home des Unternehmens: vorerst nur Name und Platzhalter */
export function Home() {
  const { u } = useParams({ from: "/u/$u/home" });
  const unternehmen = useQuery({ queryKey: ["unternehmen"], queryFn: api.unternehmen });
  return (
    <>
      <h1>{unternehmen.data?.find((x) => x.id === u)?.name ?? "Home"}</h1>
      <p className="hinweis">Platzhalter: Die Übersicht des Unternehmens ist noch nicht gebaut. Sie folgt in einem späteren Sprint.</p>
    </>
  );
}

/** Hauptbuch › Buchung erfassen einfach: eine Zeile Soll an Haben (Sprint 14: das Journal erfasst nicht mehr) */
export function BuchungErfassen() {
  const { u } = useParams({ from: "/u/$u/buchung-erfassen" });
  return (
    <>
      <p className="hinweis brotkrumen">Hauptbuch</p>
      <h1>Buchung erfassen einfach</h1>
      <Erfassung u={u} />
      <p className="hinweis">
        Die Buchung wird als Entwurf gespeichert und erscheint im{" "}
        <Link to="/u/$u/journal" params={{ u }}>
          Journal
        </Link>
        .
      </p>
    </>
  );
}
