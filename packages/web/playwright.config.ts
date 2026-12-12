import { defineConfig } from "@playwright/test";

/**
 * Oberflächentests F6 gegen die echte API und eine frische Testdatenbank (TEST_DATABASE_URL).
 * Sprint 8: E2E_FARBSCHEMA=dark stellt das Gerät auf dunkel; ohne eigene Wahl zeigt Rebell dann die Ansicht Retro.
 * So läuft dieselbe Reihe einmal in Hell und einmal in Retro (CI ruft sie zweimal auf).
 */
export const FARBSCHEMA: "light" | "dark" = process.env.E2E_FARBSCHEMA === "dark" ? "dark" : "light";

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:4310", trace: "off", locale: "de-CH", timezoneId: "Europe/Zurich", colorScheme: FARBSCHEMA },
  webServer: { command: "node e2e/server.mjs", url: "http://localhost:4310/v1/gesundheit", reuseExistingServer: false, timeout: 60_000, stdout: "pipe" },
});
