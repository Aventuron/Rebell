import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { Rahmen } from "./seiten/Rahmen.js";
import { Start } from "./seiten/Start.js";
import { Journal } from "./seiten/Journal.js";
import { BuchungSeite } from "./seiten/Buchung.js";
import { Sicherheit } from "./seiten/Sicherheit.js";
import { Einstellungen } from "./seiten/Einstellungen.js";
import { Kontenplan } from "./seiten/Kontenplan.js";
import { Mehrwertsteuer } from "./seiten/Mehrwertsteuer.js";
import { Geschaeftspartner } from "./seiten/Geschaeftspartner.js";
import { Kostenstellen } from "./seiten/Kostenstellen.js";
import { Berichte } from "./seiten/Berichte.js";
import { Archiv } from "./seiten/Belege.js";
import { Uebernahme } from "./seiten/Uebernahme.js";
import { EmailBestaetigen, Registrieren } from "./seiten/Registrieren.js";
import { Admin } from "./seiten/Admin.js";
import { BuchungErweitert } from "./seiten/BuchungErweitert.js";
import { BuchungErfassen, GlobalPlatzhalter, Home, Platzhalter } from "./seiten/Menu.js";
import { EmailWechselBestaetigen, Profil } from "./seiten/Profil.js";
import { PasswortNeu, PasswortVergessen } from "./seiten/Passwort.js";

const wurzel = createRootRoute({ component: Rahmen });

const start = createRoute({ getParentRoute: () => wurzel, path: "/", component: Start });
const journal = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/journal", component: Journal });
const buchung = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/buchungen/$b", component: BuchungSeite });
const einstellungen = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/einstellungen", component: Einstellungen });
const kontenplan = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/kontenplan", component: Kontenplan });
const mehrwertsteuer = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/mehrwertsteuer", component: Mehrwertsteuer });
const geschaeftspartner = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/geschaeftspartner", component: Geschaeftspartner });
const kostenstellen = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/kostenstellen", component: Kostenstellen });
const berichte = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/berichte/$art", component: Berichte });
const archiv = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/archiv", component: Archiv });
const uebernahme = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/uebernahme", component: Uebernahme });
const home = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/home", component: Home });
const buchungErfassen = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/buchung-erfassen", component: BuchungErfassen });
const buchungErweitert = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/buchung-erfassen-erweitert", component: BuchungErweitert });
const platzhalter = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/bald/$seite", component: Platzhalter });
const global = createRoute({ getParentRoute: () => wurzel, path: "/global/$seite", component: GlobalPlatzhalter });
const sicherheit = createRoute({ getParentRoute: () => wurzel, path: "/sicherheit", component: Sicherheit });

const profil = createRoute({ getParentRoute: () => wurzel, path: "/profil", component: Profil });
const emailWechsel = createRoute({ getParentRoute: () => wurzel, path: "/profil/email-bestaetigen", component: EmailWechselBestaetigen });

const registrieren = createRoute({ getParentRoute: () => wurzel, path: "/registrieren", component: Registrieren });
const emailBestaetigen = createRoute({ getParentRoute: () => wurzel, path: "/registrieren/bestaetigen", component: EmailBestaetigen });
const passwortVergessen = createRoute({ getParentRoute: () => wurzel, path: "/passwort-vergessen", component: PasswortVergessen });
const passwortNeu = createRoute({ getParentRoute: () => wurzel, path: "/passwort-neu", component: PasswortNeu });
const admin = createRoute({ getParentRoute: () => wurzel, path: "/admin", component: Admin });

export const router = createRouter({ routeTree: wurzel.addChildren([start, home, buchungErfassen, buchungErweitert, platzhalter, global, journal, buchung, berichte, archiv, uebernahme, einstellungen, kontenplan, mehrwertsteuer, geschaeftspartner, kostenstellen, sicherheit, profil, emailWechsel, registrieren, emailBestaetigen, passwortVergessen, passwortNeu, admin]) });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
