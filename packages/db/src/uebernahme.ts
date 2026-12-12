/**
 * K8 Datenübernahme, Teil 1: Kontenplan und Saldovorträge aus einem Banana-Export, mit Abstimmung
 * der Salden je Konto. Die Übernahme läuft in einer Transaktion: Rückfragen, eine Quelle, die nicht
 * aufgeht, oder eine Differenz nach dem Buchen brechen ab, und es bleibt nichts zurück.
 */
import { sql } from "kysely";
import {
  abstimmen,
  bananaExportLesen,
  FachFehler,
  saldovortrag,
  zuordnungVorschlagen,
  type AbstimmungKonto,
  type Betrag,
  type Entscheid,
  type QuellExport,
  type Vortrag,
  type ZielKonto,
  type Zuordnung,
} from "@rebell/domain";
import { buchungErfassen, darfBuchen, darfLesen, type Kontext, type Trx } from "./rebell.js";
import { kontenFuer } from "./vorlagen.js";

export interface UebernahmeVorschau {
  format: QuellExport["format"];
  konten: Zuordnung[];
  vortrag: Vortrag;
  rueckfragen: number;
  /** Gruppen des KMU-Kontenrahmens (für Entscheide «anlegen») */
  gruppen: { gruppe: string; art: ZielKonto["art"] }[];
}

async function ziele(trx: Trx, unternehmenId: string): Promise<{ ziele: ZielKonto[]; vorhanden: Map<string, string> }> {
  const u = await trx.selectFrom("rebell.unternehmen").select("rechtsform").where("id", "=", unternehmenId).executeTakeFirst();
  if (!u) throw new FachFehler("nicht_gefunden", "Unternehmen");
  if (!u.rechtsform) throw new FachFehler("nicht_eingerichtet");
  const rechtsform = u.rechtsform;
  const konten = await trx
    .selectFrom("rebell.konto")
    .select(["id", "nummer", "bezeichnung", "art", "gruppe", "sammelkonto", "sammelkonto_standard"])
    .where("unternehmen_id", "=", unternehmenId)
    .execute();
  const vorhanden = new Map(konten.map((kt) => [kt.nummer, kt.id]));
  const liste: ZielKonto[] = konten.map((kt) => ({
    nummer: kt.nummer,
    bezeichnung: (kt.bezeichnung as { de?: string })?.de ?? "",
    art: kt.art,
    gruppe: kt.gruppe,
    sammelkonto: kt.sammelkonto,
    sammelkontoStandard: kt.sammelkonto_standard,
    vorhanden: true,
  }));
  for (const kt of kontenFuer(rechtsform, "vollstaendig")) {
    if (!vorhanden.has(kt.nummer)) liste.push({ ...kt, vorhanden: false });
  }
  return { ziele: liste, vorhanden };
}

function gruppenListe(z: ZielKonto[]) {
  const g = new Map<string, ZielKonto["art"]>();
  for (const k of z) if (k.gruppe && !g.has(k.gruppe)) g.set(k.gruppe, k.art);
  return [...g].map(([gruppe, art]) => ({ gruppe, art })).sort((a, b) => (a.gruppe < b.gruppe ? -1 : 1));
}

/** Liest den Export und schlägt die Zuordnung vor; schreibt nichts. */
export async function uebernahmeVorschau(
  trx: Trx,
  k: Kontext,
  unternehmenId: string,
  inhalt: string,
  entscheide: Record<string, Entscheid> = {},
): Promise<UebernahmeVorschau> {
  darfLesen(k, unternehmenId);
  const quelle = bananaExportLesen(inhalt);
  const z = await ziele(trx, unternehmenId);
  const konten = zuordnungVorschlagen(quelle.konten, z.ziele, entscheide);
  return {
    format: quelle.format,
    konten,
    vortrag: saldovortrag(konten),
    rueckfragen: konten.filter((x) => x.rueckfrage).length,
    gruppen: gruppenListe(z.ziele),
  };
}

export interface UebernahmeErgebnis {
  buchung: { id: string; belegnummer: string | null } | null;
  /** Neu angelegte Konten */
  angelegt: string[];
  abstimmung: AbstimmungKonto[];
  wiederholt: boolean;
}

async function saldenBis(trx: Trx, unternehmenId: string, bis: string): Promise<Map<string, Betrag>> {
  const r = await sql<{ nummer: string; saldo: string }>`
    select kt.nummer,
           (coalesce(sum(z.betrag) filter (where z.seite = 'S'), 0) - coalesce(sum(z.betrag) filter (where z.seite = 'H'), 0))::numeric(19,2)::text as saldo
    from rebell.konto kt
    join rebell.buchungszeile z on z.konto_id = kt.id
    join rebell.buchung b on b.id = z.buchung_id and b.status in ('gebucht', 'storniert') and b.datum <= ${bis}::date
    where kt.unternehmen_id = ${unternehmenId}
    group by kt.nummer
  `.execute(trx);
  return new Map(r.rows.map((x) => [x.nummer, x.saldo]));
}

/**
 * Übernimmt Kontenplan und Saldovorträge zum Beginn des Geschäftsjahrs. Bricht ab bei offenen
 * Rückfragen, wenn die Quelle nicht aufgeht, wenn das Geschäftsjahr schon Buchungen hat oder wenn
 * nach dem Buchen ein Konto nicht mit der Quelle übereinstimmt.
 */
export async function uebernahmeAusfuehren(
  trx: Trx,
  k: Kontext,
  unternehmenId: string,
  e: { inhalt: string; beginn: string; entscheide?: Record<string, Entscheid>; idempotenzSchluessel?: string },
): Promise<UebernahmeErgebnis> {
  darfBuchen(k, unternehmenId);
  const v = await uebernahmeVorschau(trx, k, unternehmenId, e.inhalt, e.entscheide);
  const offen = v.konten.filter((x) => x.rueckfrage);
  if (offen.length) throw new FachFehler("uebernahme_rueckfrage", offen.map((x) => `${x.quelle.nummer}: ${x.rueckfrage}`).join("; "));
  if (v.vortrag.differenz !== "0.00") {
    throw new FachFehler("uebernahme_differenz", `Die Eröffnung in der Quelle geht nicht auf: Soll ${v.vortrag.summeSoll}, Haben ${v.vortrag.summeHaben}`);
  }

  const gj = await trx
    .selectFrom("rebell.geschaeftsjahr")
    .select(["beginn", "ende", "status"])
    .where("unternehmen_id", "=", unternehmenId)
    .where("beginn", "=", e.beginn)
    .executeTakeFirst();
  if (!gj) throw new FachFehler("keine_periode", `kein Geschäftsjahr beginnt am ${e.beginn}`);

  if (e.idempotenzSchluessel) {
    const bisher = await trx
      .selectFrom("rebell.buchung")
      .select("id")
      .where("unternehmen_id", "=", unternehmenId)
      .where("idempotenz_schluessel", "=", e.idempotenzSchluessel)
      .executeTakeFirst();
    if (bisher) return abschluss(trx, k, unternehmenId, e, v, [], true);
  }
  const belegt = await trx
    .selectFrom("rebell.buchung")
    .select((eb) => eb.fn.countAll<string>().as("n"))
    .where("unternehmen_id", "=", unternehmenId)
    .where("datum", ">=", gj.beginn)
    .where("datum", "<=", gj.ende)
    .executeTakeFirstOrThrow();
  if (Number(belegt.n) > 0) throw new FachFehler("uebernahme_nicht_leer", `${belegt.n} Buchungen im Geschäftsjahr ab ${e.beginn}`);

  // Konten anlegen, die es im Unternehmen noch nicht gibt
  const { ziele: zl, vorhanden } = await ziele(trx, unternehmenId);
  const vorlage = new Map(zl.map((z) => [z.nummer, z]));
  const neu = new Map<string, { bezeichnung: string; art: ZielKonto["art"]; gruppe: string | null; sammelkonto: ZielKonto["sammelkonto"]; waehrung: string }>();
  for (const z of v.konten) {
    if (!z.ziel || z.aktion === "weglassen" || vorhanden.has(z.ziel) || neu.has(z.ziel)) continue;
    const t = vorlage.get(z.ziel);
    const eigeneBezeichnung = z.aktion === "anlegen" || z.aktion === "gleich";
    neu.set(z.ziel, {
      bezeichnung: (eigeneBezeichnung && z.quelle.bezeichnung) || t?.bezeichnung || z.quelle.bezeichnung,
      art: t?.art ?? z.art,
      gruppe: t?.gruppe ?? z.gruppe,
      sammelkonto: t?.sammelkonto ?? null,
      waehrung: eigeneBezeichnung && /^[A-Z]{3}$/.test(z.quelle.waehrung) ? z.quelle.waehrung : "CHF",
    });
  }
  if (neu.size) {
    const angelegt = await trx
      .insertInto("rebell.konto")
      .values(
        [...neu].map(([nummer, n]) => ({
          mandant_id: k.mandantId,
          unternehmen_id: unternehmenId,
          nummer,
          bezeichnung: JSON.stringify({ de: n.bezeichnung }),
          art: n.art,
          gruppe: n.gruppe,
          sammelkonto: n.sammelkonto,
          waehrung: n.waehrung,
        })),
      )
      .returning(["id", "nummer"])
      .execute();
    for (const a of angelegt) vorhanden.set(a.nummer, a.id);
  }
  return abschluss(trx, k, unternehmenId, e, v, [...neu.keys()].sort(), false, vorhanden);
}

async function abschluss(
  trx: Trx,
  k: Kontext,
  unternehmenId: string,
  e: { beginn: string; idempotenzSchluessel?: string },
  v: UebernahmeVorschau,
  angelegt: string[],
  wiederholt: boolean,
  kontoIds?: Map<string, string>,
): Promise<UebernahmeErgebnis> {
  let buchung: UebernahmeErgebnis["buchung"] = null;
  if (v.vortrag.zeilen.length >= 2) {
    const ids = kontoIds ?? (await ziele(trx, unternehmenId)).vorhanden;
    const r = await buchungErfassen(trx, k, {
      unternehmenId,
      datum: e.beginn,
      text: "Saldovortrag (Übernahme aus Banana)",
      zeilen: v.vortrag.zeilen.map((z) => ({ kontoId: ids.get(z.nummer)!, seite: z.seite, betrag: z.betrag, text: null })),
      buchen: true,
      quelle: "import",
      idempotenzSchluessel: e.idempotenzSchluessel,
    });
    buchung = { id: r.buchung.id, belegnummer: r.buchung.belegnummer };
  }
  const salden = await saldenBis(trx, unternehmenId, e.beginn);
  const a = abstimmen(v.konten, (n) => salden.get(n) ?? "0.00");
  if (a.differenzen > 0) {
    throw new FachFehler(
      "uebernahme_differenz",
      a.konten.filter((x) => x.differenz !== "0.00").map((x) => `${x.nummer}: Quelle ${x.quelle}, Rebell ${x.rebell}`).join("; "),
    );
  }
  return { buchung, angelegt, abstimmung: a.konten, wiederholt };
}
