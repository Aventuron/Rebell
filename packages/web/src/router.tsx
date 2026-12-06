import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { Rahmen } from "./seiten/Rahmen.js";
import { Start } from "./seiten/Start.js";
import { Journal } from "./seiten/Journal.js";
import { BuchungSeite } from "./seiten/Buchung.js";
import { Sicherheit } from "./seiten/Sicherheit.js";
import { Einstellungen } from "./seiten/Einstellungen.js";

const wurzel = createRootRoute({ component: Rahmen });

const start = createRoute({ getParentRoute: () => wurzel, path: "/", component: Start });
const journal = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/journal", component: Journal });
const buchung = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/buchungen/$b", component: BuchungSeite });
const einstellungen = createRoute({ getParentRoute: () => wurzel, path: "/u/$u/einstellungen", component: Einstellungen });
const sicherheit = createRoute({ getParentRoute: () => wurzel, path: "/sicherheit", component: Sicherheit });

export const router = createRouter({ routeTree: wurzel.addChildren([start, journal, buchung, einstellungen, sicherheit]) });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
