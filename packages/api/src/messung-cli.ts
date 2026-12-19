#!/usr/bin/env node
/**
 * Messung der Atomic-Agents (Sprint 16, AK28) gegen eine laufende Rebell-Umgebung, über die REST-Schnittstelle:
 * lädt die Testrechnungen hoch, wartet auf das Auslesen, vergleicht die gelesenen Werte mit dem Soll und schreibt den Bericht.
 *
 *   REBELL_API_SCHLUESSEL=rbl_… node dist/messung-cli.js --url https://test.example --unternehmen <id> \
 *     [--ordner <pfad>] [--ohne-erfundene] [--neu] [--bericht messbericht.md]
 *
 * --ordner: eigene Rechnungen; zu jeder <name>.pdf gehört <name>.soll.json ({ "kopf": {…}, "positionen": [{…}] }).
 * --neu:    bereits vorhandene Rechnungen nochmals lesen (sonst werden die gespeicherten Lesungen gemessen).
 * Das Unternehmen muss «Rechnungen durch KI auslesen» eingeschaltet haben. Der Schlüssel steht nur in der Umgebung.
 */
import { randomUUID } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { erfundeneTestrechnungen, type Testrechnung } from "./messung-testsatz.js";
import { messberichtText, rechnungMessen, type GemesseneLesung, type Messwert, type RechnungSoll } from "./rechnung-messung.js";

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const schalter = (name: string) => process.argv.includes(`--${name}`);

async function main() {
  const url = arg("url")?.replace(/\/$/, "");
  const unternehmen = arg("unternehmen");
  const schluessel = process.env.REBELL_API_SCHLUESSEL;
  if (!url || !unternehmen || !schluessel) throw new Error("Nötig: --url, --unternehmen und REBELL_API_SCHLUESSEL in der Umgebung");
  const bericht = arg("bericht") ?? "messbericht.md";
  const basis = `${url}/v1/unternehmen/${unternehmen}`;
  const rest = async <T>(methode: string, pfad: string, mehr: { body?: BodyInit; typ?: string } = {}): Promise<{ status: number; daten: T }> => {
    const antwort = await fetch(pfad, {
      method: methode,
      headers: { authorization: `Bearer ${schluessel}`, ...(methode === "GET" ? {} : { "idempotency-key": randomUUID() }), ...(mehr.typ ? { "content-type": mehr.typ } : {}) },
      ...(mehr.body !== undefined ? { body: mehr.body } : {}),
    });
    const text = await antwort.text();
    return { status: antwort.status, daten: (text ? JSON.parse(text) : null) as T };
  };

  const firmen = await rest<{ id: string; name: string; strasse?: string | null; strasse_nr?: string | null; plz?: string | null; ort?: string | null; ki_auslesen_aktiv?: boolean }[]>("GET", `${url}/v1/unternehmen`);
  const firma = firmen.status === 200 ? firmen.daten.find((f) => f.id === unternehmen) : undefined;
  if (!firma) throw new Error(`Unternehmen nicht erreichbar (HTTP ${firmen.status})`);
  if (!firma.ki_auslesen_aktiv) throw new Error("«Rechnungen durch KI auslesen» ist bei diesem Unternehmen ausgeschaltet (Einstellungen › Unternehmen)");

  const satz: Testrechnung[] = [];
  if (!schalter("ohne-erfundene"))
    satz.push(...(await erfundeneTestrechnungen({ name: firma.name, strasse: [firma.strasse, firma.strasse_nr].filter(Boolean).join(" ") || null, plzOrt: [firma.plz, firma.ort].filter(Boolean).join(" ") || null })));
  const ordner = arg("ordner");
  if (ordner) {
    for (const datei of (await readdir(ordner)).filter((d) => d.toLowerCase().endsWith(".pdf")).sort()) {
      const sollDatei = join(ordner, `${basename(datei, ".pdf")}.soll.json`);
      const soll = await readFile(sollDatei, "utf8").then((t) => JSON.parse(t) as RechnungSoll, () => null);
      if (!soll) console.warn(`übersprungen (kein Soll): ${datei}`);
      else satz.push({ datei, pdf: await readFile(join(ordner, datei)), soll: { kopf: soll.kopf ?? {}, ...(soll.positionen ? { positionen: soll.positionen } : {}) } });
    }
  }
  if (satz.length === 0) throw new Error("Keine Testrechnungen");

  // Hochladen (das Lesen läuft im Hintergrund), danach auf alle warten
  const laufend: { t: Testrechnung; id: string }[] = [];
  const bemerkungen: string[] = [];
  for (const t of satz) {
    const r = await rest<{ id: string; bereitsVorhanden?: boolean; detail?: string }>("POST", `${basis}/lieferantenrechnungen?dateiname=${encodeURIComponent(t.datei)}`, { body: new Uint8Array(t.pdf), typ: "application/pdf" });
    if (r.status !== 200 && r.status !== 201) {
      bemerkungen.push(`${t.datei}: nicht hochgeladen (HTTP ${r.status}${r.daten?.detail ? `, ${r.daten.detail}` : ""}).`);
      continue;
    }
    if (r.daten.bereitsVorhanden && schalter("neu")) await rest("POST", `${basis}/lieferantenrechnungen/${r.daten.id}/nochmals-lesen`);
    laufend.push({ t, id: r.daten.id });
    console.log(`${r.daten.bereitsVorhanden ? "vorhanden " : "hochgeladen"} ${t.datei}`);
  }

  const werte: Messwert[] = [];
  const bis = Date.now() + 15 * 60_000;
  for (const { t, id } of laufend) {
    let d: { status: string; fehler?: string | null; lesungen: GemesseneLesung[] } | undefined;
    while (Date.now() < bis) {
      const r = await rest<typeof d>("GET", `${basis}/lieferantenrechnungen/${id}`);
      if (r.status === 200 && r.daten && r.daten.status !== "wird_gelesen") {
        d = r.daten;
        break;
      }
      await new Promise((ok) => setTimeout(ok, 3000));
    }
    if (!d) {
      bemerkungen.push(`${t.datei}: nach 15 Minuten nicht gelesen.`);
      continue;
    }
    if (d.status === "fehler") bemerkungen.push(`${t.datei}: Status «Fehler»${d.fehler ? ` (${d.fehler})` : ""}.`);
    const m = rechnungMessen(t.datei, t.soll, d.lesungen);
    werte.push(...m);
    console.log(`gemessen   ${t.datei}: ${m.filter((x) => x.urteil === "richtig").length} von ${m.length} richtig`);
  }

  const text = messberichtText(werte, {
    titel: `Messung der Atomic-Agents, ${new Date().toISOString().slice(0, 10)}`,
    bemerkungen: [`Umgebung: ${url}.`, ...(bemerkungen.length ? ["", "Bemerkungen:", ...bemerkungen.map((b) => `- ${b}`)] : [])],
  });
  await writeFile(bericht, text);
  console.log(`Bericht: ${bericht}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
