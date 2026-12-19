/**
 * Sprint 11 «Mehrwertsteuer» im Browser, gegen die echte API.
 * Läuft nach den übrigen Dateien (gleiche Testdatenbank): Anna Neukundin ist Inhaberin der Neukundin Treuhand
 * (MWST effektiv). Geprüft wird die Seite Stammdaten › Mehrwertsteuer (Tabelle der Steuercodes, Filter, Anlegen,
 * Bearbeiten, Sammelaktionen) und die Steuerbuchung beim Erfassen: MWST-Code, gerechnete Steuer, «So wird gebucht»,
 * angepasster Steuerbetrag mit Abweichung, Steuerzeile in der Buchung.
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
  seite = await (await browser.newContext({ colorScheme: "light", locale: "de-CH", timezoneId: "Europe/Zurich", viewport: { width: 1600, height: 1000 } })).newPage();
  await seite.goto("/");
  await seite.getByLabel("E-Mail").fill(EMAIL);
  await seite.getByLabel("Passwort").fill(PASSWORT);
  await seite.getByRole("button", { name: "Anmelden" }).click();
  await expect(seite.getByRole("heading", { level: 1, name: "Journal" })).toBeVisible();
  u = /\/u\/([^/]+)\//.exec(seite.url())![1]!;
  expect(await setzen({ ansicht: "hell", dichte: "uebersichtlich" })).toBe(200);
  // Zwei eigene Erfolgskonten ohne Pflicht-Kostenstelle, damit die Prüffälle nur die Steuer zeigen
  const status = await seite.evaluate(async (u) => {
    const r: number[] = [];
    for (const [nummer, bezeichnung, art, gruppe] of [["3411", "Beratung Probe", "ertrag", "34 Dienstleistungserlöse"], ["6511", "Büromaterial Probe", "aufwand", "65 Verwaltungs- und Informatikaufwand"]]) {
      const a = await fetch(`/v1/unternehmen/${u}/konten`, {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": `s11-${nummer}-${Date.now()}` },
        body: JSON.stringify({ nummer, bezeichnung, art, gruppe, kostenstelle: "optional" }),
      });
      r.push(a.status);
    }
    return r;
  }, u);
  expect(status).toEqual([201, 201]);
  await seite.goto(`/u/${u}/mehrwertsteuer`);
  await expect(seite.getByRole("heading", { level: 1, name: "Mehrwertsteuer" })).toBeVisible();
});

test.afterAll(async () => {
  await setzen({ ansicht: "system", dichte: "uebersichtlich" });
  await seite.context().close();
});

const bild = async (name: string) => {
  if (BILDER) await seite.screenshot({ path: `${BILDER}/${name}.png` });
};
const zeile = (code: string) => seite.locator("table.mwstcodes tbody tr").filter({ has: seite.locator("td.nummer", { hasText: new RegExp(`^${code}$`) }) });
const haken = (code: string) => seite.getByRole("checkbox", { name: `Code ${code} auswählen` });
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
const erfassung = () => seite.getByRole("form", { name: "Buchung erfassen" });
const vorschau = () => seite.getByRole("table", { name: "So wird gebucht" }).locator("tbody tr");

test("AK1: die Tabelle zeigt die Steuercodes der Vorgabe mit Satz, Typ, beiden Konten, Ziffern und Gültigkeit", async () => {
  await expect(seite.locator("table.mwstcodes thead th")).toHaveText(["", "Code", "Bezeichnung", "Satz", "Typ", "Betragsart", "Umsatzsteuerkonto", "Vorsteuerkonto", "Ziffer 1", "Ziffer 2", "Gültig von", "Gültig bis", "Kennzeichen", "Status"]);
  await expect(seite.locator("table.mwstcodes tbody tr")).toHaveCount(25);
  await expect(seite.getByText("25 von 25 Codes")).toBeVisible();
  await expect(zeile("V81").locator("td")).toHaveText(["", "V81", /8\.1%/, "8.1%", "Umsatzsteuer", "Inklusive", "2200", "", "200", "303", "01.01.2024", "", "", "Aktiv"]);
  await expect(zeile("MD81").locator("td").nth(4)).toHaveText("Vorsteuer");
  await expect(zeile("MD81").locator("td").nth(7)).toHaveText("1170");
  // Bezugsteuer: eigener Typ mit beiden Konten; Ziffer 1 = geschuldete Steuer, Ziffer 2 = Vorsteuer
  await expect(zeile("B81").locator("td")).toHaveText(["", "B81", /Bezug/, "8.1%", "Bezugsteuer", "Exklusive", "2200", "1171", "383", "405", "01.01.2024", "", "", "Aktiv"]);
  await expect(seite.locator(".aktionen.oben").getByRole("button")).toHaveText(["Code anlegen", "Aus Vorgabe ergänzen", "Sperren", "Aktivieren", "Löschen"]);
  await expect(stand()).toHaveText("Kein Code ausgewählt");
  for (const a of ["Sperren", "Aktivieren", "Löschen"]) await expect(aktion(a)).toBeDisabled();
  await bild("1-mwst-codes");
});

test("AK1: Filter nach Suche, Typ, Gültig am und Status", async () => {
  await seite.getByLabel("Typ").selectOption({ label: "Bezugsteuer" });
  await expect(seite.locator("table.mwstcodes tbody tr")).toHaveCount(1);
  await seite.getByLabel("Typ").selectOption({ label: "Alle" });
  await seite.getByLabel("Suche").fill("skonto");
  await expect(seite.locator("table.mwstcodes tbody tr").first()).toContainText("Skonto");
  await seite.getByLabel("Suche").fill("");
  // vor dem 1.1.2024 gilt keiner der Codes der Vorgabe
  await seite.getByLabel("Gültig am").fill("31.12.2023");
  await expect(seite.locator("table.mwstcodes tbody tr")).toHaveCount(0);
  await seite.getByLabel("Gültig am").fill("");
  await expect(seite.locator("table.mwstcodes tbody tr")).toHaveCount(25);
  await seite.getByLabel("Status").selectOption({ label: "Gesperrt" });
  await expect(seite.locator("table.mwstcodes tbody tr")).toHaveCount(0);
  await seite.getByLabel("Status").selectOption({ label: "Alle" });
});

test("AK2/AK3: Code anlegen und bearbeiten; der Typ bestimmt, welche Konten gelten", async () => {
  await aktion("Code anlegen").click();
  await expect(dialog().getByRole("heading")).toHaveText("Code anlegen");
  await dialog().getByLabel("Code").fill("v77");
  await expect(dialog().getByLabel("Code")).toHaveValue("V77");
  await dialog().getByLabel("Bezeichnung").fill("Verkauf 7.7% (bis 2023)");
  await dialog().getByLabel("Satz in %").fill("7,7");
  // Umsatzsteuer: nur das Umsatzsteuerkonto; Vorsteuer: nur das Vorsteuerkonto; Bezugsteuer: beide, Betragsart fest
  await expect(dialog().getByLabel("Vorsteuerkonto")).toBeDisabled();
  await dialog().getByLabel("Typ").selectOption({ label: "Vorsteuer" });
  await expect(dialog().getByLabel("Umsatzsteuerkonto")).toBeDisabled();
  await expect(dialog().getByLabel("Vorsteuerkonto")).toBeEnabled();
  await dialog().getByLabel("Typ").selectOption({ label: "Bezugsteuer" });
  await expect(dialog().getByLabel("Umsatzsteuerkonto")).toBeEnabled();
  await expect(dialog().getByLabel("Vorsteuerkonto")).toBeEnabled();
  await expect(dialog().getByLabel("Betragsart")).toBeDisabled();
  await expect(dialog().getByLabel("Betragsart")).toHaveValue("exklusive");
  await dialog().getByLabel("Typ").selectOption({ label: "Umsatzsteuer" });
  await dialog().getByRole("button", { name: "Anlegen" }).click();
  await expect(dialog().getByRole("alert")).toHaveText("Bitte das Umsatzsteuerkonto wählen");
  await dialog().getByLabel("Umsatzsteuerkonto").selectOption("2200");
  await dialog().getByLabel("Ziffer 1").fill("200");
  await dialog().getByLabel("Ziffer 2").fill("302");
  await dialog().getByLabel("Gültig von").fill("1.1.2018");
  await dialog().getByLabel("Gültig bis").fill("31.12.2023");
  await bild("2-code-anlegen");
  await dialog().getByRole("button", { name: "Anlegen" }).click();
  await expect(meldung()).toHaveText("Code V77 ist angelegt.");
  // Der Filter «Gültig am» ist leer: der abgelaufene Code ist zu sehen
  await expect(zeile("V77").locator("td")).toHaveText(["", "V77", "Verkauf 7.7% (bis 2023)", "7.7%", "Umsatzsteuer", "Inklusive", "2200", "", "200", "302", "01.01.2018", "31.12.2023", "", "Aktiv"]);
  // bearbeiten per Klick auf die Zeile
  await zeile("V77").locator("td").nth(2).click();
  await expect(dialog().getByRole("heading")).toHaveText("Code V77 bearbeiten");
  await dialog().getByLabel("Bezeichnung").fill("Verkauf 7.7% alt");
  await dialog().getByLabel("Satz in %").fill("7.70");
  await dialog().getByRole("button", { name: "Speichern" }).click();
  await expect(meldung()).toHaveText("Code V77 ist gespeichert.");
  await expect(zeile("V77")).toContainText("Verkauf 7.7% alt");
  // doppelter Code wird schon im Fenster gemeldet
  await aktion("Code anlegen").click();
  await dialog().getByLabel("Code").fill("V81");
  await dialog().getByLabel("Bezeichnung").fill("doppelt");
  await dialog().getByLabel("Satz in %").fill("8.1");
  await dialog().getByLabel("Umsatzsteuerkonto").selectOption("2200");
  await dialog().getByRole("button", { name: "Anlegen" }).click();
  await expect(dialog().getByRole("alert")).toHaveText("Den Code V81 gibt es bereits");
  await dialog().getByRole("button", { name: "Abbrechen" }).click();
});

test("AK6: Buchung erfassen mit MWST-Code: Steuer gerechnet, «So wird gebucht», Steuerzeile in der Buchung", async () => {
  await seite.goto(`/u/${u}/buchung-erfassen`);
  const f = erfassung();
  await f.getByLabel("Text").fill("Beratung Kunde Muster");
  await f.getByLabel("Soll").fill("1020");
  await f.getByLabel("Haben").fill("3411");
  await f.getByLabel("Betrag").fill("108.10");
  await expect(f.getByLabel("Steuer")).toBeDisabled();
  await f.getByLabel("MWST-Code").fill("V81");
  await expect(f.getByLabel("Steuer")).toHaveValue("8.10");
  await expect(f.locator("label", { hasText: "Steuer" }).locator("small")).toHaveText("inklusive, auf 2200");
  await expect(vorschau()).toHaveCount(3);
  await expect(vorschau().nth(0).locator("td")).toHaveText([/^3411/, "", "100.00", "V81", ""]);
  await expect(vorschau().nth(1).locator("td")).toHaveText([/^2200/, "", "8.10", "", /Steuer V81 8\.1%/]);
  await expect(vorschau().nth(2).locator("td")).toHaveText([/^1020/, "108.10", "", "", ""]);
  await bild("3-buchung-erfassen-steuer");
  await axe("Buchung erfassen mit Steuer");
  await f.getByRole("button", { name: "Erfassen (Enter)" }).click();
  await expect(f.getByLabel("Betrag")).toHaveValue("");
  await expect(f.getByLabel("MWST-Code")).toHaveValue("");

  // im Journal: Soll und Haben ohne die Steuerzeile, Spalte MWST, Betrag ist die ganze Summe
  await seite.goto(`/u/${u}/journal`);
  const j = seite.getByRole("table", { name: "Buchungen" }).locator("tbody tr").filter({ hasText: "Beratung Kunde Muster" });
  await expect(j.locator("td").nth(3)).toHaveText("1020");
  await expect(j.locator("td").nth(4)).toHaveText("3411");
  await expect(j.locator("td").nth(5)).toHaveText("V81");
  await expect(j.locator("td").nth(6)).toHaveText("108.10");
  // Entwurf: die erfasste Zeile mit dem erfassten Betrag; die Steuerzeile ergänzt Rebell
  await j.getByRole("link", { name: "Beratung Kunde Muster" }).click();
  const e = seite.getByRole("form", { name: "Entwurf bearbeiten" });
  await expect(e.getByRole("table", { name: "Zeilen" }).locator("tbody tr")).toHaveCount(2);
  await expect(e.getByLabel("Soll/Haben Zeile 2")).toHaveValue("H");
  await expect(e.getByLabel("Betrag Zeile 2")).toHaveValue("108.10");
  await expect(e.getByLabel("MWST-Code Zeile 2")).toHaveValue("V81");
  await expect(e.getByLabel("Steuer Zeile 2")).toHaveValue("8.10");
  await expect(e.getByText("ausgeglichen")).toBeVisible();
  const so = seite.getByRole("table", { name: "So wird gebucht" }).locator("tbody tr");
  await expect(so).toHaveCount(3);
  await expect(so.nth(2)).toContainText("Steuerzeile");
  await e.getByRole("button", { name: "Freigeben" }).click();
  await expect(seite.getByRole("heading", { level: 1 })).toContainText("Beleg");
  // gebucht: dieselbe Maske nur lesbar, darunter «So ist gebucht» mit der Steuerzeile
  await expect(seite.getByLabel("Betrag Zeile 2")).toBeDisabled();
  const z = seite.getByRole("table", { name: "So ist gebucht" }).locator("tbody tr");
  await expect(z).toHaveCount(3);
  await expect(z.nth(1).locator("td")).toHaveText([/^3411/, "", "100.00", "V81", ""]);
  await expect(z.nth(2).locator("td")).toHaveText([/^2200/, "", "8.10", "Steuerzeile", /Steuer V81/]);
  await bild("4-buchung-mit-steuerzeile");
});

test("AK7: der gerechnete Steuerbetrag lässt sich überschreiben; die Abweichung ist sichtbar und bleibt gespeichert", async () => {
  await seite.goto(`/u/${u}/buchung-erfassen`);
  const f = erfassung();
  await f.getByLabel("Text").fill("Büromaterial Papeterie");
  await f.getByLabel("Soll").fill("6511");
  await f.getByLabel("Haben").fill("1020");
  await f.getByLabel("Betrag").fill("108.10");
  await f.getByLabel("MWST-Code").fill("IB81");
  await expect(f.getByLabel("Steuer")).toHaveValue("8.10");
  await f.getByLabel("Steuer").fill("8.15");
  const klein = f.locator("label", { hasText: "Steuer" }).locator("small");
  await expect(klein).toContainText("gerechnet 8.10");
  await expect(klein.locator(".marke")).toHaveText("Abweichung 0.05");
  await expect(vorschau().nth(0).locator("td")).toHaveText([/^6511/, "99.95", "", "IB81", ""]);
  await expect(vorschau().nth(1).locator("td").nth(1)).toHaveText("8.15");
  await expect(vorschau().nth(2).locator("td")).toHaveText([/^1020/, "", "108.10", "", ""]);
  await bild("5-steuerbetrag-angepasst");
  await f.getByRole("button", { name: "Erfassen (Enter)" }).click();
  await expect(f.getByLabel("Betrag")).toHaveValue("");
  await seite.goto(`/u/${u}/journal`);
  await seite.getByRole("link", { name: "Büromaterial Papeterie" }).click();
  const e = seite.getByRole("form", { name: "Entwurf bearbeiten" });
  await expect(e.getByLabel("Steuer Zeile 1")).toHaveValue("8.15");
  await e.getByRole("button", { name: "Freigeben" }).click();
  await expect(seite.getByRole("heading", { level: 1 })).toContainText("Beleg");
  await expect(seite.getByRole("table", { name: "Zeilen" }).locator("tbody tr").first()).toContainText("Abweichung 0.05");
});

test("AK5/AK6: Bezugsteuer bucht die geschuldete Steuer und die Vorsteuer; gesperrte und ungültige Codes werden abgelehnt", async () => {
  await seite.goto(`/u/${u}/buchung-erfassen`);
  const f = erfassung();
  await f.getByLabel("Text").fill("Lizenz Ausland");
  await f.getByLabel("Soll").fill("6511");
  await f.getByLabel("Haben").fill("1020");
  await f.getByLabel("Betrag").fill("1000");
  await f.getByLabel("MWST-Code").fill("B81");
  await expect(vorschau()).toHaveCount(4);
  await expect(vorschau().locator("td:first-child")).toHaveText([/^6511/, /^2200/, /^1171/, /^1020/]);
  await expect(vorschau().nth(1).locator("td").nth(2)).toHaveText("81.00");
  await expect(vorschau().nth(2).locator("td").nth(1)).toHaveText("81.00");
  await expect(vorschau().nth(3).locator("td").nth(2)).toHaveText("1'000.00");
  await bild("6-bezugsteuer");
  // ein Code ausserhalb seiner Gültigkeit und ein unbekannter Code
  await f.getByLabel("MWST-Code").fill("V77");
  await f.getByRole("button", { name: "Erfassen (Enter)" }).click();
  await expect(f.getByRole("alert")).toContainText("MWST-Code V77 ist am");
  await f.getByLabel("MWST-Code").fill("XX9");
  await f.getByRole("button", { name: "Erfassen (Enter)" }).click();
  await expect(f.getByRole("alert")).toHaveText("MWST-Code XX9 gibt es nicht");
});

test("AK3/AK4: verwendeter Code: Code, Satz, Typ und Betragsart fest; Sammelaktionen sperren, aktivieren, löschen mit Grund", async () => {
  await seite.goto(`/u/${u}/mehrwertsteuer`);
  await seite.getByLabel("Gültig am").fill("");
  await expect(zeile("V81").locator(".marke")).toHaveText("verwendet");
  await zeile("V81").getByRole("button", { name: "Code V81 bearbeiten" }).focus();
  await seite.keyboard.press("Enter");
  await expect(dialog().getByRole("heading")).toHaveText("Code V81 bearbeiten");
  for (const feld of ["Code", "Satz in %"]) await expect(dialog().getByLabel(feld, { exact: true })).toBeDisabled();
  for (const name of ["typ", "betragsart"]) await expect(dialog().locator(`select[name=${name}]`)).toBeDisabled();
  for (const feld of ["Bezeichnung", "Ziffer 1", "Ziffer 2", "Gültig von", "Gültig bis"]) await expect(dialog().getByLabel(feld, { exact: true })).toBeEnabled();
  await expect(dialog().locator("select[name=umsatzsteuerKonto]")).toBeEnabled();
  await bild("7-code-verwendet");
  await axe("Fenster Code bearbeiten");
  await dialog().getByLabel("Ziffer 2").fill("303");
  await dialog().getByRole("button", { name: "Speichern" }).click();
  await expect(meldung()).toHaveText("Code V81 ist gespeichert.");

  // Sperren und Aktivieren wirken sofort
  for (const c of ["V77", "V38"]) await haken(c).check();
  await expect(stand()).toHaveText("2 Codes ausgewählt");
  await aktion("Sperren").click();
  await expect(meldung()).toHaveText("2 Codes gesperrt: V38, V77.");
  await expect(zeile("V38").locator(".status")).toHaveText("Gesperrt");
  for (const c of ["V77", "V38"]) await haken(c).check();
  await aktion("Aktivieren").click();
  await expect(meldung()).toHaveText("2 Codes aktiviert: V38, V77.");
  // Löschen: Rückfrage mit beiden Listen; der verwendete Code bleibt
  for (const c of ["V77", "V81"]) await haken(c).check();
  await aktion("Löschen").click();
  await expect(rueckfrage().getByRole("heading")).toHaveText("1 Code löschen?");
  await expect(rueckfrage().getByRole("list", { name: "Wird gelöscht" }).getByRole("listitem")).toHaveText([/^V77/]);
  await expect(rueckfrage().getByRole("list", { name: "Wird übersprungen" }).getByRole("listitem")).toHaveText([/^V81.*: verwendet$/]);
  await bild("8-loeschen-rueckfrage");
  await rueckfrage().getByRole("button", { name: "1 Code löschen" }).click();
  await expect(meldung()).toHaveText("1 Code gelöscht: V77.");
  await expect(uebersprungen()).toHaveText([/^V81.*\(verwendet\)$/]);
  await expect(zeile("V77")).toHaveCount(0);
  // Aus Vorgabe ergänzen: nichts fehlt
  await aktion("Aus Vorgabe ergänzen").click();
  await expect(meldung()).toHaveText("Alle Codes der Vorgabe sind bereits vorhanden.");
});

for (const ansicht of ["hell", "retro"] as const) {
  test(`AK12: Ansicht ${ansicht}: Seite Mehrwertsteuer und Buchung erfassen ohne Befund zur Barrierefreiheit`, async () => {
    expect(await setzen({ ansicht, dichte: "uebersichtlich" })).toBe(200);
    await seite.goto(`/u/${u}/mehrwertsteuer`);
    await expect(seite.locator("table.mwstcodes tbody tr").first()).toBeVisible();
    await expect(seite.locator("html")).toHaveAttribute("data-ansicht", ansicht);
    await haken("V26").check();
    await axe(`Mehrwertsteuer ${ansicht}`);
    if (ansicht === "retro") await bild("9-retro-mwst-codes");
    await seite.goto(`/u/${u}/buchung-erfassen`);
    const f = erfassung();
    await f.getByLabel("Soll").fill("1020");
    await f.getByLabel("Haben").fill("3411");
    await f.getByLabel("Betrag").fill("50");
    await f.getByLabel("MWST-Code").fill("V81");
    await f.getByLabel("Steuer").fill("3.80");
    await expect(vorschau()).toHaveCount(3);
    await axe(`Buchung erfassen ${ansicht}`);
  });
}
