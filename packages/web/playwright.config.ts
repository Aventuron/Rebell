import { defineConfig } from "@playwright/test";

/** Oberflächentests F6 gegen die echte API und eine frische Testdatenbank (TEST_DATABASE_URL) */
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:4310", trace: "off", locale: "de-CH", timezoneId: "Europe/Zurich" },
  webServer: { command: "node e2e/server.mjs", url: "http://localhost:4310/v1/gesundheit", reuseExistingServer: false, timeout: 60_000, stdout: "pipe" },
});
