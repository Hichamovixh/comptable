import { defineConfig } from "@playwright/test";

/**
 * Captures d'écran de démonstration (`npm run captures`) : mêmes prérequis que le test de bout en bout
 * (application compilée + pile Supabase locale). Images écrites dans captures/images/.
 */
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./captures",
  outputDir: "./test-results/captures",
  timeout: 180_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  use: {
    baseURL,
    locale: "fr-FR",
    timezoneId: "Europe/Paris",
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: "npm start", url: `${baseURL}/login`, reuseExistingServer: true, timeout: 120_000 },
});
