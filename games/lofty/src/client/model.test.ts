import { describe, expect, it } from "vitest";
import { startAuction } from "../rules/turn";
import { TV, as, own, roll, start } from "../rules/testkit";
import type { LoftyState, LoftyView } from "../rules/types";
import { view } from "../rules/view";
import {
  EMPTY_DRAFT, bidSteps, clampBid, dealLine, draftAction, draftProblem, feeCharged, mySets, myDecision, newsLine, pruneDraft,
  soundCues, soundSnap, standings, stepCoins, stopInfo, timerFor, toggleSpace, turnLine, upgradeLine,
} from "./model";

const v = (s: LoftyState, id?: string): LoftyView => view(s, id ? as(id) : TV);

describe("what a stop means for a player", () => {
  const s = own(own(start({ n: 3 }), "p2", [5], 1), "p1", [9]);
  it("names the owner and the fee", () => {
    expect(stopInfo(v(s), 5, "p1")).toEqual({ kind: "theirs", name: "Rivet Row", detail: "P2's: pay 45" });
    expect(stopInfo(v(s), 9, "p1")).toEqual({ kind: "mine", name: "Featherbed", detail: "Yours" });
    expect(stopInfo(v(s), 6, "p1")).toEqual({ kind: "free", name: "Steamhouse", detail: "For sale: 100" });
    expect(stopInfo(v(s), 12, "p1")).toMatchObject({ kind: "special", name: "Lantern Market" });
  });

  it("says when no fee is due", () => {
    const stormy = own(start(), "p2", [5]);
    stormy.storm = 5;
    expect(feeCharged(v(stormy), 5)).toBe(0);
    expect(stopInfo(v(stormy), 5, "p1").detail).toBe("P2's: free, under the storm");
    const calm = own(start(), "p2", [5]);
    calm.calm = "p3";
    expect(stopInfo(v(calm), 5, "p1").detail).toBe("P2's: free for now");
  });

  it("says when it can't be bought", () => {
    const poor = start();
    poor.coins.p1 = 40;
    expect(stopInfo(v(poor), 6, "p1").detail).toBe("100: goes to auction");
  });
});

describe("whose decision it is", () => {
  it("is the player on turn's, except in an auction, where it's everyone's until they bid", () => {
    const s = start();
    expect(myDecision(v(s, "p1"), "p1")).toBe(true);
    expect(myDecision(v(s, "p2"), "p2")).toBe(false);
    startAuction(s, 6, 0);
    expect(myDecision(v(s, "p2"), "p2")).toBe(true);
    s.bids.p2 = 0;
    expect(myDecision(v(s, "p2"), "p2")).toBe(false);
    expect(myDecision(v(s), "tv")).toBe(false);
  });

  it("describes the wait for everyone else", () => {
    const s = start();
    expect(turnLine(v(s))).toBe("P1 is up next");
    expect(turnLine(v(roll(s, 3, 3)))).toBe("P1 rolled 3 and 3");
  });
});

describe("the countdown", () => {
  it("runs during decisions only", () => {
    const s = start();
    expect(timerFor(v(s))).toEqual({ endsAt: 15_000, totalMs: 15_000 });
    s.phase = "bids";
    expect(timerFor(v(s))).toBeNull();
    s.phase = "paused";
    s.phaseEndsAt = null;
    expect(timerFor(v(s))).toBeNull();
  });
});

describe("standings", () => {
  it("go by net worth, without kicked players", () => {
    const s = own(start({ n: 4 }), "p3", [23]);
    s.coins.p4 = 9_999;
    s.kicked = ["p4"];
    expect(standings(v(s)).map((r) => [r.player.id, r.islands])).toEqual([["p3", 1], ["p1", 0], ["p2", 0]]);
  });

  it("list a player's islands by archipelago", () => {
    const s = own(own(start(), "p1", [5, 7], 1), "p1", [21]);
    expect(mySets(v(s), "p1").map((g) => [g.name, g.spaces, g.fee])).toEqual([["Copperkettle", [5, 7], [70, 85]], ["Starfall", [21], [70]]]);
  });
});

describe("an upgrade", () => {
  it("says what it does to the fee", () => {
    const s = own(start(), "p1", [5, 6], 1); // Rivet Row: 90, two of the set
    expect(upgradeLine(v(s), 5)).toBe("Fee goes from 70 to 120");
  });
});

describe("the bid stepper", () => {
  it("skips 1 to 9, stops at 0 and at all your coins", () => {
    expect(clampBid(5, 500)).toBe(10);
    expect(clampBid(-10, 500)).toBe(0);
    expect(clampBid(700, 505)).toBe(505);
    expect(clampBid(10, 5)).toBe(0);
    expect(bidSteps(0, 500)).toEqual({ down: 0, up: 10, more: 50, all: 500 });
    expect(bidSteps(10, 500)).toEqual({ down: 0, up: 20, more: 60, all: 500 });
    expect(bidSteps(495, 505)).toEqual({ down: 485, up: 505, more: 505, all: 505 });
    expect(bidSteps(0, 7)).toEqual({ down: 0, up: 0, more: 0, all: 0 });
  });
});

describe("a deal draft", () => {
  const s = own(own(start(), "p1", [1, 2]), "p2", [5]);
  it("starts empty and builds an offer", () => {
    expect(draftAction(EMPTY_DRAFT)).toBeNull();
    let d = { ...EMPTY_DRAFT, to: "p2" };
    expect(draftProblem(d)).toBe("Add something first");
    d = { ...d, give: toggleSpace(d.give, 2), getCoins: 40 };
    expect(draftProblem(d)).toBeNull();
    expect(draftAction(d)).toEqual({ t: "offer", to: "p2", giveSpaces: [2], giveCoins: 0, getSpaces: [], getCoins: 40 });
    expect(toggleSpace([2, 5], 2)).toEqual([5]);
  });

  it("drops what the players no longer have", () => {
    const d = { to: "p2", give: [1, 5], get: [5, 2], giveCoins: 900, getCoins: 20 };
    expect(pruneDraft(d, v(s, "p1"), "p1")).toEqual({ to: "p2", give: [1], get: [5], giveCoins: 500, getCoins: 20 });
    s.kicked = ["p2"];
    expect(pruneDraft(d, v(s, "p1"), "p1")).toEqual({ ...EMPTY_DRAFT, give: [1], giveCoins: 500 });
  });

  it("steps coins between 0 and what there is", () => {
    expect([stepCoins(0, -10, 100), stepCoins(95, 10, 100), stepCoins(20, 50, 500)]).toEqual([0, 100, 70]);
  });

  it("reads back in plain words", () => {
    expect(dealLine([1, 5], 30)).toBe("Fernrest, Rivet Row and 30 coins");
    expect(dealLine([5], 0)).toBe("Rivet Row");
    expect(dealLine([], 0)).toBe("nothing");
    expect(newsLine({ id: 1, outcome: "declined", otherId: "p2", mine: true }, "Ben")).toBe("Ben said no to your offer.");
    expect(newsLine({ id: 1, outcome: "accepted", otherId: "p2", mine: false }, "Ben")).toBe("You made a deal with Ben.");
    expect(newsLine({ id: 1, outcome: "void", otherId: "p2", mine: false }, "Ben")).toBe("Ben's offer fell through.");
  });
});

describe("sound cues", () => {
  const cue = (change: (s: LoftyState) => void) => {
    const s = start();
    const before = soundSnap(v(s));
    change(s);
    return soundCues(before, soundSnap(v(s)));
  };
  const say = (s: LoftyState, kind: LoftyState["log"][number]["kind"]) => s.log.push({ id: s.nextId++, kind, text: "" });

  it("card on a purchase, pop on a fee, turnEnd when the storm moves, fanfare on the podium", () => {
    expect(cue((s) => say(s, "buy"))).toEqual(["card"]);
    expect(cue((s) => say(s, "auction"))).toEqual(["card"]);
    expect(cue((s) => say(s, "fee"))).toEqual(["pop"]);
    expect(cue((s) => { s.storm = 3; })).toEqual(["turnEnd"]);
    expect(cue((s) => { s.phase = "podium"; })).toEqual(["fanfare"]);
    expect(cue((s) => say(s, "move"))).toEqual([]);
  });

  it("only for what's new", () => {
    const s = start();
    say(s, "fee");
    expect(soundCues(soundSnap(v(s)), soundSnap(v(s)))).toEqual([]);
  });
});
