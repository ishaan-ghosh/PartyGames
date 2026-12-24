import { describe, expect, it } from "vitest";
import { BOARD } from "./board";
import { EVENTS, EVENT_KEYS } from "./events";
import { onPresence } from "./presence";
import { own, put, roll, start } from "./testkit";
import { land, onBid, onMove, onSkip, posOf } from "./turn";
import type { LoftyState } from "./types";

/** p1 stops on the Gust at space 4 and draws this event. */
function draw(key: string, setUp: (s: LoftyState) => void = () => {}, at = 4): LoftyState {
  const s = put(start({ n: 3 }), "p1", at);
  setUp(s);
  s.deck.push(key);
  return land(s, 1_000);
}

describe("the event deck", () => {
  it("has at least 14 events, each one short line", () => {
    expect(EVENT_KEYS.length).toBeGreaterThanOrEqual(14);
    for (const key of EVENT_KEYS) {
      expect(EVENTS[key]!.text.length).toBeLessThanOrEqual(110);
      expect(EVENTS[key]!.title.length).toBeLessThanOrEqual(24);
      expect(EVENTS[key]!.text).not.toMatch(/\n/);
    }
    expect(new Set(EVENT_KEYS.map((k) => EVENTS[k]!.text)).size).toBe(EVENT_KEYS.length);
  });

  it("is shuffled by the seed, dealt without repeats, and reshuffled when empty", () => {
    const s = start({ n: 2, seed: 1 });
    expect([...s.deck].sort()).toEqual([...EVENT_KEYS].sort());
    expect(start({ seed: 1 }).deck).toEqual(start({ seed: 1 }).deck);
    expect(start({ seed: 2 }).deck).not.toEqual(start({ seed: 1 }).deck);
    s.deck = [];
    land(put(s, "p1", 4), 0);
    expect(s.lastEvent).not.toBeNull();
    expect(s.deck).toHaveLength(EVENT_KEYS.length - 1);
  });

  it("tells everyone what was drawn", () => {
    const s = draw("umbrellas");
    expect(s.lastEvent).toMatchObject({ playerId: "p1", title: EVENTS.umbrellas!.title, text: EVENTS.umbrellas!.text });
    expect(s.log.some((e) => e.kind === "event" && e.who === "p1")).toBe(true);
  });
});

describe("events", () => {
  it("covers every event here", () => {
    const tested = [
      "tailwind", "headwind", "kettle", "birthday", "lunch", "stowaway", "crosswind", "nose", "doldrums", "umbrellas",
      "goose", "festival", "whales", "albatross", "underdog", "lasso", "moths", "forsale",
    ];
    expect([...EVENT_KEYS].sort()).toEqual(tested.sort());
  });

  it("tailwind: 3 spaces ahead, and you land there", () => {
    const s = draw("tailwind", (g) => own(g, "p2", [7]));
    expect(posOf(s, "p1")).toBe(7);
    expect(s.coins).toMatchObject({ p1: 470, p2: 530 });
    expect(draw("tailwind")).toMatchObject({ phase: "offer", lot: 7 });
  });

  it("headwind: 2 spaces back, and you land there", () => {
    const s = draw("headwind");
    expect(posOf(s, "p1")).toBe(2);
    expect(s).toMatchObject({ phase: "offer", lot: 2, coins: { p1: 500 } });
  });

  it("kettle: straight on to Home Harbor for 100 + 50", () => {
    const s = draw("kettle", undefined, 16);
    expect(posOf(s, "p1")).toBe(0);
    expect(s.travel.p1).toBe(24);
    expect(s.coins.p1).toBe(650);
  });

  it("birthday: everyone else pays you 15", () => {
    const s = draw("birthday", (g) => { g.coins.p3 = 5; g.lifelines = ["p3"]; });
    expect(s.coins).toEqual({ p1: 520, p2: 485, p3: 0 });
  });

  it("lunch: whoever has the most coins pays everyone else 10", () => {
    const s = draw("lunch", (g) => { g.coins.p2 = 900; });
    expect(s.coins).toEqual({ p1: 510, p2: 880, p3: 510 });
  });

  it("stowaway: a free lantern on your cheapest island with room, or 40 coins without one", () => {
    const s = draw("stowaway", (g) => { own(g, "p1", [5], 3); own(g, "p1", [6, 23]); });
    expect([s.lanterns[5], s.lanterns[6], s.lanterns[23]]).toEqual([3, 1, 0]);
    expect(s.coins.p1).toBe(500);
    expect(draw("stowaway").coins.p1).toBe(540);
  });

  it("crosswind: swaps places with the poorest other player, without landing", () => {
    const s = draw("crosswind", (g) => { put(g, "p2", 9); put(g, "p3", 22); g.coins.p3 = 100; });
    expect([posOf(s, "p1"), posOf(s, "p2"), posOf(s, "p3")]).toEqual([22, 9, 4]);
    expect(s.coins).toEqual({ p1: 500, p2: 500, p3: 100 });
    expect(s).toMatchObject({ phase: "roll", turn: 1 });
  });

  it("nose: the storm jumps to the most valuable owned island, or The Observatory", () => {
    expect(draw("nose", (g) => { own(g, "p2", [9], 3); own(g, "p3", [15]); }).storm).toBe(9); // 120 + 3 × 60 beats 200
    expect(draw("nose").storm).toBe(23);
  });

  it("doldrums: nobody pays fees until your next turn", () => {
    const s = draw("doldrums", (g) => own(g, "p3", [5]));
    expect(s).toMatchObject({ calm: "p1", turn: 1 });
    land(put(s, "p2", 5), 2_000);
    expect(s.coins).toMatchObject({ p2: 500, p3: 500 });
    land(put(s, "p3", 8), 3_000);
    onSkip(s, 3_000); // p3 owns an island, so there's a build step
    expect(s).toMatchObject({ round: 1, turn: 0, calm: null });
  });

  it("umbrellas: +60; goose: -40", () => {
    expect(draw("umbrellas").coins.p1).toBe(560);
    expect(draw("goose").coins.p1).toBe(460);
  });

  it("festival: everyone gets 20 for each lantern they own", () => {
    const s = draw("festival", (g) => { own(g, "p1", [1], 2); own(g, "p2", [5, 6], 3); });
    expect(s.coins).toEqual({ p1: 540, p2: 620, p3: 500 });
  });

  it("whales: everyone gets 25", () => {
    expect(draw("whales").coins).toEqual({ p1: 525, p2: 525, p3: 525 });
  });

  it("albatross: your next move can go anywhere", () => {
    const s = draw("albatross");
    expect(s.freeFlight).toEqual(["p1"]);
  });

  it("underdog: the player with the lowest net worth gets 80, even if that's you", () => {
    expect(draw("underdog", (g) => { g.coins.p2 = 100; }).coins.p2).toBe(180);
    expect(draw("underdog", (g) => { g.coins.p1 = 100; }).coins.p1).toBe(180);
  });

  it("lasso: you place the storm, then may build", () => {
    const s = draw("lasso", (g) => own(g, "p1", [5]));
    expect(s).toMatchObject({ phase: "storm", stormWhy: "event" });
    onSkip(s, 2_000);
    expect(s).toMatchObject({ phase: "build", storm: 12 });
  });

  it("moths: the island with the most lanterns loses one", () => {
    const s = draw("moths", (g) => { own(g, "p2", [5], 2); own(g, "p3", [21], 2); own(g, "p1", [1], 1); });
    expect([s.lanterns[1], s.lanterns[5], s.lanterns[21]]).toEqual([1, 2, 1]); // a tie goes to the pricier one
    expect(draw("moths").lanterns.every((n) => n === 0)).toBe(true);
  });

  it("forsale: a random unowned island goes to auction, or 50 coins when none is left", () => {
    const s = draw("forsale", (g) => own(g, "p2", [1, 2, 3]));
    expect(s.phase).toBe("auction");
    expect(s.lot! % 4).not.toBe(0);
    expect(s.owners[s.lot!]).toBeNull();
    for (const id of ["p1", "p2", "p3"]) onBid(s, id, s.lot!, id === "p3" ? 10 : 0, 2_000);
    expect(s.owners[s.lot!]).toBe("p3");
    const none = draw("forsale", (g) => own(g, "p2", BOARD.flatMap((x, i) => (x.kind === "island" ? [i] : []))));
    expect(none.coins.p1).toBe(550);
  });

  it("leave out kicked players", () => {
    const s = draw("birthday", (g) => onPresence(g, "p3", false, 500, "kicked"));
    expect(s.coins).toMatchObject({ p1: 515, p2: 485, p3: 500 });
    expect(draw("underdog", (g) => { g.coins.p3 = 0; onPresence(g, "p3", false, 500, "kicked"); }).coins.p3).toBe(0);
  });

  it("happen on a normal flight to a Gust", () => {
    const s = roll(start(), 1, 3, 1_000);
    s.deck.push("umbrellas");
    onMove(s, "p1", 4, 2_000);
    expect(s.coins.p1).toBe(560);
  });
});
