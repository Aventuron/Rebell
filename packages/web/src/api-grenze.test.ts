/** F6 AK3 (statisch): nur src/api.ts spricht mit dem Server, und nur über Pfade unter /v1. */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = new URL(".", import.meta.url).pathname;
const dateien = (d: string): string[] =>
  readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? dateien(join(d, n)) : /\.tsx?$/.test(n) && !n.endsWith(".test.ts") ? [join(d, n)] : []));

describe("F6 AK3: nur öffentliche API", () => {
  it("fetch, XMLHttpRequest und WebSocket kommen nur in api.ts vor", () => {
    const treffer = dateien(SRC).filter((f) => !f.endsWith("/api.ts") && /\bfetch\(|XMLHttpRequest|WebSocket|EventSource/.test(readFileSync(f, "utf8")));
    expect(treffer).toEqual([]);
  });

  it("api.ts ruft nur Pfade unter /v1 auf", () => {
    const code = readFileSync(join(SRC, "api.ts"), "utf8");
    const pfade = [...code.matchAll(/["`](\/[^"`$]*)/g)].map((m) => m[1]!);
    expect(pfade.length).toBeGreaterThan(5);
    for (const p of pfade) expect(p).toMatch(/^\/v1\//);
  });
});
