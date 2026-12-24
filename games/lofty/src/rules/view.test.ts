import { describe, expect, it } from "vitest";
import { AUCTION_MS, BUILD_MS, DROP_GRACE_MS, MOVE_MS, ROLL_MS } from "./constants";
import { onAccept, onDecline, onOffer } from "./deals";
import { EVENTS } from "./events";
import { onPresence } from "./presence";
import { TV, as, own, put, roll, start } from "./testkit";
import { land, onBid, onSkip, startAuction } from "./turn";
import type { LoftyView } from "./types";
import { podiumOf, view } from "./view";

const player = (v: LoftyView, id: string) => v.players.find((p) => p.id === id)!;

describe("what everyone sees", () => {
  it("the round, the turn, positions, coins, net worth, owners, lanterns, fees and the storm", () => {
    const s = own(put(start({ n: 3 }), "p2", 9), "p2", [5, 6], 1);
    const v = view(s, TV);
    expect(v).toMatchObject({ phase: "roll", paused: false, round: 1, rounds: 10, turnId: "p1", storm: 12, deadline: ROLL_MS, deadlineMs: ROLL_MS });
    expect(player(v, "p2")).toMatchObject({ coins: 500, worth: 500 + 90 + 45 + 100 + 50, pos: 9, connected: true, kicked: false, bid: false });
    expect(v.spaces).toHaveLength(24);
    expect(v.spaces[5]).toEqual({ owner: "p2", lanterns: 1, fee: 70 });
    expect(v.spaces[7]).toEqual({ owner: null, lanterns: 0, fee: 0 });
    expect(v.you).toBeNull();
  });

  it("the dice and where they lead, while choosing a move", () => {
    const s = roll(start(), 2, 5, 1_000);
    s.freeFlight = ["p1"];
    const v = view(s, as("p2"));
    expect(v).toMatchObject({ phase: "move", dice: [2, 5], anywhere: true, deadline: 1_000 + MOVE_MS, deadlineMs: MOVE_MS });
    expect(v.options.map((o) => o.to)).toEqual([2, 5, 7]);
    expect(view(start(), TV)).toMatchObject({ dice: null, options: [], anywhere: false });
  });

  it("the last event and the last 12 happenings, oldest first", () => {
    const s = start({ n: 2 });
    s.deck.push("umbrellas");
    land(put(s, "p1", 4), 0);
    expect(view(s, TV).lastEvent).toMatchObject({ playerId: "p1", title: EVENTS.umbrellas!.title });
    for (let i = 0; i < 40; i++) onSkip(s, i);
    const { log } = view(s, TV);
    expect(log).toHaveLength(12);
    expect(log.map((e) => e.id)).toEqual([...log.map((e) => e.id)].sort((a, b) => a - b));
  });

  it("the shorter deadline of an offline player on turn", () => {
    const s = start();
    onPresence(s, "p1", false, 2_000);
    expect(view(s, TV)).toMatchObject({ deadline: 2_000 + DROP_GRACE_MS, deadlineMs: 2_000 + DROP_GRACE_MS });
  });
});

describe("sealed bids", () => {
  it("everyone sees who has bid, nobody else sees how much until the auction closes", () => {
    const s = startAuction(start({ n: 3 }), 6, 0);
    onBid(s, "p2", 6, 137, 100);
    for (const viewer of [TV, as("p1"), as("p3"), as("late")]) {
      const v = view(s, viewer);
      expect(v.players.map((p) => p.bid)).toEqual([false, true, false]);
      expect(v).toMatchObject({ lot: 6, auction: null, deadline: AUCTION_MS });
      expect(JSON.stringify(v)).not.toContain("137");
    }
    expect(view(s, as("p2")).you!.bid).toBe(137);
    expect(view(s, as("p1")).you!.bid).toBeNull();
    onBid(s, "p1", 6, 0, 200);
    expect(view(s, as("p1")).you!.bid).toBe(0);
    onBid(s, "p3", 6, 20, 200);
    const open = view(s, TV);
    expect(open.auction).toMatchObject({ winnerId: "p2", price: 137, bids: [{ playerId: "p2", amount: 137 }, { playerId: "p3", amount: 20 }, { playerId: "p1", amount: 0 }] });
    expect(open.players.every((p) => !p.bid)).toBe(true);
  });
});

describe("offers", () => {
  it("are seen only by the two players in them", () => {
    const s = own(start({ n: 3 }), "p1", [1]);
    onOffer(s, "p1", { t: "offer", to: "p2", giveSpaces: [1], giveCoins: 0, getSpaces: [], getCoins: 377 }, 0);
    expect(view(s, as("p1")).you!.offer).toMatchObject({ to: "p2", getCoins: 377 });
    expect(view(s, as("p1")).you!.incoming).toEqual([]);
    expect(view(s, as("p2")).you!.incoming).toMatchObject([{ from: "p1", getCoins: 377 }]);
    for (const viewer of [TV, as("p3"), as("late")]) expect(JSON.stringify(view(s, viewer))).not.toContain("377");
    onDecline(s, "p2", s.deals[0]!.id);
    expect(view(s, as("p1")).you).toMatchObject({ offer: null, news: { outcome: "declined", otherId: "p2", mine: true } });
    for (const viewer of [TV, as("p3")]) expect(JSON.stringify(view(s, viewer))).not.toContain("declined");
  });

  it("leave no trace in what others see", () => {
    const quiet = start({ n: 3 });
    const busy = start({ n: 3 });
    onOffer(busy, "p1", { t: "offer", to: "p2", giveSpaces: [], giveCoins: 5, getSpaces: [], getCoins: 0 }, 0);
    onDecline(busy, "p2", busy.deals[0]!.id);
    for (const s of [quiet, busy]) land(put(s, "p1", 5), 100);
    expect(view(busy, as("p3"))).toEqual(view(quiet, as("p3")));
  });

  it("an accepted deal is public", () => {
    const s = own(start({ n: 3 }), "p1", [1]);
    onOffer(s, "p1", { t: "offer", to: "p2", giveSpaces: [1], giveCoins: 0, getSpaces: [], getCoins: 120 }, 0);
    onAccept(s, "p2", s.deals[0]!.id, 100);
    expect(view(s, TV).log.at(-1)!.text).toBe("Deal! P1 trades Fernrest for P2's 120 coins");
  });
});

describe("what never leaves the server", () => {
  it("the event deck, its order, the seed, raw bids and raw offers", () => {
    const s = startAuction(start({ n: 3, seed: 987_654_321 }), 6, 0);
    onBid(s, "p2", 6, 40, 100);
    for (const viewer of [TV, as("p1"), as("p2"), as("late")]) {
      const v = view(s, viewer);
      for (const key of ["deck", "seed", "bids", "deals", "dealNews", "lifelines"]) expect(Object.keys(v)).not.toContain(key);
      const json = JSON.stringify(v);
      expect(json).not.toContain(String(s.seed));
      for (const key of s.deck) expect(json).not.toContain(EVENTS[key]!.title);
    }
  });

  it("a spectator gets exactly the TV's view", () => {
    const s = land(put(start(), "p1", 5), 0);
    expect(view(s, as("late"))).toEqual(view(s, TV));
  });
});

describe("a player's own part", () => {
  it("lists what they can build, with this turn's price", () => {
    const s = own(start(), "p1", [5, 23]);
    s.lanterns[5] = 3;
    land(put(s, "p1", 12), 0);
    expect(view(s, as("p1"))).toMatchObject({ phase: "build", halfPrice: true, deadline: BUILD_MS, you: { builds: [{ space: 23, cost: 90 }] } });
    expect(view(s, as("p2")).you!.builds).toEqual([]);
    expect(view(start(), as("p1")).you!.builds).toEqual([]);
  });

  it("is gone for a kicked player", () => {
    const s = start({ n: 3 });
    onPresence(s, "p3", false, 100, "kicked");
    expect(view(s, as("p3")).you).toBeNull();
    expect(player(view(s, TV), "p3")).toMatchObject({ kicked: true, connected: false });
  });
});

describe("the podium", () => {
  it("ranks by net worth, equal scores sharing a place, without kicked players", () => {
    const s = start({ n: 5 });
    own(s, "p3", [23]);
    s.coins = { p1: 400, p2: 700, p3: 350, p4: 700, p5: 9_999 };
    onPresence(s, "p5", false, 100, "kicked");
    expect(podiumOf(s)).toEqual([
      { playerId: "p2", place: 1, score: 700 },
      { playerId: "p3", place: 1, score: 700 },
      { playerId: "p4", place: 1, score: 700 },
      { playerId: "p1", place: 4, score: 400 },
    ]);
    s.round = 9;
    s.turn = 3;
    land(put(s, "p4", 8), 1_000);
    const v = view(s, TV);
    expect(v).toMatchObject({ phase: "podium", turnId: "", lot: null, round: 10 });
    expect(v.podium).toHaveLength(4);
  });
});
