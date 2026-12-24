import { Rng } from "@party/shared";
import { describe, expect, it } from "vitest";
import { onPresence } from "./presence";
import { nextTimerAt, onAnswer, onTimer } from "./round";
import { burnOut, puffing, say, start, T0, T1, vote } from "./testkit";
import type { PuffState } from "./types";
import { onVote } from "./votes";
import { podiumOf, view } from "./view";

const TV = { kind: "screen" } as const;
const phone = (playerId: string) => ({ kind: "player", playerId }) as const;
const everyone = (s: PuffState) => [TV, phone("late"), ...s.players.map((p) => phone(p.id))];

describe("view", () => {
  it("shows a round to everyone", () => {
    const s = puffing({ n: 4 });
    say(s, "cat", T1);
    say(s, "dog", T1);
    vote(s, ["p3", "p4"], "nice", T1, s.answers[0]!.id);
    vote(s, ["p1"], "nope", T1);
    const v = view(s, TV);
    expect(v).toMatchObject({
      phase: "puffing", round: 1, pop: 1, pops: 5, category: s.category, order: ["p1", "p2", "p3", "p4"], holderId: "p3",
      stage: 0, result: null, podium: null, you: null,
    });
    expect(v.answers).toEqual([
      { id: "1", playerId: "p1", text: "cat", nope: 0, nice: 2, needNope: 2, needNice: 2, open: true, struck: false, deep: true },
      { id: "2", playerId: "p2", text: "dog", nope: 1, nice: 0, needNope: 2, needNice: 2, open: true, struck: false, deep: false },
    ]);
    expect(v.players[0]).toEqual({ id: "p1", name: "P1", avatar: { emoji: "🦊", color: "#f5b83d" }, score: 2, connected: true });
  });

  it("gives a player their own votes and refusal, and nobody else's", () => {
    const s = puffing({ n: 4 });
    say(s, "cat", T1);
    vote(s, ["p3"], "nope", T1);
    onAnswer(s, "p2", "cats", T1);
    const { id } = s.answers[0]!;
    expect(view(s, phone("p3")).you).toEqual({ votes: { [id]: "nope" }, refused: null });
    expect(view(s, phone("p2")).you).toEqual({ votes: {}, refused: { text: "cats", match: "cat", struck: false, n: 1 } });
    for (const viewer of [TV, phone("late"), phone("p1"), phone("p4")]) expect(JSON.stringify(view(s, viewer))).not.toContain("cats");
    expect(view(s, phone("late")).you).toBeNull();
  });

  it("shows who a pop hit and who got the bonus", () => {
    const s = puffing({ n: 2 });
    for (const word of ["cat", "dog", "owl"]) say(s, word, T1);
    burnOut(s);
    const v = view(s, TV);
    expect(v).toMatchObject({ phase: "pop", pop: 1, result: { spikedId: "p2", lost: 1, bonusIds: ["p1"] } });
    expect(v.answers).toHaveLength(3);
    onTimer(s, s.phaseEndsAt!);
    expect(view(s, TV)).toMatchObject({ phase: "ready", pop: 2, result: null, answers: [] });
  });

  it("hides the last round while paused", () => {
    const s = puffing({ n: 2 });
    say(s, "cat", T1);
    burnOut(s);
    onPresence(s, "p1", false, s.phaseEndsAt! - 1);
    onTimer(s, s.phaseEndsAt!);
    expect(view(s, TV)).toMatchObject({ phase: "paused", category: null, holderId: null, answers: [], result: null });
  });
});

describe("podiumOf", () => {
  it("gives equal scores the same place", () => {
    const s = start();
    s.scores = { p1: 2, p2: 7, p3: 7, p4: 0 };
    expect(podiumOf(s).map((e) => [e.playerId, e.place, e.score])).toEqual([["p2", 1, 7], ["p3", 1, 7], ["p1", 3, 2], ["p4", 4, 0]]);
    s.phase = "podium";
    expect(view(s, TV)).toMatchObject({ category: null, holderId: null, podium: podiumOf(s) });
  });
});

// Spec §4: no deadline, fuse length, seed or timer appears in any view.
describe("the fuse stays secret", () => {
  /** Every number and every key anywhere in a value. */
  function walk(value: unknown, numbers: number[] = [], keys = new Set<string>()): { numbers: number[]; keys: Set<string> } {
    if (typeof value === "number") numbers.push(value);
    else if (value !== null && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) {
        if (!Array.isArray(value)) keys.add(k);
        walk(v, numbers, keys);
      }
    }
    return { numbers, keys };
  }

  /**
   * Plays a whole game, answering and voting at uneven moments, and calls `see` after every change. It
   * fails if the game was too dull to prove anything: no answers, strikes, deep cuts or refusals.
   */
  function playGame(seed: number, n: number, see: (s: PuffState, now: number) => void): void {
    const s = start({ n, seed });
    let now = T0;
    let word = 0;
    const dice = new Rng(seed + 1);
    const roll = (k: number) => dice.int(k);
    const seen = { answers: 0, struck: 0, deep: 0, refused: 0 };
    see(s, now);
    for (let step = 0; step < 3_000 && s.phase !== "over"; step++) {
      const due = nextTimerAt(s)!;
      const act = now + 300 + roll(4_000);
      if (s.phase !== "puffing" || due <= act) {
        now = due;
        onTimer(s, now);
      } else {
        now = act;
        if (roll(6) === 0 && s.answers.length > 0) onAnswer(s, s.holderId!, s.answers[0]!.text, now);
        else say(s, `${"abcdefghij"[word % 10]}${"klmnopqrst"[Math.floor(word++ / 10) % 10]}${step}`, now);
        // Some of these are refused (their own answer, the same vote twice); that's part of a game.
        const last = s.answers.at(-1)!;
        const cast = roll(4);
        if (cast < 2) for (const p of s.players) if (roll(3) > 0) onVote(s, p.id, last.id, cast === 0 ? "nope" : "nice", now);
      }
      seen.answers = Math.max(seen.answers, s.answers.length);
      if (s.answers.some((a) => a.struck)) seen.struck++;
      if (s.answers.some((a) => a.deep)) seen.deep++;
      if (Object.keys(s.refused).length > 0) seen.refused++;
      see(s, now);
    }
    expect(s.phase).toBe("over");
    expect(seen.answers).toBeGreaterThan(5);
    expect(seen.struck).toBeGreaterThan(0);
    expect(seen.refused).toBeGreaterThan(0);
    if (n > 2) expect(seen.deep).toBeGreaterThan(0);
  }

  it("in seeded games: no view has a time, a fuse, a seed or a key named like one", () => {
    let views = 0;
    for (const [seed, n] of [[4_100_200_300, 2], [77_777_777, 3], [2_000_000_011, 5], [123_456_789, 12]] as const) {
      playGame(seed, n, (s) => {
        for (const viewer of everyone(s)) {
          const { numbers, keys } = walk(view(s, viewer));
          views++;
          // Scores, counts and turns are small. Times (the clock starts at T0), fuse lengths and seeds aren't.
          // One check a view: one for every number and key took over 5 s on CI.
          expect([...numbers].filter((num) => !(num < 1_000))).toEqual([]);
          expect([...keys].filter((key) => /(at|until|ends?|ms|deadline|fuse|marks?|seed|secret|timer|left)$/i.test(key))).toEqual([]);
        }
      });
    }
    expect(views).toBeGreaterThan(1_000);
  });

  it("two games that differ only in what is hidden look the same to everyone", () => {
    playGame(9, 4, (s, now) => {
      const other = structuredClone(s);
      other.seed = 1234567;
      if (other.fuse) other.fuse = { popAt: now + 1, marks: other.fuse.marks.map(() => now + 1) };
      for (const a of other.answers) a.openUntil += 777;
      if (other.phaseEndsAt !== null) other.phaseEndsAt += 777;
      other.deck.reverse();
      for (const id of Object.keys(other.offlineSince)) other.offlineSince[id] = now - 1_234;
      for (const viewer of everyone(s)) expect(view(other, viewer)).toEqual(view(s, viewer));
    });
  });

  // The room sends views when a timer changes them, so the moment of a broadcast is information too.
  it("while puffing, a timer changes the view only for a stage, a vote closing, a move or the pop", () => {
    playGame(31, 4, (s) => {
      if (s.phase !== "puffing") return;
      const before = view(s, TV);
      const next = structuredClone(s);
      onTimer(next, nextTimerAt(next)!);
      const after = view(next, TV);
      if (after.phase === "pop") return;
      const stageUp = after.stage === before.stage + 1;
      const closed = before.answers.filter((a, i) => a.open && !after.answers[i]!.open).length;
      expect(stageUp || closed > 0).toBe(true);
      expect({ ...after, stage: 0, answers: [] }).toEqual({ ...before, stage: 0, answers: [] });
    });
  });

  it("an answer's vote looks open to the last, however close the pop is", () => {
    const s = puffing({ left: 2_000 });
    say(s, "cat", T1 + 1_000);
    const near = view(s, TV).answers[0];
    const t = puffing({ left: 60_000 });
    say(t, "cat", T1 + 1_000);
    expect(near).toEqual(view(t, TV).answers[0]);
    onTimer(s, s.fuse!.popAt - 1);
    expect(view(s, TV).answers[0]!.open).toBe(true);
  });
});
