/**
 * Sprint 9 «Kontoplan anpassen» im Browser, gegen die echte API.
 * Läuft nach sprint7.spec.ts und sprint8.spec.ts (gleiche Testdatenbank): Anna Neukundin ist Inhaberin der Neukundin
 * Treuhand; das Konto 6589 ist bebucht, 1100 und 2000 sind die Standard-Sammelkonten. Geprüft wird die Seite
 * Einstellungen › Kontenplan: Auswahl mit Checkbox und «Konto von/bis», die Sammelaktionen Ändern, Sperren,
 * Aktivieren und Löschen mit ihren Meldungen, und Sammelkonto mit Standard im Fenster «Konto bearbeiten».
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

test.beforeAll(async ({ browser }) => {
  seite = await (await browser.newContext({ colorScheme: "light", locale: "de-CH", timezoneId: "Europe/Zurich", viewport: { width: 1440, height: 900 } })).newPage();
  await seite.goto("/");
  await seite.getByLabel("E-Mail").fill(EMAIL);
  await seite.getByLabel("Passwort").fill(PASSWORT);
  await seite.getByRole("button", { name: "Anmelden" }).click();
  await expect(seite.getByRole("heading", { level: 1, name: "Journal" })).toBeVisible();
  u = /\/u\/([^/]+)\//.exec(seite.url())![1]!;
  expect(await setzen({ ansicht: "hell", dichte: "uebersichtlich" })).toBe(200);
  // drei unbebuchte Konten für die Sammelaktionen
  const status = await seite.evaluate(async (u) => {
    const r: number[] = [];
    for (const [nummer, bezeichnung] of [["6801", "Probe eins"], ["6802", "Probe zwei"], ["6803", "Probe drei"]]) {
      const a = await fetch(`/v1/unternehmen/${u}/konten`, {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": `s9-${nummer}-${Date.now()}` },
        body: JSON.stringify({ nummer, bezeichnung, art: "aufwand", gruppe: "67 Sonstiger betrieblicher Aufwand" }),
      });
      r.push(a.status);
    }
    return r;
  }, u);
  expect(status).toEqual([201, 201, 201]);
  await seite.goto(`/u/${u}/kontenplan`);
  await expect(seite.getByRole("heading", { level: 1, name: "Kontenplan" })).toBeVisible();
});

test.afterAll(async () => {
  await setzen({ ansicht: "system", dichte: "uebersichtlich" });
  await seite.context().close();
});

const bild = async (name: string) => {
  if (BILDER) await seite.screenshot({ path: `${BILDER}/${name}.png` });
};
const zeile = (nummer: string) => seite.locator("table.kontenplan tbody tr").filter({ has: seite.locator("td.nummer", { hasText: new RegExp(`^${nummer}$`) }) });
const haken = (nummer: string) => seite.getByRole("checkbox", { name: `Konto ${nummer} auswählen` });
const aktion = (name: string) => seite.locator(".aktionen.oben").getByRole("button", { name, exact: true });
const dialog = () => seite.getByRole("dialog");
const rueckfrage = () => seite.getByRole("alertdialog");
const stand = () => seite.locator(".auswahlstand");
const meldung = () => seite.locator("p.ok[role=status]");
const uebersprungen = () => seite.locator("ul.uebersprungen li");
const bereich = async (von: string, bis: string) => {
  await seite.getByLabel("Konto von").fill(von);
  await seite.getByLabel("Konto bis").fill(bis);
  await seite.getByRole("button", { name: "Bereich auswählen" }).click();
};
const axe = async (wo: string) => {
  const r = await new AxeBuilder({ page: seite }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${wo}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target.join(" ")} ${v.nodes[0]?.failureSummary?.replace(/\s+/g, " ").slice(0, 200)}`)).toEqual([]);
};

test("AK1: keine Knöpfe je Zeile; Checkbox je Zeile und im Kopf; die Aktionen sind ohne Auswahl nicht wählbar", async () => {
  await expect(seite.locator("table.kontenplan thead th")).toHaveText(["", "Nummer", "Bezeichnung", "Art", "Gruppe", "MWST", "Kostenstelle", "Kennzeichen", "Status"]);
  await expect(seite.locator(".aktionen.oben").getByRole("button")).toHaveText(["Konto anlegen", "Aus KMU-Kontenrahmen ergänzen", "Ändern", "Sperren", "Aktivieren", "Löschen"]);
  await expect(stand()).toHaveText("Kein Konto ausgewählt");
  for (const a of ["Ändern", "Sperren", "Aktivieren", "Löschen"]) await expect(aktion(a)).toBeDisabled();
  await expect(zeile("6801").getByRole("button")).toHaveText(["6801"]);
  await haken("6801").check();
  await expect(stand()).toHaveText("1 Konto ausgewählt");
  // das Anhaken öffnet das Konto nicht
  await expect(dialog()).toHaveCount(0);
  for (const a of ["Ändern", "Sperren", "Aktivieren", "Löschen"]) await expect(aktion(a)).toBeEnabled();
  // Kopf-Checkbox: alle angezeigten Konten
  const alle = seite.getByRole("checkbox", { name: "Alle angezeigten Konten auswählen" });
  await seite.getByLabel("Suche").fill("Probe");
  await alle.check();
  await expect(stand()).toHaveText("3 Konten ausgewählt");
  await alle.uncheck();
  await expect(stand()).toHaveText("Kein Konto ausgewählt");
  await seite.getByLabel("Suche").fill("");
});

test("AK2: ein Klick auf die Zeile öffnet das Konto zum Bearbeiten, auch mit der Tastatur", async () => {
  await zeile("6801").locator("td").nth(2).click();
  await expect(dialog().getByRole("heading")).toHaveText("Konto 6801 bearbeiten");
  await dialog().getByRole("button", { name: "Abbrechen" }).click();
  await zeile("6801").getByRole("button", { name: "Konto 6801 bearbeiten" }).focus();
  await seite.keyboard.press("Enter");
  await expect(dialog().getByRole("heading")).toHaveText("Konto 6801 bearbeiten");
  await dialog().getByLabel("Bezeichnung").fill("Probe eins neu");
  await dialog().getByRole("button", { name: "Speichern" }).click();
  await expect(meldung()).toHaveText("Konto 6801 ist gespeichert.");
  await expect(zeile("6801")).toContainText("Probe eins neu");
});

test("AK3/AK4: Sperren und Aktivieren wirken sofort auf die Auswahl; was nicht geht, wird mit Grund gemeldet", async () => {
  for (const n of ["6801", "6802", "1100"]) await haken(n).check();
  await bild("1-auswahl");
  await aktion("Sperren").click();
  await expect(rueckfrage()).toHaveCount(0);
  await expect(meldung()).toHaveText("2 Konten gesperrt: 6801, 6802.");
  await expect(seite.locator("p.fehler[role=alert]")).toHaveText("1 Konto übersprungen:");
  await expect(uebersprungen()).toHaveText([/^1100 .*\(Standard-Sammelkonto\)$/]);
  await expect(zeile("6801")).toContainText("Gesperrt");
  await expect(zeile("1100")).toContainText("Aktiv");
  await expect(stand()).toHaveText("Kein Konto ausgewählt");
  await bild("2-ergebnis-sperren");
  // gemischt aktivieren: 6803 ist schon aktiv
  for (const n of ["6801", "6802", "6803"]) await haken(n).check();
  await aktion("Aktivieren").click();
  await expect(meldung()).toHaveText("2 Konten aktiviert: 6801, 6802.");
  await expect(uebersprungen()).toHaveText(["6803 Probe drei (bereits aktiv)"]);
  await expect(zeile("6802")).toContainText("Aktiv");
});

test("AK5: Löschen fragt zuerst nach und zeigt, was gelöscht und was übersprungen wird; Abbrechen ändert nichts", async () => {
  for (const n of ["6802", "6803", "6589", "1100"]) await haken(n).check();
  await aktion("Löschen").click();
  await expect(rueckfrage().getByRole("heading")).toHaveText("2 Konten löschen?");
  await expect(rueckfrage().getByRole("list", { name: "Wird gelöscht" }).getByRole("listitem")).toHaveText(["6802 Probe zwei", "6803 Probe drei"]);
  await expect(rueckfrage().getByRole("list", { name: "Wird übersprungen" }).getByRole("listitem")).toHaveText([/^1100 .*: Standard-Sammelkonto$/, /^6589 .*: bebucht$/]);
  await bild("3-rueckfrage-loeschen");
  await rueckfrage().getByRole("button", { name: "Abbrechen" }).click();
  await expect(zeile("6802")).toBeVisible();
  await expect(stand()).toHaveText("4 Konten ausgewählt");
  await aktion("Löschen").click();
  await rueckfrage().getByRole("button", { name: "2 Konten löschen" }).click();
  await expect(meldung()).toHaveText("2 Konten gelöscht: 6802, 6803.");
  await expect(uebersprungen()).toHaveCount(2);
  await expect(zeile("6802")).toHaveCount(0);
  await expect(zeile("6803")).toHaveCount(0);
  await expect(zeile("6589")).toBeVisible();
  // nichts Löschbares in der Auswahl: die Rückfrage lässt sich nur schliessen
  await haken("6589").check();
  await aktion("Löschen").click();
  await expect(rueckfrage().getByRole("heading")).toHaveText("Kein Konto lässt sich löschen");
  await expect(rueckfrage().getByRole("button", { name: "Löschen" })).toBeDisabled();
  await rueckfrage().getByRole("button", { name: "Abbrechen" }).click();
  await haken("6589").uncheck();
});

test("AK6a/AK6b: «Konto von/bis» hakt die Konten im Bereich an; «Ändern» setzt MWST und Kostenstelle für alle", async () => {
  await bereich("6500", "65");
  const erwartet = await seite.locator("table.kontenplan tbody td.nummer").evaluateAll((z) => z.map((x) => x.textContent!.trim()).filter((n) => n.startsWith("65")));
  expect(erwartet.length).toBeGreaterThan(2);
  await expect(meldung()).toHaveText(`${erwartet.length} Konten im Bereich 6500 bis 65 ausgewählt.`);
  await expect(stand()).toHaveText(`${erwartet.length} Konten ausgewählt`);
  for (const n of erwartet) await expect(haken(n)).toBeChecked();
  await expect(haken("6801")).not.toBeChecked();
  await bild("6-bereich-auswahl");
  await aktion("Ändern").click();
  await expect(dialog().getByRole("heading")).toHaveText(`${erwartet.length} Konten ändern`);
  await expect(dialog().getByRole("button", { name: `${erwartet.length} Konten ändern` })).toBeDisabled();
  await dialog().getByLabel("MWST").selectOption({ label: "Ja" });
  await expect(dialog().getByLabel("Kostenstelle").locator("option")).toHaveText(["Nicht ändern", "Pflicht", "Nicht erlaubt", "Optional"]);
  await dialog().getByLabel("Kostenstelle").selectOption({ label: "Nicht erlaubt" });
  await bild("7-aendern-fenster");
  await dialog().getByRole("button", { name: `${erwartet.length} Konten ändern` }).click();
  await expect(meldung()).toHaveText(`${erwartet.length} Konten geändert: ${erwartet.join(", ")}.`);
  for (const n of erwartet) {
    await expect(zeile(n)).toContainText("Ja");
    await expect(zeile(n).locator("td").nth(6)).toHaveText("Nicht erlaubt");
  }
  // nur ein Feld ändern, das andere bleibt
  await bereich("6500", "65");
  await aktion("Ändern").click();
  await dialog().getByLabel("Kostenstelle").selectOption({ label: "Optional" });
  await dialog().getByRole("button", { name: /ändern$/ }).click();
  await expect(meldung()).toContainText("geändert");
  await expect(zeile(erwartet[0]!)).toContainText("Ja");
  await expect(zeile(erwartet[0]!).locator("td").nth(6)).toHaveText("Optional");
  // Vorgabe in der Spalte: Bilanzkonto «Nicht erlaubt», Erfolgsrechnung «Pflicht»
  await expect(zeile("1100").locator("td").nth(6)).toHaveText("Nicht erlaubt");
  await expect(zeile("6801").locator("td").nth(6)).toHaveText("Pflicht");
  // ungültiger und leerer Bereich
  await bereich("7x", "8");
  await expect(seite.locator("p.fehler[role=alert]")).toHaveText("Konto von und bis: je 1 bis 6 Ziffern");
  await bereich("9990", "9999");
  await expect(seite.locator("p.fehler[role=alert]")).toHaveText("Im Bereich 9990 bis 9999 liegt kein angezeigtes Konto.");
});

test("AK7–AK9: Sammelkonto und Standard im Fenster; der neue Standard löst den alten ab; bebucht bleibt das Kennzeichen fest", async () => {
  await expect(zeile("1100")).toContainText("Sammelkonto Debitoren");
  await expect(zeile("1100")).toContainText("Standard");
  await seite.getByRole("button", { name: "Konto anlegen" }).click();
  await dialog().getByLabel("Nummer").fill("6810");
  // Aufwandkonto: kein Sammelkonto möglich
  await expect(dialog().locator("select[name=sammelkonto]")).toBeDisabled();
  await dialog().getByLabel("Nummer").fill("1105");
  await dialog().getByLabel("Bezeichnung").fill("Forderungen Ausland");
  await dialog().getByLabel("Gruppe").selectOption({ index: 1 });
  await expect(dialog().locator("select[name=sammelkonto] option")).toHaveText(["Kein Sammelkonto", "Debitoren"]);
  await expect(dialog().getByLabel("Standard für Debitoren")).toBeDisabled();
  await dialog().locator("select[name=sammelkonto]").selectOption("debitoren");
  await dialog().getByLabel("Standard für Debitoren").check();
  await bild("4-bearbeiten-sammelkonto");
  await dialog().getByRole("button", { name: "Anlegen" }).click();
  await expect(meldung()).toHaveText("Konto 1105 ist angelegt.");
  await expect(zeile("1105")).toContainText("Sammelkonto Debitoren");
  await expect(zeile("1105")).toContainText("Standard");
  await expect(zeile("1100")).toContainText("Sammelkonto Debitoren");
  await expect(zeile("1100")).not.toContainText("Standard");
  // beim Standard ist der Haken gesetzt und fest: abgelöst wird er nur durch ein anderes Konto
  await zeile("1105").locator("td").nth(2).click();
  await expect(dialog().getByLabel("Standard für Debitoren")).toBeChecked();
  await expect(dialog().getByLabel("Standard für Debitoren")).toBeDisabled();
  await dialog().getByRole("button", { name: "Abbrechen" }).click();
  // zurück: 1100 wird wieder Standard, 1105 gibt das Kennzeichen ab und wird gelöscht
  await zeile("1100").locator("td").nth(2).click();
  await dialog().getByLabel("Standard für Debitoren").check();
  await dialog().getByRole("button", { name: "Speichern" }).click();
  await expect(meldung()).toHaveText("Konto 1100 ist gespeichert.");
  await expect(zeile("1100")).toContainText("Standard");
  await expect(zeile("1105")).not.toContainText("Standard");
  await zeile("1105").locator("td").nth(2).click();
  await dialog().locator("select[name=sammelkonto]").selectOption("");
  await dialog().getByRole("button", { name: "Speichern" }).click();
  await expect(meldung()).toHaveText("Konto 1105 ist gespeichert.");
  await expect(zeile("1105")).not.toContainText("Sammelkonto");
  await haken("1105").check();
  await aktion("Löschen").click();
  await rueckfrage().getByRole("button", { name: "1 Konto löschen" }).click();
  await expect(meldung()).toHaveText("1 Konto gelöscht: 1105.");
  // bebucht: das Kennzeichen Sammelkonto ist fest
  await zeile("6589").locator("td").nth(2).click();
  await expect(dialog().locator("select[name=sammelkonto]")).toBeDisabled();
  await dialog().getByRole("button", { name: "Abbrechen" }).click();
});

test("Einstellungen › Unternehmen: Kostenstellen, Debitoren und Kreditoren aktivieren; die Menugruppen folgen den Haken", async () => {
  await seite.goto(`/u/${u}/einstellungen`);
  await expect(seite.getByRole("heading", { level: 1, name: "Einstellungen" })).toBeVisible();
  const nav = seite.getByRole("navigation", { name: "Unternehmens-Menu" });
  const gruppe = (titel: string) => nav.locator("summary", { hasText: new RegExp(`^${titel}$`) });
  const kasten = (name: string) => seite.getByRole("checkbox", { name: `${name} aktivieren` });
  // ein neu registriertes Unternehmen startet ohne Nebenbücher (die Kostenstellen hat sprint7.spec.ts aktiviert)
  await expect(kasten("Kostenstellen")).toBeChecked();
  for (const name of ["Debitoren", "Kreditoren"]) await expect(kasten(name)).not.toBeChecked();
  await expect(gruppe("Hauptbuch")).toBeVisible();
  await expect(gruppe("Debitoren")).toHaveCount(0);
  await expect(gruppe("Kreditoren")).toHaveCount(0);
  await kasten("Debitoren").check();
  await kasten("Kostenstellen").uncheck();
  await seite.getByRole("button", { name: "Speichern" }).click();
  await expect(meldung()).toHaveText("Gespeichert.");
  await expect(gruppe("Debitoren")).toBeVisible();
  await expect(gruppe("Kreditoren")).toHaveCount(0);
  await seite.reload();
  await expect(kasten("Debitoren")).toBeChecked();
  await expect(kasten("Kostenstellen")).not.toBeChecked();
  await expect(kasten("Kreditoren")).not.toBeChecked();
  await bild("8-einstellungen-unternehmen");
  // ohne aktivierte Kostenstellen: keine Spalte «Kostenstelle» im Kontenplan, kein Feld im Fenster und in «Ändern»
  const kopf = () => seite.locator("table.kontenplan thead th");
  await seite.goto(`/u/${u}/kontenplan`);
  await expect(kopf().filter({ hasText: "MWST" })).toHaveCount(1);
  await expect(kopf().filter({ hasText: "Kostenstelle" })).toHaveCount(0);
  await bild("9-kontenplan-ohne-kostenstelle");
  await zeile("1000").locator("td.nummer").click();
  await expect(dialog().locator("select[name=mwst]")).toBeVisible();
  await expect(dialog().locator("select[name=kostenstelle]")).toHaveCount(0);
  await dialog().getByRole("button", { name: "Abbrechen" }).click();
  await haken("1000").check();
  await aktion("Ändern").click();
  await expect(dialog().getByLabel("MWST")).toBeVisible();
  await expect(dialog().getByLabel("Kostenstelle")).toHaveCount(0);
  await dialog().getByRole("button", { name: "Abbrechen" }).click();
  await haken("1000").uncheck();
  // Kreditoren dazu, Kostenstellen wieder an: die Spalte ist zurück, Aufwand steht auf «Pflicht», Bilanz auf «Nicht erlaubt»
  await seite.goto(`/u/${u}/einstellungen`);
  await kasten("Kreditoren").check();
  await kasten("Kostenstellen").check();
  await seite.getByRole("button", { name: "Speichern" }).click();
  await expect(meldung()).toHaveText("Gespeichert.");
  await expect(gruppe("Kreditoren")).toBeVisible();
  await expect(gruppe("Debitoren")).toBeVisible();
  await axe("einstellungen unternehmen");
  await seite.goto(`/u/${u}/kontenplan`);
  await expect(seite.getByRole("heading", { level: 1, name: "Kontenplan" })).toBeVisible();
  await expect(kopf().filter({ hasText: "Kostenstelle" })).toHaveCount(1);
  await expect(zeile("6589").locator("td").nth(6)).toHaveText("Pflicht");
  await expect(zeile("1000").locator("td").nth(6)).toHaveText("Nicht erlaubt");
});

for (const ansicht of ["hell", "retro"] as const) {
  test(`Barrierefreiheit WCAG 2.2 AA ohne Befund in der Ansicht ${ansicht}: Auswahl, Meldungen, Fenster; die Tabelle passt in die Seite`, async () => {
    expect(await setzen({ ansicht })).toBe(200);
    await seite.goto(`/u/${u}/kontenplan`);
    await expect(seite.locator("html")).toHaveAttribute("data-ansicht", ansicht);
    await expect(zeile("1100")).toBeVisible();
    for (const n of ["1100", "6801"]) await haken(n).check();
    await aktion("Sperren").click();
    await expect(uebersprungen()).toHaveCount(1);
    await haken("1100").check();
    await seite.waitForLoadState("networkidle");
    await axe(`kontenplan ${ansicht}`);
    if (ansicht === "retro") await bild("5-retro-auswahl");
    // die Tabelle läuft nicht aus der Seite
    expect(await seite.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // … und die letzte Spalte (Status) ist ganz zu sehen
    expect(await seite.locator(".tabellenbereich").evaluate((e) => e.getBoundingClientRect().right - e.querySelector("thead th:last-child")!.getBoundingClientRect().right)).toBeGreaterThanOrEqual(0);
    await aktion("Ändern").click();
    await expect(dialog()).toBeVisible();
    await axe(`ändern ${ansicht}`);
    await dialog().getByRole("button", { name: "Abbrechen" }).click();
    await aktion("Löschen").click();
    await expect(rueckfrage()).toBeVisible();
    await axe(`löschen ${ansicht}`);
    await rueckfrage().getByRole("button", { name: "Abbrechen" }).click();
    await zeile("6801").getByRole("button", { name: "Konto 6801 ansehen" }).click();
    await expect(dialog().getByRole("heading")).toHaveText("Konto 6801 (gesperrt)");
    await axe(`gesperrt ansehen ${ansicht}`);
    await dialog().getByRole("button", { name: "Schliessen" }).click();
    await haken("1100").uncheck();
    await haken("6801").check();
    await aktion("Aktivieren").click();
    await expect(meldung()).toHaveText("1 Konto aktiviert: 6801.");
  });
}
