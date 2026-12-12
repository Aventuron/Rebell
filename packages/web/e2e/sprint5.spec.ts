/**
 * Sprint 5 «Einstellung-Unternehmen» im Browser, gegen die echte API.
 * Baut auf f11.spec.ts auf (läuft danach, gleiche Testdatenbank): Anna Neukundin hat sich registriert, wurde genehmigt,
 * hat ihr Unternehmen eingerichtet und ein neues Passwort gesetzt. Geprüft wird: Alle Felder der Registrierung sind
 * sichtbar und änderbar, die Unternehmensfelder unter Einstellungen › Unternehmen, die persönlichen im Profil.
 */
import { expect, test, type Page } from "@playwright/test";
import { FARBSCHEMA } from "../playwright.config.js";

const EMAIL = "anna@neukundin.test";
const NEUE_EMAIL = "anna@neue-adresse.test";
const PASSWORT = "ein-ganz-neues-Passwort-2027";
const BILDER = process.env.E2E_BILDER;
let seite: Page;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  seite = await (await browser.newContext({ colorScheme: FARBSCHEMA, locale: "de-CH", timezoneId: "Europe/Zurich", viewport: { width: 1280, height: 900 } })).newPage();
  await seite.goto("/");
  await seite.getByLabel("E-Mail").fill(EMAIL);
  await seite.getByLabel("Passwort").fill(PASSWORT);
  await seite.getByRole("button", { name: "Anmelden" }).click();
  await expect(seite.getByRole("heading", { name: "Journal" })).toBeVisible();
});

test.afterAll(async () => {
  await seite.context().close();
});

const bild = async (name: string) => {
  if (BILDER) await seite.screenshot({ path: `${BILDER}/${name}.png`, fullPage: true });
};

async function einstellungen() {
  const nav = seite.getByRole("navigation", { name: "Unternehmens-Menu" });
  const g = nav.locator("details").filter({ has: seite.locator("summary", { hasText: /^Einstellungen$/ }) });
  if (!(await g.evaluate((d) => (d as HTMLDetailsElement).open))) await g.locator("summary").click();
  await g.getByRole("link", { name: "Unternehmen", exact: true }).click();
  await expect(seite.getByRole("heading", { level: 1, name: "Einstellungen" })).toBeVisible();
}

test("Einstellungen › Unternehmen zeigt alle Unternehmensfelder der Registrierung", async () => {
  await einstellungen();
  await expect(seite.getByLabel("Unternehmen", { exact: true }).last()).toHaveValue("Neukundin Treuhand GmbH");
  await expect(seite.getByLabel("Rechtsform")).toHaveValue("gmbh");
  await expect(seite.getByLabel("Strasse", { exact: true })).toHaveValue("Seestrasse");
  await expect(seite.getByLabel("Strasse Nr.")).toHaveValue("7");
  await expect(seite.getByLabel("PLZ")).toHaveValue("6300");
  await expect(seite.getByLabel("Ort", { exact: true })).toHaveValue("Zug");
  await expect(seite.getByLabel("Land")).toHaveValue("CH");
  // Wunsch Reto 12.12.2026: kein Hinweistext zur MWST-Methode auf der Seite
  await expect(seite.getByRole("main")).not.toContainText("lässt sich nur wechseln");
  await bild("1-einstellungen-unternehmen");
});

test("alle Felder sind änderbar, auch die Rechtsform; PLZ Schweiz vier Ziffern", async () => {
  const form = seite.locator("form.formular");
  await form.getByLabel("Unternehmen").fill("Neukundin Treuhand AG");
  await seite.getByLabel("Rechtsform").selectOption("ag");
  await seite.getByLabel("Strasse", { exact: true }).fill("Bahnhofplatz");
  await seite.getByLabel("Strasse Nr.").fill("3b");
  await seite.getByLabel("PLZ").fill("63000");
  await seite.getByLabel("Ort", { exact: true }).fill("Luzern");
  await seite.getByRole("button", { name: "Speichern" }).click();
  // der Browser hält die fünfstellige PLZ zurück
  await expect(seite.getByRole("status").filter({ hasText: "Gespeichert" })).toHaveCount(0);
  await seite.getByLabel("PLZ").fill("6003");
  await seite.getByRole("button", { name: "Speichern" }).click();
  await expect(seite.getByRole("status").filter({ hasText: "Gespeichert" })).toBeVisible();
  await seite.reload();
  await expect(form.getByLabel("Unternehmen")).toHaveValue("Neukundin Treuhand AG");
  await expect(seite.getByLabel("Rechtsform")).toHaveValue("ag");
  await expect(seite.getByLabel("Strasse", { exact: true })).toHaveValue("Bahnhofplatz");
  await expect(seite.getByLabel("Strasse Nr.")).toHaveValue("3b");
  await expect(seite.getByLabel("PLZ")).toHaveValue("6003");
  await expect(seite.getByLabel("Ort", { exact: true })).toHaveValue("Luzern");
  // der neue Name steht auch in der Unternehmenswahl
  await expect(seite.locator("header select option:checked")).toHaveText("Neukundin Treuhand AG");
  // Ausland: PLZ frei
  await seite.getByLabel("Land").selectOption("DE");
  await seite.getByLabel("PLZ").fill("80331");
  await seite.getByLabel("Ort", { exact: true }).fill("München");
  await seite.getByRole("button", { name: "Speichern" }).click();
  await expect(seite.getByRole("status").filter({ hasText: "Gespeichert" })).toBeVisible();
});

test("Profil: Vorname und Name aus der Registrierung, änderbar; der Name in der Kopfzeile folgt", async () => {
  await seite.getByRole("button", { name: /Anna Neukundin/ }).click();
  await expect(seite.getByRole("menuitem")).toHaveText(["Profil", "Sicherheit", "Abmelden"]);
  await seite.getByRole("menuitem", { name: "Profil" }).click();
  await expect(seite.getByRole("heading", { level: 1, name: "Profil" })).toBeVisible();
  await expect(seite.getByLabel("Vorname")).toHaveValue("Anna");
  await expect(seite.getByLabel("Name", { exact: true })).toHaveValue("Neukundin");
  await expect(seite.getByLabel("Aktuelle E-Mail-Adresse")).toHaveValue(EMAIL);
  await bild("2-profil");
  await seite.getByLabel("Vorname").fill("Anna Maria");
  await seite.getByLabel("Name", { exact: true }).fill("Neukundin-Meier");
  await seite.getByRole("button", { name: "Speichern" }).click();
  await expect(seite.getByRole("status").filter({ hasText: "Gespeichert" })).toBeVisible();
  await expect(seite.getByRole("button", { name: /Anna Maria Neukundin-Meier/ })).toBeVisible();
});

test("E-Mail-Adresse ändern: Passwort nötig, Link an die neue Adresse, erst danach gilt sie", async ({ request, browser }) => {
  await seite.getByLabel("Neue E-Mail-Adresse").fill(NEUE_EMAIL);
  await seite.getByLabel("Aktuelles Passwort").fill("falsches-Passwort-2026");
  await seite.getByRole("button", { name: "E-Mail-Adresse ändern" }).click();
  await expect(seite.getByRole("alert").filter({ hasText: "Passwort" })).toContainText("Das Passwort stimmt nicht");
  await seite.getByLabel("Aktuelles Passwort").fill(PASSWORT);
  await seite.getByRole("button", { name: "E-Mail-Adresse ändern" }).click();
  await expect(seite.getByRole("status").filter({ hasText: NEUE_EMAIL })).toContainText("Öffne den Link darin innert 24 Stunden");
  await expect(seite.getByRole("note")).toContainText(`Wartet auf Bestätigung: ${NEUE_EMAIL}`);
  await expect(seite.getByLabel("Aktuelle E-Mail-Adresse")).toHaveValue(EMAIL);
  await bild("3-profil-email-wartet");

  const mails: { an: string; betreff: string; text: string }[] = await (await request.get("/_test/post")).json();
  const link = /http:\/\/\S+\/profil\/email-bestaetigen#token=[\w-]+/.exec(mails.filter((m) => m.an === NEUE_EMAIL).at(-1)!.text)![0];
  // der Link gilt auch ohne Anmeldung, z. B. auf einem anderen Gerät
  const fremd = await (await browser.newContext({ colorScheme: FARBSCHEMA, locale: "de-CH" })).newPage();
  await fremd.goto(link);
  await expect(fremd.getByRole("heading", { name: "Neue E-Mail-Adresse bestätigt" })).toBeVisible();
  expect(fremd.url()).not.toContain("token");
  await fremd.goto("/");
  await fremd.goto(link);
  await expect(fremd.getByRole("alert")).toContainText("ungültig, abgelaufen oder wurde schon verwendet");
  // Anmeldung: alte Adresse gilt nicht mehr, die neue schon
  await fremd.goto("/");
  await fremd.getByLabel("E-Mail").fill(EMAIL);
  await fremd.getByLabel("Passwort").fill(PASSWORT);
  await fremd.getByRole("button", { name: "Anmelden" }).click();
  await expect(fremd.getByRole("alert")).toContainText("E-Mail-Adresse oder Passwort ist falsch");
  await fremd.getByLabel("E-Mail").fill(NEUE_EMAIL);
  await fremd.getByLabel("Passwort").fill(PASSWORT);
  await fremd.getByRole("button", { name: "Anmelden" }).click();
  await expect(fremd.getByRole("heading", { name: "Journal" })).toBeVisible();
  await fremd.context().close();

  await seite.reload();
  await expect(seite.getByLabel("Aktuelle E-Mail-Adresse")).toHaveValue(NEUE_EMAIL);
  await expect(seite.getByRole("note")).toHaveCount(0);
  const danach: { an: string; betreff: string }[] = await (await request.get("/_test/post")).json();
  expect(danach.some((m) => m.an === EMAIL && m.betreff.includes("wurde geändert"))).toBe(true);
});

test("vergebene Adresse: die Seite meldet «bereits vergeben», die Adresse bleibt", async () => {
  await seite.getByLabel("Neue E-Mail-Adresse").fill("reto@muster.test");
  await seite.getByLabel("Aktuelles Passwort").fill(PASSWORT);
  await seite.getByRole("button", { name: "E-Mail-Adresse ändern" }).click();
  await expect(seite.getByRole("alert").filter({ hasText: "vergeben" })).toContainText("Diese E-Mail-Adresse ist bei Rebell bereits vergeben");
  await bild("4-profil-email-vergeben");
  await seite.reload();
  await expect(seite.getByRole("note")).toHaveCount(0);
  await expect(seite.getByLabel("Aktuelle E-Mail-Adresse")).toHaveValue(NEUE_EMAIL);
});
