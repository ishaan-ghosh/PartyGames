import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createDeck, deleteDeck, placeholderDeckText, uniqueName } from "./deck-helpers";
import { TEST_DECKS_KEY } from "./test-key";

test("the /decks page adds, replaces, downloads and deletes a deck", async ({ page, request }) => {
  const seedName = uniqueName("E2E Seed");
  const name = uniqueName("E2E Deck");
  const seedId = await createDeck(request, placeholderDeckText(seedName));
  const seedRow = page.locator(`[data-testid="deck-row"][data-deck-name="${seedName}"]`);
  const deckRow = page.locator(`[data-testid="deck-row"][data-deck-name="${name}"]`);

  try {
    // Without a key the page lists decks and offers no way to change them.
    await page.goto("/decks");
    await expect(seedRow).toBeVisible();
    await expect(page.getByTestId("decks-readonly")).toBeVisible();
    // Review Focus 2: a phone keyboard can't capitalise or autocorrect the key.
    const keyInput = page.getByTestId("decks-key-input");
    await expect(keyInput).toHaveAttribute("autocapitalize", "off");
    await expect(keyInput).toHaveAttribute("autocorrect", "off");
    await expect(keyInput).toHaveAttribute("spellcheck", "false");
    await expect(page.getByTestId("deck-add")).toHaveCount(0);
    await expect(page.getByTestId("deck-download")).toHaveCount(0);
    await expect(page.getByTestId("deck-replace")).toHaveCount(0);
    await expect(page.getByTestId("deck-delete")).toHaveCount(0);

    // A wrong key is accepted by the form, and the server's 401 shows inline on the first action.
    await page.getByTestId("decks-key-input").fill("wrong-key-for-e2e-0000");
    await page.getByTestId("decks-key-save").click();
    await expect(page.getByTestId("decks-key-status")).toBeVisible();
    await seedRow.getByTestId("deck-download").click();
    await expect(page.getByTestId("decks-notice")).toContainText("Wrong or missing edit key.");

    // Forget it, then use the real key. A trailing space is trimmed.
    await page.getByTestId("decks-key-forget").click();
    await expect(page.getByTestId("decks-key-input")).toBeVisible();
    await expect(page.getByTestId("deck-add")).toHaveCount(0);
    await page.getByTestId("decks-key-input").fill(`${TEST_DECKS_KEY} `);
    await page.getByTestId("decks-key-save").click();
    await expect(page.getByTestId("decks-key-status")).toBeVisible();

    // The key is remembered on this device.
    await page.reload();
    await expect(page.getByTestId("decks-key-status")).toBeVisible();

    // Add by pasting. The preview shows before Save.
    await page.getByTestId("deck-add").click();
    await page.getByTestId("deck-text").fill(placeholderDeckText(name));
    await expect(page.getByTestId("preview-name")).toHaveText(name);
    await expect(page.getByTestId("preview-counts")).toHaveText("3 prompts · 3 answers");
    await expect(page.getByTestId("preview-prompt")).toHaveCount(3);
    await page.getByTestId("deck-save").click();
    await expect(deckRow).toBeVisible();
    await expect(deckRow.getByTestId("deck-counts")).toHaveText("3 prompts · 3 answers");
    const id = await deckRow.getAttribute("data-deck-id");
    expect(id).toBeTruthy();

    // Replace keeps the id and changes the contents.
    await deckRow.getByTestId("deck-replace").click();
    const replacement = placeholderDeckText(name, { prompts: 4, answers: 6, spice: "spicy" });
    await page.getByTestId("deck-text").fill(replacement);
    await expect(page.getByTestId("preview-counts")).toHaveText("4 prompts · 6 answers");
    await page.getByTestId("deck-save").click();
    await expect(deckRow.getByTestId("deck-counts")).toHaveText("4 prompts · 6 answers");
    await expect(deckRow.getByTestId("deck-spice")).toHaveText("spicy");
    expect(await deckRow.getAttribute("data-deck-id")).toBe(id);

    // Download saves <name>.txt with the deck's text.
    const [download] = await Promise.all([page.waitForEvent("download"), deckRow.getByTestId("deck-download").click()]);
    expect(download.suggestedFilename()).toBe(`${name}.txt`);
    const downloaded = readFileSync((await download.path())!, "utf8");
    expect(downloaded).toContain(name);
    expect(downloaded).toContain("spicy");
    expect(downloaded).toContain("Prompt 4 ___.");
    expect(downloaded).toContain("Answer 6.");

    // Delete asks first.
    await deckRow.getByTestId("deck-delete").click();
    await deckRow.getByTestId("deck-delete-cancel").click();
    await expect(deckRow).toBeVisible();
    await deckRow.getByTestId("deck-delete").click();
    await deckRow.getByTestId("deck-delete-confirm").click();
    await expect(deckRow).toHaveCount(0);
    await expect(page.getByTestId("decks-notice")).toContainText("Deleted");
  } finally {
    await deleteDeck(request, seedId);
    // The page may have made a deck before a failure; find it by its unique name.
    const list = await request.get("/api/decks");
    if (list.ok()) {
      const { decks } = (await list.json()) as { decks: { id: string; name: string }[] };
      for (const d of decks) if (d.name === name) await deleteDeck(request, d.id);
    }
  }
});
