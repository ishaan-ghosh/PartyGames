import { defineConfig, devices } from "@playwright/test";
import { TEST_DECKS_KEY } from "./e2e/test-key";

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: "http://localhost:8787",
    trace: "retain-on-failure",
    // Playwright turns Chromium's sandbox off unless asked; keep it on.
    launchOptions: { chromiumSandbox: true },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // Production-like: built web app served by the real Worker + Durable Objects.
    command: `pnpm build && pnpm --filter @party/server exec wrangler dev --port 8787 --var DECKS_EDIT_KEY:${TEST_DECKS_KEY}`,
    url: "http://localhost:8787",
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
