/**
 * Darstellung der Oberfläche (Sprint 8): Ansicht (Hell oder Retro) und Dichte (übersichtlich oder kompakt).
 * Die Wahl gehört zur Person und liegt in ihrem Profil (GET/PUT /v1/profil). Der Browser merkt sie sich zusätzlich,
 * damit auch die Seiten ohne Anmeldung (Anmelden, Registrieren) gleich richtig erscheinen.
 * Wirksam wird sie über zwei Attribute am <html>-Element; alle Farben, Schriften und Abstände hängen in stil.css daran.
 */
export const ANSICHTEN = ["system", "hell", "retro"] as const;
export type Ansicht = (typeof ANSICHTEN)[number];
export const DICHTEN = ["uebersichtlich", "kompakt"] as const;
export type Dichte = (typeof DICHTEN)[number];
export interface Darstellung {
  ansicht: Ansicht;
  dichte: Dichte;
}

export const ANSICHT_TITEL: Record<Ansicht, string> = { system: "Wie mein Gerät", hell: "Hell", retro: "Retro" };
export const DICHTE_TITEL: Record<Dichte, string> = { uebersichtlich: "Übersichtlich", kompakt: "Kompakt" };

export const STANDARD: Darstellung = { ansicht: "system", dichte: "uebersichtlich" };
const SCHLUESSEL = "rebell.darstellung";

const istAnsicht = (x: unknown): x is Ansicht => ANSICHTEN.includes(x as Ansicht);
const istDichte = (x: unknown): x is Dichte => DICHTEN.includes(x as Dichte);

/** Liest, was der Browser sich gemerkt hat; alles Unbekannte fällt auf den Standard zurück. */
export function lesen(text: string | null): Darstellung {
  try {
    const d = JSON.parse(text ?? "null") as Partial<Darstellung> | null;
    return { ansicht: istAnsicht(d?.ansicht) ? d.ansicht : STANDARD.ansicht, dichte: istDichte(d?.dichte) ? d.dichte : STANDARD.dichte };
  } catch {
    return STANDARD;
  }
}

/** «Wie mein Gerät»: ein helles Gerät zeigt Hell, ein dunkles Retro (Retro ersetzt den Dunkelmodus). */
export function wirksam(ansicht: Ansicht, geraetDunkel: boolean): "hell" | "retro" {
  return ansicht === "system" ? (geraetDunkel ? "retro" : "hell") : ansicht;
}

const dunkel = () => window.matchMedia("(prefers-color-scheme: dark)");
let aktuell: Darstellung = STANDARD;

function setzen() {
  const html = document.documentElement;
  html.dataset.ansicht = wirksam(aktuell.ansicht, dunkel().matches);
  html.dataset.dichte = aktuell.dichte;
}

/** Wendet die Darstellung an und merkt sie im Browser. */
export function anwenden(d: Darstellung) {
  aktuell = d;
  setzen();
  try {
    localStorage.setItem(SCHLUESSEL, JSON.stringify(d));
  } catch {
    // ohne Speicher (privater Modus) gilt die Wahl nur für diese Seite
  }
}

/** Beim Start: die gemerkte Wahl anwenden und dem Gerät folgen, wenn es zwischen hell und dunkel wechselt. */
export function starten() {
  let gemerkt: string | null = null;
  try {
    gemerkt = localStorage.getItem(SCHLUESSEL);
  } catch {
    // siehe oben
  }
  aktuell = lesen(gemerkt);
  setzen();
  dunkel().addEventListener("change", setzen);
}

/** Welche Ansicht gerade gezeigt wird (für die Kurzbefehle, die es nur in Retro gibt) */
export const gezeigt = () => document.documentElement.dataset.ansicht ?? "hell";
