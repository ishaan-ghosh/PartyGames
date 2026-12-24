import { devices, expect, test, type Browser, type BrowserContextOptions, type Page } from "@playwright/test";

// Puff Up end to end, on the real Worker and Durable Objects. The fuse is random and secret here too, so
// the tests play whoever the puffer faces and wait for the pop instead of assuming when it comes.

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((c) => c.close()));
});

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

async function choosePuffUp(host: Page) {
  await host.getByRole("radio", { name: /Puff Up/ }).click();
  await expect(host.getByTestId("pu-settings")).toBeVisible();
}

const phoneRoot = (p: Page) => p.getByTestId("pu-phone");
const noteOf = (p: Page) => p.getByTestId("answer-note");

/** Types into whatever has the focus, without touching the input first: the next player must not need a tap. */
async function sayWithoutTapping(p: Page, text: string) {
  await expect(phoneRoot(p)).toHaveAttribute("data-turn", "mine");
  await expect(p.getByTestId("answer-input")).toBeFocused();
  await p.keyboard.type(text);
  await p.keyboard.press("Enter");
}

/** Votes on the newest answer. The buttons ignore taps for a moment after it lands, so keep trying. */
async function vote(p: Page, answer: string, button: "vote-nope" | "vote-nice", done: () => Promise<boolean>) {
  await expect(async () => {
    if (await done()) return;
    await p.getByTestId("vote-row").filter({ hasText: answer }).getByTestId(button).click({ timeout: 500 });
    expect(await done()).toBe(true);
  }).toPass({ intervals: [100], timeout: 4_000 });
}

/**
 * Vote buttons whose middle can't be tapped as the page stands. Not a trial click: that would first scroll
 * the button into view, inside a page that players can't scroll.
 */
const covered = (p: Page) =>
  p.getByTestId("vote-row").getByRole("button").evaluateAll((buttons) =>
    buttons.flatMap((b) => {
      const r = b.getBoundingClientRect();
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return top && b.contains(top) ? [] : [`${b.textContent} under ${top?.textContent || "nothing"} at ${Math.round(r.bottom)}`];
    }),
  );

/** As long as a category can be. */
const CATEGORY = "Name something in our kitchen that nobody has used since May";

/** The page never scrolls during play. */
async function expectNoPageScroll(p: Page) {
  const size = await p.evaluate(() => ({ scroll: document.documentElement.scrollHeight, view: window.innerHeight }));
  expect(size.scroll).toBeLessThanOrEqual(size.view + 1);
}

test("screen + 3 phones: answers pass the puffer on, a nope sends it back, and it pops", async ({ browser }) => {
  test.setTimeout(120_000);
  const screen = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await screen.goto("/");
  await screen.getByTestId("host-screen").click();
  const code = (await screen.getByTestId("room-code").innerText()).trim();
  const phones: Record<string, Page> = {};
  for (const name of ["Ana", "Ben", "Cy"]) phones[name] = await joinPhone(browser, code, name);
  await expect(screen.getByTestId("lobby-player")).toHaveCount(3);

  await choosePuffUp(screen);
  await screen.getByTestId("fuse-frantic").click();
  await expect(screen.getByTestId("fuse-frantic")).toHaveAttribute("aria-checked", "true");
  await screen.getByTestId("pops-5").click();
  await expect(screen.getByTestId("pops-5")).toHaveAttribute("aria-checked", "true");
  await screen.getByTestId("start-game").click();

  const tv = screen.getByTestId("pu-screen");
  const facing = screen.locator('[data-testid="seat"][data-facing="true"]');
  /** The name of whoever the puffer faces on the TV. */
  const holder = async () => (await facing.getAttribute("data-player"))!;

  // Ready: everyone sees the same category, and the starter can't send yet.
  await expect(tv).toHaveAttribute("data-phase", "ready");
  await expect(screen.getByTestId("pop-count")).toHaveText("Pop 1 of 5");
  const category = await screen.getByTestId("screen-category").innerText();
  expect(category).toMatch(/^Name /);
  for (const p of Object.values(phones)) await expect(p.getByTestId("phone-category")).toHaveText(category);
  await expect(tv).toHaveAttribute("data-phase", "puffing", { timeout: 10_000 });
  await expect(tv).toHaveAttribute("data-stage", "0");

  // The first answer scores and passes the puffer on.
  const first = await holder();
  await sayWithoutTapping(phones[first]!, "Copper kettle");
  await expect(screen.getByTestId("screen-answer")).toHaveCount(1);
  await expect(screen.getByTestId("screen-answer")).toContainText("Copper kettle");
  await expect(screen.getByTestId(`score-${first}`)).toHaveText("1");
  await expect(facing).not.toHaveAttribute("data-player", first);
  await expect(phoneRoot(phones[first]!)).toHaveAttribute("data-turn", "other");

  // Said already: refused, on that player's phone only.
  const second = await holder();
  expect(second).not.toBe(first);
  await sayWithoutTapping(phones[second]!, "the copper kettles");
  await expect(noteOf(phones[second]!)).toHaveText("“the copper kettles” is too close to “Copper kettle”.");
  await expect(noteOf(phones[first]!)).toBeEmpty();
  await expect(screen.getByTestId("screen-answer")).toHaveCount(1);
  await sayWithoutTapping(phones[second]!, "Moon");
  await expect(screen.getByTestId("screen-answer")).toHaveCount(2);
  const third = await holder();
  expect([first, second]).not.toContain(third);

  // Both others say nope: struck out, the point goes, and the puffer swings back.
  const moon = screen.getByTestId("screen-answer").filter({ hasText: "Moon" });
  await vote(phones[first]!, "Moon", "vote-nope", async () => (await phones[first]!.getByTestId("vote-nope").first().getAttribute("aria-pressed")) === "true");
  await expect(moon).toHaveAttribute("data-struck", "false");
  await vote(phones[third]!, "Moon", "vote-nope", async () => (await moon.getAttribute("data-struck")) === "true");
  await expect(screen.getByTestId(`score-${second}`)).toHaveText("0");
  await expect(facing).toHaveAttribute("data-player", second);
  await expect(noteOf(phones[second]!)).toHaveText("Nobody bought “Moon”. Try another!");
  await sayWithoutTapping(phones[second]!, "Harbour");
  await expect(facing).toHaveAttribute("data-player", third);

  // Nobody answers now, so it pops on the third player. A frantic fuse is at most 38 s.
  await expect(tv).toHaveAttribute("data-phase", "pop", { timeout: 45_000 });
  await expect(screen.getByTestId("spiked")).toHaveText(`${third} got spiked!`);
  await expect(screen.getByTestId("screen-answer")).toHaveCount(3);
  await expect(screen.getByTestId(`score-${third}`)).toHaveText("0");
  await expect(phoneRoot(phones[third]!)).toHaveAttribute("data-spiked", "true");
  await expect(phones[third]!.getByTestId("phone-pop")).toContainText("You got spiked!");

  // The spiked player starts the next round, with a new category, and the input still ready.
  await expect(tv).toHaveAttribute("data-phase", "ready", { timeout: 10_000 });
  await expect(screen.getByTestId("pop-count")).toHaveText("Pop 2 of 5");
  await expect(facing).toHaveAttribute("data-player", third);
  await expect(screen.getByTestId("screen-category")).not.toHaveText(category);
  await expect(phones[third]!.getByTestId("answer-input")).toBeFocused();

  screen.on("dialog", (d) => void d.accept());
  await screen.getByTestId("host-end").click();
  await expect(screen.getByTestId("lobby-player")).toHaveCount(3);
});

test("phones only: two small phones play the host's own category, and one nope is enough", async ({ browser }) => {
  const small = { viewport: { width: 375, height: 667 } };
  const host = await (await browser.newContext({ ...phoneDevice(browser), ...small })).newPage();
  host.on("dialog", (d) => void d.accept());
  await host.goto("/");
  await host.getByTestId("host-phone").click();
  await host.getByTestId("name-input").fill("Host");
  await host.getByTestId("join-submit").click();
  await expect(host.getByTestId("phone-lobby")).toBeVisible();
  const guest = await joinPhone(browser, new URL(host.url()).pathname.split("/").pop()!, "Guest", small);

  // The only category left is the host's own, once every pack is off.
  await choosePuffUp(host);
  await host.getByTestId("custom-categories").fill(`${CATEGORY}, or longer`);
  await expect(host.getByTestId("custom-too-long")).toHaveText("One line is over 60 characters and won't be used.");
  await host.getByTestId("custom-categories").fill(CATEGORY.replace(" ", "   ")); // spaces the room takes out
  await expect(host.getByTestId("custom-too-long")).toHaveCount(0);
  // Straight from typing to another setting: that one tap must keep both.
  await host.getByTestId("custom-categories").fill(CATEGORY);
  await host.getByTestId("fuse-chill").click();
  await expect(host.getByTestId("fuse-chill")).toHaveAttribute("aria-checked", "true");
  await expect(host.getByTestId("custom-categories")).toHaveValue(CATEGORY);
  for (const pack of ["pack-everyday", "pack-silly", "pack-brainy"]) {
    await host.getByTestId(pack).click();
    await expect(host.getByTestId(pack)).toHaveAttribute("aria-pressed", "false");
  }
  await host.getByTestId("start-game").click();
  for (const p of [host, guest]) await expect(p.getByTestId("phone-category")).toHaveText(CATEGORY);

  await expect(phoneRoot(host)).toHaveAttribute("data-phase", "puffing", { timeout: 10_000 });
  await expect(host.getByTestId("phone-puffer")).toHaveAttribute("data-stage", "0");
  const hostFirst = (await phoneRoot(host).getAttribute("data-turn")) === "mine";
  const [a, b] = hostFirst ? [host, guest] : [guest, host];
  await sayWithoutTapping(a, "Big spoon");
  await expect(a.getByTestId("my-score")).toHaveText("1");

  // It's b's turn, and b is also the only one who can judge a's answer.
  await expect(phoneRoot(b)).toHaveAttribute("data-turn", "mine");
  for (const id of ["vote-nope", "vote-nice", "answer-input", "answer-send"]) {
    // offsetHeight, because the panel may still be scaling in.
    expect(await b.getByTestId(id).evaluate((el) => (el as HTMLElement).offsetHeight)).toBeGreaterThanOrEqual(48);
  }
  for (const p of [a, b]) await expectNoPageScroll(p);
  await vote(b, "Big spoon", "vote-nope", async () => (await phoneRoot(b).getAttribute("data-turn")) === "other");
  await expect(phoneRoot(a)).toHaveAttribute("data-turn", "mine");
  await expect(a.getByTestId("my-score")).toHaveText("0");
  await expect(a.locator('[data-testid="phone-answer"][data-struck="true"]')).toHaveCount(1);

  // The smallest screens, with the longest words: both open answers can be voted on, clear of the host's
  // buttons and the keyboard. (Two answers in a row are only open together if they come fast.)
  await sayWithoutTapping(a, "W".repeat(40));
  await sayWithoutTapping(b, "Tea towel");
  await sayWithoutTapping(a, "Another answer that is forty letters lon");
  // Only the host has buttons along the bottom, so the host is the one to check.
  if (b !== host) await sayWithoutTapping(b, "Another answer of forty letters, or near");
  await expect(host.getByTestId("vote-row")).toHaveCount(2);
  for (const size of [{ width: 375, height: 553 }, { width: 375, height: 340 }]) {
    await host.setViewportSize(size);
    await expect(phoneRoot(host)).toHaveAttribute("data-size", size.height < 480 ? "tight" : "small");
    expect(await covered(host), `covered at ${size.height}`).toEqual([]);
  }

  // Host Skip throws the round out without a pop.
  await host.getByTestId("host-skip").click();
  await expect(phoneRoot(guest)).toHaveAttribute("data-phase", "ready");
  await expect(guest.getByTestId("phone-answer")).toHaveCount(0);
  await expect(phoneRoot(guest)).toContainText("Pop 1 of 8");
});
