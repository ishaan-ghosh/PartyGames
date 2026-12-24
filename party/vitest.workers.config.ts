import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Durable Object wiring smoke tests, run inside workerd by the Cloudflare Vitest plugin.
// DECKS_EDIT_KEY is a test-only string, not a secret. Tests read it from `env.DECKS_EDIT_KEY`.
export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.local.jsonc" },
      miniflare: { bindings: { DECKS_EDIT_KEY: "workers-test-decks-key-0123456789" } },
    }),
  ],
  test: { include: ["test/worker/**/*.test.ts"] },
});
