import { defineConfig, devices } from "@playwright/test";
import { TEST_DECKS_KEY } from "./e2e/test-key";

// E2E_PORT lets a second checkout run the suite at the same time as this one.
const PORT = Number(process.env.E2E_PORT ?? 8787);

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    // Playwright turns Chromium's sandbox off unless asked; keep it on.
    launchOptions: { chromiumSandbox: true },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // Production-like: built web app served by the real Worker + Durable Objects.
    command: `pnpm build && pnpm --filter @party/server exec wrangler dev --port ${PORT} --var DECKS_EDIT_KEY:${TEST_DECKS_KEY}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
