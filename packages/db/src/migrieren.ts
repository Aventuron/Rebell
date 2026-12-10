import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type pg from "pg";

export const MIGRATIONEN = fileURLToPath(new URL("../migrations/", import.meta.url));

/**
 * Wendet alle noch fehlenden Migrationen der Reihe nach an, jede in einer eigenen Transaktion.
 * Eine bereits angewendete Migration darf sich nicht mehr ändern (Prüfwert).
 */
export async function migrieren(client: pg.ClientBase, ordner = MIGRATIONEN): Promise<string[]> {
  await client.query(`create table if not exists public.rebell_migration (
    name text primary key, pruefwert text not null, angewendet_am timestamptz not null default now())`);
  const dateien = (await readdir(ordner)).filter((d) => d.endsWith(".sql")).sort();
  const angewendet = new Map(
    (await client.query<{ name: string; pruefwert: string }>("select name, pruefwert from public.rebell_migration")).rows.map(
      (r) => [r.name, r.pruefwert],
    ),
  );
  const neu: string[] = [];
  for (const datei of dateien) {
    const sql = await readFile(path.join(ordner, datei), "utf8");
    const pruefwert = createHash("sha256").update(sql).digest("hex");
    const bisher = angewendet.get(datei);
    if (bisher) {
      if (bisher !== pruefwert) throw new Error(`Migration ${datei} wurde nach dem Anwenden geändert`);
      continue;
    }
    await client.query("begin");
    try {
      await client.query(sql);
      await client.query("insert into public.rebell_migration (name, pruefwert) values ($1, $2)", [datei, pruefwert]);
      await client.query("commit");
      neu.push(datei);
    } catch (e) {
      await client.query("rollback");
      throw new Error(`Migration ${datei} fehlgeschlagen: ${(e as Error).message}`, { cause: e });
    }
  }
  return neu;
}
