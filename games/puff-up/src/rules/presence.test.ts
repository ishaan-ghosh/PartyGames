import { describe, expect, it } from "vitest";
import { AWAY_MS, MIN_LEFT_MS, READY_MS } from "./constants";
import { onPresence } from "./presence";
import { nextTimerAt, onAnswer, onSkip, onTimer } from "./round";
import { burnOut, puffing, say, setFuse, start, T0, T1, vote } from "./testkit";
import type { PuffState } from "./types";

describe("the player it faces goes offline", () => {
  it("the puffer moves on after 3 s, to the next connected player", () => {
    const s = puffing();
    onPresence(s, "p2", false, T1);
    onPresence(s, "p1", false, T1 + 1_000);
    expect(nextTimerAt(s)).toBe(T1 + 1_000 + AWAY_MS);
    onTimer(s, T1 + 3_999);
    expect(s.holderId).toBe("p1");
    onTimer(s, T1 + 4_000);
    expect(s.holderId).toBe("p3");
  });

  it("keeps the turn if they are back in time", () => {
    const s = puffing();
    onPresence(s, "p1", false, T1);
    onPresence(s, "p1", true, T1 + 2_900);
    onTimer(s, T1 + 4_000);
    expect(s.holderId).toBe("p1");
    say(s, "cat", T1 + 4_000);
  });

  it("nobody is spiked by a pop in that window", () => {
    const s = puffing({ left: 10_000 });
    s.scores.p1 = 4;
    onPresence(s, "p1", false, T1 + 8_000);
    burnOut(s);
    expect(s).toMatchObject({ phase: "pop", popped: 1, spikedId: null, lost: 0 });
    expect(s.scores.p1).toBe(4);
    onTimer(s, s.phaseEndsAt!);
    expect(s.phase).toBe("ready");
    expect(s.holderId).not.toBe("p1");
    expect(s.holderId).toBe(s.order.find((id) => id !== "p1"));
  });

  it("the next player still gets 1.5 s", () => {
    const s = puffing();
    onPresence(s, "p1", false, T1);
    setFuse(s, T1, AWAY_MS + 50);
    onTimer(s, T1 + AWAY_MS);
    expect(s.holderId).toBe("p2");
    expect(s.fuse!.popAt).toBe(T1 + AWAY_MS + MIN_LEFT_MS);
  });

  it("also moves on during ready", () => {
    const s = start();
    const first = s.holderId!;
    onPresence(s, first, false, T0);
    onTimer(s, T0 + AWAY_MS);
    expect(s).toMatchObject({ phase: "ready", holderId: s.order[1] });
  });

  it("waits for someone to come back if nobody is connected", () => {
    const s = puffing({ n: 2 });
    onPresence(s, "p2", false, T1);
    onPresence(s, "p1", false, T1);
    onTimer(s, T1 + 6_000);
    expect(s.holderId).toBe("p1");
    // Not a timer that is due for ever.
    expect(nextTimerAt(s)).toBeGreaterThan(T1 + 6_000);
    onPresence(s, "p2", true, T1 + 7_000);
    expect(s.holderId).toBe("p2");
  });
});

describe("turn passing", () => {
  it("skips offline players", () => {
    const s = puffing();
    onPresence(s, "p2", false, T1);
    say(s, "cat", T1);
    expect(s.holderId).toBe("p3");
  });

  it("stays with the only player connected", () => {
    const s = puffing({ n: 2 });
    onPresence(s, "p2", false, T1);
    const turn = s.turn;
    say(s, "cat", T1);
    expect(s.holderId).toBe("p1");
    expect(s.turn).toBe(turn + 1);
  });
});

describe("a spiked player who has left", () => {
  it("doesn't start the next round", () => {
    const s = puffing();
    burnOut(s);
    expect(s.spikedId).toBe("p1");
    onPresence(s, "p1", false, s.phaseEndsAt! - 100);
    onTimer(s, s.phaseEndsAt!);
    expect(s.holderId).not.toBe("p1");
  });
});

describe("votes when someone leaves", () => {
  it("are counted again without them", () => {
    const s = say(puffing({ n: 3 }), "cat", T1);
    vote(s, ["p2"], "nope", T1 + 100);
    expect(s.answers[0]!.struck).toBe(false);
    onPresence(s, "p3", false, T1 + 200);
    expect(s.answers[0]!.struck).toBe(true);
    expect(s.holderId).toBe("p1");
  });

  it("stop counting if it was their vote", () => {
    const s = say(puffing({ n: 4 }), "cat", T1);
    vote(s, ["p2"], "nope", T1 + 100);
    onPresence(s, "p2", false, T1 + 200);
    vote(s, ["p3"], "nope", T1 + 300); // 1 of the 2 still here
    expect(s.answers[0]!.struck).toBe(false);
  });
});

describe("a kicked player", () => {
  it("leaves the order, and the puffer moves on at once if it was on them", () => {
    const s = puffing();
    s.scores.p1 = 3;
    onPresence(s, "p1", false, T1 + 100, "kicked");
    expect(s.order).toEqual(["p2", "p3", "p4"]);
    expect(s.holderId).toBe("p2");
    expect(s.scores.p1).toBe(3);
    say(s, "cat", T1 + 200);
    say(s, "dog", T1 + 300);
    say(s, "owl", T1 + 400);
    expect(s.holderId).toBe("p2");
  });

  it("isn't in later orders, and can't come back", () => {
    const s = puffing();
    onPresence(s, "p3", false, T1, "kicked");
    onPresence(s, "p3", true, T1 + 100);
    expect(s.connected.p3).toBe(false);
    burnOut(s);
    onTimer(s, s.phaseEndsAt!);
    expect([...s.order].sort()).toEqual(["p1", "p2", "p4"]);
  });

  it("can be the last one in the order", () => {
    const s = puffing({ n: 2 });
    onPresence(s, "p1", false, T1, "kicked");
    onPresence(s, "p2", false, T1, "kicked");
    expect(s).toMatchObject({ order: [], holderId: null });
    burnOut(s);
    expect(s).toMatchObject({ phase: "pop", spikedId: null });
  });
});

describe("pausing", () => {
  const toPause = () => {
    const s = puffing({ n: 3 });
    burnOut(s);
    onPresence(s, "p1", false, s.phaseEndsAt! - 100);
    onPresence(s, "p2", false, s.phaseEndsAt! - 100);
    return onTimer(s, s.phaseEndsAt!);
  };

  it("waits with fewer than 2 connected at the start of a round, using up no category", () => {
    const s = toPause();
    expect(s).toMatchObject({ phase: "paused", round: 1, popped: 1 });
    expect(nextTimerAt(s)).toBeNull();
    const deck = s.deck.length;
    onSkip(s, T1 + 200_000);
    expect(s.phase).toBe("paused");
    expect(s.deck).toHaveLength(deck);
  });

  it("starts the round when 2 are back", () => {
    const s = toPause();
    const now = T1 + 300_000;
    onPresence(s, "p2", true, now);
    expect(s).toMatchObject({ phase: "ready", round: 2, phaseEndsAt: now + READY_MS });
    expect(["p2", "p3"]).toContain(s.holderId);
  });

  it("doesn't interrupt a round that has begun", () => {
    const s = puffing({ n: 2 });
    onPresence(s, "p2", false, T1);
    onTimer(s, T1 + 10_000);
    expect(s.phase).toBe("puffing");
  });

  it("goes to the podium when kicks leave fewer than 2 seats", () => {
    const s = puffing({ n: 2 });
    onPresence(s, "p2", false, T1, "kicked");
    burnOut(s);
    onTimer(s, s.phaseEndsAt!);
    expect(s.phase).toBe("podium");
  });

  it("goes to the podium from a pause too, if a kick means it can't resume", () => {
    const s = toPause();
    onPresence(s, "p1", false, T1 + 200_000, "kicked");
    expect(s.phase).toBe("paused");
    onPresence(s, "p2", false, T1 + 200_000, "kicked");
    expect(s.phase).toBe("podium");
  });
});

describe("a restart that drops everyone", () => {
  const dropAll = (s: PuffState, now: number) => s.players.forEach((p) => onPresence(s, p.id, false, now, "restored"));

  it("strikes nothing: votes still open are closed, and the answers stand", () => {
    const s = say(puffing({ n: 5 }), "cat", T1);
    vote(s, ["p2"], "nope", T1 + 100);
    dropAll(s, T1 + 1_000);
    for (const id of ["p2", "p3", "p1"]) onPresence(s, id, true, T1 + 2_000);
    expect(s.answers[0]).toMatchObject({ struck: false, open: false });
    expect(s.scores.p1).toBe(1);
  });

  it("keeps the puffer with its holder for 10 s, because phones take turns coming back", () => {
    const s = puffing();
    dropAll(s, T1 + 1_000);
    onPresence(s, "p2", true, T1 + 2_000);
    onPresence(s, "p1", true, T1 + 10_500);
    expect(s.holderId).toBe("p1");
    const gone = puffing();
    dropAll(gone, T1 + 1_000);
    onPresence(gone, "p2", true, T1 + 2_000);
    onTimer(gone, T1 + 11_000);
    expect(gone.holderId).toBe("p2");
  });

  it("spikes nobody for a pop that came due while the room was down", () => {
    const s = puffing({ left: 10_000 });
    s.scores.p1 = 5;
    dropAll(s, T1 + 60_000);
    onPresence(s, "p1", true, T1 + 63_000);
    expect(s).toMatchObject({ phase: "pop", spikedId: null });
    expect(s.scores.p1).toBe(5);
  });
});

describe("onPresence", () => {
  it("ignores late joiners", () => {
    const s = puffing();
    const before = structuredClone(s);
    expect(onPresence(s, "late", true, T1)).toEqual(before);
  });

  it("runs due timers first: a player who returns after the pop wasn't there for it", () => {
    const s = puffing({ left: 10_000 });
    onPresence(s, "p1", false, T1 + 9_000);
    onPresence(s, "p1", true, T1 + 10_500);
    expect(s).toMatchObject({ phase: "pop", spikedId: null });
    expect(onAnswer(s, "p1", "cat", T1 + 10_600).rejected).toBe("wrong_phase");
  });
});
