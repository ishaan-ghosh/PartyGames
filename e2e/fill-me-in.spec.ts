import { devices, expect, test, type Browser, type BrowserContextOptions, type Page } from "@playwright/test";
import { createDeck, deleteDeck, placeholderDeckText, uniqueName } from "./deck-helpers";

// Fill Me In end to end, on the real Worker and Durable Objects. Every test makes its own uniquely
// named placeholder deck through the API (with the e2e test key), picks it by id, and deletes it.
// FMI_SHOTS_DIR, when set, saves screenshots of each phase there (Task 14's screenshot pass). CI never sets it.

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((c) => c.close()));
});

const SHOTS = process.env.FMI_SHOTS_DIR;
async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

/** An iPhone on WebKit, a Pixel elsewhere. */
function phoneDevice(browser: Browser): BrowserContextOptions {
  return browser.browserType().name() === "webkit" ? devices["iPhone 13"] : devices["Pixel 7"];
}

async function joinPhone(browser: Browser, code: string, name: string, extra: BrowserContextOptions = {}): Promise<Page> {
  const page = await (await browser.newContext({ ...phoneDevice(browser), ...extra })).newPage();
  await page.goto(`/room/${code}`);
  await page.getByTestId("name-input").fill(name);
  await page.getByTestId("join-submit").click();
  await expect(page.getByTestId("phone-lobby")).toBeVisible();
  return page;
}

async function hostScreen(browser: Browser): Promise<{ screen: Page; code: string }> {
  const screen = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await screen.goto("/");
  await screen.getByTestId("host-screen").click();
  const code = (await screen.getByTestId("room-code").innerText()).trim();
  expect(code).toMatch(/^[A-Z]{4}$/);
  return { screen, code };
}

/** The host (screen or phone) picks Fill Me In and exactly one deck, waiting for each change to come back. */
async function chooseFillMeIn(host: Page, deckId: string) {
  await host.getByRole("radio", { name: /Fill Me In/ }).click();
  await expect(host.getByTestId("fmi-settings")).toBeVisible();
  await host.getByTestId("decks-none").click();
  await expect(host.getByTestId("decks-none")).toHaveAttribute("aria-pressed", "true");
  const option = host.locator(`[data-testid="deck-option"][data-deck-id="${deckId}"]`);
  await option.click();
  await expect(option).toHaveAttribute("aria-pressed", "true");
}

const root = (p: Page) => p.getByTestId("fmi-phone");

async function playFirstCard(p: Page) {
  await expect(root(p)).toHaveAttribute("data-phase", "play");
  await p.getByTestId("hand-card").first().click();
  await p.getByTestId("play-submit").click();
  // Gone once played (or once the last play moved the round on).
  await expect(p.getByTestId("play-submit")).toHaveCount(0);
}

async function playWriteIn(p: Page, text: string) {
  await expect(root(p)).toHaveAttribute("data-phase", "play");
  await p.getByTestId("write-in-open").click();
  await p.getByTestId("write-in-input").fill(text);
  await p.getByTestId("write-in-add").click();
  await p.getByTestId("play-submit").click();
  await expect(p.getByTestId("play-submit")).toHaveCount(0);
}

/** The judge taps Next until every answer is shown. The 8 s auto-reveal may beat a tap; either way it ends in Pick. */
async function revealAll(judge: Page) {
  await expect(async () => {
    if ((await root(judge).getAttribute("data-phase")) === "reveal") {
      await judge.getByTestId("judge-next").click({ timeout: 1_000 });
    }
    await expect(root(judge)).toHaveAttribute("data-phase", "pick", { timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
}

/** The judge picks the answer showing `text`, or the first one listed. */
async function pick(judge: Page, text?: string) {
  const tiles = judge.getByTestId("judge-answer");
  const tile = text === undefined ? tiles.first() : tiles.filter({ hasText: text });
  await tile.getByTestId("pick-answer").click();
}

/** A quick round on a screen game: every non-judge plays their first card; the judge shows every answer and picks the first. */
async function quickRound(screen: Page, judge: Page, players: Page[]) {
  await expect(judge.getByTestId("judge-played")).toBeVisible();
  for (const p of players) await playFirstCard(p);
  await revealAll(judge);
  await pick(judge);
  await expect(screen.getByTestId("fmi-screen")).toHaveAttribute("data-phase", "score");
}

/** The page doesn't scroll: only inner areas (the hand grid) may. */
async function expectNoPageScroll(p: Page) {
  const { scroll, view } = await p.evaluate(() => ({ scroll: document.documentElement.scrollHeight, view: window.innerHeight }));
  expect(scroll).toBeLessThanOrEqual(view + 1);
}

const DECK = { prompts: 6, answers: 48 };
const MARKUP = "<b>hi</b>";

test("screen + 4 phones play a whole game to the podium, with a write-in, bets and scores", async ({ browser, request }) => {
  test.setTimeout(180_000);
  const deckName = uniqueName("E2E Fill");
  const deckId = await createDeck(request, placeholderDeckText(deckName, DECK));
  try {
    const { screen, code } = await hostScreen(browser);
    const ana = await joinPhone(browser, code, "Ana");
    const ben = await joinPhone(browser, code, "Ben");
    const cy = await joinPhone(browser, code, "Cy");
    const dee = await joinPhone(browser, code, "Dee");
    await expect(screen.getByTestId("lobby-player")).toHaveCount(4);

    await chooseFillMeIn(screen, deckId);
    // Players' waiting cards name the chosen deck (the LobbySummary slot).
    await expect(ben.getByTestId("lobby-decks")).toContainText(deckName);
    await shot(screen, "tv-lobby");
    await shot(ben, "phone-lobby");
    await screen.getByTestId("start-game").click();

    // Round 1. Ana joined first, so she judges first.
    await expect(screen.getByTestId("fmi-screen")).toHaveAttribute("data-phase", "play");
    await expect(screen.getByTestId("screen-prompt")).toContainText("Prompt");
    await expect(ben.getByTestId("phone-prompt")).toHaveAttribute("data-blanks", "1");
    await expect(ana.getByTestId("judge-played")).toHaveText("0 of 3 played");
    await expect(ben.getByTestId("phone-countdown")).toBeVisible();
    await expect(ben.getByTestId("hand-card")).toHaveCount(7);
    await expect(ben.getByTestId("write-in-open")).toContainText("2 left");
    await shot(screen, "tv-play");
    await shot(ben, "phone-play");
    await shot(ana, "phone-judge-play");

    // Ben writes in markup; it must stay text everywhere.
    await playWriteIn(ben, MARKUP);
    await expect(ben.getByTestId("my-answer")).toContainText(MARKUP);
    await expect(ana.getByTestId("judge-played")).toHaveText("1 of 3 played");
    await expect(screen.locator('[data-testid="strip-player"][data-played="true"]')).toHaveCount(1);
    await playFirstCard(cy);
    await playFirstCard(dee);

    // Reveal, then bets: never on your own answer.
    await expect(root(ana)).toHaveAttribute("data-phase", /^(reveal|pick)$/);
    await shot(screen, "tv-reveal");
    await shot(ana, "phone-judge-reveal");
    await revealAll(ana);
    await expect(ben.locator('[data-testid="answer-option"][data-mine="true"]')).toContainText(MARKUP);
    for (const p of [cy, dee]) {
      const option = p.getByTestId("answer-option").filter({ hasText: MARKUP });
      await option.click();
      await expect(option).toHaveAttribute("aria-pressed", "true");
    }
    // The TV and the judge see only how many have bet.
    await expect(screen.getByTestId("bet-count")).toHaveText("2");
    await expect(ana.getByTestId("judge-bets")).toContainText("2 bet so far");
    await shot(cy, "phone-bet");
    await shot(ana, "phone-judge-pick");
    await pick(ana, MARKUP);

    // Score: the write-in's author +3, each right bet +1.
    await expect(screen.getByTestId("fmi-screen")).toHaveAttribute("data-phase", "score");
    await expect(screen.getByTestId("score-Ben")).toHaveText("3");
    await expect(screen.getByTestId("score-Cy")).toHaveText("1");
    await expect(screen.getByTestId("score-Dee")).toHaveText("1");
    await expect(screen.getByTestId("score-Ana")).toHaveText("0");
    await expect(screen.getByTestId("round-winner")).toBeVisible();
    await expect(ben.getByTestId("round-gain")).toHaveText("+3");
    await expect(ben.getByTestId("my-score")).toHaveText("3");
    // Review Focus 4: the markup shows literally on the TV, never as an element.
    await expect(screen.getByTestId("screen-answer").filter({ hasText: MARKUP })).toHaveCount(1);
    await expect(screen.getByTestId("fmi-screen").locator("b")).toHaveCount(0);
    await expect(screen.getByTestId("answer-author").filter({ hasText: "Ben" })).toHaveCount(1);
    await shot(screen, "tv-score");
    await shot(ben, "phone-score");
    await screen.getByTestId("host-skip").click();

    // Rounds 2–4: Ben, Cy and Dee judge, in join order.
    await quickRound(screen, ben, [ana, cy, dee]);
    await screen.getByTestId("host-skip").click();
    await quickRound(screen, cy, [ana, ben, dee]);
    await screen.getByTestId("host-skip").click();
    await quickRound(screen, dee, [ana, ben, cy]);
    await screen.getByTestId("host-skip").click();

    // The podium: one entry per player. Host Skip ends it, and everyone is back in the lobby.
    await expect(screen.getByTestId("podium")).toBeVisible();
    await expect(screen.getByTestId("podium-place")).toHaveCount(4);
    await expect(ana.getByTestId("phone-podium")).toBeVisible();
    await shot(screen, "tv-podium");
    await shot(ana, "phone-podium");
    await screen.getByTestId("host-skip").click();
    await expect(screen.getByTestId("lobby-player")).toHaveCount(4);
    await expect(ben.getByTestId("phone-lobby")).toBeVisible();
  } finally {
    await deleteDeck(request, deckId);
  }
});

test("a phone reloaded mid-reveal keeps its hand, write-ins left, its 'yours' marker and its bet", async ({ browser, request }) => {
  test.setTimeout(120_000);
  const deckId = await createDeck(request, placeholderDeckText(uniqueName("E2E Reload"), DECK));
  try {
    const { screen, code } = await hostScreen(browser);
    const ana = await joinPhone(browser, code, "Ana");
    const ben = await joinPhone(browser, code, "Ben");
    const cy = await joinPhone(browser, code, "Cy");
    const dee = await joinPhone(browser, code, "Dee");
    await chooseFillMeIn(screen, deckId);
    await screen.getByTestId("start-game").click();

    // Round 1, Ana judging. Cy plays a write-in, so his hand stays the same into round 2.
    await expect(root(cy)).toHaveAttribute("data-phase", "play");
    const hand = (await cy.getByTestId("hand-card").allInnerTexts()).sort();
    expect(hand).toHaveLength(7);
    await playWriteIn(cy, "Placeholder write-in");
    await playFirstCard(ben);
    await playFirstCard(dee);

    // Ana shows a second answer, so at least one revealed answer isn't Cy's. Cy bets on it.
    await expect(root(ana)).toHaveAttribute("data-phase", "reveal");
    await ana.getByTestId("judge-next").click();
    await expect.poll(() => cy.getByTestId("answer-option").count()).toBeGreaterThanOrEqual(2);
    const betId = (await cy.locator('[data-testid="answer-option"]:not([data-mine="true"])').first().getAttribute("data-answer-id"))!;
    const bet = cy.locator(`[data-testid="answer-option"][data-answer-id="${betId}"]`);
    await bet.click();
    await expect(bet).toHaveAttribute("aria-pressed", "true");
    const score = await cy.getByTestId("my-score").innerText();

    await cy.reload();

    // Same seat (no join form), same bet, same score.
    await expect(root(cy)).toHaveAttribute("data-phase", /^(reveal|pick)$/);
    await expect(cy.getByTestId("name-input")).toHaveCount(0);
    await expect(bet).toHaveAttribute("aria-pressed", "true");
    await expect(cy.getByTestId("my-score")).toHaveText(score);
    // Once every answer is shown, his own is marked "yours" and can't be bet on.
    await revealAll(ana);
    const mine = cy.locator('[data-testid="answer-option"][data-mine="true"]');
    await expect(mine).toContainText("Placeholder write-in");
    await expect(mine).toBeDisabled();

    // Round 2 (Ben judges): the same 7 cards, and one write-in left.
    await pick(ana);
    await expect(screen.getByTestId("fmi-screen")).toHaveAttribute("data-phase", "score");
    await screen.getByTestId("host-skip").click();
    await expect(ben.getByTestId("judge-played")).toBeVisible();
    await expect(root(cy)).toHaveAttribute("data-phase", "play");
    expect((await cy.getByTestId("hand-card").allInnerTexts()).sort()).toEqual(hand);
    await expect(cy.getByTestId("write-in-open")).toContainText("1 left");
  } finally {
    await deleteDeck(request, deckId);
  }
});

test("phones-only: three phones play a round with no betting, on a small phone that doesn't scroll", async ({ browser, request }) => {
  test.setTimeout(120_000);
  const deckId = await createDeck(request, placeholderDeckText(uniqueName("E2E Phones"), DECK));
  try {
    const host = await (await browser.newContext({ ...phoneDevice(browser) })).newPage();
    await host.goto("/");
    await host.getByTestId("host-phone").click();
    await host.getByTestId("name-input").fill("Host");
    await host.getByTestId("join-submit").click();
    await expect(host.getByTestId("phone-lobby")).toBeVisible();
    const code = new URL(host.url()).pathname.split("/").pop()!;
    // Gia is on a small phone (iPhone SE size).
    const gia = await joinPhone(browser, code, "Gia", { viewport: { width: 375, height: 667 } });
    const hal = await joinPhone(browser, code, "Hal");
    await chooseFillMeIn(host, deckId);
    await host.getByTestId("start-game").click();

    // The host joined first, so the host judges. Three players make two answers: no betting.
    await expect(host.getByTestId("judge-played")).toHaveText("0 of 2 played");
    await expect(root(gia)).toHaveAttribute("data-phase", "play");
    await expectNoPageScroll(gia);
    for (const card of await gia.getByTestId("hand-card").all()) {
      expect((await card.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    }
    await shot(gia, "phone-se-play");
    await playFirstCard(gia);
    await playFirstCard(hal);
    await revealAll(host);
    await expect(gia.getByTestId("answer-option")).toHaveCount(2);
    await expect(gia.locator('button[data-testid="answer-option"]')).toHaveCount(0);
    // Phones-only phones carry the scoreboard.
    await expect(gia.getByTestId("phone-scoreboard")).toBeVisible();
    await expectNoPageScroll(gia);
    await shot(gia, "phone-se-pick");
    await pick(host);
    await expect(root(gia)).toHaveAttribute("data-phase", "score");
    await expect(root(host)).toHaveAttribute("data-phase", "score");
    const board = host.getByTestId("phone-scoreboard");
    const scores = [await board.getByTestId("score-Gia").innerText(), await board.getByTestId("score-Hal").innerText()];
    expect(scores.sort()).toEqual(["0", "3"]);
    await shot(host, "phone-only-score");
  } finally {
    await deleteDeck(request, deckId);
  }
});

test("a refused Start tells the host why, and the reason stays through room updates", async ({ browser, request }) => {
  // One prompt can't fill a 3-round game.
  const deckId = await createDeck(request, placeholderDeckText(uniqueName("E2E Small"), { prompts: 1, answers: 30 }));
  try {
    const { screen, code } = await hostScreen(browser);
    for (const name of ["Ana", "Ben", "Cy"]) await joinPhone(browser, code, name);
    await chooseFillMeIn(screen, deckId);
    // The library link opens /decks in a new tab, so the TV host stays in the lobby.
    await expect(screen.getByTestId("manage-decks")).toHaveAttribute("href", "/decks");
    await expect(screen.getByTestId("manage-decks")).toHaveAttribute("target", "_blank");
    await screen.getByTestId("start-game").click();

    const reason = "The chosen decks have 1 prompt; this game needs 3. Pick more decks.";
    await expect(screen.getByRole("alert").filter({ hasText: reason })).toBeVisible();
    await expect(screen.getByTestId("start-game")).toHaveText("Start Fill Me In");
    await expect(screen.getByTestId("fmi-settings")).toBeVisible(); // still in the lobby
    // Another player joining (a room update) doesn't clear it.
    await joinPhone(browser, code, "Dee");
    await expect(screen.getByTestId("lobby-player")).toHaveCount(4);
    await expect(screen.getByRole("alert").filter({ hasText: reason })).toBeVisible();
  } finally {
    await deleteDeck(request, deckId);
  }
});

// ── Eight players: the layouts have to hold with a full room ─────────────

const CROWD = ["Ana", "Ben", "Cy", "Dee", "Eli", "Fay", "Gus", "Hana"];

/** Placeholder cards about as long as real ones: prompts that wrap on a phone, answers of a line or two. */
function longDeckText(name: string): string {
  const prompts = Array.from({ length: 10 }, (_, i) => `Placeholder prompt number ${i + 1} is this long so that it wraps onto more lines, and then it ends with ___.`);
  const answers = Array.from({ length: 80 }, (_, i) => `Placeholder answer number ${i + 1}, about as long as usual.`);
  return [`name: ${name}`, "spice: mild", "[prompts]", ...prompts, "[answers]", ...answers].join("\n");
}

/** How many of these a finger could hit: the element's middle is on screen and nothing covers it. */
async function tappable(page: Page, testId: string): Promise<number> {
  return page.getByTestId(testId).evaluateAll((els) =>
    els.filter((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return hit !== null && (el === hit || el.contains(hit));
    }).length);
}

test("phones-only with eight players on small phones: the hand and the judge's buttons can be tapped", async ({ browser, request }) => {
  test.setTimeout(120_000);
  const deckId = await createDeck(request, longDeckText(uniqueName("E2E Crowd")));
  try {
    const small = { viewport: { width: 375, height: 664 } };
    const host = await (await browser.newContext({ ...phoneDevice(browser), ...small })).newPage();
    await host.goto("/");
    await host.getByTestId("host-phone").click();
    await host.getByTestId("name-input").fill(CROWD[0]!);
    await host.getByTestId("join-submit").click();
    await expect(host.getByTestId("phone-lobby")).toBeVisible();
    const code = new URL(host.url()).pathname.split("/").pop()!;
    const guests = await Promise.all(CROWD.slice(1).map((n) => joinPhone(browser, code, n, small)));
    await chooseFillMeIn(host, deckId);
    await host.getByTestId("start-game").click();
    const first = guests[0]!;
    await expect(root(first)).toHaveAttribute("data-phase", "play");
    await shot(first, "crowd-phone-play");
    expect(await tappable(first, "hand-card")).toBeGreaterThanOrEqual(4);
    expect(await tappable(first, "write-in-open")).toBe(1);
    expect(await tappable(first, "play-submit")).toBe(1);
    await Promise.all(guests.map(playFirstCard));
    await expect(root(host)).toHaveAttribute("data-phase", "reveal");
    await shot(host, "crowd-phone-judge");
    expect(await tappable(host, "judge-next")).toBe(1);
    await revealAll(host);
    await shot(host, "crowd-phone-pick");
    expect(await tappable(host, "pick-answer")).toBeGreaterThanOrEqual(1);
    await pick(host);
    await expect(root(first)).toHaveAttribute("data-phase", "score");
  } finally {
    await deleteDeck(request, deckId);
  }
});

test("a 720p TV with eight players shows every answer, author and place", async ({ browser, request }) => {
  test.setTimeout(120_000);
  const deckId = await createDeck(request, longDeckText(uniqueName("E2E TV")));
  try {
    const { screen, code } = await hostScreen(browser);
    const phones: Page[] = [];
    for (const n of CROWD) phones.push(await joinPhone(browser, code, n));
    await chooseFillMeIn(screen, deckId);
    await screen.getByTestId("start-game").click();
    const [judge, ...rest] = phones as [Page, ...Page[]];
    await expect(root(rest[0]!)).toHaveAttribute("data-phase", "play");
    await Promise.all(rest.map(playFirstCard));
    await revealAll(judge);

    const tv = screen.getByTestId("fmi-screen");
    /** Everything with this id sits inside the screen, above the host's buttons. */
    const inside = async (testId: string, count: number) => {
      await expect(screen.getByTestId(testId)).toHaveCount(count);
      await expect(async () => {
        const boxes = await screen.getByTestId(testId).evaluateAll((els) => els.map((el) => el.getBoundingClientRect()).map((r) => ({ top: r.top, bottom: r.bottom })));
        for (const b of boxes) {
          expect(b.top).toBeGreaterThanOrEqual(0);
          expect(b.bottom).toBeLessThanOrEqual(720 - 36 - 48);
        }
      }).toPass({ timeout: 4_000 });
    };
    await expect(tv).toHaveAttribute("data-phase", "pick");
    await inside("screen-answer", 6); // the newest of the seven is in the prompt
    await shot(screen, "crowd-tv-pick");
    await pick(judge);
    await expect(tv).toHaveAttribute("data-phase", "score");
    await inside("screen-answer", 7);
    await inside("answer-author", 7);
    await shot(screen, "crowd-tv-score");

    // Skip to the end: each round is skipped, then its notice.
    await expect(async () => {
      if ((await tv.getAttribute("data-phase")) !== "podium") await screen.getByTestId("host-skip").click({ timeout: 1_000 });
      await expect(tv).toHaveAttribute("data-phase", "podium", { timeout: 60 });
    }).toPass({ timeout: 20_000, intervals: [20] });
    await inside("podium-place", 8);
    await shot(screen, "crowd-tv-podium");
  } finally {
    await deleteDeck(request, deckId);
  }
});
