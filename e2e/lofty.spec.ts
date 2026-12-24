import { devices, expect, test, type Browser, type BrowserContextOptions, type Page } from "@playwright/test";

// Lofty end to end, on the real Worker and Durable Objects. The dice are random, so the tests read what
// the phones offer and steer by it instead of expecting fixed rolls.
// LOFTY_SHOTS_DIR, when set, saves screenshots of each step there. CI never sets it.

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((c) => c.close()));
});

const SHOTS = process.env.LOFTY_SHOTS_DIR;
async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

async function joinPhone(browser: Browser, code: string, name: string, extra: BrowserContextOptions = {}): Promise<Page> {
  const page = await (await browser.newContext({ ...devices["Pixel 7"], ...extra })).newPage();
  await page.goto(`/room/${code}`);
  await page.getByTestId("name-input").fill(name);
  await page.getByTestId("join-submit").click();
  await expect(page.getByTestId("phone-lobby")).toBeVisible();
  return page;
}

async function hostScreen(browser: Browser, extra: BrowserContextOptions = {}): Promise<{ screen: Page; code: string }> {
  const screen = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, ...extra })).newPage();
  await screen.goto("/");
  await screen.getByTestId("host-screen").click();
  const code = (await screen.getByTestId("room-code").innerText()).trim();
  expect(code).toMatch(/^[A-Z]{4}$/);
  return { screen, code };
}

async function chooseLofty(host: Page) {
  await host.getByRole("radio", { name: /Lofty/ }).click();
  await expect(host.getByTestId("lofty-settings")).toBeVisible();
  await host.getByTestId("lofty-rounds").selectOption("6");
  await expect(host.getByTestId("lofty-rounds")).toHaveValue("6");
}

const root = (p: Page) => p.getByTestId("lofty-phone");
const phaseOf = (p: Page) => root(p).getAttribute("data-phase");
const coinsOf = async (p: Page) => Number(await p.getByTestId("my-coins").innerText());
const nextFrame = (p: Page) => p.waitForTimeout(60);

/** The phone that has to decide something now, once there is one. */
async function decider(phones: Page[]): Promise<Page> {
  let found: Page | undefined;
  await expect(async () => {
    for (const p of phones) if ((await root(p).getAttribute("data-deciding")) === "true") found = p;
    expect(found).toBeDefined();
  }).toPass({ timeout: 20_000 });
  return found!;
}

/** Clicks if the button is still there: a timer may have moved the game on first. */
const tap = (p: Page, testId: string) => p.getByTestId(testId).first().click({ timeout: 2_000 }).catch(() => {});

/** Plays on, taking the plainest choice each time, until `phase` shows up on the deciding phone. Returns that phone. */
async function playUntil(phones: Page[], phase: "offer" | "auction" | "roll" | "move"): Promise<Page> {
  for (let step = 0; step < 120; step++) {
    const p = await decider(phones);
    const now = await phaseOf(p);
    if (now === phase) return p;
    if (now === "roll") await tap(p, "roll");
    else if (now === "move") {
      const free = p.locator('[data-testid="move-option"][data-kind="free"]');
      await ((await free.count()) > 0 ? free : p.getByTestId("move-option")).first().click({ timeout: 2_000 }).catch(() => {});
    } else if (now === "storm") await tap(p, "storm-keep");
    else if (now === "offer") await tap(p, "pass");
    else if (now === "build") await tap(p, "build-done");
    else if (now === "auction") await tap(p, "bid-submit"); // no bid
    await nextFrame(p);
  }
  throw new Error(`never reached ${phase}`);
}

async function bid(p: Page, tens: number) {
  for (let i = 0; i < tens; i++) await p.getByTestId("bid-plus-10").click();
  await expect(p.getByTestId("bid-amount")).toHaveText(String(tens * 10));
  await p.getByTestId("bid-submit").click();
}

async function expectNoPageScroll(p: Page) {
  const { scroll, view } = await p.evaluate(() => ({ scroll: document.documentElement.scrollHeight, view: window.innerHeight }));
  expect(scroll).toBeLessThanOrEqual(view + 1);
}

async function expectBigTargets(p: Page) {
  for (const button of await root(p).getByRole("button").or(root(p).getByRole("tab")).all()) {
    const box = await button.boundingBox();
    if (!box) continue;
    expect(Math.min(box.width, box.height), (await button.getAttribute("data-testid")) ?? "button").toBeGreaterThanOrEqual(48);
  }
}

test("screen + 3 phones: a purchase, an auction with a reload, a deal, and the podium", async ({ browser }) => {
  test.setTimeout(180_000);
  // Reduced motion: the flat board, whose state the test can read.
  const { screen, code } = await hostScreen(browser, { reducedMotion: "reduce" });
  const names = ["Ana", "Ben", "Cy"];
  const phones: Page[] = [];
  for (const name of names) phones.push(await joinPhone(browser, code, name));
  const nameOf = (p: Page) => names[phones.indexOf(p)]!;
  await expect(screen.getByTestId("lobby-player")).toHaveCount(3);
  await chooseLofty(screen);
  await shot(screen, "e2e-tv-lobby");
  await shot(phones[1]!, "e2e-phone-lobby");
  await screen.getByTestId("start-game").click();

  await expect(screen.getByTestId("lofty-screen")).toHaveAttribute("data-phase", "roll");
  await expect(screen.getByTestId("board-flat")).toBeVisible();
  await expect(screen.getByTestId("board-ship")).toHaveCount(3);
  for (const p of phones) await expect(p.getByTestId("my-coins")).toHaveText("500");
  await expect(phones[0]!.getByTestId("roll")).toBeVisible(); // Ana joined first
  await expect(phones[1]!.getByTestId("roll")).toHaveCount(0);

  // A purchase: whoever first lands on an island for sale buys it.
  const buyer = await playUntil(phones, "offer");
  const space = (await buyer.getByTestId("lot-card").getAttribute("data-space"))!;
  const plot = screen.locator(`[data-testid="board-space"][data-space="${space}"]`);
  const price = Number(/\d+/.exec(await buyer.getByTestId("buy").innerText())![0]);
  const before = await coinsOf(buyer);
  await expect(plot).toHaveAttribute("data-owner", "");
  await shot(screen, "e2e-tv-offer");
  await buyer.getByTestId("buy").click();
  await expect(buyer.getByTestId("my-coins")).toHaveText(String(before - price));
  await expect(plot).not.toHaveAttribute("data-owner", "");
  await expect(screen.getByTestId("ticker")).toContainText(`${nameOf(buyer)} buys`);
  await expect(buyer.locator(`[data-testid="my-island"][data-space="${space}"]`)).toBeVisible();
  const ownerId = (await plot.getAttribute("data-owner"))!;

  // An auction: sealed until everyone has bid. The first bidder reloads and finds their bid still in.
  await playUntil(phones, "auction");
  for (const p of phones) await expect(root(p)).toHaveAttribute("data-phase", "auction");
  const [ana, ben, cy] = phones as [Page, Page, Page];
  const coins = await Promise.all(phones.map(coinsOf));
  await bid(ana, 2);
  await expect(ana.getByTestId("my-bid")).toHaveText("20");
  await expect(screen.locator('[data-testid="bidder"][data-bid="true"]')).toHaveCount(1);
  await ana.reload();
  await expect(ana.getByTestId("my-bid")).toHaveText("20");
  await expect(ana.getByTestId("my-coins")).toHaveText(String(coins[0]));
  await bid(ben, 3);
  // How much is nobody else's business yet.
  await expect(screen.getByTestId("bid-row")).toHaveCount(0);
  await expect(cy.getByTestId("bid-row")).toHaveCount(0);
  await shot(screen, "e2e-tv-auction");
  await shot(cy, "e2e-phone-auction");
  await bid(cy, 1);
  await expect(screen.getByTestId("lofty-screen")).toHaveAttribute("data-phase", "bids");
  await expect(screen.getByTestId("screen-bids")).toContainText("Ben wins");
  const rows = screen.getByTestId("bid-row");
  expect(await rows.evaluateAll((els) => els.map((e) => `${e.getAttribute("data-player")} ${e.getAttribute("data-amount")}`))).toEqual(["Ben 30", "Ana 20", "Cy 10"]);
  await expect(ben.getByTestId("my-coins")).toHaveText(String(coins[1]! - 30));
  await expect(cy.getByTestId("my-coins")).toHaveText(String(coins[2]));

  // A deal: the buyer sells their island to the next player for 40 coins.
  await playUntil(phones, "roll");
  for (const p of phones) await expect(root(p)).toHaveAttribute("data-phase", "roll");
  const partner = phones[(phones.indexOf(buyer) + 1) % 3]!;
  const outsider = phones[(phones.indexOf(buyer) + 2) % 3]!;
  await buyer.getByTestId("tab-deals").click();
  await buyer.getByTestId("deal-new").click();
  await buyer.locator(`[data-testid="deal-partner"][data-player="${nameOf(partner)}"]`).click();
  await buyer.getByTestId("draft-give").locator(`[data-testid="deal-island"][data-space="${space}"]`).click();
  for (let i = 0; i < 4; i++) await buyer.getByTestId("draft-get").getByTestId("coins-up").click();
  await shot(buyer, "e2e-phone-draft");
  await buyer.getByTestId("deal-send").click();
  await expect(buyer.getByTestId("my-offer")).toBeVisible();
  await expect(partner.getByTestId("deals-badge")).toHaveText("1");
  await expect(outsider.getByTestId("deals-badge")).toHaveCount(0);
  await partner.getByTestId("tab-deals").click();
  await expect(partner.getByTestId("deal-give")).toHaveText("40 coins");
  await shot(partner, "e2e-phone-offer");
  const [rich, poor] = [await coinsOf(buyer), await coinsOf(partner)];
  await partner.getByTestId("deal-accept").click();
  await expect(buyer.getByTestId("my-coins")).toHaveText(String(rich + 40));
  await expect(partner.getByTestId("my-coins")).toHaveText(String(poor - 40));
  await expect(plot).not.toHaveAttribute("data-owner", ownerId);
  await expect(screen.getByTestId("ticker")).toContainText("Deal!");
  await expect(buyer.getByTestId("deal-news")).toContainText("made a deal");

  // Host Skip plays every step's timeout choice, all the way to the podium and back to the lobby.
  const tv = screen.getByTestId("lofty-screen");
  for (let i = 0; i < 400; i++) {
    const now = (await tv.getAttribute("data-phase"))!;
    if (now === "podium") break;
    await screen.getByTestId("host-skip").click();
    // Wait for this skip to arrive, or the next one could skip the podium too. (Doubles onto the Storm
    // Eye is two storm steps in a row, so an unchanged phase is no failure.)
    await expect(tv).not.toHaveAttribute("data-phase", now, { timeout: 1_000 }).catch(() => {});
  }
  await expect(screen.getByTestId("podium-place")).toHaveCount(3);
  await expect(cy.getByTestId("phone-podium")).toBeVisible();
  await shot(screen, "e2e-tv-podium");
  await screen.getByTestId("host-skip").click();
  await expect(screen.getByTestId("lobby-player")).toHaveCount(3);
  await expect(screen.getByRole("heading", { name: "Last game" })).toBeVisible();
});

test("the TV's 3D board falls back to the flat one when it can't load or loses its context", async ({ browser }) => {
  test.setTimeout(90_000);
  const { screen, code } = await hostScreen(browser);
  for (const name of ["Ana", "Ben"]) await joinPhone(browser, code, name);
  await chooseLofty(screen);
  const webgl = await screen.evaluate(() => Boolean(document.createElement("canvas").getContext("webgl2")));
  // A second screen whose 3D chunk never arrives.
  const offline = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  let blocked = 0;
  await offline.route(/Board3D/, (r) => {
    blocked++;
    return r.abort();
  });
  await offline.goto(`/room/${code}`);
  await offline.getByRole("button", { name: /screen/i }).click();
  await screen.getByTestId("start-game").click();

  await expect(offline.getByTestId("lofty-screen")).toHaveAttribute("data-phase", "roll");
  await expect(offline.getByTestId("board-flat")).toBeVisible();
  await expect(screen.getByTestId(webgl ? "board-3d" : "board-flat")).toBeVisible();
  if (webgl) {
    expect(blocked).toBeGreaterThan(0);
    const canvas = screen.getByTestId("board-3d").locator("canvas");
    await expect(canvas).toBeVisible();
    if (SHOTS) await screen.waitForTimeout(2_000);
    await shot(screen, "e2e-tv-3d");
    await canvas.evaluate((c: HTMLCanvasElement) => c.getContext("webgl2")!.getExtension("WEBGL_lose_context")!.loseContext());
    await expect(screen.getByTestId("board-flat")).toBeVisible();
    await expect(screen.getByTestId("board-3d")).toHaveCount(0);
  }
  await expect(screen.getByTestId("screen-turn")).toContainText("Ana");
});

test("phones only: two small phones get the board, big buttons and no page scroll", async ({ browser }) => {
  test.setTimeout(120_000);
  const small = { ...devices["Pixel 7"], viewport: { width: 375, height: 667 } };
  const host = await (await browser.newContext(small)).newPage();
  await host.goto("/");
  await host.getByTestId("host-phone").click();
  await host.getByTestId("name-input").fill("Host");
  await host.getByTestId("join-submit").click();
  await expect(host.getByTestId("phone-lobby")).toBeVisible();
  const code = new URL(host.url()).pathname.split("/").pop()!;
  const gia = await joinPhone(browser, code, "Gia", { viewport: { width: 375, height: 667 } });
  await chooseLofty(host);
  await host.getByTestId("start-game").click();

  const phones = [host, gia];
  await expect(host.getByTestId("phone-board")).toBeVisible();
  await expect(gia.getByTestId("turn-line")).toHaveText("Host is up next");
  for (const phase of ["roll", "offer", "auction"] as const) {
    const p = await playUntil(phones, phase);
    await expectNoPageScroll(p);
    await expectBigTargets(p);
    await shot(p, `e2e-phones-${phase}`);
  }

  // An iPhone SE with Safari's bars: every move, and an offer's buttons, are in view without scrolling.
  const tiny = { width: 375, height: 553 };
  for (const p of phones) await p.setViewportSize(tiny);
  const mover = await playUntil(phones, "move");
  await expect(mover.getByTestId("move-option").last()).toBeInViewport({ ratio: 1 });
  await shot(mover, "e2e-phones-move-tiny");
  const giver = await playUntil(phones, "roll");
  const taker = giver === host ? gia : host;
  await giver.getByTestId("tab-deals").click();
  await giver.getByTestId("deal-new").click();
  await giver.getByTestId("deal-partner").click();
  await giver.getByTestId("draft-give").getByTestId("coins-up").click();
  await giver.getByTestId("deal-send").click();
  await expect(giver.getByTestId("my-offer")).toBeVisible();
  // "Deal!" slides in right under the strip: a double tap there must not accept an offer nobody has read.
  await taker.getByTestId("deal-alert").dblclick();
  await expect(taker.getByTestId("deal-accept")).toBeInViewport({ ratio: 1 });
  await expect(taker.getByTestId("deal-accept")).toBeEnabled();
  await shot(taker, "e2e-phones-deal-tiny");
  await taker.getByTestId("deal-accept").click();
  await expect(giver.getByTestId("deal-news")).toBeVisible();
  for (const p of phones) await p.setViewportSize(small.viewport);

  for (const tab of ["deals", "board", "mine"]) {
    await gia.getByTestId(`tab-${tab}`).click();
    await expect(gia.getByTestId(`panel-${tab}`)).toBeVisible();
    await expectNoPageScroll(gia);
  }
});
