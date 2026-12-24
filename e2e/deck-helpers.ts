import type { APIRequestContext } from "@playwright/test";
import { TEST_DECKS_KEY } from "./test-key";

// Declared here so the e2e folder doesn't depend on a workspace package.
type Spice = "mild" | "spicy" | "wild";

const AUTH = { Authorization: `Bearer ${TEST_DECKS_KEY}` };

/**
 * Deck file text built from placeholder cards. Defaults: 3 prompts with one blank each, 3 answers, mild.
 * `blanks` is the number of blanks in every prompt (0 to 3).
 */
export function placeholderDeckText(
  name: string,
  opts: { prompts?: number; answers?: number; blanks?: number; spice?: Spice } = {},
): string {
  const { prompts = 3, answers = 3, blanks = 1, spice = "mild" } = opts;
  const promptLines = Array.from({ length: prompts }, (_, i) => `Prompt ${i + 1}${" ___".repeat(blanks)}.`);
  const answerLines = Array.from({ length: answers }, (_, i) => `Answer ${i + 1}.`);
  return [`name: ${name}`, `spice: ${spice}`, "", "[prompts]", ...promptLines, "", "[answers]", ...answerLines, ""].join("\n");
}

/** Creates a deck through the API with the test key and returns its id. */
export async function createDeck(request: APIRequestContext, text: string): Promise<string> {
  const res = await request.post("/api/decks", {
    headers: { ...AUTH, "Content-Type": "text/plain; charset=utf-8" },
    data: text,
  });
  if (res.status() !== 201) throw new Error(`createDeck: expected 201, got ${res.status()}: ${await res.text()}`);
  return ((await res.json()) as { id: string }).id;
}

/**
 * Deletes a deck, for cleanup in `finally`. It never throws, so it can't hide the test's own failure:
 * a deck that is already gone (404) is fine, and anything else is only logged.
 */
export async function deleteDeck(request: APIRequestContext, id: string): Promise<void> {
  try {
    const res = await request.delete(`/api/decks/${encodeURIComponent(id)}`, { headers: AUTH });
    if (res.status() !== 204 && res.status() !== 404) console.warn(`deleteDeck ${id}: got ${res.status()}: ${await res.text()}`);
  } catch (e) {
    console.warn(`deleteDeck ${id} failed:`, e);
  }
}

/** A deck name that is unique per run (local .wrangler state persists), at most 40 code points. */
export function uniqueName(prefix: string): string {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const head = Array.from(prefix).slice(0, 40 - 1 - stamp.length).join("");
  return `${head} ${stamp}`;
}
