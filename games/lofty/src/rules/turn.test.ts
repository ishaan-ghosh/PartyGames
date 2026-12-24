import { describe, expect, it } from "vitest";
import { BUILD_MS, DROP_GRACE_MS, MOVE_MS, OFFER_MS, OFFLINE_MS, PODIUM_MS, ROLL_MS, STORM_MS } from "./constants";
import { onPresence } from "./presence";
import { land, moveOptions, nextTimerAt, onBuild, onBuy, onDone, onMove, onPass, onRoll, onSkip, onStorm, onTimer, posOf } from "./turn";
import { logKinds, own, put, rigDice, roll, start } from "./testkit";
import type { LoftyState } from "./types";

/** Ends the current turn from any point by applying timeouts (bids 0 in auctions). */
function finishTurn(s: LoftyState, now: number): LoftyState {
  const { turn, round } = s;
  for (let i = 0; i < 12 && s.turn === turn && s.round === round && s.phase !== "podium"; i++) onSkip(s, now);
  return s;
}

describe("setup", () => {
  it("starts everyone at Home Harbor with 500 coins, the storm on the Lantern Market, and the first player rolling", () => {
    const s = start({ n: 4 });
    expect(s.players.map((p) => [posOf(s, p.id), s.coins[p.id]])).toEqual(Array.from({ length: 4 }, () => [0, 500]));
    expect(s).toMatchObject({ storm: 12, round: 0, turn: 0, phase: "roll", phaseEndsAt: ROLL_MS });
    expect(s.owners.every((o) => o === null)).toBe(true);
  });
});

describe("roll and move", () => {
  it("only the player on turn rolls, once; the options are the first die, the second and the sum", () => {
    const s = start();
    expect(onRoll(s, "p2", 0)).toMatchObject({ rejected: "not_your_turn", quiet: true });
    roll(s, 2, 5, 1_000);
    expect(s).toMatchObject({ phase: "move", dice: [2, 5], phaseEndsAt: 1_000 + MOVE_MS });
    expect(moveOptions(s)).toEqual([{ by: "first", steps: 2, to: 2 }, { by: "second", steps: 5, to: 5 }, { by: "sum", steps: 7, to: 7 }]);
    expect(onRoll(s, "p1", 1_100).rejected).toBe("wrong_phase");
  });

  it("flies to a chosen option and refuses any other space", () => {
    const s = roll(start(), 2, 5);
    expect(onMove(s, "p1", 3, 2_000)).toMatchObject({ rejected: "bad_move", quiet: true });
    expect(onMove(s, "p2", 5, 2_000).rejected).toBe("not_your_turn");
    onMove(s, "p1", 5, 2_000);
    expect(posOf(s, "p1")).toBe(5);
    expect(s).toMatchObject({ phase: "offer", lot: 5, phaseEndsAt: 2_000 + OFFER_MS });
  });

  it("rolls by itself after 15 s and flies the sum after 20 s more", () => {
    const s = rigDice(start(), 2, 5);
    expect(nextTimerAt(s)).toBe(ROLL_MS);
    onTimer(s, ROLL_MS - 1);
    expect(s.phase).toBe("roll");
    onTimer(s, ROLL_MS);
    expect(s).toMatchObject({ phase: "move", dice: [2, 5] });
    onTimer(s, ROLL_MS + MOVE_MS);
    expect(posOf(s, "p1")).toBe(7);
    expect(s.phase).toBe("offer");
  });

  it("pays 100 for passing Home Harbor, and 100 + 50 for stopping there", () => {
    const passing = roll(put(start(), "p1", 22), 1, 4);
    onMove(passing, "p1", 3, 2_000); // 22 + 5
    expect(passing.coins.p1).toBe(600);
    const stopping = roll(put(start(), "p1", 22), 2, 5);
    onMove(stopping, "p1", 0, 2_000);
    expect(stopping.coins.p1).toBe(650);
    const short = roll(put(start(), "p1", 22), 1, 5);
    onMove(short, "p1", 23, 2_000);
    expect(short.coins.p1).toBe(500);
  });
});

describe("landing", () => {
  it("offers an unowned island: buying pays its price and takes it", () => {
    const s = land(put(start(), "p1", 23), 0);
    expect(s).toMatchObject({ phase: "offer", lot: 23 });
    expect(onBuy(s, "p2", 100).rejected).toBe("not_your_turn");
    onBuy(s, "p1", 100);
    expect(s.owners[23]).toBe("p1");
    expect(s.coins.p1).toBe(150);
    expect(logKinds(s)).toContain("buy");
    expect(s.turn).toBe(1); // 150 can't pay for a 175 lantern: no build step
  });

  it("sends it to auction on Pass, on timeout, or when the lander can't afford it", () => {
    const passed = land(put(start(), "p1", 23), 0);
    onPass(passed, "p1", 100);
    expect(passed).toMatchObject({ phase: "auction", lot: 23 });
    const late = land(put(start(), "p1", 23), 0);
    onTimer(late, OFFER_MS);
    expect(late.phase).toBe("auction");
    const poor = put(start(), "p1", 23);
    poor.coins.p1 = 349;
    expect(land(poor, 0)).toMatchObject({ phase: "auction", lot: 23 });
  });

  it("refuses to buy with coins that a deal has since spent", () => {
    const s = land(put(start(), "p1", 23), 0);
    s.coins.p1 = 300;
    expect(onBuy(s, "p1", 100)).toMatchObject({ rejected: "cant_afford", quiet: true });
  });

  it("pays the fee on someone else's island, with lanterns and set counted", () => {
    const s = own(start(), "p2", [5, 6], 1); // Rivet Row: 90 × 0.25 × 2 × 1.5 = 67.5 → 70
    land(put(s, "p1", 5), 0);
    expect(s.coins).toMatchObject({ p1: 430, p2: 570 });
    expect(s.log.find((e) => e.kind === "fee")).toMatchObject({ who: "p1", space: 5 });
  });

  it("charges nothing under the storm, or while an event has stopped fees", () => {
    const stormy = own(start(), "p2", [5]);
    stormy.storm = 5;
    land(put(stormy, "p1", 5), 0);
    expect(stormy.coins).toMatchObject({ p1: 500, p2: 500 });
    expect(logKinds(stormy)).toContain("nofee");
    const calm = own(start(), "p2", [5]);
    calm.calm = "p3";
    land(put(calm, "p1", 5), 0);
    expect(calm.coins).toMatchObject({ p1: 500, p2: 500 });
  });

  it("costs nothing on your own island, and goes to the build step", () => {
    const s = own(start(), "p1", [5]);
    land(put(s, "p1", 5), 0);
    expect(s).toMatchObject({ phase: "build", coins: { p1: 500 } });
  });

  it("the Skyport lets the next move go to any other space, once, forward around the ring", () => {
    const s = start({ n: 2 });
    land(put(s, "p1", 8), 0);
    expect(s.freeFlight).toEqual(["p1"]);
    finishTurn(s, 1_000); // p2
    expect(s.turn).toBe(0);
    roll(s, 1, 2, 2_000);
    expect(onMove(s, "p1", 8, 3_000).rejected).toBe("bad_move"); // where it already is
    onMove(s, "p1", 5, 3_000); // 21 forward: past Home Harbor
    expect(posOf(s, "p1")).toBe(5);
    expect(s.travel.p1).toBe(29);
    expect(s.coins.p1).toBe(600);
    expect(s.freeFlight).toEqual([]);
  });

  it("the free flight is used up by a normal move too, and a timeout still flies the sum", () => {
    const s = start({ n: 2 });
    s.freeFlight = ["p1"];
    put(s, "p1", 8);
    roll(s, 1, 2, 1_000);
    onTimer(s, 1_000 + MOVE_MS);
    expect(posOf(s, "p1")).toBe(11);
    expect(s.freeFlight).toEqual([]);
  });

  it("the Lantern Market halves this turn's upgrade", () => {
    const s = own(start(), "p1", [23]);
    land(put(s, "p1", 12), 0);
    expect(s).toMatchObject({ phase: "build", halfPrice: true });
    onBuild(s, "p1", 23, 100);
    expect(s.lanterns[23]).toBe(1);
    expect(s.coins.p1).toBe(500 - 90); // half of 175, to the nearest 5
    expect(s.halfPrice).toBe(false); // the next turn pays full price
  });
});

describe("build", () => {
  const ready = () => land(put(own(start(), "p1", [5, 23]), "p1", 5), 0);

  it("adds one lantern to one of your islands, then ends the turn", () => {
    const s = ready();
    expect(onBuild(s, "p2", 5, 100).rejected).toBe("not_your_turn");
    expect(onBuild(s, "p1", 6, 100).rejected).toBe("not_yours");
    onBuild(s, "p1", 23, 100);
    expect(s.lanterns[23]).toBe(1);
    expect(s.coins.p1).toBe(325);
    expect(s).toMatchObject({ turn: 1, phase: "roll" });
  });

  it("stops at 3 lanterns and at what you can pay", () => {
    const s = ready();
    s.lanterns[5] = 3;
    expect(onBuild(s, "p1", 5, 100).rejected).toBe("full");
    s.coins.p1 = 174;
    expect(onBuild(s, "p1", 23, 100).rejected).toBe("cant_afford");
    expect(s.lanterns[23]).toBe(0);
  });

  it("ends the turn on Done or timeout", () => {
    const s = ready();
    onDone(s, "p1", 100);
    expect(s).toMatchObject({ turn: 1, phase: "roll" });
    const t = ready();
    expect(nextTimerAt(t)).toBe(BUILD_MS);
    onTimer(t, BUILD_MS);
    expect(t).toMatchObject({ turn: 1, phase: "roll", coins: { p1: 500 } });
  });

  it("is skipped with nothing to build on, or nothing affordable", () => {
    expect(land(put(start(), "p1", 8), 0)).toMatchObject({ turn: 1, phase: "roll" });
    const full = own(start(), "p1", [5], 3);
    expect(land(put(full, "p1", 8), 0).turn).toBe(1);
    const poor = own(start(), "p1", [23]);
    poor.coins.p1 = 100;
    expect(land(put(poor, "p1", 8), 0).turn).toBe(1);
  });
});

describe("the storm", () => {
  it("doubles let you move it after flying and before landing, so it can cover the island you're on", () => {
    const s = own(start(), "p2", [6]);
    roll(s, 3, 3, 1_000);
    expect(moveOptions(s)).toEqual([{ by: "first", steps: 3, to: 3 }, { by: "sum", steps: 6, to: 6 }]);
    onMove(s, "p1", 6, 2_000);
    expect(s).toMatchObject({ phase: "storm", stormWhy: "doubles", phaseEndsAt: 2_000 + STORM_MS, coins: { p1: 500 } });
    expect(onStorm(s, "p2", 6, 2_100).rejected).toBe("not_your_turn");
    onStorm(s, "p1", 6, 2_500);
    expect(s).toMatchObject({ storm: 6, coins: { p1: 500, p2: 500 }, turn: 1 });
  });

  it("a doubles timeout leaves it, and the landing follows", () => {
    const s = own(start(), "p2", [6]);
    roll(s, 3, 3, 1_000);
    onMove(s, "p1", 6, 2_000);
    onTimer(s, 2_000 + STORM_MS);
    expect(s).toMatchObject({ storm: 12, coins: { p1: 475, p2: 525 } });
  });

  it("the Storm Eye lets you move it anywhere; then you may build", () => {
    const s = own(start(), "p1", [23]);
    land(put(s, "p1", 20), 0);
    expect(s).toMatchObject({ phase: "storm", stormWhy: "eye" });
    onStorm(s, "p1", 0, 1_000);
    expect(s).toMatchObject({ storm: 0, phase: "build" });
    expect(logKinds(s)).toContain("storm");
  });

  it("placing it where it already is leaves it, without a log line", () => {
    const s = land(put(start(), "p1", 20), 0);
    onStorm(s, "p1", 12, 1_000);
    expect(s).toMatchObject({ storm: 12, turn: 1 });
    expect(logKinds(s)).not.toContain("storm");
  });

  it("drifts 1 to 3 spaces forward after each full round, wrapping around", () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 40; seed++) {
      const s = start({ n: 2, seed });
      s.storm = 23;
      s.turn = 1;
      land(put(s, "p2", 8), 0); // nothing to build: the round ends
      expect(s).toMatchObject({ round: 1, turn: 0, phase: "roll" });
      seen.add(s.storm);
    }
    expect([...seen].sort()).toEqual([0, 1, 2]);
  });

  it("doesn't drift between turns of the same round", () => {
    const s = start({ n: 3 });
    land(put(s, "p1", 8), 0);
    expect(s).toMatchObject({ round: 0, turn: 1, storm: 12 });
  });
});

describe("pace", () => {
  it("quick halves every decision timer, but not the podium", () => {
    const s = rigDice(start({ settings: { pace: "quick" } }), 2, 5);
    expect(s.phaseEndsAt).toBe(ROLL_MS / 2);
    onTimer(s, ROLL_MS / 2);
    expect(s.phaseEndsAt! - s.phaseStartedAt).toBe(MOVE_MS / 2);
  });
});

describe("the end", () => {
  it("goes to a 12 s podium after the last round, then is over", () => {
    const s = start({ n: 2, settings: { rounds: 6 } });
    s.round = 5;
    s.turn = 1;
    land(put(s, "p2", 8), 1_000);
    expect(s).toMatchObject({ phase: "podium", phaseEndsAt: 1_000 + PODIUM_MS });
    onTimer(s, 1_000 + PODIUM_MS);
    expect(s.phase).toBe("over");
    expect(nextTimerAt(s)).toBeNull();
  });
});

describe("host Skip", () => {
  it("applies the current step's timeout choice at once", () => {
    const s = rigDice(start(), 2, 5);
    onSkip(s, 100);
    expect(s).toMatchObject({ phase: "move", dice: [2, 5] });
    onSkip(s, 200);
    expect(posOf(s, "p1")).toBe(7);
    expect(s.phase).toBe("offer");
    onSkip(s, 300);
    expect(s.phase).toBe("auction");
    onSkip(s, 400);
    expect(s).toMatchObject({ phase: "bids", owners: expect.arrayContaining([null]) });
    onSkip(s, 500);
    expect(s).toMatchObject({ turn: 1, phase: "roll" });
  });

  it("leaves the storm where it is, ends a build, and ends the podium", () => {
    const eye = land(put(start(), "p1", 20), 0);
    onSkip(eye, 100);
    expect(eye).toMatchObject({ storm: 12, turn: 1 });
    const build = land(put(own(start(), "p1", [5]), "p1", 5), 0);
    onSkip(build, 100);
    expect(build).toMatchObject({ turn: 1, lanterns: expect.not.arrayContaining([1]) });
    const end = start({ n: 2 });
    end.phase = "podium";
    onSkip(end, 100);
    expect(end.phase).toBe("over");
  });

  it("does nothing while paused", () => {
    const s = start({ n: 2 });
    onPresence(s, "p2", false, 100);
    land(put(s, "p1", 8), 200);
    expect(s.phase).toBe("paused");
    onSkip(s, 300);
    expect(s.phase).toBe("paused");
  });
});

describe("an offline player on turn", () => {
  it("gets 10 s from the drop, then 4 s per decision and the timeout choice", () => {
    const s = rigDice(start(), 2, 5);
    onPresence(s, "p1", false, 2_000);
    expect(nextTimerAt(s)).toBe(2_000 + DROP_GRACE_MS);
    onTimer(s, 12_000);
    expect(s.phase).toBe("move");
    expect(nextTimerAt(s)).toBe(12_000 + OFFLINE_MS);
    onTimer(s, 16_000);
    expect(posOf(s, "p1")).toBe(7);
    onTimer(s, 20_000);
    expect(s).toMatchObject({ phase: "auction", lot: 7 });
  });

  it("still has the choice after a reconnect that took a few seconds, also right after a new decision began", () => {
    const s = rigDice(start(), 2, 5);
    onPresence(s, "p1", false, 2_000);
    onPresence(s, "p1", true, 8_000);
    expect(s.phase).toBe("roll");
    const t = land(put(start(), "p1", 5), 3_000);
    expect(t.phase).toBe("offer");
    t.offlineSince.p1 = 2_500; // dropped just before landing
    t.connected.p1 = false;
    expect(nextTimerAt(t)).toBe(2_500 + DROP_GRACE_MS);
  });

  it("never waits longer than the normal timer, and gets it back on reconnecting", () => {
    const s = start();
    onPresence(s, "p1", false, ROLL_MS - 1_000);
    expect(nextTimerAt(s)).toBe(ROLL_MS);
    onPresence(s, "p1", true, ROLL_MS - 500);
    expect(nextTimerAt(s)).toBe(ROLL_MS);
    const t = start();
    onPresence(t, "p1", false, 1_000);
    onPresence(t, "p1", true, 2_000);
    expect(nextTimerAt(t)).toBe(ROLL_MS);
  });
});
