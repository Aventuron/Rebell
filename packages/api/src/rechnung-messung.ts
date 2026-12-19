/**
 * Messung der Atomic-Agents (Sprint 16, AK28): vergleicht die gelesenen Werte eines festen Satzes Testrechnungen mit den
 * bekannten Werten («Soll») und weist die Trefferquote je Atomic-Agent aus.
 *
 * Gemessen wird nur, was der Agent selbst geliefert hat (Quelle «agent»): Werte aus dem QR-Code und gerechnete Werte
 * zählen nicht. Das Soll nennt nur die Felder, die gemessen werden sollen; `null` heisst «steht nicht auf der Rechnung».
 */

/** Sollwert eines Feldes: genauer Wert, mehrere Werte (IBAN, MWST-Sätze), «nicht vorhanden» oder ein Stichwort für freien Text */
export type SollWert = string | readonly string[] | null | { enthaelt: string };

export interface RechnungSoll {
  /** Feld (Kennung wie in den Lesungen, z. B. `rechnungsnummer`) → Sollwert */
  kopf: Readonly<Record<string, SollWert>>;
  /** je Rechnungsposition in der Reihenfolge der Rechnung: Feld (z. B. `pos_bezeichnung`) → Sollwert; fehlt die Angabe, werden die Positionen nicht gemessen */
  positionen?: readonly Readonly<Record<string, SollWert>>[];
}

/** Die Angaben einer Lesung, die die Messung braucht (wie sie REST unter `lesungen` liefert) */
export interface GemesseneLesung {
  feld: string;
  position: number | null;
  nr: number;
  wert: string | null;
  quelle: "agent" | "qr" | "gerechnet";
  agent: string | null;
  confidence: "tief" | "mittel" | "hoch" | "sehr_hoch" | null;
  nichtGelesen: boolean;
}

/**
 * richtig: wie im Soll · falsch: anderer Wert · fehlt: der Agent meldet «nicht vorhanden», der Wert steht aber auf der
 * Rechnung · zuviel: der Agent liefert einen Wert, der nicht auf der Rechnung steht · nicht_gelesen: Agent ausgefallen
 */
export type Urteil = "richtig" | "falsch" | "fehlt" | "zuviel" | "nicht_gelesen";

export interface Messwert {
  datei: string;
  feld: string;
  position: number | null;
  agent: string;
  soll: string;
  ist: string;
  urteil: Urteil;
  confidence: GemesseneLesung["confidence"];
}

const glatt = (s: string) => s.toLowerCase().replace(/[\s'’]/g, "");
/** Gleich, wenn die Schreibweise bis auf Gross-/Kleinschreibung, Leerzeichen und Tausenderzeichen stimmt oder beide dieselbe Zahl sind */
function gleich(soll: string, ist: string): boolean {
  const a = glatt(soll);
  const b = glatt(ist);
  if (a === b) return true;
  const zahl = /^-?\d+([.,]\d+)?%?$/;
  return zahl.test(a) && zahl.test(b) && Number(a.replace(",", ".").replace("%", "")) === Number(b.replace(",", ".").replace("%", ""));
}

function beurteilen(soll: SollWert, lesungen: readonly GemesseneLesung[]): { urteil: Urteil; soll: string; ist: string } {
  const werte = lesungen.filter((x) => x.wert !== null).map((x) => x.wert!);
  const ist = werte.join(" · ");
  const sollText = soll === null ? "" : typeof soll === "string" ? soll : Array.isArray(soll) ? soll.join(" · ") : `enthält «${(soll as { enthaelt: string }).enthaelt}»`;
  if (lesungen.length === 0 || lesungen.every((x) => x.nichtGelesen)) return { urteil: "nicht_gelesen", soll: sollText, ist: "" };
  if (soll === null || (Array.isArray(soll) && soll.length === 0)) return { urteil: werte.length === 0 ? "richtig" : "zuviel", soll: sollText, ist };
  if (werte.length === 0) return { urteil: "fehlt", soll: sollText, ist };
  if (typeof soll === "string") return { urteil: werte.length === 1 && gleich(soll, werte[0]!) ? "richtig" : "falsch", soll: sollText, ist };
  if (Array.isArray(soll)) {
    const offen = [...werte];
    const alle = soll.every((s) => {
      const i = offen.findIndex((w) => gleich(s, w));
      if (i < 0) return false;
      offen.splice(i, 1);
      return true;
    });
    return { urteil: alle && offen.length === 0 ? "richtig" : "falsch", soll: sollText, ist };
  }
  const stichwort = glatt((soll as { enthaelt: string }).enthaelt);
  return { urteil: werte.some((w) => glatt(w).includes(stichwort)) ? "richtig" : "falsch", soll: sollText, ist };
}

const schwaechste = (ls: readonly GemesseneLesung[]): GemesseneLesung["confidence"] => {
  const stufen = ["tief", "mittel", "hoch", "sehr_hoch"] as const;
  const vorhanden = ls.map((x) => x.confidence).filter((c): c is (typeof stufen)[number] => c !== null);
  return vorhanden.length === 0 ? null : stufen[Math.min(...vorhanden.map((c) => stufen.indexOf(c)))]!;
};

/** Vergleicht die Lesungen einer Rechnung mit ihrem Soll: ein Messwert je Feld des Solls, dazu die Zahl der abgegrenzten Positionen */
export function rechnungMessen(datei: string, soll: RechnungSoll, lesungen: readonly GemesseneLesung[]): Messwert[] {
  const vomAgent = lesungen.filter((x) => x.quelle === "agent");
  const aus: Messwert[] = [];
  const eintrag = (feld: string, position: number | null, s: SollWert) => {
    const ls = vomAgent.filter((x) => x.feld === feld && x.position === position);
    aus.push({ datei, feld, position, agent: ls[0]?.agent ?? feld, confidence: schwaechste(ls), ...beurteilen(s, ls) });
  };
  for (const [feld, s] of Object.entries(soll.kopf)) eintrag(feld, null, s);
  const positionen = soll.positionen;
  if (!positionen) return aus;
  // Positionen abgrenzen: gemessen an der Zahl der Positionen
  const abgegrenzt = vomAgent.filter((x) => x.feld === "position_wortlaut");
  const gefunden = abgegrenzt.filter((x) => x.wert !== null && x.position !== null).length;
  const zahl = (n: number) => `${n} Position${n === 1 ? "" : "en"}`;
  aus.push({
    datei, feld: "position_wortlaut", position: null, agent: abgegrenzt[0]?.agent ?? "positionen_abgrenzen", confidence: schwaechste(abgegrenzt),
    soll: zahl(positionen.length), ist: abgegrenzt.length > 0 && abgegrenzt.every((x) => x.nichtGelesen) ? "" : zahl(gefunden),
    urteil: abgegrenzt.length > 0 && abgegrenzt.every((x) => x.nichtGelesen) ? "nicht_gelesen" : gefunden === positionen.length ? "richtig" : "falsch",
  });
  positionen.forEach((p, i) => {
    for (const [feld, s] of Object.entries(p)) {
      const ls = vomAgent.filter((x) => x.feld === feld && x.position === i + 1);
      // die Position wurde gar nicht abgegrenzt: der Positions-Agent konnte sie nicht lesen
      if (ls.length === 0 && i + 1 > gefunden) aus.push({ datei, feld, position: i + 1, agent: vomAgent.find((x) => x.feld === feld)?.agent ?? feld, confidence: null, ...beurteilen(s, [{ feld, position: i + 1, nr: 0, wert: null, quelle: "agent", agent: null, confidence: null, nichtGelesen: false }]) });
      else eintrag(feld, i + 1, s);
    }
  });
  return aus;
}

const prozent = (teil: number, ganz: number) => (ganz === 0 ? "–" : `${Math.round((teil / ganz) * 100)} %`);
const CONFIDENCE_TEXT = { sehr_hoch: "Sehr hoch", hoch: "Hoch", mittel: "Mittel", tief: "Tief" } as const;

export interface BerichtAngaben {
  titel: string;
  modell?: string;
  anweisungen?: string;
  /** z. B. Kosten und Dauer aus dem Protokoll des Gateways */
  bemerkungen?: readonly string[];
}

/** Messbericht als Markdown: Trefferquote je Atomic-Agent, Verlässlichkeit je Confidence, Abweichungen im Einzelnen */
export function messberichtText(werte: readonly Messwert[], a: BerichtAngaben): string {
  const dateien = [...new Set(werte.map((w) => w.datei))];
  const zaehlen = (ws: readonly Messwert[]) => {
    const n = (u: Urteil) => ws.filter((w) => w.urteil === u).length;
    return `${ws.length} | ${n("richtig")} | ${n("falsch")} | ${n("fehlt")} | ${n("zuviel")} | ${n("nicht_gelesen")} | ${prozent(n("richtig"), ws.length)}`;
  };
  const agents = [...new Set(werte.map((w) => w.agent))];
  const z: string[] = [
    `# ${a.titel}`,
    "",
    `${dateien.length} Rechnung${dateien.length === 1 ? "" : "en"}, ${werte.length} gemessene Felder.${a.modell ? ` Modell: ${a.modell}.` : ""}${a.anweisungen ? ` Anweisungen: ${a.anweisungen}.` : ""}`,
    ...(a.bemerkungen ?? []),
    "",
    "Gemessen wird, was der Atomic-Agent selbst geliefert hat. Werte aus dem QR-Code und gerechnete Werte zählen nicht.",
    "richtig: wie erwartet · falsch: anderer Wert · fehlt: «nicht vorhanden» gemeldet, steht aber auf der Rechnung · zuviel: Wert geliefert, der nicht auf der Rechnung steht · nicht gelesen: Agent ausgefallen.",
    "",
    "## Trefferquote je Atomic-Agent",
    "",
    "| Atomic-Agent | Felder | richtig | falsch | fehlt | zuviel | nicht gelesen | Trefferquote |",
    "|---|---:|---:|---:|---:|---:|---:|---:|",
    ...agents.map((g) => `| ${g} | ${zaehlen(werte.filter((w) => w.agent === g))} |`),
    `| Gesamt | ${zaehlen(werte)} |`,
    "",
    "## Verlässlichkeit der Confidence",
    "",
    "Anteil richtiger Werte je Confidence (nach den Prüfungen von Rebell). «Sehr hoch» sollte bei 100 % liegen.",
    "",
    "| Confidence | Felder | richtig | Anteil |",
    "|---|---:|---:|---:|",
    ...(["sehr_hoch", "hoch", "mittel", "tief"] as const).map((c) => {
      const ws = werte.filter((w) => w.confidence === c);
      return `| ${CONFIDENCE_TEXT[c]} | ${ws.length} | ${ws.filter((w) => w.urteil === "richtig").length} | ${prozent(ws.filter((w) => w.urteil === "richtig").length, ws.length)} |`;
    }),
    "",
    "## Trefferquote je Rechnung",
    "",
    "| Rechnung | Felder | richtig | falsch | fehlt | zuviel | nicht gelesen | Trefferquote |",
    "|---|---:|---:|---:|---:|---:|---:|---:|",
    ...dateien.map((d) => `| ${d} | ${zaehlen(werte.filter((w) => w.datei === d))} |`),
    "",
    "## Abweichungen",
    "",
  ];
  const daneben = werte.filter((w) => w.urteil !== "richtig");
  const zelle = (s: string) => s.replace(/\|/g, "/").replace(/\s+/g, " ").slice(0, 120);
  if (daneben.length === 0) z.push("Keine.");
  else
    z.push(
      "| Rechnung | Feld | Position | erwartet | gelesen | Urteil | Confidence |",
      "|---|---|---:|---|---|---|---|",
      ...daneben.map((w) => `| ${w.datei} | ${w.feld} | ${w.position ?? ""} | ${zelle(w.soll)} | ${zelle(w.ist)} | ${w.urteil.replace("_", " ")} | ${w.confidence ? CONFIDENCE_TEXT[w.confidence] : ""} |`),
    );
  return `${z.join("\n")}\n`;
}
