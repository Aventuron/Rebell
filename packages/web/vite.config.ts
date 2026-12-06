/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Entwicklung: die API läuft auf Port 3000; alles unter /v1 geht dorthin (gleiche Herkunft wie im Betrieb).
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/v1": { target: "http://localhost:3000" } } },
  build: { outDir: "dist", sourcemap: true },
  test: { include: ["src/**/*.test.ts"] },
});
