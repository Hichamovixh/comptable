import { defineConfig, devices } from "@playwright/test";

/**
 * Test de bout en bout contre l'application compilée (`npm run build && npm start`)
 * branchée sur une pile Supabase locale (`supabase start`). Voir le README (Intégration continue) et le job « e2e » de la CI.
 */
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]] : "list",
  use: {
    baseURL,
    locale: "fr-FR",
    timezoneId: "Europe/Paris",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  projects: [
    {
      name: "chromium",
      // E2E_CANAL=chrome : utilise un Chrome déjà installé au lieu du Chromium de Playwright
      use: { ...devices["Desktop Chrome"], channel: process.env.E2E_CANAL || undefined },
    },
  ],
  // Réutilise l'application si elle tourne déjà (CI : démarrée dans une étape précédente)
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: "npm start", url: `${baseURL}/login`, reuseExistingServer: true, timeout: 120_000 },
});
