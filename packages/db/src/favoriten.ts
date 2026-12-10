import { FachFehler } from "@rebell/domain";
import type { Kontext, Trx } from "./rebell.js";

/** Höchstzahl Favoriten pro Benutzer (das Menu soll kurz bleiben) */
export const FAVORITEN_MAX = 30;
const PUNKT = /^[a-z0-9-]{1,60}$/;

function nurBenutzer(k: Kontext) {
  if (k.absenderTyp !== "benutzer") throw new FachFehler("keine_berechtigung", "Favoriten gibt es nur für angemeldete Benutzer");
}

/** Favoriten des angemeldeten Benutzers (Schlüssel der Menupunkte), in der Reihenfolge, in der er sie gewählt hat */
export async function favoritenLesen(trx: Trx, k: Kontext): Promise<string[]> {
  nurBenutzer(k);
  const r = await trx.selectFrom("rebell.benutzer_favorit").select("punkt").where("benutzer_id", "=", k.absenderId).orderBy("erstellt_am").orderBy("punkt").execute();
  return r.map((x) => x.punkt);
}

/** Setzt oder entfernt einen Favoriten des angemeldeten Benutzers; mehrfaches Setzen ändert nichts. */
export async function favoritSetzen(trx: Trx, k: Kontext, punkt: string, an: boolean): Promise<string[]> {
  nurBenutzer(k);
  if (!PUNKT.test(punkt)) throw new FachFehler("ungueltige_eingabe", "Menupunkt");
  if (an) {
    const bisher = await favoritenLesen(trx, k);
    if (!bisher.includes(punkt)) {
      if (bisher.length >= FAVORITEN_MAX) throw new FachFehler("ungueltige_eingabe", `Höchstens ${FAVORITEN_MAX} Favoriten`);
      await trx.insertInto("rebell.benutzer_favorit").values({ mandant_id: k.mandantId, benutzer_id: k.absenderId, punkt }).execute();
    }
  } else {
    await trx.deleteFrom("rebell.benutzer_favorit").where("benutzer_id", "=", k.absenderId).where("punkt", "=", punkt).execute();
  }
  return favoritenLesen(trx, k);
}
