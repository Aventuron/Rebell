/**
 * Sprint 12 «Kostenstellenstammdaten» im Browser, gegen die echte API.
 * Läuft als letzte Datei (darum «zz-»; gleiche Testdatenbank): Anna Neukundin ist Inhaberin der Neukundin Treuhand.
 * Geprüft wird die Seite Stammdaten › Kostenstellen (Tabelle, Anlegen, Bearbeiten, Auswahl über «Kostenstelle von/bis»,
 * Ändern, Sperren, Aktivieren, Löschen) und die Sichtbarkeit im Menu: Debitoren, Kreditoren, Mehrwertsteuer und
 * Kostenstellen erscheinen nur, wenn das Unternehmen sie führt.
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
/** Aufruf der API mit der Sitzung der Seite */
const rest = <T = unknown>(methode: string, pfad: string, body?: unknown) =>
  seite.evaluate(
    async ([methode, pfad, body]) => {
      const r = await fetch(pfad as string, {
        method: methode as string,
        headers: { ...(body ? { "content-type": "application/json" } : {}), ...(methode === "GET" ? {} : { "idempotency-key": `s12-${Math.random()}-${Date.now()}` }) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: r.status, daten: r.status === 204 ? null : await r.json() };
    },
    [methode, pfad, body] as const,
  ) as Promise<{ status: number; daten: T }>;
const schalter = async (b: Record<string, boolean>) => {
  expect((await rest("PATCH", `/v1/unternehmen/${u}`, b)).status).toBe(200);
  await seite.reload();
};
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
const zeile = (nummer: string) => seite.locator("table.kostenstellen tbody tr").filter({ has: seite.locator("td.nummer", { hasText: new RegExp(`^${nummer}$`) }) });
const haken = (nummer: string) => seite.getByRole("checkbox", { name: `Kostenstelle ${nummer} auswählen` });
const aktion = (name: string) => seite.locator(".aktionen.oben").getByRole("button", { name, exact: true });
const dialog = () => seite.getByRole("dialog");
const rueckfrage = () => seite.getByRole("alertdialog");
const stand = () => seite.locator(".auswahlstand");
const meldung = () => seite.locator("p.ok[role=status]");
const uebersprungen = () => seite.locator("ul.uebersprungen li");
const axe = async (wo: string) => {
  const r = await new AxeBuilder({ page: seite }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${wo}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target.join(" ")} ${v.nodes[0]?.failureSummary?.replace(/\s+/g, " ").slice(0, 200)}`)).toEqual([]);
};
const anlegen = async (nummer: string, bezeichnung: string, von = "", bis = "") => {
  await aktion("Kostenstelle anlegen").click();
  await dialog().getByLabel("Nummer").fill(nummer);
  await dialog().getByLabel("Bezeichnung").fill(bezeichnung);
  if (von) await dialog().getByLabel("Gültig von").fill(von);
  if (bis) await dialog().getByLabel("Gültig bis").fill(bis);
  await dialog().getByRole("button", { name: "Anlegen" }).click();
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
  // Ausgangslage: keine Kostenstellen aus früheren Dateien, Schalter aus
  const alt = (await rest<{ nummer: string; aktiv: boolean; bebucht: boolean }[]>("GET", `/v1/unternehmen/${u}/kostenstellen`)).daten;
  expect(alt.filter((k) => /^(100|110|200|210|300|900)$/.test(k.nummer))).toEqual([]);
  await schalter({ kostenstellenAktiv: false });
});

test.afterAll(async () => {
  await setzen({ ansicht: "system", dichte: "uebersichtlich" });
  await seite.context().close();
});

test("AK8/AK9: ohne «Kostenstellen aktivieren» fehlt der Menupunkt; die Adresse zeigt nur, wo aktiviert wird", async () => {
  await expect((await aufklappen("Stammdaten")).getByRole("link")).toHaveText(["Kontenplan", "Mehrwertsteuer", "Geschäftspartner"]);
  await seite.goto(`/u/${u}/kostenstellen`);
  await expect(seite.getByRole("heading", { level: 1, name: "Kostenstellen" })).toBeVisible();
  await expect(seite.getByRole("main")).toContainText("Dieses Unternehmen führt keine Kostenstellen.");
  await expect(seite.locator("table.kostenstellen")).toHaveCount(0);
  await expect(seite.getByRole("button", { name: "Kostenstelle anlegen" })).toHaveCount(0);
  await seite.getByRole("main").getByRole("link", { name: "Einstellungen › Unternehmen" }).click();
  await expect(seite).toHaveURL(new RegExp(`/u/${u}/einstellungen$`));
});

test("AK8: «Kostenstellen aktivieren» zeigt den Menupunkt sofort; ohne Kostenstelle weist die Seite auf Stammdaten › Kostenstellen hin", async () => {
  await seite.getByLabel("Kostenstellen aktivieren").check();
  await seite.getByRole("button", { name: "Speichern" }).click();
  await expect(seite.locator("p.ok[role=status]")).toHaveText("Gespeichert.");
  const hinweis = seite.locator("[data-hinweis=kostenstelle-fehlt]");
  await expect(hinweis).toContainText("Es gibt noch keine Kostenstelle.");
  await expect((await aufklappen("Stammdaten")).getByRole("link")).toHaveText(["Kontenplan", "Mehrwertsteuer", "Geschäftspartner", "Kostenstellen"]);
  await hinweis.getByRole("link", { name: "Stammdaten › Kostenstellen" }).click();
  await expect(seite).toHaveURL(new RegExp(`/u/${u}/kostenstellen$`));
  await expect(seite.getByRole("heading", { level: 1, name: "Kostenstellen" })).toBeVisible();
  await expect(gruppe("Stammdaten").getByRole("link", { name: "Kostenstellen", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(seite.getByRole("main")).toContainText("Noch keine Kostenstelle.");
});

test("AK8: Debitoren und Kreditoren folgen ihren Schaltern, auch im Dokumentenarchiv", async () => {
  await schalter({ debitorenAktiv: false, kreditorenAktiv: false });
  await expect(nav().locator("summary", { hasText: "Hauptbuch" })).toBeVisible();
  await expect(gruppe("Debitoren")).toHaveCount(0);
  await expect(gruppe("Kreditoren")).toHaveCount(0);
  await expect((await aufklappen("Dokumentenarchiv")).getByRole("link")).toHaveText(["Hauptbuchbelege", "Bankbelege"]);
  await schalter({ debitorenAktiv: true, kreditorenAktiv: true });
  await expect(gruppe("Debitoren")).toHaveCount(1);
  await expect(gruppe("Kreditoren")).toHaveCount(1);
  await expect((await aufklappen("Dokumentenarchiv")).getByRole("link")).toHaveText(["Hauptbuchbelege", "Debitorenbelege", "Kreditorenbelege", "Bankbelege"]);
});

test("AK8/AK9: ohne MWST-Pflicht fehlen die Gruppe «Mehrwertsteuer» und Stammdaten › Mehrwertsteuer; die Adresse zeigt nur den Hinweis", async () => {
  // Die MWST-Methode lässt sich hier nicht mehr umstellen (es ist mit MWST gebucht): Die Antwort der API wird für diesen Test angepasst.
  await seite.route("**/v1/unternehmen", async (route) => {
    const antwort = await route.fetch();
    const liste = (await antwort.json()) as { id: string; mwst_methode: string }[];
    await route.fulfill({ response: antwort, json: liste.map((x) => (x.id === u ? { ...x, mwst_methode: "keine" } : x)) });
  });
  await seite.goto(`/u/${u}/mehrwertsteuer`);
  await expect(seite.getByRole("main")).toContainText("Dieses Unternehmen ist nicht MWST-pflichtig.");
  await expect(seite.locator("table.mwstcodes")).toHaveCount(0);
  await expect((await aufklappen("Stammdaten")).getByRole("link")).toHaveText(["Kontenplan", "Geschäftspartner", "Kostenstellen"]);
  await expect(gruppe("Mehrwertsteuer")).toHaveCount(0);
  await seite.unroute("**/v1/unternehmen");
  await seite.goto(`/u/${u}/kostenstellen`);
  await expect((await aufklappen("Stammdaten")).getByRole("link")).toHaveText(["Kontenplan", "Mehrwertsteuer", "Geschäftspartner", "Kostenstellen"]);
  await expect(gruppe("Mehrwertsteuer")).toHaveCount(1);
});

test("AK1/AK2: Kostenstellen anlegen; die Tabelle zeigt Nummer, Bezeichnung, Gültigkeit, Kennzeichen und Status", async () => {
  await anlegen("100", "Verwaltung");
  await expect(meldung()).toHaveText("Kostenstelle 100 ist angelegt.");
  await anlegen("110", "Geschäftsleitung");
  await anlegen("200", "Verkauf Schweiz");
  await anlegen("210", "Verkauf Export");
  await anlegen("300", "Produktion");
  await anlegen("900", "Projekt Umbau Büro", "1.3.2026", "31.12.2026");
  await expect(meldung()).toHaveText("Kostenstelle 900 ist angelegt.");
  await expect(seite.locator("table.kostenstellen thead th")).toHaveText(["", "Nummer", "Bezeichnung", "Gültig von", "Gültig bis", "Kennzeichen", "Status"]);
  await expect(seite.locator("table.kostenstellen tbody td.nummer")).toHaveText(["100", "110", "200", "210", "300", "900"]);
  await expect(zeile("900").locator("td")).toHaveText(["", "900", "Projekt Umbau Büro", "01.03.2026", "31.12.2026", "", "Aktiv"]);
  await expect(seite.getByText("6 von 6 Kostenstellen")).toBeVisible();
  // doppelte Nummer und verdrehte Gültigkeit
  await aktion("Kostenstelle anlegen").click();
  await dialog().getByLabel("Nummer").fill("100");
  await dialog().getByLabel("Bezeichnung").fill("Doppelt");
  await dialog().getByRole("button", { name: "Anlegen" }).click();
  await expect(dialog().getByRole("alert")).toHaveText("Die Kostenstelle 100 gibt es bereits");
  await dialog().getByLabel("Nummer").fill("101");
  await dialog().getByLabel("Gültig von").fill("31.12.2026");
  await dialog().getByLabel("Gültig bis").fill("1.1.2026");
  await dialog().getByRole("button", { name: "Anlegen" }).click();
  await expect(dialog().getByRole("alert")).toHaveText("Gültig von liegt nach Gültig bis");
  await dialog().getByRole("button", { name: "Abbrechen" }).click();
  // Suche, «Gültig am» und Status
  await seite.getByLabel("Suche").fill("verkauf");
  await expect(seite.locator("table.kostenstellen tbody td.nummer")).toHaveText(["200", "210"]);
  await seite.getByLabel("Suche").fill("");
  await seite.getByLabel("Gültig am").fill("1.2.2026");
  await expect(seite.locator("table.kostenstellen tbody td.nummer")).toHaveText(["100", "110", "200", "210", "300"]);
  await seite.getByLabel("Gültig am").fill("");
  await bild("1-kostenstellen");
  await axe("Kostenstellen");
});

test("AK2/AK3: Klick auf die Zeile öffnet das Bearbeiten; an einer bebuchten Kostenstelle ist die Nummer fest", async () => {
  await zeile("110").click();
  await expect(dialog().getByRole("heading", { name: "Kostenstelle 110 bearbeiten" })).toBeVisible();
  await expect(dialog().getByLabel("Nummer")).toBeEnabled();
  await dialog().getByLabel("Nummer").fill("120");
  await dialog().getByLabel("Bezeichnung").fill("Direktion");
  await dialog().getByRole("button", { name: "Speichern" }).click();
  await expect(meldung()).toHaveText("Kostenstelle 120 ist gespeichert.");
  await expect(zeile("120").locator("td").nth(2)).toHaveText("Direktion");
  // 200 bebuchen (Entwurf genügt): Aufwand 6500 an Bank 1020
  const konten = (await rest<{ id: string; nummer: string }[]>("GET", `/v1/unternehmen/${u}/konten`)).daten;
  const stellen = (await rest<{ id: string; nummer: string }[]>("GET", `/v1/unternehmen/${u}/kostenstellen`)).daten;
  const id = (n: string) => konten.find((k) => k.nummer === n)!.id;
  const b = await rest("POST", `/v1/unternehmen/${u}/buchungen`, {
    datum: "2026-03-10", text: "Sprint 12",
    zeilen: [{ kontoId: id("6500"), seite: "S", betrag: "10.00", kostenstelleId: stellen.find((k) => k.nummer === "200")!.id }, { kontoId: id("1020"), seite: "H", betrag: "10.00" }],
  });
  expect(b.status, JSON.stringify(b.daten)).toBe(201);
  await seite.reload();
  await expect(zeile("200").locator("td").nth(5)).toHaveText("bebucht");
  await zeile("200").click();
  await expect(dialog().getByLabel("Nummer")).toBeDisabled();
  await dialog().getByLabel("Bezeichnung").fill("Verkauf Inland");
  await dialog().getByLabel("Gültig bis").fill("31.12.2027");
  await bild("4-bearbeiten-bebucht");
  await axe("Kostenstelle bearbeiten");
  await dialog().getByRole("button", { name: "Speichern" }).click();
  await expect(zeile("200").locator("td")).toHaveText(["", "200", "Verkauf Inland", "", "31.12.2027", "bebucht", "Aktiv"]);
});

test("AK4: «Kostenstelle von/bis» hakt den Bereich an; «Ändern» setzt und leert die Gültigkeit", async () => {
  await expect(aktion("Ändern")).toBeDisabled();
  await seite.getByLabel("Kostenstelle von").fill("200");
  await seite.getByLabel("Kostenstelle bis").fill("300");
  await seite.getByRole("button", { name: "Bereich auswählen" }).click();
  await expect(meldung()).toHaveText("3 Kostenstellen im Bereich 200 bis 300 ausgewählt.");
  await expect(stand()).toHaveText("3 Kostenstellen ausgewählt");
  for (const n of ["200", "210", "300"]) await expect(haken(n)).toBeChecked();
  await expect(haken("120")).not.toBeChecked();
  await bild("2-auswahl-bereich");
  await aktion("Ändern").click();
  await expect(dialog().getByRole("heading", { name: "3 Kostenstellen ändern" })).toBeVisible();
  await expect(dialog()).toContainText("Kostenstellen 200 bis 300.");
  await expect(dialog().getByRole("button", { name: "Ändern" })).toBeDisabled();
  await dialog().getByRole("combobox", { name: /^Gültig von/ }).selectOption("setzen");
  await dialog().getByLabel("Gültig von: Datum").fill("1.1.2026");
  await dialog().getByRole("combobox", { name: /^Gültig bis/ }).selectOption("leeren");
  await bild("3-aendern-fenster");
  await axe("Kostenstellen ändern");
  await dialog().getByRole("button", { name: "Ändern" }).click();
  await expect(meldung()).toHaveText("3 Kostenstellen geändert: 200, 210, 300.");
  await expect(zeile("200").locator("td")).toHaveText(["", "200", "Verkauf Inland", "01.01.2026", "", "bebucht", "Aktiv"]);
  await expect(zeile("300").locator("td").nth(3)).toHaveText("01.01.2026");
  await expect(stand()).toHaveText("Keine Kostenstelle ausgewählt");
  // ein Bereich ohne Treffer
  await seite.getByLabel("Kostenstelle von").fill("500");
  await seite.getByLabel("Kostenstelle bis").fill("599");
  await seite.getByRole("button", { name: "Bereich auswählen" }).click();
  await expect(seite.locator("p.fehler[role=alert]").first()).toHaveText("Im Bereich 500 bis 599 liegt keine angezeigte Kostenstelle.");
});

test("AK5: Sperren und Aktivieren sofort mit Meldung; Löschen mit Rückfrage; Übersprungenes mit Grund", async () => {
  await haken("210").check();
  await haken("300").check();
  await aktion("Sperren").click();
  await expect(meldung()).toHaveText("2 Kostenstellen gesperrt: 210, 300.");
  await expect(zeile("210").locator("td").last()).toHaveText("Gesperrt");
  // gesperrt: das Fenster bietet nur «Aktivieren»
  await zeile("300").click();
  await expect(dialog().getByLabel("Bezeichnung")).toBeDisabled();
  await dialog().getByRole("button", { name: "Aktivieren" }).click();
  await expect(meldung()).toHaveText("Kostenstelle 300 ist aktiviert.");
  // gemischte Auswahl: 200 bebucht, 210 gesperrt, 300 löschbar
  for (const n of ["200", "210", "300"]) await haken(n).check();
  await aktion("Aktivieren").click();
  await expect(meldung()).toHaveText("1 Kostenstelle aktiviert: 210.");
  await expect(uebersprungen()).toHaveText(["200 Verkauf Inland (bereits aktiv)", "300 Produktion (bereits aktiv)"]);
  await haken("210").check();
  await aktion("Sperren").click();
  for (const n of ["200", "210", "300"]) await haken(n).check();
  await aktion("Löschen").click();
  await expect(rueckfrage().getByRole("heading", { name: "1 Kostenstelle löschen?" })).toBeVisible();
  await expect(rueckfrage().getByRole("list", { name: "Wird gelöscht" }).getByRole("listitem")).toHaveText(["300 Produktion"]);
  await expect(rueckfrage().getByRole("list", { name: "Wird übersprungen" }).getByRole("listitem")).toHaveText(["200 Verkauf Inland: bebucht", "210 Verkauf Export: gesperrt"]);
  await bild("5-rueckfrage-loeschen");
  await axe("Kostenstellen löschen");
  await rueckfrage().getByRole("button", { name: "Abbrechen" }).click();
  await expect(zeile("300")).toHaveCount(1);
  await aktion("Löschen").click();
  await rueckfrage().getByRole("button", { name: "1 Kostenstelle löschen" }).click();
  await expect(meldung()).toHaveText("1 Kostenstelle gelöscht: 300.");
  await expect(zeile("300")).toHaveCount(0);
  await seite.getByLabel("Status").selectOption("gesperrt");
  await expect(seite.locator("table.kostenstellen tbody td.nummer")).toHaveText(["210"]);
  await seite.getByLabel("Status").selectOption("alle");
});

test("AK7: «Buchung erfassen» bietet nur aktive, am Buchungsdatum gültige Kostenstellen an", async () => {
  await seite.goto(`/u/${u}/buchung-erfassen`);
  const form = seite.getByRole("form", { name: "Buchung erfassen" });
  const vorschlaege = () => seite.locator("datalist#kostenstellen option").evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value));
  await form.getByLabel("Datum").fill("15.2.2026");
  await form.getByLabel("Datum").blur();
  // 900 gilt erst ab 1.3.2026, 210 ist gesperrt
  await expect.poll(vorschlaege).toEqual(["100", "120", "200"]);
  await form.getByLabel("Datum").fill("15.3.2026");
  await form.getByLabel("Datum").blur();
  await expect.poll(vorschlaege).toEqual(["100", "120", "200", "900"]);
});

for (const ansicht of ["hell", "retro"] as const) {
  test(`AK12: Barrierefreiheit der Seite Kostenstellen in der Ansicht ${ansicht}`, async () => {
    expect(await setzen({ ansicht, dichte: "uebersichtlich" })).toBe(200);
    await seite.goto(`/u/${u}/kostenstellen`);
    await expect(seite.locator("table.kostenstellen tbody tr").first()).toBeVisible();
    await haken("100").check();
    await axe(`Kostenstellen ${ansicht}`);
    if (ansicht === "retro") await bild("6-retro-kostenstellen");
  });
}
