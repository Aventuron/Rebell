/**
 * Sprint 8: Darstellung. AK4 (ohne Wahl gilt «wie mein Gerät») und AK1 (Farben, Schriften, Abstände stehen nur an
 * einer Stelle, den Marken in stil.css; keine Seite bringt eigene Farbwerte mit).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { lesen, wirksam, STANDARD } from "./darstellung.js";

const hier = import.meta.dirname;
const FARBE = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\(/;

describe("Darstellung", () => {
  it("AK4: ohne gespeicherte Wahl folgt die Ansicht dem Gerät, die Dichte ist übersichtlich", () => {
    expect(lesen(null)).toEqual(STANDARD);
    expect(STANDARD).toEqual({ ansicht: "system", dichte: "uebersichtlich" });
    expect(wirksam("system", false)).toBe("hell");
    expect(wirksam("system", true)).toBe("retro");
    expect(wirksam("hell", true)).toBe("hell");
    expect(wirksam("retro", false)).toBe("retro");
  });

  it("gemerkte Wahl: gültige Werte gelten, alles andere fällt auf den Standard zurück", () => {
    expect(lesen('{"ansicht":"retro","dichte":"kompakt"}')).toEqual({ ansicht: "retro", dichte: "kompakt" });
    expect(lesen('{"ansicht":"dunkel","dichte":"kompakt"}')).toEqual({ ansicht: "system", dichte: "kompakt" });
    expect(lesen("kein json")).toEqual(STANDARD);
    expect(lesen("42")).toEqual(STANDARD);
  });

  it("AK1: keine Seite enthält eigene Farbwerte", () => {
    const ordner = join(hier, "seiten");
    const dateien = [...readdirSync(ordner).map((d) => join(ordner, d)), join(hier, "main.tsx"), join(hier, "router.tsx")];
    for (const datei of dateien) {
      const zeilen = readFileSync(datei, "utf8").split("\n");
      const treffer = zeilen.filter((z) => FARBE.test(z) || /\bstyle=\{\{[^}]*(color|background|font)/i.test(z));
      expect(treffer, datei).toEqual([]);
    }
  });

  it("AK1: in stil.css stehen Farben und Schriften nur im Abschnitt «Marken»", () => {
    const css = readFileSync(join(hier, "stil.css"), "utf8");
    const anfang = css.indexOf("/* Marken: Anfang */");
    const ende = css.indexOf("/* Marken: Ende */");
    expect(anfang).toBeGreaterThanOrEqual(0);
    expect(ende).toBeGreaterThan(anfang);
    const rest = css.slice(0, anfang) + css.slice(ende);
    const treffer = rest.split("\n").filter((z) => FARBE.test(z) || /font-family:(?!\s*(var\(|inherit))/.test(z));
    expect(treffer).toEqual([]);
    // beide Ansichten und beide Dichten sind als Marken vorhanden
    for (const wahl of ['[data-ansicht="retro"]', '[data-dichte="kompakt"]']) expect(css.slice(anfang, ende)).toContain(wahl);
  });
});
