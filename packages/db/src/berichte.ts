import { sql } from "kysely";
import { FachFehler, bilanzErstellen, ergebnisAus, erfolgsrechnungErstellen, kontoauszugErstellen, saldenlisteErstellen, type KontoauszugBewegung, type KontoSaldo } from "@rebell/domain";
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

/**
 * Sprint 15: Kontoauszug eines Kontos. Alle Zeilen des Kontos aus gebuchten und stornierten Buchungen
 * (samt Stornobuchungen) im Zeitraum, nach Datum und Belegnummer. Entwürfe zählen nicht.
 * Anfangssaldo: Bilanzkonten alle Buchungen vor «von»; Erfolgskonten ab Beginn des Geschäftsjahres von «von».
 * Ohne «von» beginnt der Auszug am Beginn des Geschäftsjahres, in dem «bis» liegt.
 */
export async function kontoauszug(trx: Trx, k: Kontext, unternehmenId: string, e: { konto: string; von?: string; bis: string }) {
  darfLesen(k, unternehmenId);
  // ohne «von»: ab Beginn des Geschäftsjahres, in dem «bis» liegt
  const f = { ...e, von: e.von ?? (await gjBeginn(trx, unternehmenId, e.bis)) };
  if (f.von > f.bis) throw new FachFehler("ungueltige_eingabe", "«von» liegt nach «bis»");
  const u = await trx.selectFrom("rebell.unternehmen").select(["name", "mwst_methode", "kostenstellen_aktiv"]).where("id", "=", unternehmenId).executeTakeFirstOrThrow();
  const konto = await trx.selectFrom("rebell.konto").select(["id", "nummer", "bezeichnung", "art", "gesperrt"]).where("unternehmen_id", "=", unternehmenId).where("nummer", "=", f.konto).executeTakeFirst();
  if (!konto) throw new FachFehler("nicht_gefunden", `Konto ${f.konto}`);
  const bilanzkonto = konto.art === "aktiv" || konto.art === "passiv";
  const beginn = await gjBeginn(trx, unternehmenId, f.von);
  const anfang = await sql<{ saldo: string }>`
    select (coalesce(sum(z.betrag) filter (where z.seite = 'S'), 0) - coalesce(sum(z.betrag) filter (where z.seite = 'H'), 0))::numeric(19,2)::text as saldo
      from rebell.buchungszeile z
      join rebell.buchung b on b.id = z.buchung_id
     where z.konto_id = ${konto.id} and b.status <> 'entwurf' and b.datum < ${f.von}::date
           ${bilanzkonto ? sql`` : sql`and b.datum >= ${beginn}::date`}`.execute(trx);
  const r = await sql<{
    buchung_id: string; datum: string; belegnummer: string | null; text: string; seite: "S" | "H"; betrag: string; status: string; storno: boolean;
    mwst_code: string | null; kst_nummer: string | null; kst_bezeichnung: string | null; gegen: { nummer: string; bezeichnung: { de?: string } }[];
  }>`
    select b.id as buchung_id, b.datum::text as datum, b.belegnummer, coalesce(nullif(z.text, ''), b.text) as text,
           z.seite, z.betrag::numeric(19,2)::text as betrag, b.status, (b.storno_von is not null) as storno,
           coalesce(mc.kuerzel, mcb.kuerzel) as mwst_code, ks.nummer as kst_nummer, ks.bezeichnung as kst_bezeichnung,
           (select coalesce(jsonb_agg(distinct jsonb_build_object('nummer', gk.nummer, 'bezeichnung', gk.bezeichnung)), '[]'::jsonb)
              from rebell.buchungszeile g join rebell.konto gk on gk.id = g.konto_id
             where g.buchung_id = z.buchung_id and g.seite <> z.seite) as gegen
      from rebell.buchungszeile z
      join rebell.buchung b on b.id = z.buchung_id
      left join rebell.mwst_code mc on mc.id = z.mwst_code_id
      left join rebell.buchungszeile bz on bz.buchung_id = z.buchung_id and bz.zeile = z.mwst_bezug_zeile
      left join rebell.mwst_code mcb on mcb.id = bz.mwst_code_id
      left join rebell.kostenstelle ks on ks.id = z.kostenstelle_id
     where z.konto_id = ${konto.id} and b.status <> 'entwurf' and b.datum >= ${f.von}::date and b.datum <= ${f.bis}::date
     order by b.datum, b.belegnummer, z.zeile`.execute(trx);
  const bewegungen: KontoauszugBewegung[] = r.rows.map((x) => ({
    buchungId: x.buchung_id,
    datum: x.datum,
    belegnummer: x.belegnummer,
    text: x.text,
    gegenkonto: x.gegen.length === 1 ? { nummer: x.gegen[0]!.nummer, bezeichnung: x.gegen[0]!.bezeichnung?.de ?? "" } : null,
    mwstCode: x.mwst_code,
    kostenstelle: x.kst_nummer ? { nummer: x.kst_nummer, bezeichnung: x.kst_bezeichnung ?? "" } : null,
    seite: x.seite,
    betrag: x.betrag,
    storniert: x.status === "storniert",
    storno: x.storno,
  }));
  return {
    unternehmen: u.name,
    konto: { nummer: konto.nummer, bezeichnung: (konto.bezeichnung as { de?: string })?.de ?? "", art: konto.art, gesperrt: konto.gesperrt },
    von: f.von,
    bis: f.bis,
    /** der Anfangssaldo ist der Saldovortrag: Bilanzkonto und «von» ist der Beginn des Geschäftsjahres */
    saldovortrag: bilanzkonto && beginn === f.von,
    /** welche Spalten das Unternehmen braucht (MWST-Pflicht, aktivierte Kostenstellen) */
    spalten: { mwst: u.mwst_methode !== "keine", kostenstelle: u.kostenstellen_aktiv },
    ...kontoauszugErstellen(anfang.rows[0]!.saldo, bewegungen),
  };
}
