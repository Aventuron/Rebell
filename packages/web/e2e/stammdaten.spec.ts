/**
 * Sprint 10 «Menu anpassen» im Browser, gegen die echte API.
 * Läuft nach den Sprint-Dateien (gleiche Testdatenbank): Anna Neukundin ist Inhaberin der Neukundin Treuhand.
 * Geprüft wird das Unternehmens-Menu: die Gruppe «Stammdaten» vor «Einstellungen» mit «Kontenplan» und dem
 * Punkt «Mehrwertsteuer» (seit Sprint 11 eine eigene Seite), nur für Inhaber; der Favorit «Kontenplan» behält seinen Schlüssel.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const EMAIL = "anna@neue-adresse.test";
const PASSWORT = "ein-ganz-neues-Passwort-2027";
const BILDER = process.env.E2E_BILDER;
let seite: Page;
let u = "";

test.describe.configure({ mode: "serial" });

const setzen = (wahl: { ansicht?: string; dichte?: string }) =>
  seite.evaluate(async (b) => (await fetch("/v1/profil", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(b) })).status, wahl);
const favorit = (id: string, methode: "PUT" | "DELETE") => seite.evaluate(async ([id, methode]) => (await fetch(`/v1/favoriten/${id}`, { method: methode })).status, [id, methode] as const);
const bild = async (name: string) => {
  if (BILDER) await seite.screenshot({ path: `${BILDER}/${name}.png` });
};
const nav = () => seite.getByRole("navigation", { name: "Unternehmens-Menu" });
const gruppe = (titel: string) => nav().locator("details").filter({ has: seite.locator("summary", { hasText: new RegExp(`^${titel}$`) }) });
const aufklappen = async (titel: string) => {
  const g = gruppe(titel);
  if (!(await g.evaluate((d) => (d as HTMLDetailsElement).open))) await g.locator("summary").click();
  return g;
};

test.beforeAll(async ({ browser }) => {
  seite = await (await browser.newContext({ colorScheme: "light", locale: "de-CH", timezoneId: "Europe/Zurich", viewport: { width: 1440, height: 900 } })).newPage();
  await seite.goto("/");
  await seite.getByLabel("E-Mail").fill(EMAIL);
  await seite.getByLabel("Passwort").fill(PASSWORT);
  await seite.getByRole("button", { name: "Anmelden" }).click();
  await expect(seite.getByRole("heading", { level: 1, name: "Journal" })).toBeVisible();
  u = /\/u\/([^/]+)\//.exec(seite.url())![1]!;
  expect(await setzen({ ansicht: "hell", dichte: "uebersichtlich" })).toBe(200);
});

test.afterAll(async () => {
  await favorit("einstellungen-kontenplan", "DELETE");
  await favorit("stammdaten-mwst", "DELETE");
  await setzen({ ansicht: "system", dichte: "uebersichtlich" });
  await seite.context().close();
});

test("AK1/AK2: «Stammdaten» steht zwischen «Dokumentenarchiv» und «Einstellungen»; der Kontenplan liegt nicht mehr bei den Einstellungen", async () => {
  const titel = await nav().locator("summary").allTextContents();
  expect(titel.slice(-3)).toEqual(["Dokumentenarchiv", "Stammdaten", "Einstellungen"]);
  // Sprint 12: «Kostenstellen» erscheint, weil die Neukundin Treuhand die Kostenstellen aktiviert hat (sprint9.spec.ts)
  await expect((await aufklappen("Stammdaten")).getByRole("link")).toHaveText(["Kontenplan", "Mehrwertsteuer", "Geschäftspartner", "Kostenstellen"]);
  await expect((await aufklappen("Einstellungen")).getByRole("link")).toHaveText(["Unternehmen", "Datenübernahme"]);
});

test("AK3: «Kontenplan» öffnet die bisherige Seite unter der bisherigen Adresse; offen ist die Gruppe «Stammdaten»", async () => {
  await (await aufklappen("Stammdaten")).getByRole("link", { name: "Kontenplan", exact: true }).click();
  await expect(seite).toHaveURL(new RegExp(`/u/${u}/kontenplan$`));
  await expect(seite.getByRole("heading", { level: 1, name: "Kontenplan" })).toBeVisible();
  await expect(seite.locator("table.kontenplan tbody tr").first()).toBeVisible();
  await seite.reload();
  await expect(nav().locator("details[open] > summary")).toHaveText(["Stammdaten"]);
  await expect(gruppe("Stammdaten").getByRole("link", { name: "Kontenplan", exact: true })).toHaveAttribute("aria-current", "page");
  await bild("1-stammdaten-kontenplan");
});

test("AK4: «Mehrwertsteuer» unter Stammdaten öffnet die Seite der Steuercodes (seit Sprint 11, vorher Platzhalter) mit Bereich «Stammdaten»", async () => {
  await (await aufklappen("Stammdaten")).getByRole("link", { name: "Mehrwertsteuer", exact: true }).click();
  await expect(seite).toHaveURL(new RegExp(`/u/${u}/mehrwertsteuer$`));
  await expect(seite.getByRole("heading", { level: 1, name: "Mehrwertsteuer" })).toBeVisible();
  await expect(seite.getByRole("main")).toContainText("Stammdaten");
  await expect(seite.locator("table.mwstcodes tbody tr").first()).toBeVisible();
  await bild("2-stammdaten-mehrwertsteuer");
});

test("AK6: der Favorit «Kontenplan» behält seinen Schlüssel; beide Punkte haben einen Stern", async () => {
  // ein Favorit, wie ihn Benutzer vor Sprint 10 gesetzt haben
  expect(await favorit("einstellungen-kontenplan", "PUT")).toBe(200);
  await seite.reload();
  const favoriten = await aufklappen("Favoriten");
  await expect(favoriten.getByRole("link")).toHaveText(["Kontenplan"]);
  const g = await aufklappen("Stammdaten");
  await expect(g.getByRole("button", { name: "Favorit: Kontenplan" })).toHaveAttribute("aria-pressed", "true");
  await g.getByRole("button", { name: "Favorit: Mehrwertsteuer" }).click();
  await expect(favoriten.getByRole("link")).toHaveText(["Kontenplan", "Mehrwertsteuer"]);
  await favoriten.getByRole("link", { name: "Kontenplan" }).click();
  await expect(seite.getByRole("heading", { level: 1, name: "Kontenplan" })).toBeVisible();
});

test("AK5: wer nicht Inhaber ist, sieht «Einstellungen» nicht und von «Stammdaten» nur die Geschäftspartner (Sprint 13)", async () => {
  // Die Oberfläche richtet sich nach «inhaber» aus GET /v1/unternehmen; hier antwortet die API wie für eine Buchhalterin
  await seite.route("**/v1/unternehmen", async (route) => {
    const antwort = await route.fetch();
    const liste = (await antwort.json()) as { inhaber: boolean }[];
    await route.fulfill({ response: antwort, json: liste.map((x) => ({ ...x, inhaber: false })) });
  });
  await seite.goto(`/u/${u}/journal`);
  await expect(seite.getByRole("heading", { level: 1, name: "Journal" })).toBeVisible();
  await expect(nav().locator("summary", { hasText: "Hauptbuch" })).toBeVisible();
  const titel = await nav().locator("summary").allTextContents();
  expect(titel).not.toContain("Einstellungen");
  // Sprint 13: Geschäftspartner pflegen auch Buchhalter; Kontenplan, Mehrwertsteuer und Kostenstellen bleiben beim Inhaber
  await expect(nav().locator('ul[aria-label="Stammdaten"] a')).toHaveText(["Geschäftspartner"]);
  await seite.unroute("**/v1/unternehmen");
});

for (const ansicht of ["hell", "retro"] as const) {
  test(`AK7: Ansicht ${ansicht}: kein Menutitel bricht um, Barrierefreiheit ohne Befund`, async () => {
    for (const dichte of ["uebersichtlich", "kompakt"]) {
      expect(await setzen({ ansicht, dichte })).toBe(200);
      await seite.goto(`/u/${u}/mehrwertsteuer`);
      await expect(seite.getByRole("heading", { level: 1, name: "Mehrwertsteuer" })).toBeVisible();
      await expect(seite.locator("html")).toHaveAttribute("data-ansicht", ansicht);
      await aufklappen("Einstellungen");
      // eine Zeile je Titel: alle Gruppentitel sind gleich hoch
      const hoehen = await nav().locator("summary").evaluateAll((n) => n.map((x) => Math.round(x.getBoundingClientRect().height)));
      expect(new Set(hoehen).size, `${ansicht} ${dichte}: ${hoehen.join(",")}`).toBe(1);
    }
    const r = await new AxeBuilder({ page: seite }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(r.violations.map((v) => `${v.id} ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
    if (ansicht === "retro") await bild("3-retro-stammdaten");
  });
}

test("AK7: Tablet: das Menu klappt auf und zeigt «Stammdaten»", async () => {
  expect(await setzen({ ansicht: "hell", dichte: "uebersichtlich" })).toBe(200);
  await seite.setViewportSize({ width: 820, height: 1180 });
  await seite.goto(`/u/${u}/kontenplan`);
  await seite.getByRole("button", { name: "Menu" }).click();
  await expect(gruppe("Stammdaten").getByRole("link", { name: "Kontenplan", exact: true })).toBeVisible();
  await seite.setViewportSize({ width: 1440, height: 900 });
});
