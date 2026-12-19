/**
 * Sprint 15 «Kontoauszug» im Browser, gegen die echte API.
 * Läuft als letzte Datei (darum «zzzz-»; gleiche Testdatenbank): Anna Neukundin ist Inhaberin der Neukundin Treuhand.
 * Geprüft wird: Menupunkt und Favorit, Kontowahl mit Suchfeld und Pfeilen, Zeitraum, Anfangssaldo, laufender Saldo und
 * Endsaldo, Storno gekennzeichnet, Entwürfe fehlen, Sprung zur Buchung und zurück, Links aus Saldenliste, Bilanz,
 * Erfolgsrechnung und Kontenplan, Export, Fehlermeldungen, Barrierefreiheit in Hell und Retro.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const EMAIL = "anna@neue-adresse.test";
const PASSWORT = "ein-ganz-neues-Passwort-2027";
const BILDER = process.env.E2E_BILDER;
// eigener Zeitraum, damit die Buchungen früherer Prüffälle den Auszug nicht berühren
const VON = "2026-08-01";
const BIS = "2026-08-31";
let seite: Page;
let u = "";
let konten: { id: string; nummer: string; bezeichnung: { de?: string } | string }[] = [];

test.describe.configure({ mode: "serial" });

const setzen = (wahl: { ansicht?: string; dichte?: string }) =>
  seite.evaluate(async (b) => (await fetch("/v1/profil", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(b) })).status, wahl);
const rest = <T = unknown>(methode: string, pfad: string, body?: unknown) =>
  seite.evaluate(
    async ([methode, pfad, body]) => {
      const r = await fetch(pfad as string, {
        method: methode as string,
        headers: { ...(body ? { "content-type": "application/json" } : {}), ...(methode === "GET" ? {} : { "idempotency-key": `s15-${Math.random()}-${Date.now()}` }) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: r.status, typ: r.headers.get("content-type") ?? "", daten: r.status === 204 || !(r.headers.get("content-type") ?? "").includes("json") ? null : await r.json() };
    },
    [methode, pfad, body] as const,
  ) as Promise<{ status: number; typ: string; daten: T }>;
const bild = async (name: string) => {
  if (BILDER) await seite.screenshot({ path: `${BILDER}/${name}.png` });
};
const axe = async (wo: string) => {
  const r = await new AxeBuilder({ page: seite }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${wo}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target.join(" ")} ${v.nodes[0]?.failureSummary?.replace(/\s+/g, " ").slice(0, 200)}`)).toEqual([]);
};
const id = (nummer: string) => konten.find((k) => k.nummer === nummer)!.id;
const name = (nummer: string) => {
  const b = konten.find((k) => k.nummer === nummer)!.bezeichnung;
  return typeof b === "string" ? b : (b.de ?? "");
};
type Zeile = { kontoId: string; seite: "S" | "H"; betrag: string };
const buchen = async (datum: string, text: string, zeilen: Zeile[], freigeben = true) => {
  const r = await rest<{ id: string }>("POST", `/v1/unternehmen/${u}/buchungen`, { datum, text, zeilen });
  expect(r.status, JSON.stringify(r.daten)).toBe(201);
  if (freigeben) expect((await rest("POST", `/v1/unternehmen/${u}/buchungen/${r.daten.id}/buchen`)).status).toBe(200);
  return r.daten.id;
};
const einfach = (datum: string, text: string, soll: string, haben: string, betrag: string, freigeben = true) =>
  buchen(datum, text, [{ kontoId: id(soll), seite: "S", betrag }, { kontoId: id(haben), seite: "H", betrag }], freigeben);
type Auszug = { von: string; anfangssaldo: string; endsaldo: string; summeSoll: string; summeHaben: string; saldovortrag: boolean; zeilen: { text: string; belegnummer: string; soll: string | null; haben: string | null; saldo: string; buchungId: string }[] };
const auszugRest = async (konto: string, von = VON, bis = BIS) => (await rest<Auszug>("GET", `/v1/unternehmen/${u}/berichte/kontoauszug?konto=${konto}&von=${von}&bis=${bis}`)).daten;
const chf = (b: string) => {
  const neg = b.startsWith("-");
  const [g, r] = (neg ? b.slice(1) : b).split(".");
  return `${neg ? "-" : ""}${g!.replace(/\B(?=(\d{3})+(?!\d))/g, "'")}.${r}`;
};
const kontoFeld = () => seite.getByRole("combobox", { name: "Konto", exact: true });
const tabelle = () => seite.getByRole("table", { name: "Kontoauszug" });
const zeilen = () => tabelle().locator("tbody tr");
const zeile = (text: string) => zeilen().filter({ hasText: text });
const oeffnen = async (konto: string, von = VON, bis = BIS) => {
  await seite.goto(`/u/${u}/berichte/kontoauszug?konto=${konto}&von=${von}&bis=${bis}`);
  await expect(seite.getByRole("heading", { level: 1, name: "Kontoauszug" })).toBeVisible();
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
  konten = (await rest<typeof konten>("GET", `/v1/unternehmen/${u}/konten`)).daten;
  // Bilanzkonten ohne MWST und Kostenstelle: Bank, Kasse, Kapital
  await einfach("2026-08-03", "S15 Einlage", "1020", "2800", "1000.00");
  await einfach("2026-08-05", "S15 Bezug Kasse", "1000", "1020", "200.00");
  await buchen("2026-08-10", "S15 Sammelbuchung", [
    { kontoId: id("2800"), seite: "S", betrag: "30.00" },
    { kontoId: id("1000"), seite: "S", betrag: "20.00" },
    { kontoId: id("1020"), seite: "H", betrag: "50.00" },
  ]);
  const falsch = await einfach("2026-08-12", "S15 falsch gebucht", "1000", "1020", "75.00");
  expect((await rest("POST", `/v1/unternehmen/${u}/buchungen/${falsch}/stornieren`, { datum: "2026-08-12" })).status).toBeLessThan(300);
  await einfach("2026-08-20", "S15 nur Entwurf", "1000", "1020", "9999.00", false);
  await seite.reload();
});

test.afterAll(async () => {
  await setzen({ ansicht: "system", dichte: "uebersichtlich" });
  await seite.context().close();
});

test("AK1: Berichtswesen enthält «Kontoauszug» nach «Saldenliste»; der Punkt lässt sich als Favorit setzen", async () => {
  const nav = seite.getByRole("navigation", { name: "Unternehmens-Menu" });
  const bw = nav.locator("details").filter({ has: seite.locator("summary", { hasText: /^Berichtswesen$/ }) });
  if (!(await bw.evaluate((d) => (d as HTMLDetailsElement).open))) await bw.locator("summary").click();
  await expect(bw.getByRole("link")).toHaveText(["Bilanz", "Erfolgsrechnung", "Saldenliste", "Kontoauszug", "Jahresrechnung"]);
  await bw.getByRole("button", { name: /Kontoauszug/ }).click();
  const fav = nav.locator("details").filter({ has: seite.locator("summary", { hasText: /^Favoriten$/ }) });
  if (!(await fav.evaluate((d) => (d as HTMLDetailsElement).open))) await fav.locator("summary").click();
  await expect(fav.getByRole("link", { name: "Kontoauszug" })).toBeVisible();
  await bw.getByRole("link", { name: "Kontoauszug" }).click();
  await expect(seite).toHaveURL(new RegExp(`/u/${u}/berichte/kontoauszug$`));
  await expect(seite.getByRole("heading", { level: 1, name: "Kontoauszug" })).toBeVisible();
  // Festlegung 5: ohne Konto nur die Kontowahl
  await expect(seite.getByText("Konto wählen: Nummer oder Name eingeben.")).toBeVisible();
  await expect(tabelle()).toHaveCount(0);
});

test("AK2/AK3: Konto über das Suchfeld wählen; Zeitraum ist das laufende Geschäftsjahr bis heute", async () => {
  await kontoFeld().fill("1020");
  await expect(seite).toHaveURL(/konto=1020/);
  await expect(tabelle()).toBeVisible();
  const a = (await rest<Auszug>("GET", `/v1/unternehmen/${u}/berichte/kontoauszug?konto=1020&bis=${new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" })}`)).daten;
  await expect(seite.getByLabel("von")).toHaveValue(a.von);
  await expect(seite.getByLabel("bis")).toHaveValue(new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" }));
  await expect(seite.getByText(`1020 ${name("1020")}`, { exact: true })).toBeVisible();
  // Suche nach Name: der Vorschlag «1000 Kasse» wählt das Konto
  await kontoFeld().fill(`1000 ${name("1000")}`);
  await expect(seite).toHaveURL(/konto=1000/);
  await expect(kontoFeld()).toHaveValue("");
  await expect(kontoFeld()).toHaveAttribute("placeholder", `1000 ${name("1000")}`);
});

test("AK4–AK8/AK10: Bank im August: Anfangssaldo, Zeilen mit laufendem Saldo, Gegenkonto, Storno, Endsaldo; der Entwurf fehlt", async () => {
  await oeffnen("1020");
  const a = await auszugRest("1020");
  expect(a.zeilen.map((z) => z.text)).toEqual(["S15 Einlage", "S15 Bezug Kasse", "S15 Sammelbuchung", "S15 falsch gebucht", expect.stringContaining("S15 falsch gebucht")]);
  await expect(zeilen()).toHaveCount(a.zeilen.length + 1);
  await expect(zeilen().first()).toContainText("Anfangssaldo");
  await expect(zeilen().first().locator("td").last()).toHaveText(chf(a.anfangssaldo));
  for (const [i, z] of a.zeilen.entries()) {
    const tr = zeilen().nth(i + 1);
    await expect(tr.locator("td").nth(1)).toHaveText(z.belegnummer);
    await expect(tr.locator("td.zahl")).toHaveText([z.soll ? chf(z.soll) : "", z.haben ? chf(z.haben) : "", chf(z.saldo)]);
  }
  await expect(zeile("S15 Einlage").locator("td").nth(3)).toHaveText(`2800 ${name("2800")}`);
  await expect(zeile("S15 Sammelbuchung").locator("td").nth(3)).toHaveText("diverse");
  await expect(zeile("S15 falsch gebucht").first().locator(".marke")).toHaveText("storniert");
  await expect(zeile("S15 falsch gebucht").last().locator(".marke")).toHaveText("Storno");
  await expect(tabelle()).not.toContainText("S15 nur Entwurf");
  const fuss = tabelle().locator("tfoot tr");
  await expect(fuss.first().locator("td.zahl")).toHaveText([chf(a.summeSoll), chf(a.summeHaben), chf((Number(a.summeSoll) - Number(a.summeHaben)).toFixed(2))]);
  await expect(fuss.last()).toContainText("Endsaldo");
  await expect(fuss.last().locator("td").last()).toHaveText(chf(a.endsaldo));
  // 1000 + Storno 75 im Soll; 200 + 50 + 75 im Haben
  expect([a.summeSoll, a.summeHaben]).toEqual(["1075.00", "325.00"]);
  expect((Number(a.endsaldo) - Number(a.anfangssaldo)).toFixed(2)).toBe("750.00");
  await expect(seite.getByText("5 Buchungen")).toBeVisible();
  await bild("1-kontoauszug-bank");
});

test("AK6: «Saldovortrag» am Beginn des Geschäftsjahres, sonst «Anfangssaldo»", async () => {
  const a = await auszugRest("1020", "2026-01-01", BIS);
  expect(a.saldovortrag).toBe(true);
  await oeffnen("1020", "2026-01-01", BIS);
  await expect(zeilen().first()).toContainText("Saldovortrag");
  await expect(zeilen().first().locator("td").last()).toHaveText(chf(a.anfangssaldo));
});

test("AK2: die Pfeile wechseln zum vorherigen und nächsten Konto des Kontenplans", async () => {
  await oeffnen("1020");
  const i = konten.findIndex((k) => k.nummer === "1020");
  const vor = konten[i - 1]!.nummer;
  const nach = konten[i + 1]!.nummer;
  await seite.getByRole("button", { name: "Nächstes Konto" }).click();
  await expect(seite).toHaveURL(new RegExp(`konto=${nach}`));
  await expect(seite.getByText(`${nach} ${name(nach)}`, { exact: true })).toBeVisible();
  // der Zeitraum bleibt
  await expect(seite.getByLabel("von")).toHaveValue(VON);
  await seite.getByRole("button", { name: "Vorheriges Konto" }).click();
  await seite.getByRole("button", { name: "Vorheriges Konto" }).click();
  await expect(seite).toHaveURL(new RegExp(`konto=${vor}`));
  // am Anfang und am Ende gesperrt
  await oeffnen(konten[0]!.nummer);
  await expect(seite.getByRole("button", { name: "Vorheriges Konto" })).toBeDisabled();
  await expect(seite.getByRole("button", { name: "Nächstes Konto" })).toBeEnabled();
  await oeffnen(konten.at(-1)!.nummer);
  await expect(seite.getByRole("button", { name: "Nächstes Konto" })).toBeDisabled();
});

test("AK11: die Belegnummer öffnet die Buchung; «Zurück» führt wieder zum Auszug mit Konto und Zeitraum", async () => {
  await oeffnen("1020");
  const a = await auszugRest("1020");
  await zeile("S15 Einlage").getByRole("link").click();
  await expect(seite).toHaveURL(new RegExp(`/u/${u}/buchungen/${a.zeilen[0]!.buchungId}$`));
  await expect(seite.getByRole("region", { name: "Belege" })).toBeVisible();
  await seite.goBack();
  await expect(seite).toHaveURL(new RegExp(`/berichte/kontoauszug\\?konto=1020&von=${VON}&bis=${BIS}$`));
  await expect(zeile("S15 Einlage")).toBeVisible();
});

test("AK12: Kontonummern in Saldenliste, Bilanz, Erfolgsrechnung und das Konto-Fenster im Kontenplan öffnen den Kontoauszug", async () => {
  // Saldenliste: gleicher Zeitraum
  await seite.goto(`/u/${u}/berichte/saldenliste`);
  await seite.getByLabel("von").fill(VON);
  await seite.getByLabel("bis").fill(BIS);
  await seite.getByRole("table", { name: "Saldenliste" }).getByRole("link", { name: "1020", exact: true }).click();
  await expect(seite).toHaveURL(new RegExp(`/berichte/kontoauszug\\?konto=1020&bis=${BIS}&von=${VON}$`));
  await expect(zeile("S15 Einlage")).toBeVisible();
  await bild("4-saldenliste-ziel");
  // Bilanz mit Detail: Beginn des Geschäftsjahres bis Stichtag
  await seite.goto(`/u/${u}/berichte/bilanz`);
  await seite.getByLabel("Stichtag").fill(BIS);
  await seite.getByLabel("Detail nach Kontengruppen").check();
  await seite.getByRole("table", { name: "Aktiven" }).getByRole("link", { name: "1020", exact: true }).click();
  await expect(seite).toHaveURL(new RegExp(`/berichte/kontoauszug\\?konto=1020&bis=${BIS}&von=2026-01-01$`));
  await expect(zeilen().first()).toContainText("Saldovortrag");
  // Erfolgsrechnung mit Detail: gleicher Zeitraum (ein Konto mit Bewegung aus früheren Prüffällen)
  await seite.goto(`/u/${u}/berichte/erfolgsrechnung`);
  await seite.getByLabel("von").fill("2026-01-01");
  await seite.getByLabel("bis").fill("2026-12-31");
  await seite.getByLabel("Detail nach Kontengruppen").check();
  const erLink = seite.getByRole("table", { name: "Erfolgsrechnung" }).getByRole("link").first();
  const erKonto = (await erLink.textContent())!.trim();
  await erLink.click();
  await expect(seite).toHaveURL(new RegExp(`/berichte/kontoauszug\\?konto=${erKonto}&bis=2026-12-31&von=2026-01-01$`));
  await expect(zeilen().first()).toContainText("Anfangssaldo");
  // Kontenplan: die Nummer öffnet das Konto, dort führt «Kontoauszug öffnen» zum Auszug
  await seite.goto(`/u/${u}/kontenplan`);
  await seite.getByRole("button", { name: /^Konto 1020 / }).click();
  await seite.getByRole("dialog").getByRole("link", { name: "Kontoauszug öffnen" }).click();
  await expect(seite).toHaveURL(new RegExp(`/berichte/kontoauszug\\?konto=1020$`));
  await expect(tabelle()).toBeVisible();
  await expect(seite.getByRole("dialog")).toHaveCount(0);
});

test("AK13: Export als PDF und CSV mit Konto und Zeitraum", async () => {
  await oeffnen("1020");
  const pdf = (await seite.getByRole("link", { name: "PDF", exact: true }).getAttribute("href"))!;
  const csv = (await seite.getByRole("link", { name: "CSV", exact: true }).getAttribute("href"))!;
  expect(pdf).toContain(`konto=1020`);
  expect(pdf).toContain(`von=${VON}`);
  expect(pdf).toContain(`bis=${BIS}`);
  expect(pdf).toContain("format=pdf");
  expect(await rest("GET", pdf)).toMatchObject({ status: 200, typ: "application/pdf" });
  const r = await seite.evaluate(async (pfad) => (await fetch(pfad)).text(), csv);
  expect(r).toContain("S15 Einlage");
  expect(r).toContain("Endsaldo");
  expect(r).not.toContain("S15 nur Entwurf");
});

test("AK3/AK16: «von» nach «bis», unbekanntes Konto, Konto ohne Buchungen im Zeitraum", async () => {
  await oeffnen("1020", "2026-09-01", "2026-08-01");
  await expect(seite.getByRole("alert")).toHaveText("«von» liegt nach «bis».");
  await expect(tabelle()).toHaveCount(0);
  await oeffnen("9999");
  await expect(seite.getByRole("alert")).toHaveText("Konto 9999 nicht gefunden.");
  await expect(tabelle()).toHaveCount(0);
  await oeffnen("1020", "2031-01-01", "2031-01-31");
  await expect(tabelle()).toContainText("Keine Buchungen in diesem Zeitraum.");
  const a = await auszugRest("1020", "2031-01-01", "2031-01-31");
  await expect(tabelle().locator("tfoot tr").last().locator("td").last()).toHaveText(chf(a.endsaldo));
  expect(a.endsaldo).toBe(a.anfangssaldo);
  await bild("3-ohne-buchungen");
});

for (const ansicht of ["hell", "retro"] as const) {
  test(`AK17: Barrierefreiheit und Tastatur in der Ansicht ${ansicht}`, async () => {
    expect(await setzen({ ansicht })).toBe(200);
    await oeffnen("1020");
    await expect(zeile("S15 Einlage")).toBeVisible();
    await axe(`Kontoauszug ${ansicht}`);
    // Tastatur: Suchfeld, Eingabe und Enter wählen das Konto
    await kontoFeld().focus();
    await seite.keyboard.type("1000");
    await seite.keyboard.press("Enter");
    await expect(seite).toHaveURL(/konto=1000/);
    await seite.getByRole("button", { name: "Nächstes Konto" }).focus();
    await seite.keyboard.press("Enter");
    await expect(seite).not.toHaveURL(/konto=1000&/);
    if (ansicht === "retro") {
      await oeffnen("1020");
      await expect(zeile("S15 Einlage")).toBeVisible();
      await bild("5-retro-kontoauszug");
    }
  });
}
