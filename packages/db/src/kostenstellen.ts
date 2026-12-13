import { sql } from "kysely";
import { FEHLER, FachFehler, imKostenstellenbereich, type FehlerCode } from "@rebell/domain";
import { alsFachFehler, darfLesen, istInhaber, type Kontext, type Trx } from "./rebell.js";

// ---------------------------------------------------------------------------
// Kostenstellen (F7; Sprint 12: Stammdaten › Kostenstellen). Pflegen darf nur der Inhaber des Unternehmens.
// Die Regeln (bebucht, gesperrt, Gültigkeit beim Buchen) erzwingt die Datenbank (Migration 0022).
// ---------------------------------------------------------------------------
export interface KostenstelleEingabe {
  nummer?: string;
  bezeichnung?: string;
  /** Datum JJJJ-MM-TT; null oder leer entfernt die Grenze (unbefristet) */
  gueltigVon?: string | null;
  gueltigBis?: string | null;
  /** false sperrt die Kostenstelle, true aktiviert sie */
  aktiv?: boolean;
}

export interface KostenstelleAusgabe {
  id: string;
  nummer: string;
  bezeichnung: string;
  aktiv: boolean;
  gueltigVon: string | null;
  gueltigBis: string | null;
  /** eine Buchungszeile nennt die Kostenstelle (auch im Entwurf und storniert): Nummer fest, Löschen geht nicht */
  bebucht: boolean;
}

const NUMMER = /^[A-Za-z0-9._-]{1,20}$/;
const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function abfrage(trx: Trx, unternehmenId: string) {
  return trx
    .selectFrom("rebell.kostenstelle as ks")
    .select(["ks.id", "ks.nummer", "ks.bezeichnung", "ks.aktiv", "ks.gueltig_von", "ks.gueltig_bis"])
    .select(sql<boolean>`rebell.kostenstelle_bebucht(ks.id)`.as("bebucht"))
    .where("ks.unternehmen_id", "=", unternehmenId);
}
type Zeile = Awaited<ReturnType<ReturnType<typeof abfrage>["executeTakeFirstOrThrow"]>>;
const ausgabe = (r: Zeile): KostenstelleAusgabe => ({ id: r.id, nummer: r.nummer, bezeichnung: r.bezeichnung, aktiv: r.aktiv, gueltigVon: r.gueltig_von, gueltigBis: r.gueltig_bis, bebucht: r.bebucht });

/** Sortiert wie die Seite: reine Zahlen nach ihrem Wert, danach die übrigen alphabetisch */
function ordnen(a: KostenstelleAusgabe, b: KostenstelleAusgabe): number {
  const [za, zb] = [/^\d+$/.test(a.nummer), /^\d+$/.test(b.nummer)];
  if (za && zb) return Number(a.nummer) - Number(b.nummer) || a.nummer.localeCompare(b.nummer);
  if (za !== zb) return za ? -1 : 1;
  return a.nummer.toUpperCase() < b.nummer.toUpperCase() ? -1 : a.nummer.toUpperCase() > b.nummer.toUpperCase() ? 1 : 0;
}

export async function kostenstellenListe(trx: Trx, k: Kontext, unternehmenId: string): Promise<KostenstelleAusgabe[]> {
  darfLesen(k, unternehmenId);
  return (await abfrage(trx, unternehmenId).execute()).map(ausgabe).sort(ordnen);
}

/** kennung: Nummer der Kostenstelle oder ihre id (UUID) */
async function lesen(trx: Trx, unternehmenId: string, kennung: string): Promise<KostenstelleAusgabe> {
  const q = abfrage(trx, unternehmenId);
  const r = await (UUID.test(kennung) ? q.where("ks.id", "=", kennung) : q.where("ks.nummer", "=", kennung)).executeTakeFirst();
  if (!r) throw new FachFehler("nicht_gefunden", `Kostenstelle ${kennung}`);
  return ausgabe(r);
}

function datum(name: string, d: string | null | undefined): string | null {
  if (d === undefined || d === null || d === "") return null;
  if (!DATUM.test(d) || Number.isNaN(Date.parse(d))) throw new FachFehler("ungueltige_eingabe", `${name}: Datum JJJJ-MM-TT`);
  return d;
}

function pruefen(w: { nummer: string; bezeichnung: string; gueltig_von: string | null; gueltig_bis: string | null }): void {
  const falsch = (was: string) => new FachFehler("ungueltige_eingabe", was);
  if (!NUMMER.test(w.nummer)) throw falsch("Nummer: 1 bis 20 Zeichen aus Buchstaben, Ziffern, Punkt, Bindestrich und Unterstrich");
  if (!w.bezeichnung || w.bezeichnung.length > 200) throw falsch("Bezeichnung: 1 bis 200 Zeichen");
  if (w.gueltig_von && w.gueltig_bis && w.gueltig_von > w.gueltig_bis) throw falsch("Gültig von liegt nach Gültig bis");
}

async function nummerFrei(trx: Trx, unternehmenId: string, nummer: string): Promise<void> {
  const vergeben = await trx.selectFrom("rebell.kostenstelle").select("id").where("unternehmen_id", "=", unternehmenId).where("nummer", "=", nummer).executeTakeFirst();
  if (vergeben) throw new FachFehler("doppelt", `Kostenstelle ${nummer}`);
}

export async function kostenstelleAnlegen(
  trx: Trx,
  k: Kontext,
  unternehmenId: string,
  e: { nummer: string; bezeichnung: string; gueltigVon?: string | null; gueltigBis?: string | null },
): Promise<KostenstelleAusgabe> {
  istInhaber(k, unternehmenId);
  const w = { nummer: (e.nummer ?? "").trim(), bezeichnung: (e.bezeichnung ?? "").trim(), gueltig_von: datum("Gültig von", e.gueltigVon), gueltig_bis: datum("Gültig bis", e.gueltigBis) };
  pruefen(w);
  await nummerFrei(trx, unternehmenId, w.nummer);
  await trx.insertInto("rebell.kostenstelle").values({ mandant_id: k.mandantId, unternehmen_id: unternehmenId, ...w }).execute();
  return lesen(trx, unternehmenId, w.nummer);
}

/**
 * Ändert eine Kostenstelle (nur Inhaber); nur die angegebenen Felder. Bebucht: die Nummer bleibt fest
 * (kostenstelle_bebucht). Gesperrt: nur «aktiv: true» ist erlaubt (kostenstelle_gesperrt).
 */
export async function kostenstelleAendern(trx: Trx, k: Kontext, unternehmenId: string, kennung: string, e: KostenstelleEingabe): Promise<KostenstelleAusgabe> {
  istInhaber(k, unternehmenId);
  const alt = await lesen(trx, unternehmenId, kennung);
  if (Object.values(e).every((v) => v === undefined)) throw new FachFehler("ungueltige_eingabe", "Nichts zu ändern angegeben");
  const w = {
    nummer: e.nummer !== undefined ? e.nummer.trim() : alt.nummer,
    bezeichnung: e.bezeichnung !== undefined ? e.bezeichnung.trim() : alt.bezeichnung,
    gueltig_von: e.gueltigVon !== undefined ? datum("Gültig von", e.gueltigVon) : alt.gueltigVon,
    gueltig_bis: e.gueltigBis !== undefined ? datum("Gültig bis", e.gueltigBis) : alt.gueltigBis,
    aktiv: e.aktiv ?? alt.aktiv,
  };
  pruefen(w);
  if (w.nummer !== alt.nummer) await nummerFrei(trx, unternehmenId, w.nummer);
  await trx.updateTable("rebell.kostenstelle").set(w).where("id", "=", alt.id).execute();
  return lesen(trx, unternehmenId, alt.id);
}

export async function kostenstelleLoeschen(trx: Trx, k: Kontext, unternehmenId: string, kennung: string): Promise<void> {
  istInhaber(k, unternehmenId);
  const alt = await lesen(trx, unternehmenId, kennung);
  await trx.deleteFrom("rebell.kostenstelle").where("id", "=", alt.id).execute();
}

export type KostenstellenSammelAktion = "aendern" | "sperren" | "aktivieren" | "loeschen";
export interface KostenstellenSammelaktionEingabe {
  aktion: KostenstellenSammelAktion;
  /** Nummern der Kostenstellen; oder stattdessen ein Bereich mit von und bis */
  nummern?: string[];
  von?: string;
  bis?: string;
  /** nur bei «aendern», mindestens eines: Datum setzt, null leert, weggelassen bleibt */
  gueltigVon?: string | null;
  gueltigBis?: string | null;
  /** true: nichts wird gespeichert; das Ergebnis zeigt, was geschehen würde (Rückfrage vor dem Löschen) */
  nurPruefen?: boolean;
}
export interface KostenstellenSammelaktionErgebnis {
  aktion: KostenstellenSammelAktion;
  nurPruefen: boolean;
  erledigt: { nummer: string; bezeichnung: string }[];
  uebersprungen: { nummer: string; bezeichnung: string | null; code: FehlerCode; meldung: string }[];
}
export const KOSTENSTELLEN_SAMMELAKTION_MAX = 500;

/**
 * Führt die Aktion je Kostenstelle einzeln aus. Was die Regeln erlauben, wird ausgeführt; jede andere bleibt, wie sie
 * ist, und steht mit Fehlercode unter «uebersprungen». Schon im gewünschten Zustand gilt als «unveraendert».
 */
export async function kostenstellenSammelaktion(trx: Trx, k: Kontext, unternehmenId: string, e: KostenstellenSammelaktionEingabe): Promise<KostenstellenSammelaktionErgebnis> {
  istInhaber(k, unternehmenId);
  const bereich = e.von !== undefined || e.bis !== undefined;
  if (bereich === (e.nummern !== undefined)) throw new FachFehler("ungueltige_eingabe", "Entweder nummern oder von und bis");
  const mitDatum = e.gueltigVon !== undefined || e.gueltigBis !== undefined;
  if (e.aktion === "aendern" && !mitDatum) throw new FachFehler("ungueltige_eingabe", "aendern: gueltigVon, gueltigBis oder beides angeben");
  if (e.aktion !== "aendern" && mitDatum) throw new FachFehler("ungueltige_eingabe", "gueltigVon und gueltigBis nur bei der Aktion aendern");
  const von = e.gueltigVon === undefined ? undefined : datum("Gültig von", e.gueltigVon);
  const bis = e.gueltigBis === undefined ? undefined : datum("Gültig bis", e.gueltigBis);
  const alle = await kostenstellenListe(trx, k, unternehmenId);
  const nachNummer = new Map(alle.map((ks) => [ks.nummer, ks]));
  let nummern: string[];
  if (bereich) {
    if (!NUMMER.test(e.von ?? "") || !NUMMER.test(e.bis ?? "")) throw new FachFehler("ungueltige_eingabe", "von und bis: je eine Nummer");
    nummern = alle.filter((ks) => imKostenstellenbereich(ks.nummer, e.von!, e.bis!)).map((ks) => ks.nummer);
  } else {
    nummern = [...new Set(e.nummern!.map((n) => n.trim()))];
    if (nummern.length === 0) throw new FachFehler("ungueltige_eingabe", "Keine Kostenstelle angegeben");
  }
  if (nummern.length > KOSTENSTELLEN_SAMMELAKTION_MAX) throw new FachFehler("ungueltige_eingabe", `Höchstens ${KOSTENSTELLEN_SAMMELAKTION_MAX} Kostenstellen je Aufruf`);

  const r: KostenstellenSammelaktionErgebnis = { aktion: e.aktion, nurPruefen: !!e.nurPruefen, erledigt: [], uebersprungen: [] };
  await sql`savepoint ks_sammelaktion`.execute(trx);
  for (const nummer of nummern) {
    const ks = nachNummer.get(nummer);
    const ueberspringen = (code: FehlerCode) => r.uebersprungen.push({ nummer, bezeichnung: ks?.bezeichnung ?? null, code, meldung: FEHLER[code].titel });
    if (!ks) {
      ueberspringen("nicht_gefunden");
      continue;
    }
    const schonSo =
      (e.aktion === "sperren" && !ks.aktiv) ||
      (e.aktion === "aktivieren" && ks.aktiv) ||
      (e.aktion === "aendern" && ks.aktiv && (von === undefined || von === ks.gueltigVon) && (bis === undefined || bis === ks.gueltigBis));
    if (schonSo) {
      ueberspringen("unveraendert");
      continue;
    }
    await sql`savepoint ks_sammelaktion_eine`.execute(trx);
    try {
      if (e.aktion === "loeschen") await kostenstelleLoeschen(trx, k, unternehmenId, ks.id);
      else if (e.aktion === "aendern") await kostenstelleAendern(trx, k, unternehmenId, ks.id, { ...(von !== undefined ? { gueltigVon: von } : {}), ...(bis !== undefined ? { gueltigBis: bis } : {}) });
      else await kostenstelleAendern(trx, k, unternehmenId, ks.id, { aktiv: e.aktion === "aktivieren" });
      await sql`release savepoint ks_sammelaktion_eine`.execute(trx);
      r.erledigt.push({ nummer, bezeichnung: ks.bezeichnung });
    } catch (fehler) {
      await sql`rollback to savepoint ks_sammelaktion_eine`.execute(trx);
      const f = alsFachFehler(fehler);
      if (!(f instanceof FachFehler)) throw fehler;
      ueberspringen(f.code);
    }
  }
  if (e.nurPruefen) await sql`rollback to savepoint ks_sammelaktion`.execute(trx);
  else await sql`release savepoint ks_sammelaktion`.execute(trx);
  return r;
}
