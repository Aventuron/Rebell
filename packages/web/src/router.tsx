import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { Rahmen } from "./seiten/Rahmen.js";
import { Start } from "./seiten/Start.js";
import { Journal } from "./seiten/Journal.js";
import { BuchungSeite } from "./seiten/Buchung.js";
import { Sicherheit } from "./seiten/Sicherheit.js";
import { Einstellungen } from "./seiten/Einstellungen.js";
import { Berichte } from "./seiten/Berichte.js";
import { Archiv } from "./seiten/Belege.js";
import { Uebernahme } from "./seiten/Uebernahme.js";
import { EmailBestaetigen, Registrieren } from "./seiten/Registrieren.js";
import { Admin } from "./seiten/Admin.js";
import { PasswortNeu, PasswortVergessen } from "./seiten/Passwort.js";

const wurzel = createRootRoute({ component: Rahmen });

const start = createRoute({ getParentRoute: () => wurzel, path: "/", component: Start });
const journal = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/journal", component: Journal });
const buchung = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/buchungen/$b", component: BuchungSeite });
const einstellungen = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/einstellungen", component: Einstellungen });
const berichte = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/berichte", component: Berichte });
const archiv = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/archiv", component: Archiv });
const uebernahme = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/uebernahme", component: Uebernahme });
const sicherheit = createRoute({ getParentRoute: () => wurzel, path: "/sicherheit", component: Sicherheit });

const registrieren = createRoute({ getParentRoute: () => wurzel, path: "/registrieren", component: Registrieren });
const emailBestaetigen = createRoute({ getParentRoute: () => wurzel, path: "/registrieren/bestaetigen", component: EmailBestaetigen });
const passwortVergessen = createRoute({ getParentRoute: () => wurzel, path: "/passwort-vergessen", component: PasswortVergessen });
const passwortNeu = createRoute({ getParentRoute: () => wurzel, path: "/passwort-neu", component: PasswortNeu });
const admin = createRoute({ getParentRoute: () => wurzel, path: "/admin", component: Admin });

export const router = createRouter({ routeTree: wurzel.addChildren([start, journal, buchung, berichte, archiv, uebernahme, einstellungen, sicherheit, registrieren, emailBestaetigen, passwortVergessen, passwortNeu, admin]) });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
