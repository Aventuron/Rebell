/**
 * Sprint 8 «UX» im Browser, gegen die echte API: das neue Erscheinungsbild mit den Ansichten Hell und Retro und den
 * Dichten übersichtlich und kompakt. Baut auf den früheren Dateien auf (läuft danach, gleiche Testdatenbank):
 * Anna Neukundin ist Inhaberin der Neukundin Treuhand.
 * Die übrigen Dateien laufen als Ganzes je einmal in Hell und in Retro (E2E_FARBSCHEMA, siehe playwright.config.ts).
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

const EMAIL = "anna@neue-adresse.test";
const PASSWORT = "ein-ganz-neues-Passwort-2027";
const BILDER = process.env.E2E_BILDER;
let seite: Page;
let u = "";

test.describe.configure({ mode: "serial" });

async function anmelden(browser: Browser, opt: Parameters<Browser["newContext"]>[0] = {}): Promise<{ k: BrowserContext; s: Page }> {
  const k = await browser.newContext({ locale: "de-CH", timezoneId: "Europe/Zurich", viewport: { width: 1440, height: 900 }, colorScheme: "light", ...opt });
  const s = await k.newPage();
  await s.goto("/");
  await s.getByLabel("E-Mail").fill(EMAIL);
  await s.getByLabel("Passwort").fill(PASSWORT);
  await s.getByRole("button", { name: "Anmelden" }).click();
  await expect(s.getByRole("heading", { level: 1, name: "Journal" })).toBeVisible();
  return { k, s };
}

const html = (s: Page = seite) => s.locator("html");
const farbe = (s: Page, wahl: string, eigenschaft: string) => s.locator(wahl).first().evaluate((e, p) => getComputedStyle(e).getPropertyValue(p), eigenschaft);
const bild = async (name: string, s: Page = seite) => {
  if (BILDER) await s.screenshot({ path: `${BILDER}/${name}.png` });
};
/** Wahl im Benutzer-Menu oben rechts */
async function waehlen(s: Page, eintrag: string) {
  await s.getByRole("navigation", { name: "Kunden-Menu" }).getByRole("button", { name: /Anna/ }).click();
  await s.getByRole("menuitemradio", { name: eintrag, exact: true }).click();
  await s.keyboard.press("Escape");
}
const setzen = (s: Page, wahl: { ansicht?: string; dichte?: string }) =>
  s.evaluate(async (b) => (await fetch("/v1/profil", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(b) })).status, wahl);

test.beforeAll(async ({ browser }) => {
  seite = (await anmelden(browser)).s;
  u = /\/u\/([^/]+)\//.exec(seite.url())![1]!;
  expect(await setzen(seite, { ansicht: "system", dichte: "uebersichtlich" })).toBe(200);
  await seite.reload();
});

test.afterAll(async () => {
  await setzen(seite, { ansicht: "system", dichte: "uebersichtlich" });
  await seite.context().close();
});

const SEITEN: [string, string, string][] = [
  ["journal", "Journal", "journal"],
  ["buchung-erfassen", "Buchung erfassen einfach", "buchung-erfassen"],
  ["berichte/bilanz", "Bilanz", "bilanz"],
  ["berichte/erfolgsrechnung", "Erfolgsrechnung", "erfolgsrechnung"],
  ["berichte/saldenliste", "Saldenliste", "saldenliste"],
  ["berichte/kontoauszug?konto=1020", "Kontoauszug", "kontoauszug"],
  ["archiv", "Belegarchiv", "hauptbuchbelege"],
  ["einstellungen", "Einstellungen", "einstellungen-unternehmen"],
  ["kontenplan", "Kontenplan", "kontenplan"],
  ["uebernahme", "Datenübernahme", "datenuebernahme"],
  ["home", "Neukundin Treuhand AG", "home"],
  ["bald/mwst-abrechnung", "MwSt. Abrechnung", "platzhalter"],
];

test("AK4: ohne eigene Wahl folgt die Ansicht dem Gerät: hell zeigt Hell, dunkel zeigt Retro; die Dichte ist übersichtlich", async ({ browser }) => {
  await expect(html()).toHaveAttribute("data-ansicht", "hell");
  await expect(html()).toHaveAttribute("data-dichte", "uebersichtlich");
  const dunkel = await anmelden(browser, { colorScheme: "dark" });
  await expect(html(dunkel.s)).toHaveAttribute("data-ansicht", "retro");
  // auch die Seite ohne Anmeldung folgt dem Gerät (Festlegung 5)
  const ohne = await (await browser.newContext({ colorScheme: "dark" })).newPage();
  await ohne.goto("/");
  await expect(ohne.getByRole("heading", { name: "Bei Rebell anmelden" })).toBeVisible();
  await expect(html(ohne)).toHaveAttribute("data-ansicht", "retro");
  await bild("s8-anmelden-retro", ohne);
  await ohne.context().close();
  await dunkel.k.close();
});

test("AK3: Ansicht und Dichte wechseln sofort ohne Neuladen, über das Benutzer-Menu", async () => {
  const hell = await farbe(seite, "html", "background-color");
  let geladen = 0;
  seite.on("load", () => geladen++);
  await waehlen(seite, "Retro");
  await expect(html()).toHaveAttribute("data-ansicht", "retro");
  expect(await farbe(seite, "html", "background-color")).not.toBe(hell);
  const gross = await farbe(seite, "html", "font-size");
  await waehlen(seite, "Kompakt");
  await expect(html()).toHaveAttribute("data-dichte", "kompakt");
  expect(parseFloat(await farbe(seite, "html", "font-size"))).toBeLessThan(parseFloat(gross));
  expect(geladen).toBe(0);
  // die Wahl ist im Menu markiert
  await seite.getByRole("navigation", { name: "Kunden-Menu" }).getByRole("button", { name: /Anna/ }).click();
  await expect(seite.getByRole("menuitemradio", { name: "Retro", exact: true })).toBeChecked();
  await expect(seite.getByRole("menuitemradio", { name: "Kompakt", exact: true })).toBeChecked();
  await expect(seite.getByRole("menuitemradio", { name: "Hell", exact: true })).not.toBeChecked();
  await seite.keyboard.press("Escape");
});

test("AK3: die Wahl gehört zur Person: nach neuer Anmeldung in einem anderen Browser gilt sie wieder", async ({ browser }) => {
  // ein frischer Browser mit hellem Gerät: ohne die gespeicherte Wahl wäre es Hell und übersichtlich
  const neu = await anmelden(browser, { colorScheme: "light" });
  await expect(html(neu.s)).toHaveAttribute("data-ansicht", "retro");
  await expect(html(neu.s)).toHaveAttribute("data-dichte", "kompakt");
  // nach dem Abmelden merkt sich der Browser die Wahl für die Anmeldeseite
  await neu.s.getByRole("navigation", { name: "Kunden-Menu" }).getByRole("button", { name: /Anna/ }).click();
  await neu.s.getByRole("menuitem", { name: "Abmelden" }).click();
  await expect(neu.s.getByRole("heading", { name: "Bei Rebell anmelden" })).toBeVisible();
  await expect(html(neu.s)).toHaveAttribute("data-ansicht", "retro");
  await neu.k.close();
});

test("AK3: dieselbe Wahl auf der Seite Profil; «Wie mein Gerät» stellt zurück", async () => {
  await seite.goto("/profil");
  await expect(seite.getByRole("heading", { name: "Darstellung" })).toBeVisible();
  await expect(seite.getByLabel("Ansicht")).toHaveValue("retro");
  await expect(seite.getByLabel("Dichte")).toHaveValue("kompakt");
  await bild("s8-profil-retro-kompakt");
  await seite.getByLabel("Dichte").selectOption({ label: "Übersichtlich" });
  await expect(html()).toHaveAttribute("data-dichte", "uebersichtlich");
  await seite.getByLabel("Ansicht").selectOption({ label: "Hell" });
  await expect(html()).toHaveAttribute("data-ansicht", "hell");
  await seite.getByLabel("Ansicht").selectOption({ label: "Wie mein Gerät" });
  await expect(html()).toHaveAttribute("data-ansicht", "hell");
  await seite.reload();
  await expect(seite.getByLabel("Ansicht")).toHaveValue("system");
  await bild("s8-profil-hell");
});

for (const ansicht of ["hell", "retro"] as const) {
  test(`AK2/AK10: jede Seite erscheint in der Ansicht ${ansicht}, Beträge in Ziffern gleicher Breite rechtsbündig`, async () => {
    expect(await setzen(seite, { ansicht, dichte: "uebersichtlich" })).toBe(200);
    for (const [pfad, titel, name] of SEITEN) {
      await seite.goto(`/u/${u}/${pfad}`);
      await expect(html()).toHaveAttribute("data-ansicht", ansicht);
      await expect(seite.getByRole("heading", { level: 1 })).toContainText(titel);
      // nichts läuft seitlich über den Bildschirm hinaus
      expect(await seite.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), pfad).toBe(true);
      // der Seitentitel steht auf einer Zeile
      const h1 = seite.getByRole("heading", { level: 1 });
      expect(await h1.evaluate((e) => e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)), pfad).toBeLessThan(1.5);
      await bild(`s8-${ansicht}-${name}`);
    }
    await seite.goto(`/u/${u}/journal`);
    const betrag = seite.locator("table.raster td.zahl").first();
    await expect(betrag).toBeVisible();
    expect(await betrag.evaluate((e) => getComputedStyle(e).textAlign)).toBe("right");
    expect(await betrag.evaluate((e) => getComputedStyle(e).fontVariantNumeric)).toContain("tabular-nums");
    expect(await betrag.evaluate((e) => getComputedStyle(e).fontFamily)).toMatch(/Mono/);
    for (const [pfad, titel, name] of [["profil", "Profil", "profil"], ["sicherheit", "Sicherheit", "sicherheit"]] as const) {
      await seite.goto(`/${pfad}`);
      await expect(seite.getByRole("heading", { level: 1 })).toContainText(titel);
      await bild(`s8-${ansicht}-${name}`);
    }
  });

  test(`AK7/AK8: Barrierefreiheit WCAG 2.2 AA ohne Befund in der Ansicht ${ansicht}; der Fokus ist sichtbar`, async ({ browser }) => {
    expect(await setzen(seite, { ansicht })).toBe(200);
    const pruefen = async (s: Page, wo: string) => {
      const r = await new AxeBuilder({ page: s }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(r.violations.map((v) => `${wo}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target.join(" ")} ${v.nodes[0]?.failureSummary?.replace(/\s+/g, " ").slice(0, 200)}`)).toEqual([]);
    };
    for (const pfad of [`/u/${u}/journal`, `/u/${u}/kontenplan`, `/u/${u}/berichte/bilanz`, `/u/${u}/buchung-erfassen`, "/profil"]) {
      await seite.goto(pfad);
      await expect(seite.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(html()).toHaveAttribute("data-ansicht", ansicht);
      await seite.waitForLoadState("networkidle");
      await pruefen(seite, pfad);
    }
    // Benutzer-Menu offen
    await seite.getByRole("navigation", { name: "Kunden-Menu" }).getByRole("button", { name: /Anna/ }).click();
    await expect(seite.getByRole("menuitemradio", { name: "Retro", exact: true })).toBeVisible();
    await bild(`s8-${ansicht}-benutzermenu`);
    await seite.keyboard.press("Escape");
    // Anmeldeseite ohne Anmeldung
    const ohne = await (await browser.newContext({ colorScheme: ansicht === "retro" ? "dark" : "light" })).newPage();
    await ohne.goto("/");
    await expect(ohne.getByRole("heading", { name: "Bei Rebell anmelden" })).toBeVisible();
    await pruefen(ohne, "anmelden");
    await ohne.context().close();
    // Fokus: mit der Tastatur erreichbar und sichtbar umrandet
    await seite.goto(`/u/${u}/journal`);
    await expect(seite.getByRole("heading", { level: 1, name: "Journal" })).toBeVisible(); // Sprint 14: im Journal steht kein Feld mehr im Fokus
    await seite.keyboard.press("Tab");
    const fokus = seite.locator(":focus");
    await expect(fokus).toBeVisible();
    expect(await fokus.evaluate((e) => getComputedStyle(e).outlineStyle)).not.toBe("none");
    expect(parseFloat(await fokus.evaluate((e) => getComputedStyle(e).outlineWidth))).toBeGreaterThanOrEqual(2);
  });
}

test("AK8: der Status steht nie nur als Farbe da, sondern immer als Text mit Zeichen", async () => {
  await seite.goto(`/u/${u}/journal`);
  const status = seite.locator("table.raster .status").first();
  await expect(status).toHaveText(/Entwurf|Gebucht|Storniert/i);
  expect(await status.evaluate((e) => getComputedStyle(e, "::before").content)).toMatch(/[○◐●]/);
});

test("Menu: Unterpunkte sind nie grösser als die Hauptmenupunkte, und diese brechen nicht um", async () => {
  for (const ansicht of ["hell", "retro"]) {
    for (const dichte of ["uebersichtlich", "kompakt"]) {
      expect(await setzen(seite, { ansicht, dichte })).toBe(200);
      await seite.goto(`/u/${u}/journal`);
      await expect(html()).toHaveAttribute("data-dichte", dichte);
      const nav = seite.getByRole("navigation", { name: "Unternehmens-Menu" });
      const titel = nav.locator("summary", { hasText: "Mehrwertsteuer" });
      const punkt = nav.locator("ul a").first();
      const gross = parseFloat(await titel.evaluate((e) => getComputedStyle(e).fontSize));
      expect(parseFloat(await punkt.evaluate((e) => getComputedStyle(e).fontSize)), `${ansicht} ${dichte}`).toBeLessThan(gross);
      expect(await titel.evaluate((e) => e.scrollWidth <= e.clientWidth && e.getBoundingClientRect().height < parseFloat(getComputedStyle(e).fontSize) * 2.4), `${ansicht} ${dichte}`).toBe(true);
    }
  }
});

test("AK9: Tablet hochkant (820 Pixel): das Menu links ist eingeklappt und öffnet über den Knopf; nichts läuft seitlich über", async ({ browser }) => {
  expect(await setzen(seite, { ansicht: "hell", dichte: "uebersichtlich" })).toBe(200);
  const t = await anmelden(browser, { viewport: { width: 820, height: 1180 } });
  const nav = t.s.locator("nav.seitenmenu");
  await expect(nav).toBeHidden();
  const knopf = t.s.getByRole("button", { name: "Menu", exact: true });
  await expect(knopf).toHaveAttribute("aria-expanded", "false");
  for (const pfad of ["journal", "kontenplan", "berichte/bilanz", "einstellungen", "buchung-erfassen"]) {
    await t.s.goto(`/u/${u}/${pfad}`);
    await expect(t.s.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await t.s.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), pfad).toBe(true);
    // breite Tabellen rollen in ihrem eigenen Bereich
    expect(await t.s.evaluate(() => [...document.querySelectorAll("main table.raster")].every((x) => x.closest(".tabellenbereich, .rollbereich"))), pfad).toBe(true);
  }
  await bild("s8-tablet-bilanz", t.s);
  await knopf.click();
  await expect(knopf).toHaveAttribute("aria-expanded", "true");
  await expect(nav).toBeVisible();
  await bild("s8-tablet-menu-offen", t.s);
  // ein Menupunkt führt auf die Seite und schliesst das Menu wieder
  await nav.getByRole("link", { name: "Home", exact: true }).click();
  await expect(t.s.getByRole("heading", { level: 1, name: "Neukundin Treuhand AG" })).toBeVisible();
  await expect(nav).toBeHidden();
  // auf dem Desktop gibt es den Knopf nicht
  await expect(seite.getByRole("button", { name: "Menu", exact: true })).toBeHidden();
  await t.k.close();
});

test("AK12: Kurzbefehle nur in Retro: Leiste unten, Klick und Funktionstaste tun dasselbe; in Hell gibt es sie nicht", async () => {
  expect(await setzen(seite, { ansicht: "retro" })).toBe(200);
  await seite.goto(`/u/${u}/journal`);
  const leiste = seite.getByRole("navigation", { name: "Kurzbefehle" });
  await expect(leiste).toBeVisible();
  await expect(leiste.getByRole("link")).toHaveText(["F2Buchen", "F4Journal", "F8Bilanz", "F9Kontenplan"]);
  await leiste.getByRole("link", { name: /Bilanz/ }).click();
  await expect(seite).toHaveURL(/\/berichte\/bilanz$/);
  for (const [taste, ziel] of [["F2", /\/buchung-erfassen$/], ["F4", /\/journal$/], ["F8", /\/berichte\/bilanz$/], ["F9", /\/kontenplan$/]] as const) {
    await seite.keyboard.press(taste);
    await expect(seite, taste).toHaveURL(ziel);
  }
  // nichts blinkt oder bewegt sich von selbst
  expect(await seite.evaluate(() => document.getAnimations().length)).toBe(0);
  expect(await setzen(seite, { ansicht: "hell" })).toBe(200);
  await seite.goto(`/u/${u}/journal`);
  await expect(seite.getByRole("heading", { level: 1, name: "Journal" })).toBeVisible();
  await expect(leiste).toBeHidden();
  await seite.keyboard.press("F8");
  await seite.waitForTimeout(200);
  await expect(seite).toHaveURL(/\/journal$/);
});

test("AK11: Schriften und alles andere kommen nur vom eigenen Server", async ({ browser }) => {
  const k = await browser.newContext({ colorScheme: "dark" });
  const s = await k.newPage();
  const aufrufe: string[] = [];
  s.on("request", (r) => aufrufe.push(r.url()));
  await s.goto("/");
  await expect(s.getByRole("heading", { name: "Bei Rebell anmelden" })).toBeVisible();
  await s.evaluate(() => document.fonts.ready);
  const herkunft = new URL(s.url()).origin;
  expect(aufrufe.filter((x) => !x.startsWith(herkunft) && !x.startsWith("data:"))).toEqual([]);
  // die Schriften der Ansicht Retro sind geladen (Titel VT323, Text JetBrains Mono)
  expect(aufrufe.filter((x) => /\.woff2(\?|$)/.test(x)).length).toBeGreaterThanOrEqual(2);
  expect(await s.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/"/g, "")))).toEqual(expect.arrayContaining(["VT323", "JetBrains Mono"]));
  await k.close();
});
