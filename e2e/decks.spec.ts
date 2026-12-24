import { expect, test, type Browser } from "@playwright/test";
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

/** A real PDF, printed by the browser: page 1 has white-on-black prompts, page 2 has answers. */
async function printCards(browser: Browser, prompts: string[], answers: string[]): Promise<Buffer> {
  const sheet = (cards: string[], dark: boolean) =>
    `<section style="${dark ? "background:#000;color:#fff" : ""}">${cards.map((c) => `<div><p>${c}</p><small>Placeholder Footer</small></div>`).join("")}</section>`;
  const printer = await browser.newPage();
  await printer.setContent(`<style>*{margin:0;box-sizing:border-box}section{display:grid;grid-template-columns:repeat(4,1fr);break-after:page;-webkit-print-color-adjust:exact}
    div{height:180px;padding:14px;border:1px solid #888;font:700 15px Helvetica,Arial;display:flex;flex-direction:column;justify-content:space-between}small{font-size:7px}</style>
    ${sheet(prompts, true)}${sheet(answers, false)}`);
  const pdf = await printer.pdf({ format: "Letter", printBackground: true });
  await printer.close();
  return pdf;
}

test("a PDF of printable cards becomes an editable deck, sorted into prompts and answers", async ({ page, browser, request }) => {
  const prompts = Array.from({ length: 6 }, (_, i) => `Prompt number ${i + 1} is long enough to wrap and ends with __________.`);
  const answers = Array.from({ length: 12 }, (_, i) => `Answer number ${i + 1} is also long enough to wrap.`);
  const pdf = await printCards(browser, prompts, answers);

  const name = uniqueName("E2E PDF");
  await page.goto("/decks");
  await page.getByTestId("decks-key-input").fill(TEST_DECKS_KEY);
  await page.getByTestId("decks-key-save").click();
  await page.getByTestId("deck-add").click();
  await page.getByTestId("deck-file").setInputFiles({ name: "placeholder_cards.pdf", mimeType: "application/pdf", buffer: pdf });
  await expect(page.getByTestId("preview-counts")).toHaveText("6 prompts · 12 answers");
  await expect(page.getByTestId("preview-prompt").first()).toHaveText("Prompt number 1 is long enough to wrap and ends with ___.");
  await expect(page.getByTestId("pdf-prompt-pages")).toHaveValue("1");

  // The guess can be corrected and put back.
  await page.getByTestId("pdf-prompt-pages").fill("2");
  await page.getByTestId("pdf-apply").click();
  await expect(page.getByTestId("preview-counts")).toHaveText("12 prompts · 6 answers");
  await page.getByTestId("pdf-prompt-pages").fill("1");
  await page.getByTestId("pdf-apply").click();

  const text = await page.getByTestId("deck-text").inputValue();
  await page.getByTestId("deck-text").fill(text.replace(/^name: .*$/m, `name: ${name}`).replace(/^credit: .*$/m, "credit: Placeholder Author, CC BY 4.0"));
  await page.getByTestId("deck-save").click();
  const row = page.locator(`[data-testid="deck-row"][data-deck-name="${name}"]`);
  await expect(row.getByTestId("deck-credit")).toHaveText("Cards: Placeholder Author, CC BY 4.0");
  await deleteDeck(request, (await row.getAttribute("data-deck-id"))!);
});

test("several PDFs become decks at once, without repeats", async ({ page, browser, request }) => {
  // The run's own word in every card, so other tests' decks never count as repeats.
  const run = uniqueName("Batch").replace(/[^A-Za-z0-9]/g, "");
  const cards = (kind: string, from: number, to: number, end: string) =>
    Array.from({ length: to - from + 1 }, (_, i) => `${kind} ${from + i} of ${run} is long enough to wrap${end}`);
  const first = await printCards(browser, cards("Prompt", 1, 4, " ______."), cards("Answer", 1, 8, "."));
  const second = await printCards(browser, cards("Prompt", 3, 5, " ______."), cards("Answer", 7, 10, "."));
  const file = (name: string, buffer: Buffer) => ({ name, mimeType: "application/pdf", buffer });

  await page.goto("/decks");
  await page.getByTestId("decks-key-input").fill(TEST_DECKS_KEY);
  await page.getByTestId("decks-key-save").click();
  await page.getByTestId("deck-add-many").click();
  await page.getByTestId("batch-files").setInputFiles([file(`${run}_one.pdf`, first), file(`${run}_two.pdf`, second), file(`${run}_again.pdf`, first)]);
  await expect(page.getByTestId("batch-counts")).toHaveText([
    "4 new prompts · 8 new answers",
    "1 new prompt · 2 new answers · 4 repeats left out",
    "Nothing new, so it will be skipped · 12 repeats left out",
  ]);
  await page.getByTestId("batch-credit").fill("Placeholder Author");
  await page.getByTestId("batch-save").click();
  await expect(page.getByTestId("decks-notice")).toHaveText("Saved 2 decks.");
  const rows = page.locator(`[data-testid="deck-row"][data-deck-name^="${run}"]`);
  await expect(rows).toHaveCount(2);
  await expect(rows.getByTestId("deck-credit")).toHaveText(["Cards: Placeholder Author", "Cards: Placeholder Author"]);
  for (const id of await rows.evaluateAll((els) => els.map((el) => el.getAttribute("data-deck-id")!))) await deleteDeck(request, id);
});
