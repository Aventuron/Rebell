import type Anthropic from "@anthropic-ai/sdk";
import {
  belegLesen,
  kiAuslesenAktiv,
  rechnungLesen,
  rechnungLesenFehler,
  rechnungLesungenSpeichern,
  type Absender,
  type LesungEingabe,
  type Rebell,
  type Weg,
} from "@rebell/db";
import { FachFehler, type SwissQr } from "@rebell/domain";
import type { Aufruf } from "@rebell/gateway";
import {
  ABGRENZEN,
  ANTWORT_SCHEMA,
  ANWEISUNGEN_VERSION,
  KOPF_AGENTS,
  POSITIONS_AGENTS,
  aufgabe,
  lesungenAusAntwort,
  nichtGelesen,
  systemAnweisung,
  type AgentLesung,
  type AtomicAgent,
  type Firma,
} from "./rechnung-agents.js";
import { qrCodeLesen, rechnungPdfPruefen } from "./rechnung-pdf.js";
import type { Speicher } from "./speicher.js";

/**
 * Haupt-Agent für Lieferantenrechnungen (Sprint 16): liest eine Rechnung im Hintergrund.
 * 1. PDF prüfen, QR-Code per Programm lesen (bleibt im Haus).
 * 2. Nur wenn das Unternehmen «Rechnungen durch KI auslesen» eingeschaltet hat: Positionen abgrenzen (ein Aufruf,
 *    legt das PDF in den Zwischenspeicher des Modells), danach alle Atomic-Agents gleichzeitig, je Feld ein Aufruf.
 * 3. Lesungen speichern; die Datenschicht prüft die Stimmigkeit, gleicht mit den Stammdaten ab und füllt die Maske vor.
 * Ein ausgefallener Agent ergibt «nicht gelesen», nie einen erfundenen Wert (AK11).
 */
export interface LeseModell {
  aufrufenMitProtokoll(a: Aufruf): Promise<{ antwort: Anthropic.Message; aufrufId: string }>;
}

export interface LeseAuftrag {
  absender: Absender;
  weg: Weg;
  unternehmenId: string;
  rechnungId: string;
  lauf: number;
  /** Inhalt des PDF, wenn er gerade hochgeladen wurde; sonst holt ihn der Dienst aus dem Archiv */
  inhalt?: Buffer;
}

export interface LeserOptionen {
  rebell: Rebell;
  speicher: () => Speicher;
  /** Modell-Gateway; ohne Angabe liest der Dienst nur den QR-Code */
  modell?: LeseModell;
  /** Rechnungen gleichzeitig (Vorgabe 2) */
  rechnungenGleichzeitig?: number;
  /** Modellaufrufe gleichzeitig je Rechnung (Vorgabe 12) */
  aufrufeGleichzeitig?: number;
  /** Nur für Tests: Ersatz für das Lesen des QR-Codes */
  qrLesen?: (inhalt: Uint8Array) => Promise<{ qr: SwissQr; seite: number } | null>;
  log?: (fehler: unknown, text: string) => void;
}

/** Führt Aufgaben mit einer Obergrenze gleichzeitig aus; die Reihenfolge der Ergebnisse entspricht der Eingabe */
async function begrenzt<T, R>(eingabe: readonly T[], grenze: number, fn: (e: T) => Promise<R>): Promise<R[]> {
  const aus = new Array<R>(eingabe.length);
  let naechste = 0;
  const arbeiter = async () => {
    for (let i = naechste++; i < eingabe.length; i = naechste++) aus[i] = await fn(eingabe[i]!);
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(grenze, eingabe.length)) }, arbeiter));
  return aus;
}

const grundAus = (e: unknown): string => {
  if (e instanceof FachFehler) return e.detail ?? e.code;
  const name = (e as { name?: string }).name;
  if (name === "AusgabenlimitErreicht") return "Monatslimit für KI-Aufrufe erreicht";
  const status = (e as { status?: number }).status;
  if (status === 429) return "Modell überlastet (zu viele Aufrufe)";
  if (typeof status === "number") return `Modell nicht erreichbar (${status})`;
  return "Modell nicht erreichbar";
};

export class RechnungLeser {
  private readonly schlange: LeseAuftrag[] = [];
  private laufend = 0;
  private wartende: (() => void)[] = [];

  constructor(private readonly opt: LeserOptionen) {}

  /** true, wenn ein Modell angebunden ist (sonst nur QR-Code) */
  get mitModell(): boolean {
    return this.opt.modell !== undefined;
  }

  /** Reiht eine Rechnung ein und kehrt sofort zurück */
  einreihen(a: LeseAuftrag): void {
    this.schlange.push(a);
    this.weiter();
  }

  /** Wartet, bis nichts mehr gelesen wird (Tests, geordnetes Beenden) */
  leer(): Promise<void> {
    if (this.laufend === 0 && this.schlange.length === 0) return Promise.resolve();
    return new Promise((fertig) => this.wartende.push(fertig));
  }

  private weiter() {
    while (this.laufend < (this.opt.rechnungenGleichzeitig ?? 2) && this.schlange.length > 0) {
      const a = this.schlange.shift()!;
      this.laufend++;
      void this.lesen(a)
        .catch((e) => this.opt.log?.(e, "Lieferantenrechnung lesen"))
        .finally(() => {
          this.laufend--;
          this.weiter();
          if (this.laufend === 0 && this.schlange.length === 0) for (const w of this.wartende.splice(0)) w();
        });
    }
  }

  private async fehler(a: LeseAuftrag, grund: string) {
    await this.opt.rebell.als(a.absender, a.weg, (trx, k) => rechnungLesenFehler(trx, k, a.unternehmenId, a.rechnungId, grund));
  }

  private async lesen(a: LeseAuftrag): Promise<void> {
    try {
      // 1. Vorbereiten: Schalter, eigenes Unternehmen, Inhalt
      const vor = await this.opt.rebell.als(a.absender, a.weg, async (trx, k) => {
        const aktiv = await kiAuslesenAktiv(trx, k, a.unternehmenId);
        const u = await trx.selectFrom("rebell.unternehmen").select(["name", "strasse", "strasse_nr", "plz", "ort", "uid"]).where("id", "=", a.unternehmenId).executeTakeFirstOrThrow();
        let inhalt = a.inhalt;
        if (!inhalt) {
          const r = await rechnungLesen(trx, k, a.unternehmenId, a.rechnungId);
          if (!r.beleg) throw new FachFehler("ungueltige_eingabe", "Rechnung ohne PDF");
          const b = await belegLesen(trx, k, r.beleg.id, "inhalt");
          inhalt = await this.opt.speicher().lesen(b.speicherSchluessel);
        }
        const firma: Firma = { name: u.name, strasse: u.strasse, strasseNr: u.strasse_nr, plz: u.plz, ort: u.ort, uid: u.uid };
        return { aktiv, firma, inhalt, mandantId: k.mandantId };
      });
      await rechnungPdfPruefen(vor.inhalt);

      // 2. QR-Code per Programm
      const qr = await (this.opt.qrLesen ?? qrCodeLesen)(vor.inhalt).catch((e) => {
        this.opt.log?.(e, "QR-Code lesen");
        return null;
      });

      // 3. Atomic-Agents (nur mit Schalter und Modell: AK5)
      let lesungen: LesungEingabe[] = [];
      if (vor.aktiv && this.opt.modell) {
        const ergebnis = await this.agents(this.opt.modell, vor.inhalt, vor.firma, vor.mandantId, a.unternehmenId);
        lesungen = ergebnis.lesungen;
        const gelesen = lesungen.some((l) => !l.nichtGelesen);
        if (!gelesen && !qr) return await this.fehler(a, `Die Rechnung konnte nicht gelesen werden: ${ergebnis.ersterGrund ?? "kein Agent hat geantwortet"}. Bitte «Nochmals lesen» oder von Hand erfassen.`);
        const belegart = lesungen.find((l) => l.feld === "belegart" && !l.nichtGelesen)?.wert;
        if (belegart === "kein_beleg" && !qr) return await this.fehler(a, "Keine Rechnung erkannt: Das Dokument ist weder Rechnung noch Gutschrift.");
      }

      // 4. Speichern, prüfen, abgleichen, Maske vorabfüllen
      await this.opt.rebell.als(a.absender, a.weg, (trx, k) =>
        rechnungLesungenSpeichern(trx, k, a.unternehmenId, a.rechnungId, { lauf: a.lauf, lesungen, qr: qr?.qr ?? null, qrSeite: qr?.seite ?? null }),
      );
    } catch (e) {
      this.opt.log?.(e, "Lieferantenrechnung lesen");
      await this.fehler(a, e instanceof FachFehler ? (e.detail ?? e.code) : "Fehler beim Lesen. Bitte «Nochmals lesen».").catch((f) => this.opt.log?.(f, "Lesefehler festhalten"));
    }
  }

  private async agents(modell: LeseModell, inhalt: Buffer, firma: Firma, mandantId: string, unternehmenId: string) {
    const system: Anthropic.TextBlockParam[] = [{ type: "text", text: systemAnweisung(firma) }];
    // Das PDF steht in jedem Aufruf an derselben Stelle mit Marke für den Zwischenspeicher: der erste Aufruf schreibt, alle weiteren lesen
    const dokument: Anthropic.DocumentBlockParam = {
      type: "document",
      source: { type: "base64", media_type: "application/pdf", data: inhalt.toString("base64") },
      cache_control: { type: "ephemeral" },
    };
    let ersterGrund: string | null = null;
    const einer = async (agent: AtomicAgent, positionen: readonly { position: number; wortlaut: string }[]): Promise<LesungEingabe[]> => {
      const nummern = positionen.map((p) => p.position);
      const aus = (grund: string): AgentLesung[] => {
        ersterGrund ??= grund;
        return nichtGelesen(agent, grund, nummern);
      };
      try {
        const { antwort, aufrufId } = await modell.aufrufenMitProtokoll({
          agent: agent.id,
          zweck: "lieferantenrechnung_lesen",
          modellklasse: "micro",
          anweisungenVersion: ANWEISUNGEN_VERSION,
          system,
          nachrichten: [{ role: "user", content: [dokument, { type: "text", text: aufgabe(agent, positionen) }] }],
          maxTokens: agent.ebene === "kopf" ? 2000 : 8000,
          ausgabeSchema: ANTWORT_SCHEMA as unknown as Record<string, unknown>,
          denken: false,
          mandantId,
          unternehmenId,
        });
        const mit = (l: AgentLesung[]) => l.map((x) => ({ ...x, modellAufrufId: aufrufId }));
        if (antwort.stop_reason === "refusal") return mit(aus("Das Modell hat die Antwort abgelehnt"));
        if (antwort.stop_reason === "max_tokens") return mit(aus("Antwort des Modells zu lang"));
        const text = antwort.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
        try {
          return mit(lesungenAusAntwort(agent, text, nummern));
        } catch {
          return mit(aus("Antwort des Modells nicht lesbar"));
        }
      } catch (e) {
        return aus(grundAus(e));
      }
    };

    // Zuerst abgrenzen: liefert die Positionen und wärmt den Zwischenspeicher
    const abgrenzung = await einer(ABGRENZEN, []);
    const positionen = abgrenzung.flatMap((l) => (l.position !== null && l.wert !== null ? [{ position: l.position, wortlaut: l.wert }] : []));
    const uebrige = [...KOPF_AGENTS, ...(positionen.length > 0 ? POSITIONS_AGENTS : [])];
    const rest = await begrenzt(uebrige, this.opt.aufrufeGleichzeitig ?? 12, (agent) => einer(agent, agent.ebene === "position" ? positionen : []));
    return { lesungen: [...abgrenzung, ...rest.flat()], ersterGrund: ersterGrund as string | null };
  }
}
