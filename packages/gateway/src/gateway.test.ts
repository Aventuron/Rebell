/**
 * Prüffälle F5 AK3: Jeder Modellaufruf steht mit Modell, Kosten und Dauer im Protokoll; das Ausgabenlimit wird respektiert.
 * Ohne echten Modellaufruf (Ersatz-Client), damit die Tests nichts kosten.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { testDatenbank, type TestDb } from "@rebell/db/test";
import { AusgabenlimitErreicht, Gateway, kostenUsd } from "./index.js";

let t: TestDb;
let aufrufe = 0;

const ersatz = {
  messages: {
    create: async (p: { model: string }) => {
      aufrufe++;
      return {
        id: "msg_test",
        type: "message",
        role: "assistant",
        model: p.model,
        content: [{ type: "text", text: "Konto 6500" }],
        stop_reason: "end_turn",
        usage: { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
      } as unknown as Anthropic.Message;
    },
  },
} as unknown as Pick<Anthropic, "messages">;

const aufruf = { agent: "Kreditorenbuchhalter", zweck: "test", modellklasse: "kontierung" as const, anweisungenVersion: "k1-0.1", system: "Test", nachrichten: [{ role: "user" as const, content: "Welches Konto?" }] };

beforeAll(async () => {
  t = await testDatenbank();
}, 60_000);
afterAll(async () => t?.ende());

describe("Modell-Gateway", () => {
  it("berechnet Kosten ohne Gleitkomma", () => {
    expect(kostenUsd("claude-sonnet-5-5", 1000, 200)).toBe("0.004000");
    expect(kostenUsd("claude-haiku-5-5", 1_000_000, 1_000_000)).toBe("0.600000");
  });

  it("protokolliert Modell, Version der Anweisungen, Tokens, Kosten und Dauer", async () => {
    const g = new Gateway({ pool: t.api, monatslimitUsd: "50", client: ersatz });
    await g.aufrufen(aufruf);
    const r = await t.admin.query("select * from rebell.modell_aufruf order by id desc limit 1");
    expect(r.rows[0]).toMatchObject({ agent: "Kreditorenbuchhalter", modell: "claude-sonnet-5-5", anweisungen_version: "k1-0.1", eingabe_tokens: 1000, ausgabe_tokens: 200, kosten_usd: "0.004000", ergebnis: "ok" });
    expect(r.rows[0].dauer_ms).toBeGreaterThanOrEqual(0);
    expect(await g.kostenMonat()).toBe("0.004000");
  });

  it("hält das Monatslimit ein und protokolliert die Ablehnung", async () => {
    const g = new Gateway({ pool: t.api, monatslimitUsd: "0.004", client: ersatz });
    const vorher = aufrufe;
    await expect(g.aufrufen(aufruf)).rejects.toBeInstanceOf(AusgabenlimitErreicht);
    expect(aufrufe).toBe(vorher);
    const r = await t.admin.query("select ergebnis from rebell.modell_aufruf order by id desc limit 1");
    expect(r.rows[0].ergebnis).toBe("limit");
  });

  it("Sprint 16: PDF, feste Antwortform, Zwischenspeicher und Nummer des Protokolleintrags", async () => {
    let gesendet: Record<string, unknown> = {};
    const client = {
      messages: {
        create: async (p: Record<string, unknown>) => {
          gesendet = p;
          return {
            id: "msg_test", type: "message", role: "assistant", model: p.model, content: [{ type: "text", text: "{}" }], stop_reason: "end_turn",
            usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 4000, cache_creation_input_tokens: 1000 },
          } as unknown as Anthropic.Message;
        },
      },
    } as unknown as Pick<Anthropic, "messages">;
    const g = new Gateway({ pool: t.api, monatslimitUsd: "50", client });
    const schema = { type: "object", properties: { wert: { type: "string" } }, required: ["wert"], additionalProperties: false };
    const { aufrufId } = await g.aufrufenMitProtokoll({
      agent: "Rechnungsnummer", zweck: "lieferantenrechnung", modellklasse: "micro", anweisungenVersion: "r1",
      system: [{ type: "text", text: "Lies genau ein Feld.", cache_control: { type: "ephemeral" } }],
      nachrichten: [{ role: "user", content: [
        { type: "document", source: { type: "base64", media_type: "application/pdf", data: "JVBERg==" }, cache_control: { type: "ephemeral" } },
        { type: "text", text: "Rechnungsnummer" },
      ] }],
      ausgabeSchema: schema, denken: false, maxTokens: 2000,
    });
    expect(gesendet).toMatchObject({ model: "claude-haiku-5-5", max_tokens: 2000, output_config: { format: { type: "json_schema", schema } }, thinking: { type: "disabled" } });
    const r = await t.admin.query("select * from rebell.modell_aufruf where id = $1", [aufrufId]);
    // 100 Eingabe, 50 Ausgabe, 4000 aus dem Zwischenspeicher gelesen, 1000 hineingeschrieben (1.25-fach)
    expect(r.rows[0]).toMatchObject({ agent: "Rechnungsnummer", modell: "claude-haiku-5-5", eingabe_tokens: 100, ausgabe_tokens: 50, cache_tokens: 4000, kosten_usd: "0.000200" });
    expect(kostenUsd("claude-haiku-5-5", 100, 50, 4000, 1000)).toBe("0.000200");
    // ohne die neuen Angaben bleibt der Aufruf wie bisher
    await g.aufrufen(aufruf);
    expect(gesendet).not.toHaveProperty("output_config");
    expect(gesendet).not.toHaveProperty("thinking");
  });

  it("Protokoll ist unveränderbar und für die API-Rolle nur über die Funktion beschreibbar", async () => {
    await expect(t.api.query("insert into rebell.modell_aufruf (agent, zweck, modell, anweisungen_version, ergebnis) values ('x','x','x','x','ok')")).rejects.toMatchObject({ code: "42501" });
    await expect(t.admin.query("update rebell.modell_aufruf set kosten_usd = 0")).rejects.toMatchObject({ message: "protokoll_unveraenderbar" });
  });
});
