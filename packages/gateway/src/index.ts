import Anthropic from "@anthropic-ai/sdk";
import { Decimal } from "decimal.js";
import type pg from "pg";

/**
 * Modell-Gateway (F5): die einzige Stelle, über die Rebell ein KI-Modell aufruft.
 * Protokolliert pro Aufruf Modell, Version der Anweisungen, Tokens, Kosten und Dauer und hält das
 * monatliche Ausgabenlimit ein. Bis Beta 2 Anthropic-API, ab Go-Live AWS Bedrock EU über dieselbe Schnittstelle.
 */

/** Modellklassen */
export const MODELLE = {
  micro: "claude-haiku-5-5",
  kontierung: "claude-sonnet-5-5",
  begleiter: "claude-sonnet-5-5",
  schwierig: "claude-opus-5-5",
} as const;

/** USD pro Million Tokens (Anthropic, Stand 6.12.2026); Cache-Lesen separat */
export const PREISE: Record<string, { ein: string; aus: string; cache: string }> = {
  "claude-haiku-5-5": { ein: "0.10", aus: "0.50", cache: "0.01" },
  "claude-sonnet-5-5": { ein: "2.00", aus: "10.00", cache: "0.10" },
  "claude-opus-5-5": { ein: "4.00", aus: "20.00", cache: "0.20" },
};

/** Schreiben in den Zwischenspeicher (5 Minuten) kostet das 1.25-Fache der Eingabe */
const CACHE_SCHREIBEN = "1.25";

export function kostenUsd(modell: string, eingabe: number, ausgabe: number, cache = 0, cacheSchreiben = 0): string {
  const p = PREISE[modell];
  if (!p) throw new Error(`Kein Preis für Modell ${modell}`);
  return new Decimal(eingabe)
    .times(p.ein)
    .plus(new Decimal(ausgabe).times(p.aus))
    .plus(new Decimal(cache).times(p.cache))
    .plus(new Decimal(cacheSchreiben).times(p.ein).times(CACHE_SCHREIBEN))
    .dividedBy(1_000_000)
    .toFixed(6);
}

export class AusgabenlimitErreicht extends Error {
  constructor(readonly verbraucht: string, readonly limit: string) {
    super(`Ausgabenlimit erreicht: ${verbraucht} von ${limit} USD in diesem Monat`);
    this.name = "AusgabenlimitErreicht";
  }
}

export interface Aufruf {
  agent: string;
  zweck: string;
  modellklasse: keyof typeof MODELLE;
  anweisungenVersion: string;
  /** Text oder Blöcke; Blöcke erlauben eine Marke für den Zwischenspeicher (cache_control) */
  system: string | Anthropic.TextBlockParam[];
  /** Nachrichten; ein PDF steht als Block «document» (base64) im Inhalt */
  nachrichten: Anthropic.MessageParam[];
  maxTokens?: number;
  /** Feste Antwortform (JSON-Schema): die Antwort ist gültiges JSON nach diesem Schema */
  ausgabeSchema?: Record<string, unknown>;
  /** false schaltet das Nachdenken aus (für enge Leseaufgaben); ohne Angabe gilt die Vorgabe des Modells */
  denken?: boolean;
  mandantId?: string | null;
  unternehmenId?: string | null;
}

export interface GatewayOptionen {
  /** Pool mit der Rolle der API (rebell_api) */
  pool: pg.Pool;
  /** Monatslimit in USD über alle Aufrufe; zusätzlich gilt das Limit im Anthropic-Workspace */
  monatslimitUsd: string;
  /** Nur für Tests: Ersatz für den Anthropic-Client */
  client?: Pick<Anthropic, "messages">;
}

export class Gateway {
  private readonly client: Pick<Anthropic, "messages">;

  constructor(private readonly opt: GatewayOptionen) {
    this.client = opt.client ?? new Anthropic();
  }

  private async protokoll(a: Aufruf, modell: string, daten: Record<string, unknown>): Promise<string> {
    const r = await this.opt.pool.query<{ id: string }>("select rebell.modell_aufruf_erfassen($1)::text as id", [
      JSON.stringify({
        mandant_id: a.mandantId ?? null,
        unternehmen_id: a.unternehmenId ?? null,
        agent: a.agent,
        zweck: a.zweck,
        modell,
        anweisungen_version: a.anweisungenVersion,
        ...daten,
      }),
    ]);
    return r.rows[0]!.id;
  }

  async kostenMonat(): Promise<string> {
    const r = await this.opt.pool.query<{ k: string }>("select rebell.modell_kosten_monat()::text as k");
    return r.rows[0]!.k;
  }

  async aufrufen(a: Aufruf): Promise<Anthropic.Message> {
    return (await this.aufrufenMitProtokoll(a)).antwort;
  }

  /** Wie «aufrufen», liefert dazu die Nummer des Protokolleintrags (rebell.modell_aufruf) */
  async aufrufenMitProtokoll(a: Aufruf): Promise<{ antwort: Anthropic.Message; aufrufId: string }> {
    const modell = MODELLE[a.modellklasse];
    const verbraucht = await this.kostenMonat();
    if (new Decimal(verbraucht).greaterThanOrEqualTo(this.opt.monatslimitUsd)) {
      await this.protokoll(a, modell, { ergebnis: "limit", fehler: `verbraucht ${verbraucht}` });
      throw new AusgabenlimitErreicht(verbraucht, this.opt.monatslimitUsd);
    }
    const start = performance.now();
    try {
      const antwort = await this.client.messages.create({
        model: modell,
        max_tokens: a.maxTokens ?? 16000,
        system: a.system,
        messages: a.nachrichten,
        ...(a.ausgabeSchema ? { output_config: { format: { type: "json_schema" as const, schema: a.ausgabeSchema } } } : {}),
        ...(a.denken === false ? { thinking: { type: "disabled" as const } } : {}),
      });
      const u = antwort.usage;
      const aufrufId = await this.protokoll(a, modell, {
        ergebnis: antwort.stop_reason === "refusal" ? "abgelehnt" : "ok",
        eingabe_tokens: u.input_tokens,
        ausgabe_tokens: u.output_tokens,
        cache_tokens: u.cache_read_input_tokens ?? 0,
        kosten_usd: kostenUsd(modell, u.input_tokens, u.output_tokens, u.cache_read_input_tokens ?? 0, u.cache_creation_input_tokens ?? 0),
        dauer_ms: Math.round(performance.now() - start),
      });
      return { antwort, aufrufId };
    } catch (e) {
      await this.protokoll(a, modell, { ergebnis: "fehler", fehler: (e as Error).message.slice(0, 500), dauer_ms: Math.round(performance.now() - start) });
      throw e;
    }
  }
}
