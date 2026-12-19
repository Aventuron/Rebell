/**
 * Sprint 16 «Kreditoren & Agents» im Browser, gegen die echte API.
 * Läuft als letzte Datei (gleiche Testdatenbank): Anna Neukundin ist Inhaberin der Neukundin Treuhand.
 * Das Modell ist im Testserver durch ein Drehbuch ersetzt; PDF, QR-Code, Gateway und Protokoll sind echt.
 * Geprüft wird: Menupunkt, Schalter je Unternehmen, Hochladen mehrerer PDF, Eingangsliste mit Status, Prüfmaske mit
 * Confidence und Fundstelle im PDF, Abgleich mit den Stammdaten, Lieferant anlegen, Stammdaten aktualisieren,
 * Kontierung je MWST-Satz und je Position, Buchungsentwurf, Barrierefreiheit in Hell und Retro.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const EMAIL = "anna@neue-adresse.test";
const PASSWORT = "ein-ganz-neues-Passwort-2027";
const BILDER = process.env.E2E_BILDER;
let seite: Page;
let u = "";
let aufwand = "";
let kostenstelle = "";
let vorsteuer = "";

test.describe.configure({ mode: "serial" });

const setzen = (wahl: { ansicht?: string; dichte?: string }) =>
  seite.evaluate(async (b) => (await fetch("/v1/profil", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(b) })).status, wahl);
const rest = <T = unknown>(methode: string, pfad: string, body?: unknown) =>
  seite.evaluate(
    async ([methode, pfad, body]) => {
      const r = await fetch(pfad as string, {
        method: methode as string,
        headers: { ...(body ? { "content-type": "application/json" } : {}), ...(methode === "GET" ? {} : { "idempotency-key": `s16-${Math.random()}-${Date.now()}` }) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: r.status, daten: r.status === 204 ? null : await r.json() };
    },
    [methode, pfad, body] as const,
  ) as Promise<{ status: number; daten: T }>;
const bild = async (name: string) => {
  if (BILDER) await seite.screenshot({ path: `${BILDER}/${name}.png`, fullPage: true });
};
const axe = async (wo: string) => {
  const r = await new AxeBuilder({ page: seite }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${wo}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target.join(" ")} ${v.nodes[0]?.failureSummary?.replace(/\s+/g, " ").slice(0, 200)}`)).toEqual([]);
};
const pdf = async (szenario: string) => ({ name: `${szenario}.pdf`, mimeType: "application/pdf", buffer: Buffer.from(await (await seite.request.get(`/_test/rechnung/${szenario}`)).body()) });
const liste = async () => {
  await seite.goto(`/u/${u}/kreditoren/rechnungen`);
  await expect(seite.getByRole("heading", { level: 1, name: "Buchung erfassen" })).toBeVisible();
};
const hochladen = async (...szenarien: string[]) => {
  await seite.getByLabel("Rechnungen hochladen (PDF)").setInputFiles(await Promise.all(szenarien.map(pdf)));
};
const zeile = (datei: string) => seite.locator("table.rechnungen tbody tr").filter({ hasText: `${datei}.pdf` });
const oeffnen = async (datei: string) => {
  await zeile(datei).getByRole("link", { name: `${datei}.pdf` }).click();
  await expect(seite.getByRole("heading", { level: 1 })).toContainText("Rechnung prüfen");
};
const feld = (name: string) => seite.locator("label.feld").filter({ has: seite.locator(`span:text-matches("^${name}(?!-)")`) });

test.beforeAll(async ({ browser }) => {
  seite = await (await browser.newContext({ colorScheme: "light", locale: "de-CH", timezoneId: "Europe/Zurich", viewport: { width: 1600, height: 1000 } })).newPage();
  await seite.goto("/");
  await seite.getByLabel("E-Mail").fill(EMAIL);
  await seite.getByLabel("Passwort").fill(PASSWORT);
  await seite.getByRole("button", { name: "Anmelden" }).click();
  await expect(seite.getByRole("heading", { level: 1, name: "Journal" })).toBeVisible();
  u = /\/u\/([^/]+)\//.exec(seite.url())![1]!;
  expect(await setzen({ ansicht: "hell", dichte: "uebersichtlich" })).toBe(200);
  expect((await rest("PATCH", `/v1/unternehmen/${u}`, { kreditorenAktiv: true, kiAuslesenAktiv: false })).status).toBe(200);
  const firma = (await rest<{ id: string; kostenstellen_aktiv: boolean }[]>("GET", "/v1/unternehmen")).daten.find((x) => x.id === u)!;
  const konten = (await rest<{ nummer: string; art: string; gesperrt: boolean; kostenstelle: string }[]>("GET", `/v1/unternehmen/${u}/konten`)).daten;
  const konto = konten.find((k) => k.art === "aufwand" && !k.gesperrt && k.nummer.startsWith("6"))!;
  aufwand = konto.nummer;
  if (firma.kostenstellen_aktiv && konto.kostenstelle !== "nicht_erlaubt") kostenstelle = (await rest<{ nummer: string; aktiv: boolean }[]>("GET", `/v1/unternehmen/${u}/kostenstellen`)).daten.find((k) => k.aktiv)?.nummer ?? "";
  const codes = (await rest<{ code: string; typ: string; satz: string; gesperrt: boolean; betragsart: string }[]>("GET", `/v1/unternehmen/${u}/mwst-codes`)).daten;
  vorsteuer = codes.find((c) => c.typ === "vorsteuer" && Number(c.satz) === 8.1 && !c.gesperrt && c.betragsart !== "steuerbetrag" && c.betragsart !== "ohne")!.code;
  // Lieferant mit UID, Bankverbindung und Zahlungsbedingung
  const zb = await rest<{ id: string }>("POST", `/v1/unternehmen/${u}/zahlungsbedingungen`, { kuerzel: "S16N", bezeichnung: "30 Tage netto (S16)", tageNetto: 30 });
  expect(zb.status, JSON.stringify(zb.daten)).toBe(201);
  const p = await rest<{ nummer: number }>("POST", `/v1/unternehmen/${u}/geschaeftspartner`, {
    art: "firma", name: "Papeterie Zumstein AG", strasse: "Marktgasse", hausnummer: "14", plz: "3011", ort: "Bern", uid: "CHE-106.017.086", lieferant: true, zahlungsbedingungLieferantId: zb.daten.id,
  });
  expect(p.status, JSON.stringify(p.daten)).toBe(201);
  expect((await rest("POST", `/v1/unternehmen/${u}/geschaeftspartner/${p.daten.nummer}/bankverbindungen`, { iban: "CH3500790016931234567" })).status).toBe(201);
  await seite.reload();
});

test.afterAll(async () => {
  await setzen({ ansicht: "system", dichte: "uebersichtlich" });
  await seite.context().close();
});

test("AK1: Kreditoren › Buchung erfassen öffnet die Eingangsliste; ohne Schalter sagt die Seite, dass nur der QR-Code gelesen wird", async () => {
  const nav = seite.getByRole("navigation", { name: "Unternehmens-Menu" });
  const kr = nav.locator("details").filter({ has: seite.locator("summary", { hasText: /^Kreditoren$/ }) });
  if (!(await kr.evaluate((d) => (d as HTMLDetailsElement).open))) await kr.locator("summary").click();
  await kr.getByRole("link", { name: "Buchung erfassen" }).click();
  await expect(seite.getByRole("heading", { level: 1, name: "Buchung erfassen" })).toBeVisible();
  await expect(seite).toHaveURL(new RegExp(`/u/${u}/kreditoren/rechnungen$`));
  await expect(seite.locator(".ablage")).toContainText("Das Auslesen durch KI ist ausgeschaltet");
  await expect(seite.getByText("Noch keine Rechnung.")).toBeVisible();
});

test("AK5, AK10: Schalter aus: nur der QR-Code wird gelesen; IBAN und Betrag sind vorabgefüllt, der Lieferant über die IBAN erkannt", async () => {
  await hochladen("nur-qr");
  await expect(zeile("nur-qr").locator(".status")).toHaveText("bereit zur Prüfung", { timeout: 20_000 });
  await expect(zeile("nur-qr")).toContainText("Papeterie Zumstein AG");
  await expect(zeile("nur-qr")).toContainText("CHF 216.20");
  await oeffnen("nur-qr");
  await expect(seite.locator("[data-abgleich=eindeutig]")).toContainText("erkannt über die IBAN");
  await expect(feld("IBAN").locator("input")).toHaveValue("CH35 0079 0016 9312 3456 7");
  await expect(feld("IBAN").locator(".qr")).toBeVisible();
  await expect(feld("IBAN").locator(".cl")).toHaveText("Sehr hoch");
  await expect(feld("Rechnungsnummer").locator("input")).toHaveValue("");
  await expect(seite.locator("canvas")).toBeVisible();
});

test("AK27: der Inhaber schaltet «Rechnungen durch KI auslesen» in den Einstellungen ein; der Hinweis nennt Anthropic und die USA", async () => {
  await seite.goto(`/u/${u}/einstellungen`);
  const haken = seite.getByLabel("Rechnungen durch KI auslesen");
  await expect(haken).not.toBeChecked();
  await expect(seite.locator("#ki-auslesen-hinweis")).toContainText("Anthropic in den USA");
  await haken.check();
  await seite.getByRole("button", { name: "Speichern" }).click();
  await expect(seite.getByRole("status")).toContainText("Gespeichert");
  await liste();
  await expect(seite.locator(".ablage")).toContainText("Die Atomic-Agents lesen jede Rechnung im Hintergrund");
});

test("AK1, AK2, AK3: mehrere PDF auf einmal; die Liste zeigt «wird gelesen», danach «bereit zur Prüfung» bzw. «Fehler» mit Grund", async () => {
  await hochladen("bekannt", "offerte");
  await expect(zeile("bekannt")).toBeVisible();
  await expect(zeile("offerte")).toBeVisible();
  await expect(zeile("bekannt").locator(".status")).toHaveText("bereit zur Prüfung", { timeout: 30_000 });
  await expect(zeile("offerte").locator(".status")).toHaveText("Fehler", { timeout: 30_000 });
  await expect(zeile("offerte")).toContainText("Keine Rechnung erkannt");
  await expect(zeile("offerte").getByRole("button", { name: "Nochmals lesen" })).toBeVisible();
  await expect(zeile("bekannt")).toContainText("R-2026-501");
  await expect(zeile("bekannt")).toContainText("01.12.2026");
  await expect(seite.locator(".auswahlstand")).toContainText("2 bereit zur Prüfung");
  await bild("s16-1-eingangsliste");
  await axe("Eingangsliste hell");
});

test("AK4: dasselbe PDF nochmals hochladen wird gemeldet und nicht nochmals gelesen", async () => {
  await hochladen("bekannt");
  await expect(seite.getByText("bekannt.pdf: Dieses PDF steht schon in der Liste")).toBeVisible();
  await expect(zeile("bekannt")).toHaveCount(1);
});

test("AK16, AK17: Prüfmaske: Abgleich, Confidence je Feld, Klick ins Feld markiert die Fundstelle im PDF", async () => {
  await oeffnen("bekannt");
  await expect(seite.locator("[data-abgleich=eindeutig]")).toContainText("Papeterie Zumstein AG erkannt über die UID oder MWST-ID");
  await expect(seite.locator("[data-abgleich=eindeutig]")).toContainText("Die IBAN gehört zu diesem Lieferanten");
  await expect(feld("Lieferant").locator("select")).toHaveValue(/.+/);
  await expect(feld("Rechnungsnummer").locator("input")).toHaveValue("R-2026-501");
  await expect(feld("Rechnungsnummer").locator(".cl")).toHaveText("Hoch");
  await expect(feld("Rechnungsdatum").locator("input")).toHaveValue("01.12.2026");
  await expect(feld("Rechnungsreferenz").locator("input")).toHaveValue("Bestellung 4711");
  await expect(feld("Zahlungsbedingung").locator("select option:checked")).toContainText("S16N");
  await expect(feld("Fällig am").locator("input")).toHaveValue("31.12.2026");
  await expect(feld("IBAN").locator(".cl")).toHaveText("Sehr hoch");
  await expect(seite.getByText("Rechnungsinhalt: «Büromaterial: Kopierpapier und Toner»")).toBeVisible();
  await expect(seite.locator("canvas")).toBeVisible();
  await expect(seite.locator("[data-fundstelle-text]")).toContainText("Klick in ein Feld");
  await feld("Rechnungsnummer").locator("input").click();
  await expect(seite.locator("[data-fundstelle]").first()).toBeVisible();
  await expect(seite.locator("[data-fundstelle-text]")).toContainText("Markiert: Rechnungsnummer, gelesen vom Atomic-Agent «Rechnungsnummer»");
  await expect(seite.locator("[data-fundstelle-text]")).toContainText("Confidence Hoch");
  await bild("s16-2-pruefmaske");
  await axe("Prüfmaske hell");
});

test("AK23: «Alle gelesenen Werte» zeigt jeden Wert mit Quelle, Confidence und Fundstelle", async () => {
  await seite.getByRole("button", { name: "Alle gelesenen Werte" }).click();
  const dialog = seite.getByRole("dialog", { name: "Alle gelesenen Werte" });
  await expect(dialog.locator("tbody tr").filter({ hasText: "Bruttobetrag" }).first()).toContainText("216.20");
  await expect(dialog.locator("tbody tr").filter({ hasText: "QR-Code" }).first()).toBeVisible();
  await expect(dialog.locator("tbody tr").filter({ hasText: "Positionsinhalt" })).toHaveCount(2);
  await axe("Alle gelesenen Werte");
  await dialog.locator("tbody tr").filter({ hasText: "MWST-ID" }).click();
  await expect(dialog).toBeHidden();
  await expect(seite.locator("[data-fundstelle-text]")).toContainText("Markiert: MWST-ID");
});

test("AK18, AK19: Kontierung je MWST-Satz (Vorgabe) oder je Rechnungsposition; Netto, MWST und Brutto werden gerechnet; Summe gegen die Rechnung", async () => {
  const zeilen = seite.locator("table.kontierung tbody tr");
  await expect(zeilen).toHaveCount(1);
  await expect(seite.getByLabel("Zeile 1 Netto")).toHaveValue("200.00");
  await expect(seite.getByLabel("Zeile 1 MWST", { exact: true })).toHaveValue("16.20");
  await expect(seite.getByLabel("Zeile 1 Brutto")).toHaveValue("216.20");
  await expect(seite.locator("[data-summe]")).toContainText("stimmt überein");
  await seite.getByLabel(/Rechnungspositionen als Zeilen \(\s*2\s*\)/).check();
  await expect(zeilen).toHaveCount(2);
  await expect(seite.getByLabel("Zeile 1 Positionstext")).toHaveValue("Kopierpapier A4");
  await expect(seite.getByLabel("Zeile 2 Netto")).toHaveValue("110.00");
  await expect(seite.locator("[data-summe]")).toContainText("stimmt überein");
  await seite.locator("details.positionen summary").click();
  await expect(seite.locator("details.positionen tbody tr")).toHaveCount(2);
  await bild("s16-5-positionen");
  // Brutto ändern: Netto und MWST folgen, die Summe weicht ab
  await seite.getByLabel("Zeile 2 MWST-Code").fill(vorsteuer);
  await seite.getByLabel("Zeile 2 MWST-Code").blur();
  await seite.getByLabel("Zeile 2 Brutto").fill("108.10");
  await seite.getByLabel("Zeile 2 Brutto").blur();
  await expect(seite.getByLabel("Zeile 2 Netto")).toHaveValue("100.00");
  await expect(seite.getByLabel("Zeile 2 MWST", { exact: true })).toHaveValue("8.10");
  await expect(seite.locator("[data-summe]")).toContainText("weicht ab");
  await seite.getByLabel("Eine Zeile je MWST-Satz").check();
  await expect(zeilen).toHaveCount(1);
  await expect(seite.locator("[data-summe]")).toContainText("stimmt überein");
});

test("AK20: ohne Gegenkonto abgelehnt; «Als Entwurf speichern» legt den Buchungsentwurf an (Aufwand und Vorsteuer an Kreditoren), die Liste zeigt «erfasst»", async () => {
  await seite.getByRole("button", { name: "Als Entwurf speichern" }).click();
  await expect(seite.locator(".s16 p.fehler")).toContainText("Gegenkonto");
  await seite.getByLabel("Zeile 1 Gegenkonto").fill(aufwand);
  if (kostenstelle) await seite.getByLabel("Zeile 1 Kostenstelle").fill(kostenstelle);
  // mehrere Vorsteuer-Codes zu 8.1 %: Rebell schlägt keinen vor, die Person wählt
  await seite.getByLabel("Zeile 1 MWST-Code").fill(vorsteuer);
  await seite.getByLabel("Zeile 1 MWST-Code").blur();
  await expect(seite.getByLabel("Zeile 1 Brutto")).toHaveValue("216.20");
  await seite.getByRole("button", { name: "Als Entwurf speichern" }).click();
  await expect(seite).toHaveURL(/\/buchungen\//, { timeout: 15_000 });
  await expect(seite.locator("main")).toContainText("Entwurf");
  await expect(seite.locator("main")).toContainText("216.20");
  await expect(seite.locator("main")).toContainText("bekannt.pdf");
  await liste();
  await expect(zeile("bekannt").locator(".status")).toHaveText("erfasst");
  await expect(zeile("bekannt").getByRole("link", { name: "Buchung" })).toBeVisible();
  await zeile("bekannt").getByRole("link", { name: "bekannt.pdf" }).click();
  await expect(seite.getByRole("button", { name: "Als Entwurf speichern" })).toHaveCount(0);
  await expect(feld("Rechnungsnummer").locator("input")).toBeDisabled();
});

test("AK13: unbekannter Lieferant: Meldung, «Lieferant anlegen» mit den gelesenen Werten; die IBAN erst nach ausdrücklicher Bestätigung", async () => {
  await liste();
  await hochladen("unbekannt");
  await expect(zeile("unbekannt").locator(".status")).toHaveText("bereit zur Prüfung", { timeout: 30_000 });
  await expect(zeile("unbekannt")).toContainText("Lieferant nicht erkannt");
  await oeffnen("unbekannt");
  await expect(seite.locator("[data-abgleich=keiner]")).toContainText("Lieferant nicht in den Stammdaten");
  await seite.getByRole("button", { name: "Lieferant anlegen …" }).click();
  const dialog = seite.getByRole("dialog", { name: "Lieferant anlegen" });
  await expect(dialog.getByLabel(/^Name/)).toHaveValue("Gartenbau Hugentobler GmbH");
  await expect(dialog.getByLabel(/^UID/)).toHaveValue("CHE-314.829.070");
  await expect(dialog.getByLabel(/^PLZ/)).toHaveValue("6300");
  await expect(dialog.getByText("CH57 0078 1612 3456 7890 1")).toBeVisible();
  await bild("s16-3-lieferant-anlegen");
  await axe("Lieferant anlegen");
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Lieferant anlegen" }).click();
  await expect(dialog).toBeHidden();
  await expect(seite.locator("[data-abgleich=eindeutig]")).toContainText("Gartenbau Hugentobler GmbH erkannt");
  await expect(seite.locator("[data-abgleich=eindeutig]")).toContainText("Die IBAN gehört zu diesem Lieferanten");
  await expect(feld("Lieferant").locator("select option:checked")).toContainText("Gartenbau Hugentobler GmbH");
});

test("AK14: bekannter Lieferant mit neuer Adresse: Vorschlag «Stammdaten aktualisieren», je Feld gewählt, nie von selbst", async () => {
  await liste();
  await hochladen("umzug");
  await expect(zeile("umzug").locator(".status")).toHaveText("bereit zur Prüfung", { timeout: 30_000 });
  await oeffnen("umzug");
  const kasten = seite.locator("[data-abgleich=stammdaten]");
  await expect(kasten.locator("tbody tr")).toHaveCount(2);
  await expect(kasten.locator("tbody tr").filter({ hasText: "Strasse" })).toContainText("Marktgasse");
  await expect(kasten.locator("tbody tr").filter({ hasText: "Strasse" })).toContainText("Neuengasse");
  await expect(kasten.getByRole("button", { name: "0 Felder aktualisieren" })).toBeDisabled();
  await bild("s16-4-stammdaten");
  await axe("Stammdaten weichen ab");
  await kasten.getByLabel("Strasse übernehmen").check();
  await kasten.getByRole("button", { name: "1 Feld aktualisieren" }).click();
  await expect(kasten.locator("tbody tr")).toHaveCount(1);
  await expect(kasten.locator("tbody tr")).toContainText("Hausnummer");
  const p = (await rest<{ name: string; strasse: string; hausnummer: string }[]>("GET", `/v1/unternehmen/${u}/geschaeftspartner`)).daten.find((x) => x.name === "Papeterie Zumstein AG")!;
  expect([p.strasse, p.hausnummer]).toEqual(["Neuengasse", "14"]);
});

test("AK22: Verwerfen nimmt die Rechnung aus der Liste; «Rechnung ohne PDF erfassen» öffnet die leere Maske", async () => {
  await seite.getByRole("button", { name: "Verwerfen" }).click();
  await seite.getByRole("alertdialog").getByRole("button", { name: "Verwerfen" }).click();
  await expect(seite.getByRole("heading", { level: 1, name: "Buchung erfassen" })).toBeVisible();
  await expect(zeile("umzug")).toHaveCount(0);
  await seite.getByRole("button", { name: "Rechnung ohne PDF erfassen" }).click();
  await expect(seite.getByRole("heading", { level: 1 })).toContainText("Rechnung prüfen");
  await expect(seite.locator("canvas")).toHaveCount(0);
  await expect(feld("Rechnungsnummer").locator("input")).toHaveValue("");
  await axe("Maske ohne PDF");
});

test("AK29: Barrierefreiheit in der Ansicht Retro: Eingangsliste und Prüfmaske", async () => {
  expect(await setzen({ ansicht: "retro" })).toBe(200);
  await liste();
  await expect(seite.locator("html")).toHaveAttribute("data-ansicht", "retro");
  await axe("Eingangsliste retro");
  await oeffnen("unbekannt");
  await feld("Rechnungsnummer").locator("input").click();
  await expect(seite.locator("[data-fundstelle]").first()).toBeVisible();
  await bild("s16-6-retro-pruefmaske");
  await axe("Prüfmaske retro");
  expect(await setzen({ ansicht: "hell" })).toBe(200);
});
