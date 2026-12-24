import { describe, expect, it } from "vitest";
import { categoryPool } from "./categories";
import { MIN_LEFT_MS, POP_MS, PODIUM_MS, READY_MS } from "./constants";
import { nextTimerAt, onAnswer, onSkip, onTimer } from "./round";
import { BASE_SETTINGS, burnOut, puffing, say, setFuse, start, T0, T1 } from "./testkit";
import type { PuffState } from "./types";

const left = (s: PuffState, now: number) => s.fuse!.popAt - now;

describe("ready", () => {
  it("shows a category and faces the first player of a shuffled order, for 4 s", () => {
    const s = start();
    expect(s).toMatchObject({ phase: "ready", round: 1, popped: 0, fuse: null, stage: 0, answers: [] });
    expect(categoryPool(BASE_SETTINGS)).toContain(s.category);
    expect([...s.order].sort()).toEqual(["p1", "p2", "p3", "p4"]);
    expect(s.holderId).toBe(s.order[0]);
    expect(nextTimerAt(s)).toBe(T0 + READY_MS);
  });

  it("shuffles by the seed", () => {
    const orders = new Set(Array.from({ length: 30 }, (_, seed) => start({ seed }).order.join()));
    expect(orders.size).toBeGreaterThan(10);
    expect(start({ seed: 3 })).toEqual(start({ seed: 3 }));
  });

  it("takes no answers yet", () => {
    const s = start();
    const before = structuredClone(s);
    expect(onAnswer(s, s.holderId!, "cat", T0 + 100)).toMatchObject({ rejected: "wrong_phase", quiet: true });
    expect(s).toEqual(before);
  });

  it("lights the fuse when it ends", () => {
    const s = onTimer(start(), T1);
    expect(s.phase).toBe("puffing");
    expect(left(s, T1)).toBeGreaterThanOrEqual(30_000);
    expect(left(s, T1)).toBeLessThanOrEqual(60_000);
    expect(s.phaseEndsAt).toBeNull();
  });
});

describe("answers", () => {
  it("score 1 and turn the puffer to the next player at once, round and round", () => {
    const s = puffing({ n: 3 });
    say(s, "  my   cat ", T1 + 1_000);
    expect(s.answers).toMatchObject([{ playerId: "p1", text: "my cat", open: true, struck: false, deep: false }]);
    expect(s.scores).toEqual({ p1: 1, p2: 0, p3: 0 });
    expect(s.holderId).toBe("p2");
    say(s, "dog", T1 + 2_000);
    say(s, "owl", T1 + 3_000);
    expect(s.holderId).toBe("p1");
    expect(s.turn).toBeGreaterThan(3);
  });

  it("are taken from the player it faces only", () => {
    const s = puffing();
    const before = structuredClone(s);
    expect(onAnswer(s, "p2", "cat", T1)).toMatchObject({ rejected: "not_your_turn", quiet: true });
    expect(onAnswer(s, "stranger", "cat", T1)).toMatchObject({ rejected: "not_your_turn", quiet: true });
    expect(s).toEqual(before);
  });

  it("are 1–40 characters once cleaned", () => {
    const s = puffing();
    const before = structuredClone(s);
    expect(onAnswer(s, "p1", " \n ", T1)).toMatchObject({ rejected: "empty", quiet: true });
    expect(onAnswer(s, "p1", "x".repeat(41), T1)).toMatchObject({ rejected: "too_long", quiet: true });
    expect(s).toEqual(before);
    say(s, "🐟".repeat(40), T1);
    expect(s.holderId).toBe("p2");
  });

  it("need something to see", () => {
    const s = puffing();
    for (const blank of ["\u200d", "\ufe0f", "\u3164", "\u2800", "\u034f", "\u115f", "\u3164 \u3164"]) {
      expect(onAnswer(s, "p1", blank, T1).rejected, JSON.stringify(blank)).toBe("empty");
    }
    for (const fine of ["7", "🐟", "?!", "é"]) expect(onAnswer(puffing(), "p1", fine, T1).rejected, fine).toBeUndefined();
  });

  it("stop at 200 a round, so quick fingers can't keep a round going for ever", () => {
    const s = puffing({ left: 10_000 });
    const name = (n: number) => `${"abcdefghijklmnopqrst"[Math.floor(n / 20)]}${"abcdefghijklmnopqrst"[n % 20]}`;
    for (let i = 0; i < 200; i++) say(s, name(i), T1 + i);
    expect(onAnswer(s, s.holderId!, "zz", T1 + 300)).toMatchObject({ rejected: "too_many", quiet: true });
  });

  it("are refused if already said, and the refusal is remembered for that player's phone", () => {
    const s = puffing();
    say(s, "a cat", T1 + 1_000);
    const popAt = s.fuse!.popAt;
    const r = onAnswer(s, "p2", "Cats!", T1 + 2_000);
    // Not quiet: their view changed.
    expect(r.rejected).toBe("already_said");
    expect(r.quiet).toBeFalsy();
    expect(s.refused).toEqual({ p2: { text: "Cats!", match: "a cat", struck: false, n: 1 } });
    expect(s).toMatchObject({ holderId: "p2", scores: { p2: 0 } });
    expect(s.answers).toHaveLength(1);
    expect(s.fuse!.popAt).toBe(popAt);
    onAnswer(s, "p2", "the cat", T1 + 2_500);
    expect(s.refused.p2!.n).toBe(2);
    say(s, "dog", T1 + 3_000);
    expect(s.refused).toEqual({});
  });

  it("can be said again in the next round", () => {
    const s = puffing();
    say(s, "cat", T1);
    burnOut(s);
    onTimer(s, s.phaseEndsAt!);
    onTimer(s, s.phaseEndsAt!);
    expect(s).toMatchObject({ phase: "puffing", round: 2, answers: [] });
    say(s, "cat", s.fuse!.popAt - 10_000);
    expect(s.answers).toHaveLength(1);
  });
});

describe("the fuse", () => {
  it("loses 3% of what's left with every answer", () => {
    const s = puffing({ left: 40_000 });
    say(s, "cat", T1 + 10_000);
    expect(left(s, T1 + 10_000)).toBe(29_100);
    say(s, "dog", T1 + 10_000);
    expect(left(s, T1 + 10_000)).toBe(28_227);
  });

  it("always leaves the next player 1.5 s", () => {
    const s = puffing({ left: 40_000 });
    say(s, "cat", T1 + 39_900);
    expect(left(s, T1 + 39_900)).toBe(MIN_LEFT_MS);
    say(s, "dog", T1 + 39_910);
    expect(left(s, T1 + 39_910)).toBe(MIN_LEFT_MS);
  });

  it("raises the stage as each share is reached, never lowering it", () => {
    const s = puffing({ left: 10_000 });
    const seen: number[] = [];
    for (let t = T1; s.phase === "puffing"; t = nextTimerAt(s)!) {
      onTimer(s, t);
      if (s.phase === "puffing") seen.push(s.stage);
    }
    expect(seen).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("the pop", () => {
  it("spikes the player it faces for 2 points and shows for 5 s", () => {
    const s = puffing({ n: 3 });
    s.scores = { p1: 5, p2: 5, p3: 5 };
    say(s, "cat", T1);
    const at = s.fuse!.popAt;
    burnOut(s);
    expect(s).toMatchObject({
      phase: "pop", popped: 1, spikedId: "p2", lost: 2, bonusIds: [], fuse: null, stage: 0,
      scores: { p1: 6, p2: 3, p3: 5 },
      phaseEndsAt: at + POP_MS,
    });
    expect(s.answers).toHaveLength(1);
    expect(s.answers[0]!.open).toBe(false);
  });

  it("never takes a score below 0", () => {
    const s = puffing();
    s.scores.p1 = 1;
    burnOut(s);
    expect(s.scores.p1).toBe(0);
    expect(s.lost).toBe(1);
    const t = puffing();
    burnOut(t);
    expect(t.scores.p1).toBe(0);
    expect(t.lost).toBe(0);
  });

  it("gives 1 to everyone with at least two standing answers, the spiked player included", () => {
    const s = puffing({ n: 2 });
    for (const word of ["cat", "dog", "owl", "fox"]) say(s, word, T1 + 6_000);
    s.answers[1]!.struck = true; // p2 is left with one
    burnOut(s);
    expect(s.bonusIds).toEqual(["p1"]);
    expect(s.spikedId).toBe("p1");
    expect(s.scores).toEqual({ p1: 1, p2: 2 }); // 2 − 2 + 1
  });

  it("refuses an answer that arrives late, whether or not the timer ran", () => {
    const s = puffing();
    burnOut(s);
    expect(onAnswer(s, "p1", "cat", s.phaseEndsAt! - 1)).toMatchObject({ rejected: "wrong_phase" });
  });

  it("is followed by a new round that the spiked player starts, in a new order", () => {
    const orders = new Set<string>();
    for (let seed = 0; seed < 20; seed++) {
      const s = puffing({ seed });
      const first = s.category;
      say(s, "cat", T1);
      burnOut(s);
      onTimer(s, s.phaseEndsAt!);
      expect(s).toMatchObject({ phase: "ready", round: 2, popped: 1, holderId: "p2", answers: [], sentBack: {} });
      expect(s.order[0]).toBe("p2");
      expect([...s.order].sort()).toEqual(["p1", "p2", "p3", "p4"]);
      expect(s.category).not.toBe(first);
      orders.add(s.order.join());
    }
    expect(orders.size).toBeGreaterThan(3);
  });
});

describe("the end", () => {
  it("comes after the last pop: a 10 s podium, then over", () => {
    const s = puffing({ settings: { pops: 5 } });
    for (let pop = 1; pop <= 5; pop++) {
      if (s.phase === "ready") onTimer(s, s.phaseEndsAt!);
      burnOut(s);
      expect(s).toMatchObject({ phase: "pop", popped: pop });
      onTimer(s, s.phaseEndsAt!);
    }
    expect(s.phase).toBe("podium");
    const end = s.phaseEndsAt!;
    expect(nextTimerAt(s)).toBe(end);
    onTimer(s, end - 1);
    expect(s.phase).toBe("podium");
    onTimer(s, end);
    expect(s.phase).toBe("over");
    expect(nextTimerAt(s)).toBeNull();
  });
});

describe("categories", () => {
  it("don't repeat until the pool runs out, nor right after it does", () => {
    const customCategories = ["Name a cousin", "Name a teacher", "Name a pet"];
    for (let seed = 0; seed < 25; seed++) {
      const s = start({ seed, settings: { packs: [], customCategories } });
      const seen = [s.category];
      for (let i = 1; i < 9; i++) seen.push(onSkip(s, T0 + i).category);
      for (const lap of [seen.slice(0, 3), seen.slice(3, 6), seen.slice(6, 9)]) expect([...lap].sort()).toEqual([...customCategories].sort());
      seen.forEach((c, i) => expect(c).not.toBe(seen[i - 1]));
    }
  });

  it("cope with a pool of one", () => {
    const s = start({ settings: { packs: [], customCategories: ["Name a cousin"] } });
    expect(onSkip(s, T0 + 1).category).toBe("Name a cousin");
  });
});

describe("host Skip", () => {
  it("throws a category out during ready and puffing, and the pop count stays", () => {
    const ready = start();
    const first = ready.category;
    onSkip(ready, T0 + 500);
    expect(ready).toMatchObject({ phase: "ready", round: 2, popped: 0, phaseEndsAt: T0 + 500 + READY_MS });
    expect(ready.category).not.toBe(first);

    const s = puffing();
    say(s, "cat", T1);
    onSkip(s, T1 + 500);
    expect(s).toMatchObject({ phase: "ready", round: 2, popped: 0, fuse: null, stage: 0, answers: [], scores: { p1: 1 } });
  });

  it("lights a different fuse than the round it threw out", () => {
    const s = onTimer(start(), T1);
    const before = left(s, T1);
    onSkip(s, T1);
    onTimer(s, T1 + READY_MS);
    expect(left(s, T1 + READY_MS)).not.toBe(before);
  });

  it("moves on from the pop, from the podium, and from the last pop to the podium", () => {
    const s = puffing({ settings: { pops: 5 } });
    burnOut(s);
    onSkip(s, T1 + 50_000);
    expect(s.phase).toBe("ready");
    s.popped = 4;
    onTimer(s, s.phaseEndsAt!);
    burnOut(s);
    onSkip(s, T1 + 200_000);
    expect(s).toMatchObject({ phase: "podium", phaseEndsAt: T1 + 200_000 + PODIUM_MS });
    onSkip(s, T1 + 200_001);
    expect(s.phase).toBe("over");
    onSkip(s, T1 + 200_002);
    expect(s.phase).toBe("over");
  });
});

describe("timers", () => {
  it("closes each answer's vote 5 s after it landed", () => {
    const s = puffing({ left: 40_000 });
    say(s, "cat", T1 + 100);
    say(s, "dog", T1 + 1_100);
    expect(nextTimerAt(s)).toBe(T1 + 5_100);
    onTimer(s, T1 + 5_099);
    expect(s.answers.map((a) => a.open)).toEqual([true, true]);
    onTimer(s, T1 + 5_100);
    expect(s.answers.map((a) => a.open)).toEqual([false, true]);
    onTimer(s, T1 + 6_100);
    expect(s.answers.map((a) => a.open)).toEqual([false, false]);
  });

  it("runs everything that is due when the clock is far behind", () => {
    const s = puffing({ left: 10_000 });
    say(s, "cat", T1);
    onTimer(s, T1 + 9_900);
    expect(s).toMatchObject({ phase: "pop", stage: 0 });
  });

  it("does nothing early", () => {
    const s = puffing();
    setFuse(s, T1, 10_000);
    const before = structuredClone(s);
    expect(onTimer(s, T1 + 1_999)).toEqual(before);
  });
});
