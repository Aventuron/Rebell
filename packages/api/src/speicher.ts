import { createHash } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { FachFehler } from "@rebell/domain";

/**
 * Objektspeicher für Belege (F9). Produktiv und auf der Testumgebung: S3 (Hetzner Object Storage) mit
 * Objektsperre im Compliance-Modus, d. h. auch der Kontoinhaber kann ein Objekt vor Ablauf nicht löschen.
 * Für Tests und lokale Entwicklung: Dateien mit derselben Regel (Löschen vor Ablauf wird verweigert).
 */
export interface Speicher {
  /** Legt den Inhalt ab und sperrt ihn bis zum Datum (JJJJ-MM-TT, Ende des Tages UTC) */
  ablegen(schluessel: string, inhalt: Buffer, medientyp: string, gesperrtBis: string): Promise<void>;
  lesen(schluessel: string): Promise<Buffer>;
  /** Sperre, wie sie der Speicher selbst meldet (für die Prüfung) */
  sperre(schluessel: string): Promise<{ modus: string | null; bis: string | null }>;
  /** Nur für den Nachweis AK3: Löschen vor Ablauf muss scheitern */
  loeschenVersuchen?(schluessel: string): Promise<void>;
}

const sperrEnde = (datum: string) => new Date(`${datum}T23:59:59Z`);
const sha256b64 = (b: Buffer) => createHash("sha256").update(b).digest("base64");

export class DateiSpeicher implements Speicher {
  constructor(private readonly ordner: string) {}

  private pfad(schluessel: string) {
    if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f]{64}$/.test(schluessel)) throw new FachFehler("ungueltige_eingabe", "Speicherschlüssel");
    return path.join(this.ordner, schluessel);
  }

  async ablegen(schluessel: string, inhalt: Buffer, _medientyp: string, gesperrtBis: string) {
    const p = this.pfad(schluessel);
    await mkdir(path.dirname(p), { recursive: true });
    const vorhanden = await stat(p).catch(() => null);
    if (vorhanden) return; // gleicher Schlüssel heisst gleicher Inhalt (Prüfwert im Namen)
    await writeFile(p, inhalt, { flag: "wx" });
    await writeFile(`${p}.sperre`, sperrEnde(gesperrtBis).toISOString(), { flag: "wx" });
  }

  async lesen(schluessel: string) {
    return readFile(this.pfad(schluessel)).catch(() => {
      throw new FachFehler("speicher_fehler", "Beleginhalt fehlt");
    });
  }

  async sperre(schluessel: string) {
    const bis = await readFile(`${this.pfad(schluessel)}.sperre`, "utf8").catch(() => null);
    return { modus: bis ? "COMPLIANCE" : null, bis };
  }

  async loeschenVersuchen(schluessel: string) {
    const { bis } = await this.sperre(schluessel);
    if (bis && new Date(bis) > new Date()) throw new FachFehler("beleg_gesperrt", `gesperrt bis ${bis}`);
    await rm(this.pfad(schluessel));
  }
}

export interface S3Optionen {
  endpunkt: string;
  region: string;
  bucket: string;
  zugang: string;
  geheimnis: string;
}

export class S3Speicher implements Speicher {
  private readonly s3: S3Client;

  constructor(private readonly o: S3Optionen) {
    this.s3 = new S3Client({
      endpoint: o.endpunkt,
      region: o.region,
      forcePathStyle: false,
      credentials: { accessKeyId: o.zugang, secretAccessKey: o.geheimnis },
    });
  }

  async ablegen(schluessel: string, inhalt: Buffer, medientyp: string, gesperrtBis: string) {
    try {
      // Vorhanden (gleicher Inhalt): nicht nochmals schreiben
      const kopf = await this.s3.send(new HeadObjectCommand({ Bucket: this.o.bucket, Key: schluessel })).catch(() => null);
      if (kopf) return;
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.o.bucket,
          Key: schluessel,
          Body: inhalt,
          ContentType: medientyp,
          ChecksumSHA256: sha256b64(inhalt),
          ObjectLockMode: "COMPLIANCE",
          ObjectLockRetainUntilDate: sperrEnde(gesperrtBis),
        }),
      );
    } catch (e) {
      throw new FachFehler("speicher_fehler", (e as Error).message);
    }
  }

  async lesen(schluessel: string) {
    try {
      const r = await this.s3.send(new GetObjectCommand({ Bucket: this.o.bucket, Key: schluessel }));
      return Buffer.from(await r.Body!.transformToByteArray());
    } catch (e) {
      throw new FachFehler("speicher_fehler", (e as Error).message);
    }
  }

  async sperre(schluessel: string) {
    const r = await this.s3.send(new HeadObjectCommand({ Bucket: this.o.bucket, Key: schluessel }));
    return { modus: r.ObjectLockMode ?? null, bis: r.ObjectLockRetainUntilDate?.toISOString() ?? null };
  }
}

/** Aus der Umgebung: ARCHIV_S3_* für S3, sonst ARCHIV_ORDNER (nur Entwicklung und Tests) */
export function speicherAusUmgebung(env = process.env): Speicher | undefined {
  if (env.ARCHIV_S3_BUCKET) {
    return new S3Speicher({
      endpunkt: env.ARCHIV_S3_ENDPUNKT ?? "https://fsn1.your-objectstorage.com",
      region: env.ARCHIV_S3_REGION ?? "fsn1",
      bucket: env.ARCHIV_S3_BUCKET,
      zugang: env.ARCHIV_S3_ZUGANG ?? "",
      geheimnis: env.ARCHIV_S3_GEHEIMNIS ?? "",
    });
  }
  if (env.ARCHIV_ORDNER) return new DateiSpeicher(env.ARCHIV_ORDNER);
  return undefined;
}
