/**
 * Sprint 7 «Kontenplan» im Browser, gegen die echte API.
 * Baut auf f11.spec.ts und sprint5.spec.ts auf (läuft danach, gleiche Testdatenbank): Anna Neukundin ist Inhaberin der
 * Neukundin Treuhand, schlanker KMU-Kontenplan. Geprüft wird die Seite Stammdaten › Kontenplan: Tabelle, anlegen,
 * bearbeiten, sperren, aktivieren, löschen, ergänzen und was bei bebuchten und gesperrten Konten nicht geht.
 * Seit Sprint 9 öffnet ein Klick auf die Zeile das Konto; gesperrt, aktiviert und gelöscht wird über die Auswahl
 * (Checkbox je Zeile) und die Sammelaktionen. Die Sammelaktionen selbst prüft sprint9.spec.ts.
 */
import { expect, test, type Page } from "@playwright/test";
import { FARBSCHEMA } from "../playwright.config.js";

const EMAIL = "anna@neue-adresse.test";
const PASSWORT = "ein-ganz-neues-Passwort-2027";
const BILDER = process.env.E2E_BILDER;
let seite: Page;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  seite = await (await browser.newContext({ colorScheme: FARBSCHEMA, locale: "de-CH", timezoneId: "Europe/Zurich", viewport: { width: 1440, height: 900 } })).newPage();
  await seite.goto("/");
  await seite.getByLabel("E-Mail").fill(EMAIL);
  await seite.getByLabel("Passwort").fill(PASSWORT);
  await seite.getByRole("button", { name: "Anmelden" }).click();
  await expect(seite.getByRole("heading", { name: "Journal" })).toBeVisible();
  // Sprint 9: Die Spalte und das Feld «Kostenstelle» gibt es nur mit aktivierten Kostenstellen (neue Unternehmen starten ohne)
  const u = /\/u\/([^/]+)\//.exec(seite.url())![1]!;
  const status = await seite.evaluate(
    async (u) => (await fetch(`/v1/unternehmen/${u}`, { method: "PATCH", headers: { "content-type": "application/json", "idempotency-key": `s7-ks-${Date.now()}` }, body: JSON.stringify({ kostenstellenAktiv: true }) })).status,
    u,
  );
  expect(status).toBe(200);
});

test.afterAll(async () => {
  await seite.context().close();
});

const bild = async (name: string, ganz = false) => {
  if (BILDER) await seite.screenshot({ path: `${BILDER}/${name}.png`, fullPage: ganz });
};

const zeile = (nummer: string) => seite.locator("table.kontenplan tbody tr").filter({ has: seite.locator("td.nummer", { hasText: new RegExp(`^${nummer}$`) }) });
const dialog = () => seite.getByRole("dialog");
const waehlen = (nummer: string) => seite.getByRole("checkbox", { name: `Konto ${nummer} auswählen` }).check();
const aktion = (name: string) => seite.locator(".aktionen.oben").getByRole("button", { name, exact: true });

test("AK1: Menu Stammdaten (seit Sprint 10, vorher Einstellungen): Kontenplan, Mehrwertsteuer; mit Stern für die Favoriten", async () => {
  const nav = seite.getByRole("navigation", { name: "Unternehmens-Menu" });
  const g = nav.locator("details").filter({ has: seite.locator("summary", { hasText: /^Stammdaten$/ }) });
  if (!(await g.evaluate((d) => (d as HTMLDetailsElement).open))) await g.locator("summary").click();
  await expect(g.getByRole("link")).toHaveText(["Kontenplan", "Mehrwertsteuer", "Geschäftspartner"]);
  await g.getByRole("link", { name: "Kontenplan", exact: true }).click();
  await expect(seite.getByRole("heading", { level: 1, name: "Kontenplan" })).toBeVisible();
  await expect(g.getByRole("button", { name: /Kontenplan/ })).toBeVisible();
});

test("AK1: die Tabelle zeigt alle Konten mit Art, Gruppe, MWST, Kennzeichen und Status", async () => {
  await expect(seite.locator("table.kontenplan thead th")).toHaveText(["", "Nummer", "Bezeichnung", "Art", "Gruppe", "MWST", "Kostenstelle", "Kennzeichen", "Status"]);
  await expect(zeile("1020")).toContainText("Aktiv");
  await expect(zeile("1020")).toContainText("100 Flüssige Mittel");
  await expect(zeile("1020")).toContainText("Optional");
  await expect(zeile("1100")).toContainText("Sammelkonto Debitoren");
  await expect(zeile("2000")).toContainText("Sammelkonto Kreditoren");
  // keine Knöpfe je Zeile mehr, nur die Nummer als Zugang zum Bearbeiten
  await expect(zeile("1100").getByRole("button")).toHaveText(["1100"]);
  // Suche und Filter
  await seite.getByLabel("Suche").fill("bank");
  await expect(zeile("1020")).toBeVisible();
  await expect(zeile("1100")).toHaveCount(0);
  await seite.getByLabel("Suche").fill("");
  await bild("1-kontenplan");
});

test("AK2: Konto anlegen: Art wird aus der Nummer vorgeschlagen, vergebene Nummer wird gemeldet", async () => {
  await seite.getByRole("button", { name: "Konto anlegen" }).click();
  await dialog().getByLabel("Nummer").fill("1020");
  await expect(dialog().getByLabel("Art")).toHaveValue("aktiv");
  await dialog().getByLabel("Bezeichnung").fill("Doppelt");
  await dialog().getByLabel("Gruppe").selectOption("100 Flüssige Mittel");
  await dialog().getByRole("button", { name: "Anlegen" }).click();
  await expect(dialog().getByRole("alert")).toContainText("gibt es bereits");
  await dialog().getByLabel("Nummer").fill("6588");
  await expect(dialog().getByLabel("Art")).toHaveValue("aufwand");
  await dialog().getByLabel("Bezeichnung").fill("Cloud-Dienste");
  await dialog().getByLabel("Gruppe").selectOption("65 Verwaltungs- und Informatikaufwand");
  await dialog().locator("select[name=mwst]").selectOption("ja");
  await bild("2-konto-anlegen");
  await dialog().getByRole("button", { name: "Anlegen" }).click();
  await expect(seite.getByRole("status")).toHaveText("Konto 6588 ist angelegt.");
  await expect(zeile("6588")).toContainText("Cloud-Dienste");
  await expect(zeile("6588")).toContainText("Ja");
  await expect(zeile("6588")).not.toContainText("bebucht");
});

test("AK3: unbebuchtes Konto: alles änderbar, auch Nummer und Art", async () => {
  await zeile("6588").getByRole("button", { name: "Konto 6588 bearbeiten" }).click();
  await expect(dialog().getByLabel("Nummer")).toBeEnabled();
  await expect(dialog().getByLabel("Art")).toBeEnabled();
  await dialog().getByLabel("Nummer").fill("6589");
  await dialog().getByLabel("Bezeichnung").fill("Cloud und Hosting");
  await dialog().locator("select[name=mwst]").selectOption("optional");
  // Aufwandkonto: Vorgabe «Pflicht»
  await expect(dialog().locator("select[name=kostenstelle]")).toHaveValue("pflicht");
  await dialog().locator("select[name=kostenstelle]").selectOption("nicht_erlaubt");
  await dialog().getByRole("button", { name: "Speichern" }).click();
  await expect(seite.getByRole("status")).toHaveText("Konto 6589 ist gespeichert.");
  await expect(zeile("6588")).toHaveCount(0);
  await expect(zeile("6589")).toContainText("Cloud und Hosting");
  await expect(zeile("6589").locator("td").nth(6)).toHaveText("Nicht erlaubt");
  await zeile("6589").getByRole("button", { name: "Konto 6589 bearbeiten" }).click();
  await dialog().locator("select[name=kostenstelle]").selectOption("optional");
  await dialog().getByRole("button", { name: "Speichern" }).click();
  await expect(seite.getByRole("status")).toHaveText("Konto 6589 ist gespeichert.");
});

test("AK4/AK8: bebuchtes Konto (schon ein Entwurf genügt): Nummer und Art fest, nicht löschbar; der Rest bleibt änderbar", async () => {
  // ein Entwurf über die API, mit der Sitzung der Seite
  const r = await seite.evaluate(async () => {
    const u = location.pathname.split("/")[2]!;
    const konten = (await (await fetch(`/v1/unternehmen/${u}/konten`)).json()) as { nummer: string; id: string }[];
    const id = (n: string) => konten.find((k) => k.nummer === n)!.id;
    const b = await fetch(`/v1/unternehmen/${u}/buchungen`, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": `s7-entwurf-${Date.now()}` },
      body: JSON.stringify({ datum: new Date().toISOString().slice(0, 10), text: "Hosting", zeilen: [{ kontoId: id("6589"), seite: "S", betrag: "30.00" }, { kontoId: id("1020"), seite: "H", betrag: "30.00" }] }),
    });
    return b.status;
  });
  expect(r).toBe(201);
  await seite.reload();
  await expect(zeile("6589")).toContainText("bebucht");
  // ein Klick irgendwo auf die Zeile öffnet das Konto
  await zeile("6589").locator("td").nth(2).click();
  await expect(dialog().getByLabel("Nummer")).toBeDisabled();
  await expect(dialog().getByLabel("Art")).toBeDisabled();
  await dialog().getByLabel("Bezeichnung").fill("Hosting");
  await dialog().getByLabel("Gruppe").selectOption("67 Sonstiger betrieblicher Aufwand");
  await dialog().locator("select[name=mwst]").selectOption("nein");
  await expect(dialog().getByLabel("MWST-Code (Vorschlag)")).toBeDisabled();
  await bild("3-bebucht-bearbeiten");
  await dialog().getByRole("button", { name: "Speichern" }).click();
  await expect(seite.getByRole("status")).toHaveText("Konto 6589 ist gespeichert.");
  await expect(zeile("6589")).toContainText("Hosting");
  await expect(zeile("6589")).toContainText("67 Sonstiger betrieblicher Aufwand");
  await expect(zeile("6589")).toContainText("Nein");
});

test("AK5/AK6: sperren und aktivieren; gesperrt ist nichts änderbar, und das Konto wird beim Erfassen nicht mehr vorgeschlagen", async () => {
  await waehlen("6589");
  await aktion("Sperren").click();
  await expect(seite.getByRole("status")).toHaveText("1 Konto gesperrt: 6589.");
  await expect(zeile("6589")).toContainText("Gesperrt");
  // gesperrt: das Konto lässt sich nur ansehen
  await zeile("6589").getByRole("button", { name: "Konto 6589 ansehen" }).click();
  await expect(dialog().getByRole("heading")).toHaveText("Konto 6589 (gesperrt)");
  await expect(dialog().getByLabel("Bezeichnung")).toBeDisabled();
  await expect(dialog().getByRole("button", { name: "Speichern" })).toHaveCount(0);
  await dialog().getByRole("button", { name: "Schliessen" }).click();
  await seite.getByLabel("Status").selectOption("gesperrt");
  await expect(seite.locator("table.kontenplan tbody tr")).toHaveCount(1);
  await bild("4-gesperrt");
  await seite.getByLabel("Status").selectOption("alle");
  // die API lehnt Änderungen und neue Zeilen ab
  const codes = await seite.evaluate(async () => {
    const u = location.pathname.split("/")[2]!;
    const konten = (await (await fetch(`/v1/unternehmen/${u}/konten`)).json()) as { nummer: string; id: string }[];
    const id = (n: string) => konten.find((k) => k.nummer === n)!.id;
    const kopf = (s: string) => ({ "content-type": "application/json", "idempotency-key": `s7-${s}-${Date.now()}` });
    const aendern = await fetch(`/v1/unternehmen/${u}/konten/6589`, { method: "PATCH", headers: kopf("aendern"), body: JSON.stringify({ bezeichnung: "geht nicht" }) });
    const zeilen = [{ kontoId: id("6589"), seite: "S", betrag: "5.00" }, { kontoId: id("1020"), seite: "H", betrag: "5.00" }];
    const entwurf = await fetch(`/v1/unternehmen/${u}/buchungen`, { method: "POST", headers: kopf("entwurf"), body: JSON.stringify({ datum: new Date().toISOString().slice(0, 10), zeilen }) });
    return [(await aendern.json()).code, (await entwurf.json()).code];
  });
  expect(codes).toEqual(["konto_gesperrt", "konto_gesperrt"]);
  // Erfassen: das gesperrte Konto fehlt in den Vorschlägen
  const nav = seite.getByRole("navigation", { name: "Unternehmens-Menu" });
  const hb = nav.locator("details").filter({ has: seite.locator("summary", { hasText: /^Hauptbuch$/ }) });
  if (!(await hb.evaluate((d) => (d as HTMLDetailsElement).open))) await hb.locator("summary").click();
  await hb.getByRole("link", { name: "Buchung erfassen einfach", exact: true }).click();
  await expect(seite.locator("datalist#konten option[value='1020']")).toHaveCount(1);
  await expect(seite.locator("datalist#konten option[value='6589']")).toHaveCount(0);
  await seite.goBack();
  await expect(seite.getByRole("heading", { level: 1, name: "Kontenplan" })).toBeVisible();
  await waehlen("6589");
  await aktion("Aktivieren").click();
  await expect(seite.getByRole("status")).toHaveText("1 Konto aktiviert: 6589.");
  await expect(zeile("6589").getByRole("button", { name: "Konto 6589 bearbeiten" })).toBeVisible();
});

test("AK8: ein unbebuchtes Konto löschen, mit Rückfrage", async () => {
  await seite.getByRole("button", { name: "Konto anlegen" }).click();
  await dialog().getByLabel("Nummer").fill("6595");
  await dialog().getByLabel("Bezeichnung").fill("Versehentlich angelegt");
  await dialog().getByLabel("Gruppe").selectOption("65 Verwaltungs- und Informatikaufwand");
  await dialog().getByRole("button", { name: "Anlegen" }).click();
  await expect(zeile("6595")).toBeVisible();
  await waehlen("6595");
  await aktion("Löschen").click();
  await expect(seite.getByRole("alertdialog").getByRole("heading")).toHaveText("1 Konto löschen?");
  await expect(seite.getByRole("alertdialog").getByRole("list", { name: "Wird gelöscht" }).getByRole("listitem")).toHaveText(["6595 Versehentlich angelegt"]);
  await seite.getByRole("alertdialog").getByRole("button", { name: "1 Konto löschen" }).click();
  await expect(seite.getByRole("status")).toHaveText("1 Konto gelöscht: 6595.");
  await expect(zeile("6595")).toHaveCount(0);
});

test("Konten aus dem KMU-Kontenrahmen ergänzen", async () => {
  await seite.getByRole("button", { name: "Aus KMU-Kontenrahmen ergänzen" }).click();
  const erste = dialog().locator("tbody tr").first();
  const nummer = (await erste.locator("td.nummer").innerText()).trim();
  await expect(zeile(nummer)).toHaveCount(0);
  await erste.getByRole("checkbox").check();
  await bild("5-ergaenzen");
  await dialog().getByRole("button", { name: "1 ergänzen" }).click();
  await expect(seite.getByRole("status")).toHaveText("1 Konto ergänzt.");
  await expect(zeile(nummer)).toBeVisible();
});
