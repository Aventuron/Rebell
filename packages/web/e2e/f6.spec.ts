/**
 * Prüffälle F6 (Web-Oberfläche und Journal) im Browser, gegen die echte API.
 * AK1 Tastatur-Erfassung unter 20 s, AK2 Entwurf aus Claude mit einem Klick freigeben,
 * AK3 nur öffentliche API (jeder Aufruf der Oberfläche wird mitgeschrieben und geprüft), AK4 Zwei-Faktor einschalten.
 */
import { createHmac } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

const EMAIL = "reto@muster.test";
const PASSWORT = "ein-langes-Passwort-2026";
const HERKUNFT = "http://localhost:4310";

/** TOTP nach RFC 6238 (SHA-1, 6 Stellen, 30 s) */
function totp(base32: string, versatz = 0): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of base32.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => Number.parseInt(b, 2)));
  const zaehler = Buffer.alloc(8);
  zaehler.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + versatz));
  const h = createHmac("sha1", key).update(zaehler).digest();
  const o = h[h.length - 1]! & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

const aufrufe: { methode: string; url: string }[] = [];
let page: Page;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  page.on("request", (r) => aufrufe.push({ methode: r.method(), url: r.url() }));
});

test.afterAll(async () => {
  await page.close();
});

async function anmelden(code?: () => string) {
  await page.goto("/");
  await page.getByLabel("E-Mail").fill(EMAIL);
  await page.getByLabel("Passwort").fill(PASSWORT);
  await page.getByRole("button", { name: "Anmelden" }).click();
  if (code) {
    await page.getByLabel("Code aus der Authenticator-App").fill(code());
    await page.getByRole("button", { name: "Bestätigen" }).click();
  }
  await expect(page.getByRole("heading", { name: "Journal" })).toBeVisible();
}

/** Punkt im Unternehmens-Menu wählen; die Gruppe ist zugeklappt, ausser sie enthält die offene Seite */
async function menuPunkt(gruppe: string, punkt: string) {
  const nav = page.getByRole("navigation", { name: "Unternehmens-Menu" });
  const g = nav.locator("details").filter({ has: page.locator("summary", { hasText: new RegExp(`^${gruppe}$`) }) });
  if (!(await g.evaluate((d) => (d as HTMLDetailsElement).open))) await g.locator("summary").click();
  await g.getByRole("link", { name: punkt, exact: true }).click();
}
const zeile = (text: string) => page.getByRole("table", { name: "Buchungen" }).getByRole("row").filter({ hasText: text });

test("Anmeldung mit derselben Anmeldung wie für MCP, Unternehmenswahl führt ins Journal der Muster GmbH", async () => {
  await anmelden();
  await expect(page.getByRole("banner").getByLabel("Unternehmen")).toHaveValue(/.+/);
  await expect(page.getByRole("banner").getByLabel("Unternehmen").locator("option:checked")).toHaveText("Muster GmbH");
});

test("AK2: Entwurf aus Claude mit einem Klick freigeben; danach hat er eine Belegnummer", async () => {
  const z = zeile("Software-Abo Dezember");
  await expect(z).toContainText("aus Claude");
  await expect(z).toContainText("Entwurf");
  await expect(z.getByRole("cell").nth(1)).toHaveText("–");
  await z.getByRole("button", { name: /Freigeben/ }).click(); // ein Klick
  await expect(z).toContainText("gebucht");
  await expect(z.getByRole("cell").nth(1)).not.toHaveText("–");
  await expect(z.getByRole("cell").nth(1)).toHaveText(/\S+/);
});

test("AK1: Buchung mit zwei Zeilen nur mit der Tastatur in unter 20 Sekunden", async () => {
  // Sprint 14: erfasst wird auf «Buchung erfassen einfach», das Journal zeigt nur noch die Buchungen
  await expect(page.getByRole("form", { name: "Buchung erfassen" })).toHaveCount(0);
  await menuPunkt("Hauptbuch", "Buchung erfassen einfach");
  await expect(page.getByLabel("Datum")).toBeFocused(); // Fokus steht beim Öffnen im Datum
  const start = Date.now();
  const tippen = (s: string) => page.keyboard.type(s, { delay: 120 }); // gemächliches Tippen, etwa 8 Zeichen pro Sekunde
  await page.keyboard.press("ControlOrMeta+A");
  await tippen("3.12.");
  await page.keyboard.press("Tab");
  await tippen("Büromaterial Papeterie");
  await page.keyboard.press("Tab");
  await tippen("6500");
  await page.keyboard.press("Tab");
  await tippen("1020");
  await page.keyboard.press("Tab");
  await tippen("120.5");
  await page.keyboard.press("Enter");
  // danach steht der Fokus wieder im Text, das Datum bleibt für die nächste Buchung
  await expect(page.getByLabel("Betrag")).toHaveValue("");
  const dauer = (Date.now() - start) / 1000;
  console.log(`AK1: Erfassung mit der Tastatur in ${dauer.toFixed(1)} s`);
  expect(dauer).toBeLessThan(20);
  await expect(page.getByLabel("Text", { exact: true })).toBeFocused();
  await expect(page.getByLabel("Datum")).toHaveValue("03.12.2026");
  await menuPunkt("Hauptbuch", "Journal");
  const z = zeile("Büromaterial Papeterie");
  await expect(z).toBeVisible();
  await expect(z).toContainText("03.12.2026");
  await expect(z).toContainText("6500");
  await expect(z).toContainText("1020");
  await expect(z).toContainText("120.50");
  // über die API geprüft: ein Entwurf mit genau zwei Zeilen, Soll = Haben
  const u = new URL(page.url()).pathname.split("/")[2];
  const liste = await (await page.request.get(`/v1/unternehmen/${u}/buchungen?status=entwurf&mitZeilen=true`)).json();
  const b = liste.eintraege.find((x: { text: string }) => x.text === "Büromaterial Papeterie");
  expect(b.zeilen).toHaveLength(2);
  expect(b.zeilen.map((x: { seite: string; betrag: string }) => `${x.seite} ${x.betrag}`).sort()).toEqual(["H 120.50", "S 120.50"]);
});

test("Ungültige Eingaben werden in der Zeile gemeldet, nichts wird gespeichert", async () => {
  await menuPunkt("Hauptbuch", "Buchung erfassen einfach");
  await page.getByLabel("Text", { exact: true }).fill("Falsches Konto");
  await page.getByLabel("Soll").fill("9999");
  await page.getByLabel("Haben").fill("1020");
  await page.getByLabel("Betrag").fill("10");
  await page.keyboard.press("Enter");
  await expect(page.locator("form.erfassung .fehler")).toHaveText(/Soll-Konto 9999 gibt es nicht/);
  await menuPunkt("Hauptbuch", "Journal");
  await expect(zeile("Büromaterial Papeterie")).toBeVisible();
  await expect(zeile("Falsches Konto")).toHaveCount(0);
});

test("F7: Konto mit Pflicht-Kostenstelle verlangt die Kostenstelle schon bei der Erfassung", async () => {
  await menuPunkt("Hauptbuch", "Buchung erfassen einfach");
  await page.getByLabel("Text", { exact: true }).fill("Miete Dezember");
  await page.getByLabel("Soll").fill("6000");
  await page.getByLabel("Haben").fill("1020");
  await page.getByLabel("Betrag").fill("2400");
  await page.keyboard.press("Enter");
  await expect(page.locator("form.erfassung .fehler")).toHaveText(/verlangt eine Kostenstelle/);
  // exact: sonst trifft die Suche auch den Stern «Favorit: Kostenstellen» im Menu (Sprint 12)
  await page.getByLabel("Kostenstelle", { exact: true }).fill("100");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Betrag")).toHaveValue("");
  await menuPunkt("Hauptbuch", "Journal");
  const z = zeile("Miete Dezember");
  await expect(z).toBeVisible();
  await z.getByRole("button", { name: /Freigeben/ }).click();
  await expect(z).toContainText("gebucht");
});

test("Entwurf prüfen, ändern und freigeben; Gebuchtes nur stornieren (Gegenbuchung)", async () => {
  await zeile("Büromaterial Papeterie").getByRole("link").click();
  await expect(page.getByRole("heading", { name: /Entwurf/ })).toBeVisible();
  // Sammelbuchung: dritte Zeile mit Vorsteuer
  // Sprint 14: ein Entwurf öffnet sich in der erweiterten Maske (Soll/Haben als Auswahl, ein Betrag je Zeile)
  await page.getByLabel("Betrag Zeile 1").fill("111.55");
  await page.getByRole("button", { name: "Zeile hinzufügen" }).click();
  await page.getByLabel("Konto Zeile 3").fill("1170");
  await expect(page.getByLabel("Soll/Haben Zeile 3")).toHaveValue("S");
  await page.getByLabel("Betrag Zeile 3").fill("8.95");
  await expect(page.getByText("ausgeglichen")).toBeVisible();
  await page.getByRole("button", { name: "Änderungen speichern" }).click();
  await expect(page.getByRole("button", { name: "Freigeben" })).toBeEnabled();
  await page.getByRole("button", { name: "Freigeben" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Beleg/ })).toContainText("gebucht");
  // Gebuchtes zeigt dieselbe Maske, aber nur lesbar
  await expect(page.getByLabel("Betrag Zeile 1")).toBeDisabled();
  await expect(page.getByLabel("Betrag Zeile 1")).toHaveValue("111.55");
  await expect(page.getByRole("button", { name: "Zeile hinzufügen" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Änderungen speichern" })).toHaveCount(0);
  // Protokoll: Reto über die API (die Oberfläche hat keinen eigenen Weg)
  await expect(page.getByRole("table", { name: "Änderungsprotokoll" })).toContainText("Reto Test");
  await expect(page.getByRole("table", { name: "Änderungsprotokoll" })).toContainText("API");

  await page.getByRole("button", { name: "Stornieren" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Datum des Stornos").fill("4.12.2026");
  await dialog.getByRole("button", { name: "Stornieren" }).click();
  await expect(page.getByText("Storno von")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: /Beleg/ })).toContainText("gebucht");
});

test("Einstellungen: UID mit Prüfziffer, MWST-Methode (nur Inhaber)", async () => {
  await menuPunkt("Einstellungen", "Unternehmen");
  // Sprint 5: Die Muster GmbH stammt nicht aus einer Registrierung, die Adresse ist noch leer und wird hier erfasst
  await expect(page.getByLabel("Rechtsform")).toHaveValue("gmbh");
  await page.getByLabel("Strasse", { exact: true }).fill("Musterweg");
  await page.getByLabel("Strasse Nr.").fill("1");
  await page.getByLabel("PLZ").fill("8000");
  await page.getByLabel("Ort", { exact: true }).fill("Zürich");
  await page.getByLabel("UID").fill("CHE-116.281.711");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "UID" })).toContainText("UID ungültig");
  await page.getByLabel("UID").fill("CHE116281710");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Gespeichert" })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("UID")).toHaveValue("CHE-116.281.710");
  await expect(page.getByLabel("Ort", { exact: true })).toHaveValue("Zürich");
  await expect(page.getByLabel("MWST-Methode")).toHaveValue("effektiv");
});

test("F8: Bilanz und Erfolgsrechnung nach OR, Detail nach Kontengruppen umschaltbar, Export als PDF und CSV", async () => {
  await menuPunkt("Berichtswesen", "Bilanz");
  await expect(page.getByRole("heading", { name: "Bilanz" })).toBeVisible();
  await page.getByLabel("Stichtag").fill("2026-12-31");
  await expect(page.locator("span.ok", { hasText: "ausgeglichen" })).toBeVisible();
  const aktiven = page.getByRole("table", { name: "Aktiven" });
  await expect(aktiven.getByRole("row", { name: /Umlaufvermögen/ })).toBeVisible();
  await expect(aktiven.getByRole("row", { name: /^1020/ })).toHaveCount(0);
  await page.getByLabel("Detail nach Kontengruppen").check();
  await expect(aktiven.getByRole("row", { name: /1020/ })).toBeVisible();

  await menuPunkt("Berichtswesen", "Erfolgsrechnung");
  await page.getByLabel("von").fill("2026-01-01");
  await page.getByLabel("bis").fill("2026-12-31");
  const er = page.getByRole("table", { name: "Erfolgsrechnung" });
  await expect(er.getByRole("row", { name: /6570.*-49\.00/ })).toBeVisible();
  await expect(er.getByRole("row", { name: /Jahres(gewinn|verlust)/ })).toBeVisible();

  const [pdf] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "PDF" }).click()]);
  expect(pdf.suggestedFilename()).toBe("erfolgsrechnung-2026-01-01-2026-12-31.pdf");
  const [csv] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "CSV" }).click()]);
  expect(csv.suggestedFilename()).toMatch(/\.csv$/);

  await menuPunkt("Berichtswesen", "Saldenliste");
  await expect(page.getByRole("table", { name: "Saldenliste" }).getByRole("row", { name: /^Total/ })).toContainText("0.00");
});

test("F9: Beleg zur Buchung hochladen, im Archiv sehen, Archiv prüfen", async () => {
  await menuPunkt("Hauptbuch", "Journal");
  await zeile("Software-Abo Dezember").getByRole("link").first().click();
  const belege = page.getByRole("region", { name: "Belege" });
  await expect(belege.getByText("Noch kein Beleg verknüpft.")).toBeVisible();
  await belege.getByLabel(/Beleg hochladen/).setInputFiles({ name: "Rechnung Software-Abo.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% Testbeleg Software-Abo\n%%EOF\n") });
  await expect(belege.getByRole("link", { name: "Rechnung Software-Abo.pdf" })).toBeVisible();
  await expect(belege).toContainText("gesperrt bis 31.12.2036");

  await menuPunkt("Dokumentenarchiv", "Hauptbuchbelege");
  await expect(page.getByRole("table", { name: "Belege" }).getByRole("row", { name: /Rechnung Software-Abo\.pdf/ })).toBeVisible();
  await page.getByRole("button", { name: "Archiv prüfen" }).click();
  await expect(page.getByRole("status")).toContainText("Archiv unverändert");
  await expect(page.getByRole("status")).toContainText("1 Belege mit ihrem Prüfwert verglichen");
  // Sprint 6: jedes Glied ist sofort versiegelt und wird mit dem gesperrten Speicher verglichen
  await expect(page.getByRole("status")).toContainText(/[1-9]\d* versiegelte Glieder mit dem gesperrten Speicher verglichen, letztes Siegel vom/);
  await expect(page.getByText("jeder Eintrag wird sofort versiegelt")).toBeVisible();
  if (process.env.E2E_BILDER) await page.screenshot({ path: `${process.env.E2E_BILDER}/sprint-06-archiv-pruefen.png`, fullPage: true });
});

test("K8: Banana-Export wählen, Rückfrage entscheiden, Geschäftsjahr eröffnen, übernehmen; Abstimmung ohne Differenz", async () => {
  const start = Date.now();
  await menuPunkt("Einstellungen", "Datenübernahme");
  await page.getByLabel("Geschäftsjahr beginnt am").fill("2025-01-01");
  await page.getByLabel("Banana-Export (Excel oder Text)").setInputFiles(new URL("../../domain/testdaten/banana-excel-muster.xml", import.meta.url).pathname);
  await expect(page.getByRole("status")).toContainText("19 Konten gelesen");
  await expect(page.getByRole("status")).toContainText("1 Rückfragen offen");
  await expect(page.getByRole("button", { name: "Übernehmen" })).toBeDisabled();
  await page.getByLabel("Entscheid 1091").selectOption("anlegen:100 Flüssige Mittel");
  await expect(page.getByRole("status")).toContainText("Keine Rückfragen");
  await page.getByRole("button", { name: "Übernehmen" }).click();
  await expect(page.getByRole("alert")).toContainText("kein Geschäftsjahr beginnt am 2025-01-01");
  await page.getByRole("button", { name: "Geschäftsjahr ab 2025-01-01 eröffnen" }).click();
  // erst weiter, wenn das Geschäftsjahr eröffnet ist (die Meldung verschwindet); sonst kommt «Übernehmen» zu früh
  await expect(page.getByRole("button", { name: "Geschäftsjahr ab 2025-01-01 eröffnen" })).toHaveCount(0);
  await page.getByRole("button", { name: "Übernehmen" }).click();
  await expect(page.getByRole("status")).toContainText("Alle Konten stimmen mit Banana überein");
  const abstimmung = page.getByRole("table", { name: "Abstimmung" });
  await expect(abstimmung.getByRole("row", { name: /^1100 1100, D1, D2 3'200\.00 3'200\.00 0\.00$/ })).toBeVisible();
  expect(Date.now() - start).toBeLessThan(10 * 60 * 1000); // AK1, ohne Denkzeit des Benutzers
});

test("Sprint 4: Unternehmens-Menu links mit Home und allen Gruppen, Platzhalter, Kunden-Menu oben rechts", async () => {
  const links = page.getByRole("navigation", { name: "Unternehmens-Menu" });
  await expect(links.getByRole("link").first()).toHaveText("Home");
  const erwartet: Record<string, string[]> = {
    Hauptbuch: ["Journal", "Buchung erfassen einfach", "Buchung erfassen erweitert"],
    Debitoren: ["Buchung erfassen", "Offene Posten", "Mahnlauf"],
    Kreditoren: ["Buchung erfassen", "Offene Posten"],
    "Bank & Kasse": ["Bankbelege erfassen"],
    Mehrwertsteuer: ["MwSt. Abrechnung", "Vergangene MwSt. Abrechnungen", "MwSt. Umsatzabstimmung"],
    Berichtswesen: ["Bilanz", "Erfolgsrechnung", "Saldenliste", "Kontoauszug", "Jahresrechnung"],
    Dokumentenarchiv: ["Hauptbuchbelege", "Debitorenbelege", "Kreditorenbelege", "Bankbelege"],
    // Sprint 12: die Muster GmbH führt MWST, Debitoren, Kreditoren und Kostenstellen (server.mjs), darum ist alles sichtbar
    Stammdaten: ["Kontenplan", "Mehrwertsteuer", "Geschäftspartner", "Kostenstellen"],
    Einstellungen: ["Unternehmen", "Datenübernahme"],
  };
  await expect(links.locator("summary")).toHaveText(["Favoriten", ...Object.keys(erwartet)]);
  for (const [gruppe, punkte] of Object.entries(erwartet)) await expect(links.locator(`ul[aria-label="${gruppe}"] a`)).toHaveText(punkte);

  // nach dem Laden zugeklappt bis auf die Gruppe der offenen Seite (hier Einstellungen › Datenübernahme)
  await page.reload();
  await expect(links.locator("details[open] > summary")).toHaveText(["Einstellungen"]);
  await links.locator("summary", { hasText: "Favoriten" }).click();
  await expect(links.getByText("Noch keine Favoriten.")).toBeVisible();

  // Favoriten: jeder Benutzer wählt sie mit dem Stern; gleichnamige Punkte tragen die Gruppe im Namen
  const favoriten = links.locator('ul[aria-label="Favoriten"]');
  await links.locator("summary", { hasText: "Berichtswesen" }).click();
  await links.getByRole("button", { name: "Favorit: Bilanz" }).click();
  await expect(favoriten.getByRole("link")).toHaveText(["Bilanz"]);
  await links.locator("summary", { hasText: "Kreditoren" }).click();
  await links.getByRole("button", { name: "Favorit: Offene Posten (Kreditoren)" }).click();
  await expect(favoriten.getByRole("link")).toHaveText(["Offene Posten (Kreditoren)", "Bilanz"]);
  await page.reload();
  await expect(links.locator('ul[aria-label="Favoriten"] a')).toHaveText(["Offene Posten (Kreditoren)", "Bilanz"]);
  await links.locator("summary", { hasText: "Favoriten" }).click();
  await favoriten.getByRole("link", { name: "Bilanz" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Bilanz" })).toBeVisible();
  await expect(links.locator('ul[aria-label="Berichtswesen"]').getByRole("button", { name: "Favorit: Bilanz" })).toHaveAttribute("aria-pressed", "true");
  await favoriten.getByRole("button", { name: "Favorit: Bilanz" }).click();
  await favoriten.getByRole("button", { name: /Favorit: Offene Posten/ }).click();
  await expect(links.getByText("Noch keine Favoriten.")).toBeVisible();
  // eigener Scroll-Bereich: das Menu rollt für sich, die Seite als Ganzes nicht
  expect(await links.evaluate((n) => getComputedStyle(n).overflowY)).toBe("auto");
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);

  await links.getByRole("link", { name: "Home" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Muster GmbH" })).toBeVisible();
  await menuPunkt("Debitoren", "Mahnlauf");
  await expect(page.getByRole("heading", { level: 1, name: "Mahnlauf" })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("Platzhalter");
  await menuPunkt("Hauptbuch", "Buchung erfassen einfach");
  await expect(page.getByRole("form", { name: "Buchung erfassen" })).toBeVisible();

  const oben = page.getByRole("navigation", { name: "Kunden-Menu" });
  await expect(oben.getByRole("link", { name: "Super-Admin" })).toHaveCount(0);
  // ganz rechts der Benutzer, links davon die globalen Einstellungen
  await expect(oben.getByRole("button")).toHaveText([/Globale Einstellungen/, /Reto Test/]);
  await oben.getByRole("button", { name: "Globale Einstellungen" }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["Abo", "Zahlungsmethoden"]);
  await page.getByRole("menuitem", { name: "Abo" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Abo" })).toBeVisible();
  // ohne gewähltes Unternehmen gibt es kein Unternehmens-Menu
  await expect(links).toHaveCount(0);
});

test("AK4: Zwei-Faktor in der Oberfläche einschalten; danach verlangt die Anmeldung den Code", async () => {
  await page.getByRole("button", { name: /Reto Test/ }).click();
  await page.getByRole("menuitem", { name: "Sicherheit" }).click();
  await page.getByLabel("Passwort zur Bestätigung").fill(PASSWORT);
  await page.getByRole("button", { name: "Zwei-Faktor einschalten" }).click();
  await expect(page.getByAltText("QR-Code für die Authenticator-App")).toBeVisible();
  const geheimnis = (await page.getByTestId("geheimnis").textContent())!;
  await page.getByLabel("Code aus der App").fill(totp(geheimnis));
  await page.getByRole("button", { name: "Bestätigen und einschalten" }).click();
  await expect(page.getByRole("status")).toContainText("Zwei-Faktor ist eingeschaltet");

  await page.getByRole("button", { name: /Reto Test/ }).click();
  await page.getByRole("menuitem", { name: "Abmelden" }).click();
  await expect(page.getByRole("heading", { name: "Bei Rebell anmelden" })).toBeVisible();
  await anmelden(() => totp(geheimnis));
});

test("AK3: die Oberfläche nutzt ausschliesslich die öffentliche API", async ({ request }) => {
  const doc = await (await request.get("/v1/openapi.json")).json();
  const muster = Object.entries(doc.paths as Record<string, Record<string, unknown>>).flatMap(([pfad, ops]) =>
    Object.keys(ops).map((m) => ({ methode: m.toUpperCase(), re: new RegExp(`^${pfad.replace(/\{[^}]+\}/g, "[^/]+")}$`) })),
  );
  const fremd: string[] = [];
  let api = 0;
  for (const a of aufrufe) {
    const url = new URL(a.url);
    if (url.origin !== HERKUNFT) {
      if (url.protocol !== "data:") fremd.push(`${a.methode} ${a.url} (fremde Herkunft)`);
      continue;
    }
    if (!url.pathname.startsWith("/v1/")) {
      if (a.methode !== "GET") fremd.push(`${a.methode} ${url.pathname}`);
      continue; // Dateien der Oberfläche
    }
    api++;
    if (url.pathname.startsWith("/v1/auth/")) continue; // Anmeldung (Better Auth), dieselbe wie für MCP
    if (!muster.some((x) => x.methode === a.methode && x.re.test(url.pathname))) fremd.push(`${a.methode} ${url.pathname}`);
  }
  expect(api).toBeGreaterThan(10);
  expect(fremd).toEqual([]);
});
