/**
 * Sprint 14 «Buchungsmethodik» im Browser, gegen die echte API.
 * Läuft als letzte Datei (darum «zzz-»; gleiche Testdatenbank): Anna Neukundin ist Inhaberin der Neukundin Treuhand.
 * Geprüft wird: Journal ohne Erfassung, «Buchung erfassen erweitert» (Zeilen, Ausgleich, Steuer, Kostenstelle, Belege),
 * Belege beim einfachen Erfassen, bestehende Belege verknüpfen, Rückfrage vor dem Lösen.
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
const rest = <T = unknown>(methode: string, pfad: string, body?: unknown) =>
  seite.evaluate(
    async ([methode, pfad, body]) => {
      const r = await fetch(pfad as string, {
        method: methode as string,
        headers: { ...(body ? { "content-type": "application/json" } : {}), ...(methode === "GET" ? {} : { "idempotency-key": `s14-${Math.random()}-${Date.now()}` }) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: r.status, daten: r.status === 204 ? null : await r.json() };
    },
    [methode, pfad, body] as const,
  ) as Promise<{ status: number; daten: T }>;
const bild = async (name: string) => {
  if (BILDER) await seite.screenshot({ path: `${BILDER}/${name}.png` });
};
const axe = async (wo: string) => {
  const r = await new AxeBuilder({ page: seite }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${wo}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target.join(" ")} ${v.nodes[0]?.failureSummary?.replace(/\s+/g, " ").slice(0, 200)}`)).toEqual([]);
};
const pdf = (inhalt: string) => ({ mimeType: "application/pdf", buffer: Buffer.from(`%PDF-1.4\n% ${inhalt}\n%%EOF\n`) });
const erweitert = () => seite.getByRole("form", { name: "Buchung erfassen erweitert" });
const einfach = () => seite.getByRole("form", { name: "Buchung erfassen" });
const speichern = () => erweitert().getByRole("button", { name: "Als Entwurf speichern" });
const summen = () => erweitert().locator(".summen");
const vorschau = () => seite.getByRole("table", { name: "So wird gebucht" }).locator("tbody tr");
const journal = (text: string) => seite.getByRole("table", { name: "Buchungen" }).locator("tbody tr").filter({ hasText: text });
const belegeBereich = () => seite.getByRole("region", { name: "Belege" });
const dialog = () => seite.getByRole("dialog");
const rueckfrage = () => seite.getByRole("alertdialog");
const zeile = async (i: number, z: { konto: string; seite: "S" | "H"; betrag: string; code?: string; kst?: string; text?: string }) => {
  const f = erweitert();
  await f.getByLabel(`Konto Zeile ${i}`).fill(z.konto);
  await f.getByLabel(`Soll/Haben Zeile ${i}`).selectOption(z.seite);
  await f.getByLabel(`Betrag Zeile ${i}`).fill(z.betrag);
  if (z.code !== undefined) await f.getByLabel(`MWST-Code Zeile ${i}`).fill(z.code);
  if (z.kst) await f.getByLabel(`Kostenstelle Zeile ${i}`).fill(z.kst);
  if (z.text) await f.getByLabel(`Text Zeile ${i}`).fill(z.text);
};
type Buchung = { id: string; text: string; status: string; zeilen: { kontoNummer: string; seite: string; betrag: string; text: string | null; mwstCode: string | null; mwstBezugZeile: number | null; mwstBetrag: string | null; kostenstelleId: string | null }[] };
const entwurf = async (text: string) => {
  const liste = (await rest<{ eintraege: Buchung[] }>("GET", `/v1/unternehmen/${u}/buchungen?status=entwurf&mitZeilen=true`)).daten;
  return liste.eintraege.find((b) => b.text === text);
};
const belegeVon = async (buchungId: string) => (await rest<{ dateiname: string }[]>("GET", `/v1/unternehmen/${u}/belege?buchungId=${buchungId}`)).daten.map((b) => b.dateiname).sort();

test.beforeAll(async ({ browser }) => {
  seite = await (await browser.newContext({ colorScheme: "light", locale: "de-CH", timezoneId: "Europe/Zurich", viewport: { width: 1440, height: 900 } })).newPage();
  await seite.goto("/");
  await seite.getByLabel("E-Mail").fill(EMAIL);
  await seite.getByLabel("Passwort").fill(PASSWORT);
  await seite.getByRole("button", { name: "Anmelden" }).click();
  await expect(seite.getByRole("heading", { level: 1, name: "Journal" })).toBeVisible();
  u = /\/u\/([^/]+)\//.exec(seite.url())![1]!;
  expect(await setzen({ ansicht: "hell", dichte: "uebersichtlich" })).toBe(200);
  // Ausgangslage: ohne Kostenstellen (ein eigener Prüffall schaltet sie ein)
  expect((await rest("PATCH", `/v1/unternehmen/${u}`, { kostenstellenAktiv: false })).status).toBe(200);
  await seite.reload();
});

test.afterAll(async () => {
  await setzen({ ansicht: "system", dichte: "uebersichtlich" });
  await seite.context().close();
});

test("AK1/AK2: das Journal hat keine Erfassungszeile mehr; das Menu führt zu «Buchung erfassen erweitert», der Punkt lässt sich als Favorit setzen", async () => {
  await expect(seite.getByRole("heading", { level: 1, name: "Journal" })).toBeVisible();
  await expect(seite.getByRole("table", { name: "Buchungen" })).toBeVisible();
  await expect(seite.getByLabel("Anzeigen")).toBeVisible();
  await expect(seite.locator("form")).toHaveCount(0);
  await bild("1-journal-ohne-erfassung");
  const nav = seite.getByRole("navigation", { name: "Unternehmens-Menu" });
  const hb = nav.locator("details").filter({ has: seite.locator("summary", { hasText: /^Hauptbuch$/ }) });
  await expect(hb.getByRole("link")).toHaveText(["Journal", "Buchung erfassen einfach", "Buchung erfassen erweitert"]);
  await hb.getByRole("button", { name: /Buchung erfassen erweitert/ }).click();
  const fav = nav.locator("details").filter({ has: seite.locator("summary", { hasText: /^Favoriten$/ }) });
  if (!(await fav.evaluate((d) => (d as HTMLDetailsElement).open))) await fav.locator("summary").click();
  await expect(fav.getByRole("link", { name: "Buchung erfassen erweitert" })).toBeVisible();
  await hb.getByRole("link", { name: "Buchung erfassen erweitert" }).click();
  await expect(seite).toHaveURL(new RegExp(`/u/${u}/buchung-erfassen-erweitert$`));
  await expect(seite.getByRole("heading", { level: 1, name: "Buchung erfassen erweitert" })).toBeVisible();
});

test("AK3/AK4: Zeilen hinzufügen und entfernen; Summen und Differenz laufen mit; Speichern erst, wenn Soll und Haben aufgehen", async () => {
  const f = erweitert();
  await expect(f.getByLabel("Datum")).toBeFocused();
  await expect(f.locator("table").first().locator("thead th")).toHaveText(["Konto", "Soll/Haben", "Betrag", "MWST-Code", "Steuer", "Text", ""]);
  await expect(f.locator("tbody tr")).toHaveCount(2);
  await expect(f.getByLabel("Soll/Haben Zeile 1")).toHaveValue("S");
  await expect(f.getByLabel("Soll/Haben Zeile 2")).toHaveValue("H");
  await expect(speichern()).toBeDisabled();
  await expect(f.getByRole("button", { name: "Zeile 1 entfernen" })).toBeDisabled(); // mindestens zwei Zeilen
  await f.getByLabel("Datum").fill("10.12.2026");
  await f.getByLabel("Text", { exact: true }).fill("Lohn Dezember");
  await zeile(1, { konto: "5000", seite: "S", betrag: "5000", code: "", text: "Bruttolohn" });
  await zeile(2, { konto: "1020", seite: "H", betrag: "4300", code: "" });
  await expect(summen()).toContainText("Soll 5'000.00");
  await expect(summen()).toContainText("Haben 4'300.00");
  await expect(summen()).toContainText("Differenz 700.00 im Haben fehlt");
  await expect(speichern()).toBeDisabled();
  await expect(f.locator(".grund")).toHaveText("Soll und Haben sind nicht gleich");
  // die neue Zeile schlägt die Seite vor, auf der die Differenz fehlt
  await f.getByRole("button", { name: "Zeile hinzufügen" }).click();
  await expect(f.locator("tbody tr")).toHaveCount(3);
  await expect(f.getByLabel("Soll/Haben Zeile 3")).toHaveValue("H");
  await zeile(3, { konto: "2270", seite: "H", betrag: "650", code: "", text: "Sozialversicherungen" });
  await expect(summen()).toContainText("Differenz 50.00 im Haben fehlt");
  await f.getByRole("button", { name: "Zeile hinzufügen" }).click();
  await zeile(4, { konto: "9999", seite: "H", betrag: "50" });
  await expect(speichern()).toBeDisabled();
  await expect(f.locator(".grund")).toHaveText("Zeile 4: Konto 9999 gibt es nicht");
  await f.getByRole("button", { name: "Zeile 4 entfernen" }).click();
  await expect(f.locator("tbody tr")).toHaveCount(3);
  await f.getByLabel("Betrag Zeile 3").fill("750");
  await expect(summen()).toContainText("Differenz 50.00 im Soll fehlt");
  await f.getByLabel("Betrag Zeile 3").fill("700");
  await expect(summen()).toContainText("ausgeglichen");
  await expect(speichern()).toBeEnabled();
});

test("AK6: gespeichert wird ein Entwurf mit Kopftext und Zeilentexten; Freigeben vergibt die Belegnummer", async () => {
  await speichern().click();
  await expect(seite.getByRole("status")).toContainText("Entwurf gespeichert.");
  // Formular ist leer, das Datum bleibt stehen
  await expect(erweitert().getByLabel("Text", { exact: true })).toHaveValue("");
  await expect(erweitert().locator("tbody tr")).toHaveCount(2);
  await expect(erweitert().getByLabel("Konto Zeile 1")).toHaveValue("");
  await expect(erweitert().getByLabel("Datum")).toHaveValue("10.12.2026");
  await bild("8-erweitert-gespeichert");
  const b = (await entwurf("Lohn Dezember"))!;
  expect(b.zeilen.map((z) => `${z.kontoNummer} ${z.seite} ${z.betrag} ${z.text ?? ""}`.trim())).toEqual(["5000 S 5000.00 Bruttolohn", "1020 H 4300.00", "2270 H 700.00 Sozialversicherungen"]);
  await seite.getByRole("status").getByRole("link", { name: "Journal" }).click();
  const j = journal("Lohn Dezember");
  await expect(j).toContainText("10.12.2026");
  await expect(j).toContainText("Entwurf");
  await expect(j.locator("td").nth(3)).toHaveText("5000");
  await expect(j.locator("td").nth(4)).toHaveText("2 Konten");
  await j.getByRole("button", { name: /Freigeben/ }).click();
  await expect(j).toContainText("gebucht");
  await expect(j.locator("td").nth(1)).not.toHaveText("–");
});

test("AK5: mit MWST-Code rechnet Rebell die Steuer; der Ausgleich gilt samt Steuerzeilen; ein überschriebener Steuerbetrag wird übernommen", async () => {
  await seite.goto(`/u/${u}/buchung-erfassen-erweitert`);
  const f = erweitert();
  await f.getByLabel("Datum").fill("11.12.2026");
  await f.getByLabel("Text", { exact: true }).fill("Telefon und Mobile Dezember");
  await zeile(1, { konto: "6511", seite: "S", betrag: "129", code: "IB81", text: "Festnetz" });
  await zeile(2, { konto: "1020", seite: "H", betrag: "129", code: "" });
  await f.getByRole("button", { name: "Zeile hinzufügen" }).click();
  await zeile(3, { konto: "6511", seite: "S", betrag: "75", code: "IB81", text: "Mobile" });
  await expect(f.getByLabel("Steuer Zeile 1")).toHaveValue("9.67");
  await expect(f.getByLabel("Steuer Zeile 3")).toHaveValue("5.62");
  await expect(f.getByLabel("Steuer Zeile 2")).toBeDisabled();
  await expect(summen()).toContainText("Differenz 75.00 im Haben fehlt");
  await expect(summen()).toContainText("inklusive Steuerzeilen");
  await expect(speichern()).toBeDisabled();
  await bild("6-erweitert-nicht-ausgeglichen");
  await f.getByLabel("Betrag Zeile 2").fill("204");
  await expect(summen()).toContainText("ausgeglichen");
  await expect(vorschau().locator("td:first-child")).toHaveText([/^6511/, /^1020/, /^6511/, /^1171/]);
  await expect(vorschau().nth(3).locator("td").nth(1)).toHaveText("15.29");
  await bild("7-erweitert-ausgeglichen");
  await axe("Buchung erfassen erweitert");
  // Steuerbetrag der ersten Zeile von Hand: 9.70 statt 9.67
  await f.getByLabel("Steuer Zeile 1").fill("9.70");
  await expect(vorschau().nth(3).locator("td").nth(1)).toHaveText("15.32");
  await expect(summen()).toContainText("ausgeglichen");
  await speichern().click();
  await expect(seite.getByRole("status")).toContainText("Entwurf gespeichert.");
  const b = (await entwurf("Telefon und Mobile Dezember"))!;
  const erfasst = b.zeilen.filter((z) => z.mwstBezugZeile == null);
  expect(erfasst.map((z) => `${z.kontoNummer} ${z.seite} ${z.mwstCode ?? "-"} ${z.mwstBetrag ?? "-"}`)).toEqual(["6511 S IB81 9.70", "1020 H - -", "6511 S IB81 5.62"]);
  const soll = b.zeilen.filter((z) => z.seite === "S").reduce((s, z) => s + Number(z.betrag), 0);
  expect(soll.toFixed(2)).toBe("204.00");
});

test("AK7: die bestehenden Regeln greifen: gesperrtes Konto und MWST «Nein» am Konto", async () => {
  await seite.goto(`/u/${u}/buchung-erfassen-erweitert`);
  const f = erweitert();
  // 1020 Bank führt keine MWST: das Feld MWST-Code ist gesperrt
  expect((await rest("PATCH", `/v1/unternehmen/${u}/konten/1020`, { mwst: "nein" })).status).toBe(200);
  expect((await rest("PATCH", `/v1/unternehmen/${u}/konten/6530`, { gesperrt: true })).status).toBe(200);
  await seite.reload();
  await f.getByLabel("Text", { exact: true }).fill("Gesperrtes Konto");
  await zeile(1, { konto: "6530", seite: "S", betrag: "10" });
  await f.getByLabel("Konto Zeile 2").fill("1020");
  await f.getByLabel("Betrag Zeile 2").fill("10");
  await expect(f.getByLabel("MWST-Code Zeile 2")).toBeDisabled();
  await expect(summen()).toContainText("ausgeglichen");
  await expect(speichern()).toBeDisabled();
  await expect(f.locator(".grund")).toHaveText("Zeile 1: Konto 6530 ist gesperrt");
  expect(await entwurf("Gesperrtes Konto")).toBeUndefined();
  expect((await rest("PATCH", `/v1/unternehmen/${u}/konten/6530`, { gesperrt: false })).status).toBe(200);
  expect((await rest("PATCH", `/v1/unternehmen/${u}/konten/1020`, { mwst: "optional" })).status).toBe(200);
});

test("MWST-Code erlaubt: beide Masken melden schon beim Erfassen, wenn das Konto keinen Code zulässt, einen verlangt oder der Code am Datum nicht gilt", async () => {
  // 1020 Bank: MWST «Nein»; 6511: MWST «Ja»
  expect((await rest("PATCH", `/v1/unternehmen/${u}/konten/1020`, { mwst: "nein" })).status).toBe(200);
  expect((await rest("PATCH", `/v1/unternehmen/${u}/konten/6511`, { mwst: "ja" })).status).toBe(200);
  await seite.goto(`/u/${u}/buchung-erfassen-erweitert`);
  const f = erweitert();
  await f.getByLabel("Datum").fill("16.12.2026");
  await f.getByLabel("Text", { exact: true }).fill("Code erlaubt erweitert");
  await zeile(1, { konto: "6511", seite: "S", betrag: "108.10", code: "" });
  await zeile(2, { konto: "1000", seite: "H", betrag: "108.10", code: "" });
  await expect(f.locator(".grund")).toHaveText("Zeile 1: Konto 6511 verlangt einen MWST-Code");
  await expect(speichern()).toBeDisabled();
  await f.getByLabel("MWST-Code Zeile 1").fill("IB81");
  await expect(speichern()).toBeEnabled();
  // Code auf einem Konto mit MWST «Nein»: zuerst auf 1000 erfasst, dann das Konto auf 1020 gewechselt
  await f.getByLabel("MWST-Code Zeile 2").fill("IB81");
  await f.getByLabel("Konto Zeile 2").fill("1020");
  await expect(f.locator(".grund")).toHaveText("Zeile 2: Auf Konto 1020 ist kein MWST-Code erlaubt");
  await expect(speichern()).toBeDisabled();
  await f.getByLabel("MWST-Code Zeile 2").fill("");
  await expect(f.getByLabel("MWST-Code Zeile 2")).toBeDisabled();
  // Code ausserhalb seiner Gültigkeit
  await f.getByLabel("Datum").fill("31.12.2023");
  await expect(f.locator(".grund")).toHaveText("Zeile 1: MWST-Code IB81 ist am 31.12.2023 nicht gültig");
  await f.getByLabel("Datum").fill("16.12.2026");
  await speichern().click();
  await expect(seite.getByRole("status")).toContainText("Entwurf gespeichert.");
  // und der Entwurf lässt sich freigeben: die API prüft dieselbe Regel beim Freigeben
  const b = (await entwurf("Code erlaubt erweitert"))!;
  expect((await rest("POST", `/v1/unternehmen/${u}/buchungen/${b.id}/buchen`)).status).toBe(200);

  // einfache Maske
  await seite.goto(`/u/${u}/buchung-erfassen`);
  const e = einfach();
  await e.getByLabel("Datum").fill("16.12.2026");
  await e.getByLabel("Text").fill("Code erlaubt einfach");
  await e.getByLabel("Soll").fill("6511");
  await e.getByLabel("Haben").fill("1020");
  await e.getByLabel("Betrag").fill("54.05");
  await e.getByLabel("MWST-Code").fill("");
  await e.getByRole("button", { name: "Erfassen (Enter)" }).click();
  await expect(e.getByRole("alert")).toHaveText("Konto 6511 verlangt einen MWST-Code");
  // zwei Konten mit MWST «Nein» und ein Code
  await e.getByLabel("Soll").fill("1000");
  expect((await rest("PATCH", `/v1/unternehmen/${u}/konten/1000`, { mwst: "nein" })).status).toBe(200);
  await seite.reload();
  await e.getByLabel("Text").fill("Code erlaubt einfach");
  await e.getByLabel("Soll").fill("1000");
  await e.getByLabel("Haben").fill("1020");
  await e.getByLabel("Betrag").fill("54.05");
  await e.getByLabel("MWST-Code").fill("IB81");
  await e.getByRole("button", { name: "Erfassen (Enter)" }).click();
  await expect(e.getByRole("alert")).toHaveText("Auf den Konten 1000 und 1020 ist kein MWST-Code erlaubt");
  // erlaubt: der Code geht an die Zeile des Kontos, das ihn verlangt
  await e.getByLabel("Soll").fill("6511");
  await e.getByLabel("MWST-Code").fill("IB81");
  await e.getByRole("button", { name: "Erfassen (Enter)" }).click();
  await expect(e.getByLabel("Betrag")).toHaveValue("");
  const c = (await entwurf("Code erlaubt einfach"))!;
  expect(c.zeilen.filter((z) => z.mwstBezugZeile == null).map((z) => `${z.kontoNummer} ${z.mwstCode ?? "-"}`)).toEqual(["6511 IB81", "1020 -"]);
  for (const [nr, mwst] of [["1000", "optional"], ["1020", "optional"], ["6511", "optional"]]) expect((await rest("PATCH", `/v1/unternehmen/${u}/konten/${nr}`, { mwst })).status).toBe(200);
});

test("AK3/AK7: mit aktivierten Kostenstellen erscheint die Spalte Kostenstelle; Pflicht und «Nicht erlaubt» gelten je Zeile", async () => {
  expect((await rest("PATCH", `/v1/unternehmen/${u}`, { kostenstellenAktiv: true })).status).toBe(200);
  await seite.goto(`/u/${u}/buchung-erfassen-erweitert`);
  const f = erweitert();
  await expect(f.locator("table").first().locator("thead th")).toHaveText(["Konto", "Soll/Haben", "Betrag", "MWST-Code", "Steuer", "Kostenstelle", "Text", ""]);
  await f.getByLabel("Datum").fill("15.3.2026");
  await f.getByLabel("Text", { exact: true }).fill("Büromaterial zwei Stellen");
  await zeile(1, { konto: "6511", seite: "S", betrag: "60", code: "", kst: "100" });
  await zeile(2, { konto: "1020", seite: "H", betrag: "100", code: "" });
  await expect(f.getByLabel("Kostenstelle Zeile 2")).toBeDisabled(); // Bilanzkonto: nicht erlaubt
  await f.getByRole("button", { name: "Zeile hinzufügen" }).click();
  await zeile(3, { konto: "6511", seite: "S", betrag: "40", code: "" });
  await expect(summen()).toContainText("ausgeglichen");
  // Zeile 3 ohne Kostenstelle: Speichern ist gesperrt, der Grund steht daneben
  await expect(speichern()).toBeDisabled();
  await expect(f.locator(".grund")).toHaveText("Zeile 3: Konto 6511 verlangt eine Kostenstelle");
  await f.getByLabel("Kostenstelle Zeile 3").fill("120");
  await speichern().click();
  await expect(seite.getByRole("status")).toContainText("Entwurf gespeichert.");
  const b = (await entwurf("Büromaterial zwei Stellen"))!;
  expect(b.zeilen.map((z) => (z.kostenstelleId ? "mit" : "ohne"))).toEqual(["mit", "ohne", "mit"]);
  expect((await rest("PATCH", `/v1/unternehmen/${u}`, { kostenstellenAktiv: false })).status).toBe(200);
});

test("AK8: Belege beim erweiterten Erfassen: hochladen, bestehenden wählen, entfernen; nach dem Speichern verknüpft", async () => {
  await seite.goto(`/u/${u}/buchung-erfassen-erweitert`);
  const f = erweitert();
  // ein Beleg liegt schon im Archiv, ohne Buchung
  const ablage = await seite.evaluate(async (pfad) => (await fetch(pfad, { method: "POST", headers: { "content-type": "application/pdf", "idempotency-key": "s14-archiv-1" }, body: "%PDF-1.4\n% Vertrag Leasing\n%%EOF\n" })).status, `/v1/unternehmen/${u}/belege?dateiname=Vertrag-Leasing.pdf`);
  expect(ablage).toBe(201);
  await expect(belegeBereich()).toContainText("Noch kein Beleg gewählt.");
  await belegeBereich().getByLabel("Beleg hochladen").setInputFiles({ name: "Rechnung-Leasing-Dez.pdf", ...pdf("Rechnung Leasing Dezember") });
  await expect(belegeBereich().getByRole("link", { name: "Rechnung-Leasing-Dez.pdf" })).toBeVisible();
  await belegeBereich().getByLabel("Beleg hochladen").setInputFiles({ name: "Falscher-Beleg.pdf", ...pdf("falsch") });
  await expect(belegeBereich().getByRole("link", { name: "Falscher-Beleg.pdf" })).toBeVisible();
  await belegeBereich().getByRole("button", { name: "Entfernen: Falscher-Beleg.pdf" }).click();
  await expect(belegeBereich().getByRole("link", { name: "Falscher-Beleg.pdf" })).toHaveCount(0);
  await belegeBereich().getByRole("button", { name: "Bestehenden Beleg verknüpfen" }).click();
  await dialog().getByLabel("Auswählen: Vertrag-Leasing.pdf").check();
  await dialog().getByRole("button", { name: "Verknüpfen" }).click();
  await expect(belegeBereich().getByRole("link")).toHaveText(["Rechnung-Leasing-Dez.pdf", "Vertrag-Leasing.pdf"]);
  await f.getByLabel("Datum").fill("12.12.2026");
  await f.getByLabel("Text", { exact: true }).fill("Leasing Dezember");
  await zeile(1, { konto: "6511", seite: "S", betrag: "300", code: "" });
  await zeile(2, { konto: "1020", seite: "H", betrag: "300", code: "" });
  await speichern().click();
  await expect(seite.getByRole("status")).toContainText("Entwurf gespeichert.");
  await expect(belegeBereich()).toContainText("Noch kein Beleg gewählt.");
  const b = (await entwurf("Leasing Dezember"))!;
  expect(await belegeVon(b.id)).toEqual(["Rechnung-Leasing-Dez.pdf", "Vertrag-Leasing.pdf"]);
  // der entfernte Beleg bleibt im Archiv, ohne Buchung (Festlegung 7)
  const alle = (await rest<{ dateiname: string; buchungen: string[] }[]>("GET", `/v1/unternehmen/${u}/belege`)).daten;
  expect(alle.find((x) => x.dateiname === "Falscher-Beleg.pdf")?.buchungen).toEqual([]);
});

test("AK8: Belege auch bei «Buchung erfassen»: nach dem Erfassen mit der Buchung verknüpft", async () => {
  await seite.goto(`/u/${u}/buchung-erfassen`);
  const f = einfach();
  await f.getByLabel("Datum").fill("13.12.2026");
  await f.getByLabel("Text").fill("Porto Dezember");
  await f.getByLabel("Soll").fill("6511");
  await f.getByLabel("Haben").fill("1020");
  await f.getByLabel("Betrag").fill("12.40");
  await f.getByLabel("MWST-Code").fill("");
  await belegeBereich().getByLabel("Beleg hochladen").setInputFiles({ name: "Quittung-Post.pdf", ...pdf("Quittung Post") });
  await expect(belegeBereich().getByRole("link", { name: "Quittung-Post.pdf" })).toBeVisible();
  await bild("5-buchung-erfassen-mit-beleg");
  await axe("Buchung erfassen mit Beleg");
  await f.getByRole("button", { name: "Erfassen (Enter)" }).click();
  await expect(f.getByLabel("Betrag")).toHaveValue("");
  await expect(belegeBereich()).toContainText("Noch kein Beleg gewählt.");
  const b = (await entwurf("Porto Dezember"))!;
  expect(await belegeVon(b.id)).toEqual(["Quittung-Post.pdf"]);
});

test("AK9/AK12: «Bestehenden Beleg verknüpfen» zeigt die Belege des Unternehmens, unverknüpfte zuerst, mit Suche; fremde Belege fehlen", async () => {
  await seite.goto(`/u/${u}/journal`);
  await journal("Porto Dezember").getByRole("link").first().click();
  await expect(belegeBereich().getByRole("link")).toHaveText(["Quittung-Post.pdf"]);
  await bild("2-belegansicht");
  await belegeBereich().getByRole("button", { name: "Bestehenden Beleg verknüpfen" }).click();
  const zeilen = dialog().getByRole("table", { name: "Belege zur Auswahl" }).locator("tbody tr");
  // schon verknüpft mit dieser Buchung: fehlt; ohne Buchung zuoberst; Belege der Muster GmbH (anderer Mandant) fehlen
  await expect(zeilen.first()).toContainText("Falscher-Beleg.pdf");
  await expect(zeilen.first()).toContainText("ohne Buchung");
  await expect(zeilen.filter({ hasText: "Quittung-Post.pdf" })).toHaveCount(0);
  await expect(zeilen.filter({ hasText: "Rechnung-Leasing-Dez.pdf" })).toContainText("1 Buchung");
  await expect(zeilen.filter({ hasText: "Rechnung Software-Abo.pdf" })).toHaveCount(0);
  await dialog().getByLabel("nur Belege ohne Buchung").check();
  await expect(zeilen).toHaveCount(1);
  await dialog().getByLabel("nur Belege ohne Buchung").uncheck();
  await dialog().getByLabel("Suchen").fill("leasing");
  await expect(zeilen.locator("td:nth-child(3)")).toHaveText(["Rechnung-Leasing-Dez.pdf", "Vertrag-Leasing.pdf"]);
  await expect(dialog().getByRole("button", { name: "Verknüpfen" })).toBeDisabled();
  await dialog().getByLabel("Auswählen: Vertrag-Leasing.pdf").check();
  await bild("4-beleg-verknuepfen");
  await axe("Beleg verknüpfen");
  await dialog().getByRole("button", { name: "Verknüpfen" }).click();
  await expect(belegeBereich().getByRole("link")).toHaveText(["Quittung-Post.pdf", "Vertrag-Leasing.pdf"]);
  // ein Beleg an zwei Buchungen
  const alle = (await rest<{ dateiname: string; buchungen: string[] }[]>("GET", `/v1/unternehmen/${u}/belege`)).daten;
  expect(alle.find((x) => x.dateiname === "Vertrag-Leasing.pdf")?.buchungen).toHaveLength(2);
});

test("AK10/AK11: «Lösen» fragt zuerst nach; Abbrechen ändert nichts; Lösen steht in der Prüfwert-Kette", async () => {
  const kette = async () => (await rest<{ verlauf: { art: string }[] }>("GET", `/v1/unternehmen/${u}/belege/${belegId}`)).daten.verlauf.map((v) => v.art).filter((a) => a !== "zugriff"); // der Abruf selbst steht auch in der Kette
  const alle = (await rest<{ id: string; dateiname: string }[]>("GET", `/v1/unternehmen/${u}/belege`)).daten;
  const belegId = alle.find((x) => x.dateiname === "Vertrag-Leasing.pdf")!.id;
  const vorher = await kette();
  await belegeBereich().getByRole("button", { name: "Lösen: Vertrag-Leasing.pdf" }).click();
  await expect(rueckfrage()).toContainText("Beleg von der Buchung lösen?");
  await expect(rueckfrage()).toContainText("«Vertrag-Leasing.pdf»");
  await bild("3-rueckfrage-loesen");
  await axe("Rückfrage Lösen");
  await rueckfrage().getByRole("button", { name: "Abbrechen" }).click();
  await expect(belegeBereich().getByRole("link")).toHaveText(["Quittung-Post.pdf", "Vertrag-Leasing.pdf"]);
  expect(await kette()).toEqual(vorher);
  await belegeBereich().getByRole("button", { name: "Lösen: Vertrag-Leasing.pdf" }).click();
  await rueckfrage().getByRole("button", { name: "Lösen" }).click();
  await expect(belegeBereich().getByRole("link")).toHaveText(["Quittung-Post.pdf"]);
  const nachher = await kette();
  expect(nachher.length).toBe(vorher.length + 1);
  expect(nachher.at(-1)).toBe("loesen");
  const pruefung = (await rest<{ ok: boolean }>("GET", "/v1/archiv/pruefung?inhalte=true")).daten;
  expect(pruefung.ok).toBe(true);
});

test("Jede Buchung aus dem Journal öffnet sich in der erweiterten Maske: Entwurf änderbar, Gebuchtes nur lesbar", async () => {
  await seite.goto(`/u/${u}/journal`);
  await journal("Telefon und Mobile Dezember").getByRole("link").first().click();
  await expect(seite.getByRole("heading", { level: 1 })).toContainText("Entwurf");
  const e = seite.getByRole("form", { name: "Entwurf bearbeiten" });
  await expect(e.locator("table").first().locator("thead th")).toHaveText(["Konto", "Soll/Haben", "Betrag", "MWST-Code", "Steuer", "Text", ""]);
  await expect(e.locator("tbody").first().locator("tr")).toHaveCount(3); // die Steuerzeile ergänzt Rebell, sie wird nicht bearbeitet
  await expect(e.getByLabel("Text", { exact: true })).toHaveValue("Telefon und Mobile Dezember");
  await expect(e.getByLabel("Betrag Zeile 1")).toHaveValue("129.00");
  await expect(e.getByLabel("Soll/Haben Zeile 2")).toHaveValue("H");
  await expect(e.getByLabel("Steuer Zeile 1")).toHaveValue("9.70");
  await expect(e.getByLabel("Text Zeile 3")).toHaveValue("Mobile");
  await expect(e.locator("tbody tr").first()).toContainText("gerechnet 9.67, Abweichung 0.03");
  await expect(e.getByRole("button", { name: "Änderungen speichern" })).toBeDisabled();
  await expect(e.getByRole("button", { name: "Freigeben" })).toBeEnabled();
  await expect(e.getByRole("button", { name: "Entwurf löschen" })).toBeVisible();
  // ändern: unausgeglichen lässt sich nicht speichern, Freigeben verlangt zuerst das Speichern
  await e.getByLabel("Betrag Zeile 3").fill("80");
  await expect(e.locator(".grund")).toHaveText("Soll und Haben sind nicht gleich");
  await expect(e.getByRole("button", { name: "Änderungen speichern" })).toBeDisabled();
  await expect(e.getByRole("button", { name: "Freigeben" })).toBeDisabled();
  await e.getByLabel("Betrag Zeile 2").fill("209");
  await e.getByRole("button", { name: "Änderungen speichern" }).click();
  await expect(e.getByRole("button", { name: "Freigeben" })).toBeEnabled();
  await bild("10-entwurf-in-der-maske");
  await e.getByRole("button", { name: "Freigeben" }).click();
  await expect(seite.getByRole("heading", { level: 1 })).toContainText("Beleg");
  const g = seite.getByRole("form", { name: "Buchung" });
  await expect(g.getByLabel("Betrag Zeile 2")).toBeDisabled();
  await expect(g.getByLabel("Betrag Zeile 2")).toHaveValue("209.00");
  await expect(g.getByLabel("Datum")).toBeDisabled();
  await expect(g.getByRole("button")).toHaveCount(0);
  await expect(seite.getByRole("table", { name: "So ist gebucht" }).locator("tbody tr")).toHaveCount(4);
  await expect(seite.getByRole("button", { name: "Stornieren" })).toBeVisible();
  await bild("11-gebucht-nur-lesbar");
  await axe("Gebuchte Buchung in der Maske");
});

test("AK13: die erweiterte Erfassung lässt sich nur mit der Tastatur bedienen", async () => {
  await seite.goto(`/u/${u}/buchung-erfassen-erweitert`);
  const f = erweitert();
  await expect(f.getByLabel("Datum")).toBeFocused();
  await seite.keyboard.press("ControlOrMeta+A");
  await seite.keyboard.type("14.12.2026");
  await seite.keyboard.press("Tab");
  await seite.keyboard.type("Tastatur");
  await f.getByLabel("Konto Zeile 1").focus();
  await seite.keyboard.type("6511");
  await seite.keyboard.press("Tab"); // Soll/Haben
  await seite.keyboard.press("Tab");
  await seite.keyboard.type("20");
  await f.getByLabel("Konto Zeile 2").focus();
  await seite.keyboard.type("1020");
  await seite.keyboard.press("Tab");
  await seite.keyboard.press("Tab");
  await seite.keyboard.type("20");
  await f.getByLabel("MWST-Code Zeile 1").fill("");
  await f.getByLabel("Betrag Zeile 2").focus();
  await seite.keyboard.press("Enter");
  await expect(seite.getByRole("status")).toContainText("Entwurf gespeichert.");
  expect(await entwurf("Tastatur")).toBeDefined();
});

for (const ansicht of ["hell", "retro"] as const) {
  test(`AK13: Barrierefreiheit von Journal, erweiterte Erfassung und Belegansicht in der Ansicht ${ansicht}`, async () => {
    expect(await setzen({ ansicht, dichte: "uebersichtlich" })).toBe(200);
    await seite.goto(`/u/${u}/journal`);
    await expect(seite.locator("html")).toHaveAttribute("data-ansicht", ansicht);
    await expect(journal("Porto Dezember")).toBeVisible();
    await axe(`Journal ${ansicht}`);
    await journal("Porto Dezember").getByRole("link").first().click();
    await expect(belegeBereich().getByRole("link")).toHaveText(["Quittung-Post.pdf"]);
    await axe(`Belegansicht ${ansicht}`);
    await seite.goto(`/u/${u}/buchung-erfassen-erweitert`);
    const f = erweitert();
    await f.getByLabel("Text", { exact: true }).fill("Telefon");
    await zeile(1, { konto: "6511", seite: "S", betrag: "129", code: "IB81" });
    await zeile(2, { konto: "1020", seite: "H", betrag: "129", code: "" });
    await expect(vorschau()).toHaveCount(3);
    await axe(`Buchung erfassen erweitert ${ansicht}`);
    // die Zeilentabelle passt in die Breite: «Entfernen» ist nicht abgeschnitten
    const breite = await f.locator(".tabellenbereich").first().evaluate((e) => e.scrollWidth - e.clientWidth);
    expect(breite).toBeLessThanOrEqual(1);
    if (ansicht === "retro") await bild("9-retro-erweitert");
  });
}

test("Festlegung 21: schlägt das Verknüpfen fehl, bleibt die Buchung gespeichert und die Maske meldet den Beleg", async () => {
  await seite.goto(`/u/${u}/buchung-erfassen`);
  const f = einfach();
  await f.getByLabel("Datum").fill("13.12.2026");
  await f.getByLabel("Text").fill("Porto Januar");
  await f.getByLabel("Soll").fill("6511");
  await f.getByLabel("Haben").fill("1020");
  await f.getByLabel("Betrag").fill("9.90");
  await f.getByLabel("MWST-Code").fill("");
  await belegeBereich().getByLabel("Beleg hochladen").setInputFiles({ name: "Quittung-Post-Jan.pdf", ...pdf("Quittung Post Januar") });
  await expect(belegeBereich().getByRole("link", { name: "Quittung-Post-Jan.pdf" })).toBeVisible();
  const muster = /\/belege\/[^/]+\/buchungen\//;
  await seite.route(muster, (r) => (r.request().method() === "PUT" ? r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ code: "versiegelung_fehler", meldung: "Das Belegarchiv ist im Moment nicht verfügbar" }) }) : r.continue()));
  await f.getByRole("button", { name: "Erfassen (Enter)" }).click();
  await expect(seite.getByRole("alert").filter({ hasText: "Quittung-Post-Jan.pdf" })).toContainText("Die Buchung ist gespeichert, aber nicht verknüpft wurde");
  await expect(f.getByLabel("Betrag")).toHaveValue(""); // die Maske ist leer: kein zweiter Entwurf durch erneutes Erfassen
  await seite.unroute(muster);
  const b = (await entwurf("Porto Januar"))!;
  expect(await belegeVon(b.id)).toEqual([]);
  expect((await rest("DELETE", `/v1/unternehmen/${u}/buchungen/${b.id}`)).status).toBeLessThan(300);
});
