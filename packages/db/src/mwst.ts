import { sql } from "kysely";
import { FachFehler, FEHLER, steuerzeilenRechnen, type Betragsart, type FehlerCode, type MwstTyp, type SteuerCode, type SteuerEingabe, type SteuerZeile } from "@rebell/domain";
import { alsFachFehler, darfLesen, darfSchreiben, istInhaber, type Kontext, type Trx } from "./rebell.js";
import { mwstVorgabe, MWST_VORGABE_GUELTIG_VON, type VorlageMwstCode } from "./vorlagen.js";

// ---------------------------------------------------------------------------
// MWST-Codes (Sprint 11): Stammdaten › Mehrwertsteuer
// ---------------------------------------------------------------------------
export const MWST_TYPEN: readonly MwstTyp[] = ["umsatzsteuer", "vorsteuer", "bezugsteuer", "andere"];
export const BETRAGSARTEN: readonly Betragsart[] = ["inklusive", "exklusive", "steuerbetrag", "ohne"];

export interface MwstCodeEingabe {
  code?: string;
  bezeichnung?: string;
  /** Satz in Prozent, 0 bis 100, höchstens zwei Nachkommastellen */
  satz?: string;
  typ?: MwstTyp;
  betragsart?: Betragsart;
  /** Hauptbuchkonten als Kontonummer; null entfernt das Konto */
  umsatzsteuerKonto?: string | null;
  vorsteuerKonto?: string | null;
  ziffer1?: string | null;
  ziffer2?: string | null;
  gueltigVon?: string | null;
  gueltigBis?: string | null;
  gesperrt?: boolean;
}

export interface MwstCodeAusgabe {
  id: string;
  code: string;
  bezeichnung: string;
  satz: string;
  typ: MwstTyp;
  betragsart: Betragsart;
  umsatzsteuerKonto: string | null;
  vorsteuerKonto: string | null;
  ziffer1: string | null;
  ziffer2: string | null;
  gueltigVon: string | null;
  gueltigBis: string | null;
  gesperrt: boolean;
  /** eine Buchungszeile nennt den Code (auch im Entwurf): Code, Satz, Typ und Betragsart sind fest, Löschen geht nicht */
  verwendet: boolean;
}

function abfrage(trx: Trx, unternehmenId: string) {
  return trx
    .selectFrom("rebell.mwst_code as c")
    .leftJoin("rebell.konto as u", "u.id", "c.umsatzsteuer_konto_id")
    .leftJoin("rebell.konto as v", "v.id", "c.vorsteuer_konto_id")
    .select(["c.id", "c.kuerzel", "c.bezeichnung", "c.satz", "c.typ", "c.betragsart", "u.nummer as ust", "v.nummer as vst", "c.ziffer_1", "c.ziffer_2", "c.gueltig_von", "c.gueltig_bis", "c.gesperrt"])
    .select(sql<boolean>`rebell.mwst_code_verwendet(c.id)`.as("verwendet"))
    .where("c.unternehmen_id", "=", unternehmenId);
}

type Zeile = Awaited<ReturnType<ReturnType<typeof abfrage>["executeTakeFirstOrThrow"]>>;

function ausgabe(r: Zeile): MwstCodeAusgabe {
  return {
    id: r.id, code: r.kuerzel, bezeichnung: (r.bezeichnung as Record<string, string>).de ?? "", satz: r.satz, typ: r.typ, betragsart: r.betragsart,
    umsatzsteuerKonto: r.ust, vorsteuerKonto: r.vst, ziffer1: r.ziffer_1, ziffer2: r.ziffer_2, gueltigVon: r.gueltig_von, gueltigBis: r.gueltig_bis,
    gesperrt: r.gesperrt, verwendet: r.verwendet,
  };
}

export async function mwstCodesListe(trx: Trx, k: Kontext, unternehmenId: string): Promise<MwstCodeAusgabe[]> {
  darfLesen(k, unternehmenId);
  return (await abfrage(trx, unternehmenId).orderBy("c.kuerzel").execute()).map(ausgabe);
}

export async function mwstCodeLesen(trx: Trx, k: Kontext, unternehmenId: string, code: string): Promise<MwstCodeAusgabe> {
  darfLesen(k, unternehmenId);
  const r = await abfrage(trx, unternehmenId).where("c.kuerzel", "=", code).executeTakeFirst();
  if (!r) throw new FachFehler("nicht_gefunden", `MWST-Code ${code}`);
  return ausgabe(r);
}

const CODE = /^[A-Z0-9][A-Z0-9-]{0,9}$/;
const SATZ = /^\d{1,3}(\.\d{1,2})?$/;
const ZIFFER = /^\d{3}$/;
const DATUM = /^\d{4}-\d{2}-\d{2}$/;

async function kontoId(trx: Trx, unternehmenId: string, nummer: string, feld: string): Promise<string> {
  const kt = await trx.selectFrom("rebell.konto").select(["id", "gesperrt"]).where("unternehmen_id", "=", unternehmenId).where("nummer", "=", nummer).executeTakeFirst();
  if (!kt) throw new FachFehler("nicht_gefunden", `${feld}: Konto ${nummer}`);
  if (kt.gesperrt) throw new FachFehler("konto_gesperrt", nummer);
  return kt.id;
}

interface Werte {
  kuerzel: string; bezeichnung: string; satz: string; typ: MwstTyp; betragsart: Betragsart;
  umsatzsteuer_konto_id: string | null; vorsteuer_konto_id: string | null; ziffer_1: string | null; ziffer_2: string | null;
  gueltig_von: string | null; gueltig_bis: string | null; gesperrt: boolean;
}

/** Prüft den ganzen Code, wie er nach dem Speichern aussähe; die Datenbank prüft dasselbe noch einmal. */
function pruefen(w: Werte): void {
  const falsch = (was: string) => new FachFehler("ungueltige_eingabe", was);
  if (!CODE.test(w.kuerzel)) throw falsch("Code: 1 bis 10 Zeichen aus Grossbuchstaben, Ziffern und Bindestrich");
  if (!w.bezeichnung || w.bezeichnung.length > 120) throw falsch("Bezeichnung: 1 bis 120 Zeichen");
  if (!SATZ.test(w.satz) || Number(w.satz) > 100) throw falsch("Satz: 0 bis 100 mit höchstens zwei Nachkommastellen");
  if (!MWST_TYPEN.includes(w.typ)) throw falsch("Typ");
  if (!BETRAGSARTEN.includes(w.betragsart)) throw falsch("Betragsart");
  for (const [name, z] of [["Ziffer 1", w.ziffer_1], ["Ziffer 2", w.ziffer_2]] as const) {
    if (z !== null && !ZIFFER.test(z)) throw falsch(`${name}: drei Ziffern`);
  }
  for (const [name, d] of [["Gültig von", w.gueltig_von], ["Gültig bis", w.gueltig_bis]] as const) {
    if (d !== null && (!DATUM.test(d) || Number.isNaN(Date.parse(d)))) throw falsch(`${name}: Datum`);
  }
  if (w.gueltig_von && w.gueltig_bis && w.gueltig_von > w.gueltig_bis) throw falsch("Gültig von liegt nach Gültig bis");
  const ust = w.umsatzsteuer_konto_id !== null;
  const vst = w.vorsteuer_konto_id !== null;
  if (w.typ === "umsatzsteuer" && (!ust || vst)) throw falsch("Typ Umsatzsteuer: Umsatzsteuerkonto angeben, kein Vorsteuerkonto");
  if (w.typ === "vorsteuer" && (!vst || ust)) throw falsch("Typ Vorsteuer: Vorsteuerkonto angeben, kein Umsatzsteuerkonto");
  if (w.typ === "bezugsteuer" && !ust) throw falsch("Typ Bezugsteuer: Umsatzsteuerkonto angeben (das Vorsteuerkonto ist freiwillig)");
  if (w.typ === "andere" && ust === vst) throw falsch("Typ Andere: genau eines der beiden Konten angeben");
  if (w.typ === "bezugsteuer" && w.betragsart !== "exklusive") throw falsch("Typ Bezugsteuer: Betragsart exklusive");
  if (!w.gesperrt && w.betragsart === "ohne" && Number(w.satz) === 0) throw falsch("Zuerst den Satz eintragen, dann aktivieren");
}

export async function mwstCodeAnlegen(
  trx: Trx,
  k: Kontext,
  unternehmenId: string,
  e: MwstCodeEingabe & { code: string; bezeichnung: string; satz: string; typ: MwstTyp; betragsart: Betragsart },
): Promise<MwstCodeAusgabe> {
  istInhaber(k, unternehmenId);
  const w: Werte = {
    kuerzel: e.code.trim(), bezeichnung: e.bezeichnung.trim(), satz: e.satz, typ: e.typ, betragsart: e.betragsart,
    umsatzsteuer_konto_id: e.umsatzsteuerKonto ? await kontoId(trx, unternehmenId, e.umsatzsteuerKonto, "Umsatzsteuerkonto") : null,
    vorsteuer_konto_id: e.vorsteuerKonto ? await kontoId(trx, unternehmenId, e.vorsteuerKonto, "Vorsteuerkonto") : null,
    ziffer_1: e.ziffer1 || null, ziffer_2: e.ziffer2 || null, gueltig_von: e.gueltigVon || null, gueltig_bis: e.gueltigBis || null, gesperrt: e.gesperrt === true,
  };
  pruefen(w);
  const vergeben = await trx.selectFrom("rebell.mwst_code").select("id").where("unternehmen_id", "=", unternehmenId).where("kuerzel", "=", w.kuerzel).executeTakeFirst();
  if (vergeben) throw new FachFehler("mwst_code_vergeben", w.kuerzel);
  await trx
    .insertInto("rebell.mwst_code")
    .values({ mandant_id: k.mandantId, unternehmen_id: unternehmenId, ...w, bezeichnung: JSON.stringify({ de: w.bezeichnung }) })
    .execute();
  return mwstCodeLesen(trx, k, unternehmenId, w.kuerzel);
}

/**
 * Ändert einen MWST-Code (nur Inhaber); nur die angegebenen Felder. An einem verwendeten Code bleiben Code, Satz,
 * Typ und Betragsart fest (mwst_code_verwendet, erzwingt die Datenbank).
 */
export async function mwstCodeAendern(trx: Trx, k: Kontext, unternehmenId: string, code: string, e: MwstCodeEingabe): Promise<MwstCodeAusgabe> {
  istInhaber(k, unternehmenId);
  const alt = await trx.selectFrom("rebell.mwst_code").selectAll().where("unternehmen_id", "=", unternehmenId).where("kuerzel", "=", code).executeTakeFirst();
  if (!alt) throw new FachFehler("nicht_gefunden", `MWST-Code ${code}`);
  const konto = async (neu: string | null | undefined, bisher: string | null, feld: string) =>
    neu === undefined ? bisher : neu === null || neu === "" ? null : kontoId(trx, unternehmenId, neu, feld);
  const leer = (neu: string | null | undefined, bisher: string | null) => (neu === undefined ? bisher : neu || null);
  const w: Werte = {
    kuerzel: e.code !== undefined ? e.code.trim() : alt.kuerzel,
    bezeichnung: e.bezeichnung !== undefined ? e.bezeichnung.trim() : ((alt.bezeichnung as Record<string, string>).de ?? ""),
    satz: e.satz ?? alt.satz,
    typ: e.typ ?? alt.typ,
    betragsart: e.betragsart ?? alt.betragsart,
    umsatzsteuer_konto_id: await konto(e.umsatzsteuerKonto, alt.umsatzsteuer_konto_id, "Umsatzsteuerkonto"),
    vorsteuer_konto_id: await konto(e.vorsteuerKonto, alt.vorsteuer_konto_id, "Vorsteuerkonto"),
    ziffer_1: leer(e.ziffer1, alt.ziffer_1),
    ziffer_2: leer(e.ziffer2, alt.ziffer_2),
    gueltig_von: leer(e.gueltigVon, alt.gueltig_von),
    gueltig_bis: leer(e.gueltigBis, alt.gueltig_bis),
    gesperrt: e.gesperrt ?? alt.gesperrt,
  };
  // Nur sperren oder aktivieren: Die übrigen Angaben bleiben, wie sie sind (auch bei den bisherigen Codes ohne Konto)
  const nurSperre = Object.keys(e).every((f) => f === "gesperrt");
  if (!nurSperre) pruefen(w);
  else if (!w.gesperrt && w.betragsart === "ohne" && Number(w.satz) === 0) throw new FachFehler("ungueltige_eingabe", "Zuerst den Satz eintragen, dann aktivieren");
  if (w.kuerzel !== alt.kuerzel) {
    const vergeben = await trx.selectFrom("rebell.mwst_code").select("id").where("unternehmen_id", "=", unternehmenId).where("kuerzel", "=", w.kuerzel).executeTakeFirst();
    if (vergeben) throw new FachFehler("mwst_code_vergeben", w.kuerzel);
  }
  await trx.updateTable("rebell.mwst_code").set({ ...w, bezeichnung: JSON.stringify({ ...(alt.bezeichnung as Record<string, string>), de: w.bezeichnung }) }).where("id", "=", alt.id).execute();
  return mwstCodeLesen(trx, k, unternehmenId, w.kuerzel);
}

export async function mwstCodeLoeschen(trx: Trx, k: Kontext, unternehmenId: string, code: string): Promise<void> {
  istInhaber(k, unternehmenId);
  const r = await trx.deleteFrom("rebell.mwst_code").where("unternehmen_id", "=", unternehmenId).where("kuerzel", "=", code).executeTakeFirst();
  if (r.numDeletedRows === 0n) throw new FachFehler("nicht_gefunden", `MWST-Code ${code}`);
}

export type MwstSammelAktion = "sperren" | "aktivieren" | "loeschen";
export interface MwstSammelaktionErgebnis {
  aktion: MwstSammelAktion;
  nurPruefen: boolean;
  erledigt: { code: string; bezeichnung: string }[];
  uebersprungen: { code: string; bezeichnung: string | null; fehler: FehlerCode; meldung: string }[];
}
export const MWST_SAMMELAKTION_MAX = 200;

/** Sperrt, aktiviert oder löscht mehrere Codes: Was die Regeln erlauben, wird ausgeführt, der Rest mit Grund gemeldet. */
export async function mwstCodesSammelaktion(
  trx: Trx,
  k: Kontext,
  unternehmenId: string,
  e: { aktion: MwstSammelAktion; codes: string[]; nurPruefen?: boolean },
): Promise<MwstSammelaktionErgebnis> {
  istInhaber(k, unternehmenId);
  const codes = [...new Set(e.codes.map((c) => c.trim()))];
  if (codes.length === 0) throw new FachFehler("ungueltige_eingabe", "Kein Code angegeben");
  if (codes.length > MWST_SAMMELAKTION_MAX) throw new FachFehler("ungueltige_eingabe", `Höchstens ${MWST_SAMMELAKTION_MAX} Codes je Aufruf`);
  const alle = new Map((await mwstCodesListe(trx, k, unternehmenId)).map((c) => [c.code, c]));
  const r: MwstSammelaktionErgebnis = { aktion: e.aktion, nurPruefen: !!e.nurPruefen, erledigt: [], uebersprungen: [] };
  await sql`savepoint mwst_sammelaktion`.execute(trx);
  for (const code of codes) {
    const c = alle.get(code);
    const ueberspringen = (fehler: FehlerCode) => r.uebersprungen.push({ code, bezeichnung: c?.bezeichnung ?? null, fehler, meldung: FEHLER[fehler].titel });
    if (!c) {
      ueberspringen("nicht_gefunden");
      continue;
    }
    if ((e.aktion === "sperren" && c.gesperrt) || (e.aktion === "aktivieren" && !c.gesperrt)) {
      ueberspringen("unveraendert");
      continue;
    }
    await sql`savepoint mwst_sammelaktion_code`.execute(trx);
    try {
      if (e.aktion === "loeschen") await mwstCodeLoeschen(trx, k, unternehmenId, code);
      else await mwstCodeAendern(trx, k, unternehmenId, code, { gesperrt: e.aktion === "sperren" });
      await sql`release savepoint mwst_sammelaktion_code`.execute(trx);
      r.erledigt.push({ code, bezeichnung: c.bezeichnung });
    } catch (fehler) {
      await sql`rollback to savepoint mwst_sammelaktion_code`.execute(trx);
      const f = alsFachFehler(fehler);
      if (!(f instanceof FachFehler)) throw fehler;
      ueberspringen(f.code);
    }
  }
  if (e.nurPruefen) await sql`rollback to savepoint mwst_sammelaktion`.execute(trx);
  else await sql`release savepoint mwst_sammelaktion`.execute(trx);
  return r;
}

/**
 * Legt die Codes der Vorgabe an, die im Unternehmen noch fehlen (nach Code). Ein Code, dessen Hauptbuchkonto es im
 * Kontenplan nicht gibt, wird ausgelassen. Liefert die angelegten Codes.
 */
export async function mwstVorgabeEinfuegen(trx: Trx, k: Kontext, unternehmenId: string, vorgabe: VorlageMwstCode[]): Promise<string[]> {
  darfSchreiben(k, unternehmenId);
  if (vorgabe.length === 0) return [];
  const vorhanden = new Set((await trx.selectFrom("rebell.mwst_code").select("kuerzel").where("unternehmen_id", "=", unternehmenId).execute()).map((c) => c.kuerzel));
  const konten = new Map((await trx.selectFrom("rebell.konto").select(["id", "nummer"]).where("unternehmen_id", "=", unternehmenId).execute()).map((x) => [x.nummer, x.id]));
  const neu = vorgabe
    .filter((c) => !vorhanden.has(c.kuerzel))
    .filter((c) => (!c.umsatzsteuerKonto || konten.has(c.umsatzsteuerKonto)) && (!c.vorsteuerKonto || konten.has(c.vorsteuerKonto)));
  if (neu.length === 0) return [];
  await trx
    .insertInto("rebell.mwst_code")
    .values(
      neu.map((c) => ({
        mandant_id: k.mandantId,
        unternehmen_id: unternehmenId,
        kuerzel: c.kuerzel,
        bezeichnung: JSON.stringify({ de: c.bezeichnung }),
        satz: c.satz,
        typ: c.typ,
        betragsart: c.betragsart,
        umsatzsteuer_konto_id: c.umsatzsteuerKonto ? konten.get(c.umsatzsteuerKonto)! : null,
        vorsteuer_konto_id: c.vorsteuerKonto ? konten.get(c.vorsteuerKonto)! : null,
        ziffer_1: c.ziffer1,
        ziffer_2: c.ziffer2,
        gueltig_von: MWST_VORGABE_GUELTIG_VON,
        gesperrt: c.gesperrt === true,
      })),
    )
    .execute();
  return neu.map((c) => c.kuerzel);
}

/** «Aus Vorgabe ergänzen»: fehlende Codes der Vorgabe zur MWST-Methode des Unternehmens anlegen (nur Inhaber) */
export async function mwstCodesErgaenzen(trx: Trx, k: Kontext, unternehmenId: string): Promise<{ angelegt: string[] }> {
  istInhaber(k, unternehmenId);
  const u = await trx.selectFrom("rebell.unternehmen").select("mwst_methode").where("id", "=", unternehmenId).executeTakeFirst();
  if (!u) throw new FachFehler("nicht_gefunden", "Unternehmen");
  return { angelegt: await mwstVorgabeEinfuegen(trx, k, unternehmenId, mwstVorgabe(u.mwst_methode)) };
}

// ---------------------------------------------------------------------------
// Steuer beim Buchen
// ---------------------------------------------------------------------------
/**
 * Rechnet für die erfassten Zeilen die Steuer aus den MWST-Codes und ergänzt die Steuerzeilen.
 * Ein gesperrter Code und ein Code ausserhalb seiner Gültigkeit (am Steuerdatum) werden abgelehnt, schon im Entwurf.
 */
export async function steuerAufloesen(trx: Trx, unternehmenId: string, zeilen: readonly SteuerEingabe[], steuerdatum: string): Promise<SteuerZeile[]> {
  const ids = [...new Set(zeilen.map((z) => z.mwstCodeId).filter((x): x is string => !!x))];
  if (ids.length === 0) return steuerzeilenRechnen(zeilen, new Map());
  const rows = await trx
    .selectFrom("rebell.mwst_code")
    .select(["id", "kuerzel", "satz", "typ", "betragsart", "umsatzsteuer_konto_id", "vorsteuer_konto_id", "gueltig_von", "gueltig_bis", "gesperrt"])
    .where("unternehmen_id", "=", unternehmenId)
    .where("id", "in", ids)
    .execute();
  if (rows.length !== ids.length) throw new FachFehler("mwst_code_fremd");
  const codes = new Map<string, SteuerCode>();
  for (const c of rows) {
    if (c.gesperrt) throw new FachFehler("mwst_code_gesperrt", c.kuerzel);
    if ((c.gueltig_von && steuerdatum < c.gueltig_von) || (c.gueltig_bis && steuerdatum > c.gueltig_bis)) {
      throw new FachFehler("mwst_code_nicht_gueltig", `${c.kuerzel} am ${steuerdatum.split("-").reverse().join(".")}`);
    }
    // Bezugsteuer: geschuldete Steuer auf dem Umsatzsteuerkonto, Gegenseite auf dem Vorsteuerkonto. Sonst das eine gesetzte Konto.
    codes.set(c.id, {
      id: c.id, kuerzel: c.kuerzel, satz: c.satz, typ: c.typ, betragsart: c.betragsart,
      kontoId: c.typ === "bezugsteuer" ? c.umsatzsteuer_konto_id : (c.umsatzsteuer_konto_id ?? c.vorsteuer_konto_id),
      gegenkontoId: c.typ === "bezugsteuer" ? c.vorsteuer_konto_id : null,
    });
  }
  return steuerzeilenRechnen(zeilen, codes);
}

export interface SteuerVorschau {
  zeilen: {
    zeile: number;
    kontoId: string;
    kontoNummer: string;
    kontoBezeichnung: string;
    seite: "S" | "H";
    betrag: string;
    mwstCode: string | null;
    mwstBetrag: string | null;
    mwstGerechnet: string | null;
    erfassterBetrag: string | null;
    mwstBezugZeile: number | null;
    text: string | null;
  }[];
  summeSoll: string;
  summeHaben: string;
}

/** «So wird gebucht»: rechnet die Steuer wie beim Erfassen, speichert aber nichts. */
export async function steuerVorschau(
  trx: Trx,
  k: Kontext,
  unternehmenId: string,
  e: { datum: string; steuerdatum?: string; zeilen: SteuerEingabe[] },
): Promise<SteuerVorschau> {
  darfLesen(k, unternehmenId);
  const zeilen = await steuerAufloesen(trx, unternehmenId, e.zeilen, e.steuerdatum ?? e.datum);
  const kontoIds = [...new Set(zeilen.map((z) => z.kontoId))];
  const konten = new Map(
    (await trx.selectFrom("rebell.konto").select(["id", "nummer", "bezeichnung"]).where("unternehmen_id", "=", unternehmenId).where("id", "in", kontoIds).execute()).map((x) => [x.id, x]),
  );
  const codeIds = [...new Set(zeilen.map((z) => z.mwstCodeId).filter((x): x is string => !!x))];
  const codes = new Map(
    codeIds.length ? (await trx.selectFrom("rebell.mwst_code").select(["id", "kuerzel"]).where("unternehmen_id", "=", unternehmenId).where("id", "in", codeIds).execute()).map((x) => [x.id, x.kuerzel]) : [],
  );
  let soll = 0n;
  let haben = 0n;
  const rappen = (b: string) => BigInt(b.replace(".", ""));
  const aus = zeilen.map((z, i) => {
    const kt = konten.get(z.kontoId);
    if (!kt) throw new FachFehler("konto_fremd");
    if (z.seite === "S") soll += rappen(z.betrag);
    else haben += rappen(z.betrag);
    return {
      zeile: i + 1, kontoId: z.kontoId, kontoNummer: kt.nummer, kontoBezeichnung: (kt.bezeichnung as Record<string, string>).de ?? "", seite: z.seite, betrag: z.betrag,
      mwstCode: z.mwstCodeId ? (codes.get(z.mwstCodeId) ?? null) : null, mwstBetrag: z.mwstBetrag ?? null, mwstGerechnet: z.mwstGerechnet ?? null,
      erfassterBetrag: z.mwstEingabe ?? null, mwstBezugZeile: z.mwstBezugZeile ?? null, text: z.text ?? null,
    };
  });
  const alsBetrag = (r: bigint) => `${r / 100n}.${String(r % 100n).padStart(2, "0")}`;
  return { zeilen: aus, summeSoll: alsBetrag(soll), summeHaben: alsBetrag(haben) };
}
