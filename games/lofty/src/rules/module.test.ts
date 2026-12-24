import { describe, expect, it } from "vitest";
import { ROLL_MS } from "./constants";
import { lofty } from "./index";
import { players, rigDice, start } from "./testkit";

describe("the Lofty module", () => {
  it("has its name, tagline, player range, accent and default settings", () => {
    expect(lofty.id).toBe("lofty");
    expect(lofty.meta).toEqual({ name: "Lofty", tagline: "Buy the sky. Mind the storm.", minPlayers: 2, maxPlayers: 12, accent: "#3fb8c4" });
    expect(lofty.defaultSettings).toEqual({ rounds: 10, pace: "relaxed" });
    expect(lofty.content).toBeUndefined();
  });

  it("sets up deterministically from the seed", () => {
    const make = (seed: number) => lofty.setup(players(4), lofty.defaultSettings, seed, 0);
    expect(make(7)).toEqual(make(7));
    expect(make(8).deck).not.toEqual(make(7).deck);
    expect(lofty.isOver(make(7))).toBe(false);
  });

  it("plays a turn through its actions", () => {
    let s = rigDice(start({ n: 2 }), 2, 5);
    s = lofty.onAction(s, "p1", { t: "roll" }, 100).state;
    s = lofty.onAction(s, "p1", { t: "move", to: 5 }, 200).state;
    expect(s).toMatchObject({ phase: "offer", lot: 5 });
    s = lofty.onAction(s, "p1", { t: "buy" }, 300).state;
    expect(s).toMatchObject({ phase: "build", coins: { p1: 410 } });
    s = lofty.onAction(s, "p1", { t: "build", space: 5 }, 400).state;
    expect(s).toMatchObject({ phase: "roll", turn: 1, coins: { p1: 365 } });
    expect(lofty.onAction(s, "p1", { t: "roll" }, 500)).toMatchObject({ rejected: "not_your_turn", quiet: true });
  });

  it("catches up due timers before an action, so a late bid doesn't count", () => {
    let s = rigDice(start({ n: 2 }), 2, 5);
    for (const a of [{ t: "roll" }, { t: "move", to: 5 }, { t: "pass" }] as const) s = lofty.onAction(s, "p1", a, 100).state;
    s = lofty.onAction(s, "p1", { t: "bid", lot: 5, amount: 20 }, 200).state;
    const deadline = lofty.nextTimerAt(s)!;
    const r = lofty.onAction(s, "p2", { t: "bid", lot: 5, amount: 400 }, deadline + 1);
    expect(r).toMatchObject({ rejected: "wrong_phase", quiet: false }); // time moved the game on: rebroadcast
    expect(r.state).toMatchObject({ phase: "bids", auction: { winnerId: "p1", price: 20 }, coins: { p2: 500 } });
  });

  it("a roll that arrives after the automatic one is refused", () => {
    const r = lofty.onAction(rigDice(start(), 1, 2), "p1", { t: "roll" }, ROLL_MS + 3);
    expect(r).toMatchObject({ rejected: "wrong_phase", quiet: false, state: { phase: "move" } });
  });

  it("reports results by net worth, without kicked players", () => {
    let s = start({ n: 3 });
    s.coins = { p1: 100, p2: 900, p3: 5_000 };
    s = lofty.onPresence(s, "p3", false, 0, "kicked");
    expect(lofty.results(s)).toEqual([{ playerId: "p2", name: "P2", score: 900 }, { playerId: "p1", name: "P1", score: 100 }]);
  });

  it("keeps the state plain data, so a save and restore changes nothing", () => {
    let s = rigDice(start({ n: 3 }), 2, 5);
    s = lofty.onAction(s, "p1", { t: "roll" }, 100).state;
    s = lofty.onAction(s, "p2", { t: "offer", to: "p1", giveSpaces: [], giveCoins: 5, getSpaces: [], getCoins: 0 }, 150).state;
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
    expect(structuredClone(s)).toEqual(s);
  });
});
