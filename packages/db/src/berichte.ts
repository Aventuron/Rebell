import { sql } from "kysely";
import { bilanzErstellen, ergebnisAus, erfolgsrechnungErstellen, saldenlisteErstellen, type KontoSaldo } from "@rebell/domain";
import { darfLesen, type Kontext, type Trx } from "./rebell.js";

/**
 * F8: Salden aller Konten aus gebuchten (und stornierten, samt ihren Gegenbuchungen) Buchungen,
 * in einer Abfrage. Entwürfe zählen nicht.
 */
export async function kontosalden(trx: Trx, k: Kontext, unternehmenId: string, f: { von?: string; bis: string }): Promise<KontoSaldo[]> {
  darfLesen(k, unternehmenId);
  const r = await sql<{ nummer: string; bezeichnung: { de?: string }; art: KontoSaldo["art"]; gruppe: string | null; soll: string; haben: string }>`
    with s as (
      select z.konto_id,
             sum(z.betrag) filter (where z.seite = 'S') as soll,
             sum(z.betrag) filter (where z.seite = 'H') as haben
        from rebell.buchung b
        join rebell.buchungszeile z on z.buchung_id = b.id
       where b.unternehmen_id = ${unternehmenId} and b.status <> 'entwurf' and b.datum <= ${f.bis}::date
             ${f.von ? sql`and b.datum >= ${f.von}::date` : sql``}
       group by z.konto_id)
    select kt.nummer, kt.bezeichnung, kt.art, kt.gruppe,
           coalesce(s.soll, 0)::numeric(19,2)::text as soll,
           coalesce(s.haben, 0)::numeric(19,2)::text as haben
      from rebell.konto kt
      left join s on s.konto_id = kt.id
     where kt.unternehmen_id = ${unternehmenId}
     order by kt.nummer`.execute(trx);
  return r.rows.map((x) => ({ ...x, bezeichnung: x.bezeichnung?.de ?? "" }));
}

async function unternehmenInfo(trx: Trx, k: Kontext, unternehmenId: string) {
  darfLesen(k, unternehmenId);
  return trx.selectFrom("rebell.unternehmen").select(["name", "rechtsform"]).where("id", "=", unternehmenId).executeTakeFirstOrThrow();
}

/** Beginn des Geschäftsjahres, in dem der Stichtag liegt (ohne passendes Geschäftsjahr: 1. Januar) */
async function gjBeginn(trx: Trx, unternehmenId: string, stichtag: string): Promise<string> {
  const gj = await trx
    .selectFrom("rebell.geschaeftsjahr")
    .select("beginn")
    .where("unternehmen_id", "=", unternehmenId)
    .where("beginn", "<=", stichtag)
    .where("ende", ">=", stichtag)
    .executeTakeFirst();
  return gj?.beginn ?? `${stichtag.slice(0, 4)}-01-01`;
}

const vortag = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

export async function saldenliste(trx: Trx, k: Kontext, unternehmenId: string, f: { von?: string; bis: string }) {
  const u = await unternehmenInfo(trx, k, unternehmenId);
  return { unternehmen: u.name, von: f.von ?? null, bis: f.bis, ...saldenlisteErstellen(await kontosalden(trx, k, unternehmenId, f)) };
}

export async function bilanz(trx: Trx, k: Kontext, unternehmenId: string, stichtag: string) {
  const u = await unternehmenInfo(trx, k, unternehmenId);
  const beginn = await gjBeginn(trx, unternehmenId, stichtag);
  const bestand = await kontosalden(trx, k, unternehmenId, { bis: stichtag });
  const laufend = ergebnisAus(await kontosalden(trx, k, unternehmenId, { von: beginn, bis: stichtag }));
  const vorjahre = ergebnisAus(await kontosalden(trx, k, unternehmenId, { bis: vortag(beginn) }));
  return { unternehmen: u.name, stichtag, geschaeftsjahrBeginn: beginn, ...bilanzErstellen(bestand, { laufend, vorjahre }, u.rechtsform === "einzelfirma") };
}

export async function erfolgsrechnung(trx: Trx, k: Kontext, unternehmenId: string, von: string, bis: string) {
  const u = await unternehmenInfo(trx, k, unternehmenId);
  return { unternehmen: u.name, von, bis, ...erfolgsrechnungErstellen(await kontosalden(trx, k, unternehmenId, { von, bis })) };
}
