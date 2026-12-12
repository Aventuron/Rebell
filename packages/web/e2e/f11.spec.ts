/**
 * Prüffälle F11 (Registrieren mit Genehmigung) im Browser, gegen die echte API.
 * Ablauf wie bei einer neuen Kundin: registrieren, E-Mail bestätigen, Genehmigung durch den Super-Admin,
 * erstes Anmelden mit Einrichten. E-Mails werden im Test gesammelt (/_test/post) statt versendet.
 */
import { createHmac } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { FARBSCHEMA } from "../playwright.config.js";

const PASSWORT = "ein-langes-Passwort-2026";
const ADMIN = "admin@betreiber.test";
const NEU = "anna@neukundin.test";

function totp(base32: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of base32.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => Number.parseInt(b, 2)));
  const zaehler = Buffer.alloc(8);
  zaehler.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const h = createHmac("sha1", key).update(zaehler).digest();
  const o = h[h.length - 1]! & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

let kundin: Page;
let admin: Page;

test.describe.configure({ mode: "serial" });

async function neueSeite(browser: Browser): Promise<Page> {
  return (await browser.newContext({ colorScheme: FARBSCHEMA, locale: "de-CH", timezoneId: "Europe/Zurich" })).newPage();
}

test.beforeAll(async ({ browser }) => {
  kundin = await neueSeite(browser);
  admin = await neueSeite(browser);
});

test.afterAll(async () => {
  await kundin.context().close();
  await admin.context().close();
});

async function anmeldenVersuch(page: Page, email: string) {
  await page.goto("/");
  await page.getByLabel("E-Mail").fill(email);
  await page.getByLabel("Passwort").fill(PASSWORT);
  await page.getByRole("button", { name: "Anmelden" }).click();
}

test("AK1/AK2: registrieren mit elf Angaben; die Seite kündigt die Bestätigungsmail an", async () => {
  await kundin.goto("/");
  await kundin.getByRole("link", { name: "Registrieren" }).click();
  await expect(kundin.getByRole("heading", { name: "Bei Rebell registrieren" })).toBeVisible();
  await expect(kundin.getByLabel("Land")).toHaveValue("CH");
  await kundin.getByLabel("Vorname").fill("Anna");
  await kundin.getByLabel("Name", { exact: true }).fill("Neukundin");
  await kundin.getByLabel("E-Mail-Adresse").fill(NEU);
  await kundin.getByLabel("Passwort (mindestens 12 Zeichen)").fill(PASSWORT);
  await kundin.getByLabel("Passwort wiederholen").fill("ein-anderes-Passwort-2026");
  await kundin.getByLabel("Unternehmen", { exact: true }).fill("Neukundin Treuhand GmbH");
  await kundin.getByLabel("Rechtsform").selectOption("gmbh");
  await kundin.getByLabel("Strasse", { exact: true }).fill("Seestrasse");
  await kundin.getByLabel("Strasse Nr.").fill("7");
  await kundin.getByLabel("PLZ").fill("6300");
  await kundin.getByLabel("Ort", { exact: true }).fill("Zug");
  await kundin.getByRole("button", { name: "Registrieren" }).click();
  await expect(kundin.getByRole("alert")).toContainText("nicht gleich");
  await kundin.getByLabel("Passwort wiederholen").fill(PASSWORT);
  await kundin.getByRole("button", { name: "Registrieren" }).click();
  await expect(kundin.getByRole("heading", { name: "Bitte bestätige deine E-Mail-Adresse" })).toBeVisible();
  await expect(kundin.getByText(NEU)).toBeVisible();
});

test("AK3: vor der Bestätigung sagt die Anmeldung «E-Mail noch nicht bestätigt»", async () => {
  await anmeldenVersuch(kundin, NEU);
  await expect(kundin.getByRole("alert")).toContainText("E-Mail noch nicht bestätigt");
});

test("AK2/AK3: Link aus der Mail bestätigt die Adresse; danach «Wartet auf Genehmigung»", async ({ request }) => {
  const mails: { an: string; betreff: string; text: string }[] = await (await request.get("/_test/post")).json();
  const mail = mails.filter((m) => m.an === NEU && m.betreff.includes("bestätige")).at(-1)!;
  const link = /http:\/\/\S+\/registrieren\/bestaetigen#token=[\w-]+/.exec(mail.text)![0];
  await kundin.goto(link);
  await expect(kundin.getByRole("heading", { name: "E-Mail-Adresse bestätigt" })).toBeVisible();
  // das Token bleibt nicht in der Adresszeile; ein zweiter Aufruf des Links gilt nicht mehr
  expect(kundin.url()).not.toContain("token");
  await kundin.goto("/");
  await kundin.goto(link);
  await expect(kundin.getByRole("heading", { name: "Bestätigung nicht möglich" })).toBeVisible();
  await anmeldenVersuch(kundin, NEU);
  await expect(kundin.getByRole("alert")).toContainText("Wartet auf Genehmigung");
});

test("AK7: Super-Admin-Seite verlangt Zwei-Faktor", async () => {
  await anmeldenVersuch(admin, ADMIN);
  await admin.getByRole("link", { name: "Super-Admin" }).click();
  await expect(admin.getByText("Diese Seite verlangt die Zwei-Faktor-Anmeldung")).toBeVisible();
  await admin.getByRole("main").getByRole("link", { name: "Sicherheit" }).click();
  await admin.getByLabel("Passwort zur Bestätigung").fill(PASSWORT);
  await admin.getByRole("button", { name: "Zwei-Faktor einschalten" }).click();
  const geheimnis = (await admin.getByTestId("geheimnis").textContent())!;
  await admin.getByLabel("Code aus der App").fill(totp(geheimnis));
  await admin.getByRole("button", { name: "Bestätigen und einschalten" }).click();
  await expect(admin.getByRole("status")).toContainText("Zwei-Faktor ist eingeschaltet");
});

test("AK4/AK5/AK6: Super-Admin sieht die Registrierung mit allen Angaben und genehmigt sie", async ({ request }) => {
  const mails: { an: string; betreff: string }[] = await (await request.get("/_test/post")).json();
  expect(mails.some((m) => m.an === ADMIN && m.betreff.includes("wartet auf Genehmigung"))).toBe(true);
  await admin.getByRole("link", { name: "Super-Admin" }).click();
  await expect(admin.getByRole("heading", { name: "Registrierungen zur Genehmigung" })).toBeVisible();
  const zeile = admin.getByRole("row", { name: /Neukundin Treuhand GmbH/ });
  await expect(zeile).toContainText("Anna Neukundin");
  await expect(zeile).toContainText(NEU);
  await expect(zeile).toContainText("Seestrasse 7, 6300 Zug, Schweiz");
  await expect(zeile.getByRole("cell", { name: "GmbH", exact: true })).toBeVisible();
  await zeile.getByRole("button", { name: /genehmigen/ }).click();
  await expect(admin.getByRole("status")).toContainText("Genehmigt: Neukundin Treuhand GmbH");
  await expect(admin.getByText("Keine offenen Registrierungen.")).toBeVisible();
  const danach: { an: string; betreff: string }[] = await (await request.get("/_test/post")).json();
  expect(danach.some((m) => m.an === NEU && m.betreff.includes("freigeschaltet"))).toBe(true);
});

test("AK5: nach der Genehmigung anmelden, Unternehmen einrichten und im Journal landen", async () => {
  // Die Anmeldung geschieht absichtlich nicht auf der Startseite (z. B. nachdem sich vorher jemand anderes abgemeldet hat):
  // die Frage nach Kontenplan und Geschäftsjahr muss trotzdem kommen.
  await kundin.goto("/admin");
  await kundin.getByLabel("E-Mail").fill(NEU);
  await kundin.getByLabel("Passwort").fill(PASSWORT);
  await kundin.getByRole("button", { name: "Anmelden" }).click();
  await expect(kundin.getByRole("heading", { name: "Neukundin Treuhand GmbH einrichten" })).toBeVisible();
  await expect(kundin.getByLabel("Rechtsform")).toHaveValue("gmbh");
  await kundin.getByLabel("Kontenplan (KMU)").selectOption("schlank");
  await kundin.getByLabel("Mehrwertsteuer").selectOption("effektiv");
  await kundin.getByRole("button", { name: "Einrichten" }).click();
  await expect(kundin.getByRole("heading", { name: "Journal" })).toBeVisible();
});

test("AK7: wer kein Super-Admin ist, sieht weder den Menüpunkt noch die Seite", async () => {
  await expect(kundin.getByRole("link", { name: "Super-Admin" })).toHaveCount(0);
  await kundin.goto("/admin");
  await expect(kundin.getByRole("alert")).toContainText("Kein Zugriff");
});

test("AK5: Ablehnen mit Begründung; die Person erhält die Absage", async ({ request, browser }) => {
  const zweite = await neueSeite(browser);
  await zweite.goto("/registrieren");
  await zweite.getByLabel("Vorname").fill("Beat");
  await zweite.getByLabel("Name", { exact: true }).fill("Abgelehnt");
  await zweite.getByLabel("E-Mail-Adresse").fill("beat@abgelehnt.test");
  await zweite.getByLabel("Passwort (mindestens 12 Zeichen)").fill(PASSWORT);
  await zweite.getByLabel("Passwort wiederholen").fill(PASSWORT);
  await zweite.getByLabel("Unternehmen", { exact: true }).fill("Abgelehnt AG");
  await zweite.getByLabel("Rechtsform").selectOption("ag");
  await zweite.getByLabel("Strasse", { exact: true }).fill("Hauptstrasse");
  await zweite.getByLabel("Strasse Nr.").fill("1");
  await zweite.getByLabel("PLZ").fill("3000");
  await zweite.getByLabel("Ort", { exact: true }).fill("Bern");
  await zweite.getByRole("button", { name: "Registrieren" }).click();
  await expect(zweite.getByRole("heading", { name: "Bitte bestätige deine E-Mail-Adresse" })).toBeVisible();
  const mails: { an: string; betreff: string; text: string }[] = await (await request.get("/_test/post")).json();
  const link = /http:\/\/\S+\/registrieren\/bestaetigen#token=[\w-]+/.exec(mails.filter((m) => m.an === "beat@abgelehnt.test").at(-1)!.text)![0];
  await zweite.goto(link);
  await expect(zweite.getByRole("heading", { name: "E-Mail-Adresse bestätigt" })).toBeVisible();
  await zweite.context().close();

  await admin.reload();
  const zeile = admin.getByRole("row", { name: /Abgelehnt AG/ });
  await zeile.getByRole("button", { name: /ablehnen/ }).click();
  await admin.getByLabel("Begründung").fill("Testfall Ablehnung");
  await admin.getByRole("button", { name: "Ablehnung senden" }).click();
  await expect(admin.getByRole("status")).toContainText("Abgelehnt: Abgelehnt AG");
  const danach: { an: string; betreff: string; text: string }[] = await (await request.get("/_test/post")).json();
  expect(danach.find((m) => m.an === "beat@abgelehnt.test" && m.betreff.includes("nicht freigeschaltet"))?.text).toContain("Testfall Ablehnung");
});

test("Passwort vergessen: Link per E-Mail, neues Passwort setzen, damit anmelden", async ({ request, browser }) => {
  const NEUES = "ein-ganz-neues-Passwort-2027";
  const seite = await neueSeite(browser);
  await seite.goto("/");
  await seite.getByRole("link", { name: "Passwort vergessen?" }).click();
  await seite.getByLabel("E-Mail-Adresse").fill(NEU);
  await seite.getByRole("button", { name: "Link senden" }).click();
  await expect(seite.getByText("haben wir dir einen Link gesendet")).toBeVisible();
  let link = "";
  await expect
    .poll(async () => {
      const mails: { an: string; betreff: string; text: string }[] = await (await request.get("/_test/post")).json();
      const m = mails.filter((x) => x.an === NEU && x.betreff.includes("Neues Passwort")).at(-1);
      link = m ? /http:\/\/\S+\/passwort-neu#token=[\w-]+/.exec(m.text)![0] : "";
      return link;
    })
    .not.toBe("");
  await seite.goto(link);
  await expect(seite.getByRole("heading", { name: "Neues Passwort setzen" })).toBeVisible();
  expect(seite.url()).not.toContain("token");
  await seite.getByLabel("Neues Passwort (mindestens 12 Zeichen)").fill(NEUES);
  await seite.getByLabel("Neues Passwort wiederholen").fill(NEUES);
  await seite.getByRole("button", { name: "Passwort speichern" }).click();
  await expect(seite.getByRole("status")).toContainText("Dein neues Passwort ist gespeichert");
  // der Link gilt nur einmal
  await seite.goto("/");
  await seite.goto(link);
  await seite.getByLabel("Neues Passwort (mindestens 12 Zeichen)").fill("noch-ein-Passwort-2028");
  await seite.getByLabel("Neues Passwort wiederholen").fill("noch-ein-Passwort-2028");
  await seite.getByRole("button", { name: "Passwort speichern" }).click();
  await expect(seite.getByRole("alert")).toContainText("ungültig, abgelaufen oder wurde schon verwendet");
  // altes Passwort gilt nicht mehr, das neue schon
  await anmeldenVersuch(seite, NEU);
  await expect(seite.getByRole("alert")).toContainText("E-Mail-Adresse oder Passwort ist falsch");
  await seite.getByLabel("Passwort").fill(NEUES);
  await seite.getByRole("button", { name: "Anmelden" }).click();
  await expect(seite.getByRole("heading", { name: "Journal" })).toBeVisible();
  await seite.context().close();
});

test("Rechtsform «Andere» steht in der Registrierung zur Auswahl", async ({ browser }) => {
  const seite = await neueSeite(browser);
  await seite.goto("/registrieren");
  await expect(seite.getByLabel("Rechtsform").locator("option")).toHaveText([
    "Bitte wählen …", "Einzelfirma", "GmbH", "AG", "Andere",
  ]);
  await seite.context().close();
});
