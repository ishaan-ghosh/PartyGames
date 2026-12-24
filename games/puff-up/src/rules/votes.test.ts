import { describe, expect, it } from "vitest";
import { MIN_LEFT_MS } from "./constants";
import { onAnswer, onTimer } from "./round";
import { puffing, say, vote, T1 } from "./testkit";
import type { PuffState, Vote } from "./types";
import { nicesNeeded, nopesNeeded, onVote } from "./votes";

const ids = (from: number, count: number) => Array.from({ length: count }, (_, i) => `p${from + i}`);
/** A game where p1 has just said "cat" at T1, so p2 onwards can vote on it. */
const said = (n: number, left = 40_000): PuffState => say(puffing({ n, left }), "cat", T1);

describe("vote thresholds", () => {
  // Votes needed from the others, by number of players: more than half to nope; at least half, and at least 2, for a deep cut.
  it.each([
    [2, 1, 2],
    [3, 2, 2],
    [4, 2, 2],
    [12, 6, 6],
  ])("with %i players: %i nope, %i nice", (n, nope, nice) => {
    expect(nopesNeeded(n - 1)).toBe(nope);
    expect(nicesNeeded(n - 1)).toBe(nice);

    const s = said(n);
    vote(s, ids(2, nope - 1), "nope", T1 + 100);
    expect(s.answers[0]!.struck).toBe(false);
    vote(s, ids(2 + nope - 1, 1), "nope", T1 + 100);
    expect(s.answers[0]!.struck).toBe(true);

    const t = said(n);
    const voters = ids(2, Math.min(nice, n - 1));
    vote(t, voters.slice(0, nice - 1), "nice", T1 + 100);
    expect(t.answers[0]!.deep).toBe(false);
    if (n > 2) {
      vote(t, voters.slice(nice - 1), "nice", T1 + 100);
      expect(t.answers[0]!.deep).toBe(true);
    }
  });

  it("count connected players only", () => {
    const s = said(4);
    s.connected.p4 = false;
    s.connected.p3 = false;
    vote(s, ["p2"], "nope", T1 + 100);
    expect(s.answers[0]!.struck).toBe(true);
  });
});

describe("a nope", () => {
  it("strikes the answer, takes its point back and swings the puffer back to its author", () => {
    const s = said(3);
    say(s, "dog", T1 + 1_000); // p2; the puffer is on p3 now
    const turn = s.turn;
    vote(s, ["p2", "p3"], "nope", T1 + 2_000, s.answers[0]!.id);
    expect(s.answers[0]).toMatchObject({ struck: true, open: false });
    expect(s.scores).toEqual({ p1: 0, p2: 1, p3: 0 });
    expect(s).toMatchObject({ holderId: "p1", sentBack: { p1: 1 } });
    expect(s.turn).toBe(turn + 1);
    // From p1 it goes on in order again.
    say(s, "owl", T1 + 3_000);
    expect(s.holderId).toBe("p2");
  });

  it("means the answer can't be given again this round", () => {
    const s = said(2);
    vote(s, ["p2"], "nope", T1 + 100);
    expect(onAnswer(s, "p1", "CATS", T1 + 200).rejected).toBe("already_said");
    expect(s.refused.p1).toEqual({ text: "CATS", match: "cat", struck: true, n: 1 });
  });

  it("sends a player back at most twice a round; after that the answer is still struck out", () => {
    const s = puffing({ n: 2 });
    let t = T1;
    for (const word of ["cat", "dog"]) {
      say(s, word, (t += 100));
      expect(s.holderId).toBe("p2");
      vote(s, ["p2"], "nope", (t += 100));
      expect(s.holderId).toBe("p1");
    }
    say(s, "owl", (t += 100));
    const turn = s.turn;
    vote(s, ["p2"], "nope", (t += 100));
    expect(s.answers[2]!.struck).toBe(true);
    expect(s).toMatchObject({ holderId: "p2", turn, sentBack: { p1: 2 }, scores: { p1: 0 } });
  });

  it("doesn't count as a send-back when the puffer is already on the author", () => {
    const s = said(2);
    say(s, "dog", T1 + 100);
    vote(s, ["p2"], "nope", T1 + 200, s.answers[0]!.id);
    expect(s).toMatchObject({ holderId: "p1", sentBack: {} });
    expect(s.answers[0]!.struck).toBe(true);
  });

  it("doesn't swing the puffer to an author who is offline", () => {
    const s = said(3);
    s.connected.p1 = false;
    vote(s, ["p2", "p3"], "nope", T1 + 100);
    expect(s.answers[0]!.struck).toBe(true);
    expect(s.holderId).toBe("p2");
  });

  it("leaves the author at least 1.5 s", () => {
    const s = said(2, 10_000);
    const at = s.fuse!.popAt - 200;
    onTimer(s, at - 1);
    say(s, "dog", at); // p2, so p1's floor applies already; use the next one
    const later = s.fuse!.popAt - 100;
    vote(s, ["p1"], "nope", later);
    expect(s.holderId).toBe("p2");
    expect(s.fuse!.popAt - later).toBe(MIN_LEFT_MS);
  });
});

describe("a deep cut", () => {
  it("scores 1 more and adds 4 s to the fuse, once per answer", () => {
    const s = said(4);
    const popAt = s.fuse!.popAt;
    vote(s, ["p2", "p3"], "nice", T1 + 100);
    expect(s.answers[0]).toMatchObject({ deep: true, struck: false });
    expect(s.scores.p1).toBe(2);
    expect(s.fuse!.popAt).toBe(popAt + 4_000);
    vote(s, ["p4"], "nice", T1 + 200);
    expect(s.scores.p1).toBe(2);
    expect(s.fuse!.popAt).toBe(popAt + 4_000);
  });

  it("moves every stage to come by the same 4 s, so the shift says nothing about the time left", () => {
    for (const left of [12_000, 50_000]) {
      const s = said(4, left);
      const at = s.fuse!.marks[0]!;
      onTimer(s, at);
      say(s, "dog", at); // p2
      const { popAt, marks } = structuredClone(s.fuse!);
      vote(s, ["p1", "p3"], "nice", at + 10);
      expect(s.fuse).toEqual({ popAt: popAt + 4_000, marks: marks.map((m, i) => (i === 0 ? m : m + 4_000)) });
    }
  });

  it("adds time three times a round at most, so a table that likes everything still gets its pop", () => {
    const s = puffing({ n: 4 });
    const extra: number[] = [];
    for (let i = 0; i < 5; i++) {
      const by = s.holderId!;
      say(s, `answer number ${"abcde"[i]}`, T1 + i * 10);
      const { popAt } = s.fuse!;
      vote(s, s.players.map((p) => p.id).filter((id) => id !== by).slice(0, 2), "nice", T1 + i * 10 + 5);
      expect(s.answers.at(-1)!.deep).toBe(true);
      extra.push(s.fuse!.popAt - popAt);
    }
    expect(extra).toEqual([4_000, 4_000, 4_000, 0, 0]);
  });

  it("doesn't lower the stage", () => {
    const s = said(4, 10_000);
    onTimer(s, T1 + 4_500);
    expect(s.stage).toBe(2);
    vote(s, ["p2", "p3"], "nice", T1 + 4_600);
    expect(s.stage).toBe(2);
    expect(s.fuse!.marks[2]).toBeGreaterThan(T1 + 4_600);
  });

  it("loses both points if the table then turns on it", () => {
    const s = said(4);
    vote(s, ["p2", "p3"], "nice", T1 + 100);
    vote(s, ["p2", "p4"], "nope", T1 + 200);
    expect(s.answers[0]).toMatchObject({ struck: true });
    expect(s.scores.p1).toBe(0);
  });
});

describe("onVote refuses", () => {
  const refused = (s: PuffState, voter: string, answerId: string, v: Vote, now: number, reason: string) => {
    const before = structuredClone(s);
    expect(onVote(s, voter, answerId, v, now)).toMatchObject({ rejected: reason, quiet: true });
    expect(s).toEqual(before);
  };

  it("the author, strangers, unknown answers and a repeated vote", () => {
    const s = said(12);
    const id = s.answers[0]!.id;
    refused(s, "p1", id, "nice", T1, "own_answer");
    refused(s, "late", id, "nice", T1, "not_seated");
    refused(s, "p2", "999", "nope", T1, "no_answer");
    vote(s, ["p2"], "nope", T1);
    refused(s, "p2", id, "nope", T1, "same_vote");
    vote(s, ["p2"], "nice", T1); // a change of mind is fine
    expect(s.answers[0]!.votes).toEqual({ p2: "nice" });
  });

  it("a vote once the window has closed, or on a struck answer", () => {
    const s = said(4);
    const id = s.answers[0]!.id;
    onTimer(s, T1 + 5_000);
    refused(s, "p2", id, "nope", T1 + 5_000, "closed");
    const t = said(2);
    vote(t, ["p2"], "nope", T1);
    refused(t, "p2", t.answers[0]!.id, "nice", T1, "closed");
  });

  it("any vote outside puffing", () => {
    const s = said(4);
    onTimer(s, s.fuse!.popAt);
    refused(s, "p2", s.answers[0]!.id, "nope", s.phaseEndsAt! - 1, "wrong_phase");
  });
});
