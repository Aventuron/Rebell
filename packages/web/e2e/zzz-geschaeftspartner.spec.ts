/**
 * Sprint 13 «Geschäftspartner» im Browser, gegen die echte API.
 * Läuft als letzte Datei (darum «zzz-»; gleiche Testdatenbank): Anna Neukundin ist Inhaberin der Neukundin Treuhand.
 * Geprüft wird die Seite Stammdaten › Geschäftspartner: Liste mit Suche und Filtern, Anlegen (Firma, Privatperson),
 * Bearbeiten durch Klick auf die Zeile (kein Knopf «Ändern»), Kontaktpersonen, Bankverbindungen, Dublettenwarnung,
 * Auswahl über «Partner von/bis», Sperren und Aktivieren, die Ansicht für Lesende und die Barrierefreiheit.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const EMAIL = "anna@neue-adresse.test";
const PASSWORT = "ein-ganz-neues-Passwort-2027";
const BILDER = process.env.E2E_BILDER;
let seite: Page;
let u = "";
/** erste Partnernummer dieses Laufs (1001, wenn das Unternehmen noch keinen Partner hat) */
let n1 = 0;

test.describe.configure({ mode: "serial" });

const setzen = (wahl: { ansicht?: string; dichte?: string }) =>
  seite.evaluate(async (b) => (await fetch("/v1/profil", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(b) })).status, wahl);
/** Aufruf der API mit der Sitzung der Seite */
const rest = <T = unknown>(methode: string, pfad: string, body?: unknown) =>
  seite.evaluate(
    async ([methode, pfad, body]) => {
      const r = await fetch(pfad as string, {
        method: methode as string,
        headers: { ...(body ? { "content-type": "application/json" } : {}), ...(methode === "GET" ? {} : { "idempotency-key": `s13-${Math.random()}-${Date.now()}` }) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: r.status, daten: r.status === 204 ? null : await r.json() };
    },
    [methode, pfad, body] as const,
  ) as Promise<{ status: number; daten: T }>;
const bild = async (name: string) => {
  if (BILDER) await seite.screenshot({ path: `${BILDER}/${name}.png`, fullPage: true });
};
const nav = () => seite.getByRole("navigation", { name: "Unternehmens-Menu" });
const gruppe = (titel: string) => nav().locator("details").filter({ has: seite.locator("summary", { hasText: new RegExp(`^${titel}$`) }) });
const zeile = (nummer: number) => seite.locator("table.partner tbody tr").filter({ has: seite.locator("td.nummer", { hasText: new RegExp(`^${nummer}$`) }) });
const nummern = () => seite.locator("table.partner tbody tr td.nummer:has(button)");
const haken = (nummer: number) => seite.getByRole("checkbox", { name: `Geschäftspartner ${nummer} auswählen` });
const aktion = (name: string) => seite.locator(".aktionen.oben").getByRole("button", { name, exact: true });
const dialog = () => seite.getByRole("dialog");
const rueckfrage = () => seite.getByRole("alertdialog");
/** Feld im Fenster: die Beschriftung beginnt mit dem Namen (bei einer Auswahl folgen in der Beschriftung die Optionen) */
const feld = (name: string) => dialog().getByLabel(new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
const stand = () => seite.locator(".auswahlstand");
const meldung = () => seite.locator("p.ok[role=status]");
const uebersprungen = () => seite.locator("ul.uebersprungen li");
const dialogFehler = () => dialog().locator("p.fehler[role=alert]");
const axe = async (wo: string) => {
  const r = await new AxeBuilder({ page: seite }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${wo}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target.join(" ")} ${v.nodes[0]?.failureSummary?.replace(/\s+/g, " ").slice(0, 200)}`)).toEqual([]);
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
  expect((await rest("PATCH", `/v1/unternehmen/${u}`, { debitorenAktiv: true, kreditorenAktiv: true })).status).toBe(200);
  // Ausgangslage: kein Geschäftspartner; eine Zahlungsbedingung zur Auswahl (eine eigene Seite dafür gibt es noch nicht)
  const alt = (await rest<{ nummer: number }[]>("GET", `/v1/unternehmen/${u}/geschaeftspartner`)).daten;
  expect(alt).toEqual([]);
  n1 = 1001;
  const zb = (await rest<{ kuerzel: string }[]>("GET", `/v1/unternehmen/${u}/zahlungsbedingungen`)).daten;
  if (!zb.some((z) => z.kuerzel === "30N")) expect((await rest("POST", `/v1/unternehmen/${u}/zahlungsbedingungen`, { kuerzel: "30N", bezeichnung: "30 Tage netto", tageNetto: 30 })).status).toBe(201);
});

test.afterAll(async () => {
  await setzen({ ansicht: "system", dichte: "uebersichtlich" });
  await seite.context().close();
});

test("AK13/AK9: Menupunkt Stammdaten › Geschäftspartner; leere Liste; kein Knopf «Ändern» und kein «Löschen»", async () => {
  await seite.reload();
  const g = gruppe("Stammdaten");
  if (!(await g.evaluate((d) => (d as HTMLDetailsElement).open))) await g.locator("summary").click();
  await g.getByRole("link", { name: "Geschäftspartner", exact: true }).click();
  await expect(seite).toHaveURL(new RegExp(`/u/${u}/geschaeftspartner$`));
  await expect(seite.getByRole("heading", { level: 1, name: "Geschäftspartner" })).toBeVisible();
  await expect(g.getByRole("link", { name: "Geschäftspartner", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(seite.getByRole("main")).toContainText("Noch kein Geschäftspartner.");
  await expect(seite.locator(".aktionen.oben").getByRole("button")).toHaveText(["Geschäftspartner anlegen", "Sperren", "Aktivieren"]);
  await expect(aktion("Sperren")).toBeDisabled();
  await expect(aktion("Aktivieren")).toBeDisabled();
  await expect(stand()).toHaveText("Kein Geschäftspartner ausgewählt");
});

test("AK2/AK3/AK4/AK7: Firma anlegen; Rebell vergibt die Nummer; ungültige Angaben werden abgelehnt; der Partner bleibt zum Ergänzen offen", async () => {
  await aktion("Geschäftspartner anlegen").click();
  await expect(dialog().getByRole("heading", { name: "Geschäftspartner anlegen" })).toBeVisible();
  await expect(feld("Nummer")).toBeDisabled();
  await expect(feld("Nummer")).toHaveValue("");
  await expect(dialog()).toContainText("Kontaktpersonen und Bankverbindungen lassen sich erfassen, sobald der Geschäftspartner angelegt ist.");
  await expect(feld("Vorname")).toHaveCount(0);
  await dialog().getByRole("button", { name: "Anlegen" }).click();
  await expect(dialogFehler()).toHaveText("Bitte den Firmennamen eingeben");
  await feld("Name").fill("Garage Keller GmbH");
  await feld("Zusatz").fill("Abteilung Buchhaltung");
  await feld("Strasse").fill("Industriestrasse");
  await feld("Hausnummer").fill("12a");
  await feld("PLZ").fill("84000");
  await feld("Ort").fill("Winterthur");
  await expect(feld("Land")).toHaveValue("CH");
  await feld("E-Mail").fill("buchhaltung");
  await dialog().getByRole("button", { name: "Anlegen" }).click();
  await expect(dialogFehler()).toHaveText("E-Mail: Adresse ungültig");
  await feld("E-Mail").fill("buchhaltung@garage-keller.example");
  await dialog().getByRole("button", { name: "Anlegen" }).click();
  await expect(dialogFehler()).toHaveText("PLZ: vier Ziffern (Schweiz und Liechtenstein)");
  await feld("PLZ").fill("8400");
  await feld("Telefon").fill("+41 52 555 01 23");
  await feld("Website").fill("www.garage-keller.example");
  await feld("UID").fill("CHE-116.281.711");
  await dialog().getByRole("button", { name: "Anlegen" }).click();
  await expect(dialogFehler()).toContainText("UID");
  await feld("UID").fill("CHE-116.281.710");
  // Rollen: Kunde ist vorgewählt; ohne Rolle geht es nicht
  await expect(feld("Kunde")).toBeChecked();
  await feld("Kunde").uncheck();
  await dialog().getByRole("button", { name: "Anlegen" }).click();
  await expect(dialogFehler()).toHaveText("Ein Geschäftspartner ist Kunde, Lieferant oder beides");
  await feld("Kunde").check();
  await feld("Lieferant").check();
  await expect(feld("Sammelkonto Debitoren")).toHaveValue("1100");
  await expect(feld("Sammelkonto Kreditoren")).toHaveValue("2000");
  await feld("Zahlungsbedingung als Kunde").selectOption({ label: "30N · 30 Tage netto" });
  await feld("Bemerkung").fill("Rechnungen immer mit Bestellnummer.");
  await dialog().getByRole("button", { name: "Anlegen" }).click();
  await expect(meldung()).toHaveText(`Geschäftspartner ${n1} ist angelegt.`);
  // der Partner bleibt offen: jetzt mit Nummer, Kontaktpersonen und Bankverbindungen
  await expect(dialog().getByRole("heading", { name: `Geschäftspartner ${n1} bearbeiten` })).toBeVisible();
  await expect(feld("Nummer")).toHaveValue(String(n1));
  await expect(feld("Nummer")).toBeDisabled();
  await expect(feld("Name")).toHaveValue("Garage Keller GmbH");
  await expect(feld("Zahlungsbedingung als Kunde").locator("option:checked")).toHaveText("30N · 30 Tage netto");
  await expect(dialog()).toContainText("Keine Kontaktperson.");
  await expect(dialog()).toContainText("Keine Bankverbindung.");
});

test("AK5/AK6: Kontaktpersonen hinzufügen, ändern, entfernen; Bankverbindung erfassen, ungültige IBAN abgelehnt, nichts überschreibbar", async () => {
  await dialog().getByRole("button", { name: "Kontaktperson hinzufügen" }).click();
  await expect(dialog().getByRole("heading", { name: "Kontaktperson hinzufügen" })).toBeVisible();
  await dialog().getByRole("button", { name: "Hinzufügen" }).click();
  await expect(dialogFehler()).toHaveText("Bitte den Namen eingeben");
  await feld("Anrede").selectOption("herr");
  await feld("Vorname").fill("Markus");
  await feld("Name").fill("Keller");
  await feld("Funktion").fill("Inhaber");
  await feld("E-Mail").fill("m.keller@garage-keller.example");
  await bild("4-kontaktperson");
  await axe("Kontaktperson hinzufügen");
  await dialog().getByRole("button", { name: "Hinzufügen" }).click();
  const kontakte = () => dialog().locator("table.kontaktpersonen tbody tr");
  await expect(kontakte()).toHaveCount(1);
  await expect(kontakte().first().locator("td").nth(0)).toHaveText("Herr Markus Keller");
  await dialog().getByRole("button", { name: "Kontaktperson hinzufügen" }).click();
  await feld("Anrede").selectOption("frau");
  await feld("Vorname").fill("Sandra");
  await feld("Name").fill("Vogt");
  await dialog().getByRole("button", { name: "Hinzufügen" }).click();
  await expect(kontakte()).toHaveCount(2);
  // ändern durch Klick auf den Namen
  await dialog().getByRole("button", { name: "Kontaktperson Herr Markus Keller bearbeiten" }).click();
  await expect(dialog().getByRole("heading", { name: "Kontaktperson bearbeiten" })).toBeVisible();
  await feld("Funktion").fill("Geschäftsführer");
  await feld("Telefon").fill("+41 52 555 01 20");
  await dialog().getByRole("button", { name: "Speichern" }).click();
  await expect(kontakte().first().locator("td")).toHaveText(["Herr Markus Keller", "Geschäftsführer", "m.keller@garage-keller.example", "+41 52 555 01 20", "Entfernen"]);
  await dialog().getByRole("button", { name: "Kontaktperson Frau Sandra Vogt entfernen" }).click();
  await expect(kontakte()).toHaveCount(1);

  await dialog().getByRole("button", { name: "Bankverbindung erfassen" }).click();
  await expect(dialog().getByRole("heading", { name: "Bankverbindung erfassen" })).toBeVisible();
  await feld("IBAN").fill("CH93 0076 2011 6238 5295 8");
  await dialog().getByRole("button", { name: "Erfassen" }).click();
  await expect(dialogFehler()).toContainText("IBAN");
  await feld("IBAN").fill("CH93 0076 2011 6238 5295 7");
  await feld("Gültig ab").fill("1.9.2026");
  await bild("5-bankverbindung");
  await axe("Bankverbindung erfassen");
  await dialog().getByRole("button", { name: "Erfassen" }).click();
  const banken = () => dialog().locator("table.bankverbindungen tbody tr");
  await expect(banken()).toHaveCount(1);
  await expect(banken().first().locator("td").nth(0)).toHaveText("CH93 0076 2011 6238 5295 7");
  await expect(banken().first().locator("td").nth(1)).toHaveText("01.09.2026");
  await expect(banken().first().locator("td").nth(2)).toHaveText(/\S/);
  await expect(banken().first().locator("td").nth(3)).toHaveText("Gültig");
  // bestehende Bankverbindungen haben keine Eingabefelder und keine Aktion
  await expect(dialog().locator("table.bankverbindungen").locator("input, button")).toHaveCount(0);
  // für das Bild das ganze Fenster zeigen
  if (BILDER) await seite.setViewportSize({ width: 1440, height: 1750 });
  await bild("3-partner-firma");
  await seite.setViewportSize({ width: 1440, height: 900 });
  await axe("Geschäftspartner bearbeiten");
  await dialog().getByRole("button", { name: "Abbrechen" }).click();
  await expect(dialog()).toHaveCount(0);
  await expect(zeile(n1).locator("td")).toHaveText(["", String(n1), "Garage Keller GmbH", "Winterthur", "KundeLieferant", "CHE-116.281.710", "", "Aktiv"]);
});

test("AK3: Privatperson mit Anrede und Vorname; der Anzeigename ist «Name Vorname»", async () => {
  await aktion("Geschäftspartner anlegen").click();
  await feld("Art").selectOption("privatperson");
  await feld("Anrede").selectOption("frau");
  await feld("Vorname").fill("Anna");
  await feld("Name").fill("Meier");
  await feld("Ort").fill("Zürich");
  await bild("6-anlegen-privatperson");
  await dialog().getByRole("button", { name: "Anlegen" }).click();
  await expect(dialog().getByRole("heading", { name: `Geschäftspartner ${n1 + 1} bearbeiten` })).toBeVisible();
  await dialog().getByRole("button", { name: "Abbrechen" }).click();
  await expect(zeile(n1 + 1).locator("td").nth(2)).toHaveText("Meier Anna");
  await expect(zeile(n1 + 1).locator("td").nth(4)).toHaveText("Kunde");
});

test("AK10: gleicher Name und Ort: Warnung mit den Treffern, gespeichert wird erst nach «Trotzdem anlegen»; dieselbe UID wird abgelehnt", async () => {
  await aktion("Geschäftspartner anlegen").click();
  await feld("Name").fill("garage  keller gmbh");
  await feld("Ort").fill("WINTERTHUR");
  await feld("Kunde").uncheck();
  await feld("Lieferant").check();
  await dialog().getByRole("button", { name: "Anlegen" }).click();
  await expect(rueckfrage().getByRole("heading", { name: "Diesen Geschäftspartner gibt es vielleicht schon" })).toBeVisible();
  await expect(rueckfrage().getByRole("listitem")).toHaveText([`${n1} Garage Keller GmbH, Winterthur (Kunde, Lieferant)`]);
  await bild("7-dubletten-warnung");
  await axe("Dublettenwarnung");
  await rueckfrage().getByRole("button", { name: "Abbrechen" }).click();
  await expect(rueckfrage()).toHaveCount(0);
  expect((await rest<unknown[]>("GET", `/v1/unternehmen/${u}/geschaeftspartner`)).daten).toHaveLength(2);
  // dieselbe UID: harte Ablehnung, keine Rückfrage
  await feld("Name").fill("Keller Garage AG");
  await feld("UID").fill("CHE-116.281.710");
  await dialog().getByRole("button", { name: "Anlegen" }).click();
  await expect(dialogFehler()).toContainText("UID");
  await expect(rueckfrage()).toHaveCount(0);
  await feld("UID").fill("");
  await feld("Name").fill("Garage Keller GmbH");
  await dialog().getByRole("button", { name: "Anlegen" }).click();
  await rueckfrage().getByRole("button", { name: "Trotzdem anlegen" }).click();
  await expect(meldung()).toHaveText(`Geschäftspartner ${n1 + 2} ist angelegt.`);
  await dialog().getByRole("button", { name: "Abbrechen" }).click();
  await expect(nummern()).toHaveText([String(n1), String(n1 + 1), String(n1 + 2)]);
});

test("AK1: Suche (Nummer, Name, Ort, UID, E-Mail) und die Filter Rolle und Status; Kennzeichen «bebucht»", async () => {
  // ein Entwurf auf dem Sammelkonto nennt den ersten Partner: Kennzeichen «bebucht»
  const konten = (await rest<{ id: string; nummer: string }[]>("GET", `/v1/unternehmen/${u}/konten`)).daten;
  const id = (nr: string) => konten.find((k) => k.nummer === nr)!.id;
  const partner = (await rest<{ id: string; nummer: number }[]>("GET", `/v1/unternehmen/${u}/geschaeftspartner`)).daten;
  const b = await rest("POST", `/v1/unternehmen/${u}/buchungen`, {
    datum: "2026-12-10", text: "Rechnung Garage Keller",
    zeilen: [{ kontoId: id("1100"), seite: "S", betrag: "250.00", geschaeftspartnerId: partner.find((p) => p.nummer === n1)!.id }, { kontoId: id("1020"), seite: "H", betrag: "250.00" }],
  });
  expect(b.status, JSON.stringify(b.daten)).toBe(201);
  await seite.reload();
  await expect(zeile(n1).locator("td").nth(6)).toHaveText("bebucht");
  await expect(zeile(n1 + 1).locator("td").nth(6)).toHaveText("");
  const suche = seite.getByLabel("Suche");
  for (const [text, erwartet] of [
    [String(n1 + 1), [n1 + 1]],
    ["keller", [n1, n1 + 2]],
    ["zürich", [n1 + 1]],
    ["116.281", [n1]],
    ["garage-keller.example", [n1]],
    ["gibt es nicht", []],
  ] as const) {
    await suche.fill(text);
    await expect(nummern(), text).toHaveText(erwartet.map(String));
  }
  await suche.fill("");
  await seite.getByLabel("Rolle").selectOption("kunde");
  await expect(nummern()).toHaveText([String(n1), String(n1 + 1)]);
  await seite.getByLabel("Rolle").selectOption("lieferant");
  await expect(nummern()).toHaveText([String(n1), String(n1 + 2)]);
  await expect(seite.getByRole("main")).toContainText("2 von 3 Geschäftspartnern");
  await seite.getByLabel("Rolle").selectOption("alle");
  await bild("1-geschaeftspartner");
});

test("AK8/AK9: «Partner von/bis» hakt den Bereich an; Sperren und Aktivieren mit Meldung; gesperrt lässt sich nur aktivieren", async () => {
  await seite.getByLabel("Partner von").fill(String(n1 + 1));
  await seite.getByLabel("Partner bis").fill(String(n1 + 9));
  await seite.getByRole("button", { name: "Bereich auswählen" }).click();
  await expect(meldung()).toHaveText(`2 Geschäftspartner im Bereich ${n1 + 1} bis ${n1 + 9} ausgewählt.`);
  await expect(stand()).toHaveText("2 Geschäftspartner ausgewählt");
  await expect(haken(n1 + 1)).toBeChecked();
  await expect(haken(n1)).not.toBeChecked();
  await bild("2-auswahl-bereich");
  await aktion("Sperren").click();
  await expect(meldung()).toHaveText(`2 Geschäftspartner gesperrt: ${n1 + 1}, ${n1 + 2}.`);
  await expect(zeile(n1 + 2).locator("td").last()).toHaveText("Gesperrt");
  await expect(stand()).toHaveText("Kein Geschäftspartner ausgewählt");
  // gesperrt: das Fenster zeigt die Angaben, bietet aber nur «Aktivieren»
  await zeile(n1 + 2).click();
  await expect(dialog()).toContainText("Dieser Geschäftspartner ist gesperrt.");
  await expect(feld("Name")).toBeDisabled();
  await expect(feld("Bemerkung")).toBeDisabled();
  await expect(dialog().getByRole("button", { name: "Speichern" })).toHaveCount(0);
  await expect(dialog().getByRole("button", { name: "Kontaktperson hinzufügen" })).toHaveCount(0);
  await expect(dialog().getByRole("button", { name: "Bankverbindung erfassen" })).toHaveCount(0);
  await dialog().getByRole("button", { name: "Aktivieren" }).click();
  await expect(meldung()).toHaveText(`Geschäftspartner ${n1 + 2} ist aktiviert.`);
  // gemischte Auswahl: das Mögliche wird ausgeführt, das Übrige mit Grund gemeldet
  for (const n of [n1, n1 + 1, n1 + 2]) await haken(n).check();
  await aktion("Aktivieren").click();
  await expect(meldung()).toHaveText(`1 Geschäftspartner aktiviert: ${n1 + 1}.`);
  await expect(uebersprungen()).toHaveText([`${n1} Garage Keller GmbH (bereits aktiv)`, `${n1 + 2} Garage Keller GmbH (bereits aktiv)`]);
  // ändern durch Klick auf die Zeile; die Nummer bleibt fest
  await zeile(n1 + 1).click();
  await expect(feld("Nummer")).toBeDisabled();
  await feld("Telefon").fill("+41 44 555 01 01");
  await dialog().getByRole("button", { name: "Speichern" }).click();
  await expect(meldung()).toHaveText(`Geschäftspartner ${n1 + 1} ist gespeichert.`);
  await haken(n1 + 2).check();
  await aktion("Sperren").click();
  await seite.getByLabel("Status").selectOption("gesperrt");
  await expect(nummern()).toHaveText([String(n1 + 2)]);
  await seite.getByLabel("Status").selectOption("alle");
  // löschen lässt sich ein Partner auf keinem Weg
  expect((await rest("DELETE", `/v1/unternehmen/${u}/geschaeftspartner/${n1 + 2}`)).status).toBe(404);
});

test("AK11: Lesende sehen die Liste und die Angaben, aber keine Aktionen", async () => {
  // Eine lesende Person gibt es in dieser Testreihe nicht: die Antwort der API wird für diesen Test angepasst (die Rechte selbst prüft die API, siehe api.test.ts)
  await seite.route("**/v1/unternehmen", async (route) => {
    const antwort = await route.fetch();
    const liste = (await antwort.json()) as { id: string }[];
    await route.fulfill({ response: antwort, json: liste.map((x) => (x.id === u ? { ...x, inhaber: false, schreiben: false } : x)) });
  });
  await seite.reload();
  await expect(nummern()).toHaveCount(3);
  await expect(seite.locator(".aktionen.oben")).toHaveCount(0);
  await expect(seite.getByRole("main").getByRole("checkbox")).toHaveCount(0);
  await expect(seite.getByRole("button", { name: "Bereich auswählen" })).toHaveCount(0);
  // im Menu bleibt von den Stammdaten nur der Geschäftspartner
  await expect(gruppe("Stammdaten").getByRole("link")).toHaveText(["Geschäftspartner"]);
  await zeile(n1).click();
  await expect(dialog().getByRole("heading", { name: `Geschäftspartner ${n1}` })).toBeVisible();
  await expect(feld("Name")).toBeDisabled();
  await expect(dialog().locator("table.kontaktpersonen tbody tr")).toHaveCount(1);
  await expect(dialog().locator("table.bankverbindungen tbody tr")).toHaveCount(1);
  await expect(dialog().getByRole("button")).toHaveText(["Schliessen"]);
  await axe("Geschäftspartner für Lesende");
  await dialog().getByRole("button", { name: "Schliessen" }).click();
  await seite.unroute("**/v1/unternehmen");
  await seite.reload();
  await expect(aktion("Geschäftspartner anlegen")).toBeVisible();
});

for (const ansicht of ["hell", "retro"] as const) {
  test(`AK15: Barrierefreiheit der Seite Geschäftspartner und des Fensters in der Ansicht ${ansicht}`, async () => {
    expect(await setzen({ ansicht, dichte: "uebersichtlich" })).toBe(200);
    await seite.goto(`/u/${u}/geschaeftspartner`);
    await expect(nummern().first()).toBeVisible();
    await haken(n1).check();
    await axe(`Geschäftspartner ${ansicht}`);
    if (ansicht === "retro") await bild("8-retro-geschaeftspartner");
    await zeile(n1).click();
    await expect(feld("Name")).toHaveValue("Garage Keller GmbH");
    await axe(`Geschäftspartner bearbeiten ${ansicht}`);
    if (ansicht === "retro") await bild("9-retro-partner-firma");
    await dialog().getByRole("button", { name: "Abbrechen" }).click();
  });
}
