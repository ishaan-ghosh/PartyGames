import { describe, expect, it } from "vitest";
import { NEXT_GUARD_MS, REVEAL_STEP_MS } from "./constants";
import { onPresence } from "./presence";
import { judgeOf, onPick, onReveal, onSkip, onTimer } from "./round";
import { others, playCards, start } from "./testkit";

describe("the judge's double tap", () => {
  it("can't pick in the first second after the last answer appears, then can", () => {
    let s = start({ n: 4 });
    s = playCards(s, others(s), 1_000);
    const judge = judgeOf(s);
    let now = s.lastRevealAt!;
    while (s.phase === "reveal") {
      now += NEXT_GUARD_MS;
      s = onReveal(s, judge, now).state;
    }
    expect(s.phase).toBe("pick");
    const last = String(s.order.length - 1);
    const before = structuredClone(s);
    expect(onPick(s, judge, last, now + 180)).toMatchObject({ rejected: "too_soon", quiet: true });
    expect(onPick(s, judge, last, now + NEXT_GUARD_MS - 1).rejected).toBe("too_soon");
    expect(s).toEqual(before);
    expect(onPick(s, judge, last, now + NEXT_GUARD_MS).state.phase).toBe("score");
  });

  it("can't turn a Next that raced the auto-reveal into a pick", () => {
    let s = start({ n: 4 });
    s = playCards(s, others(s), 1_000);
    const judge = judgeOf(s);
    let end = s.lastRevealAt!;
    while (s.phase === "reveal") s = onTimer(s, (end += REVEAL_STEP_MS));
    expect(s.phase).toBe("pick");
    expect(onPick(s, judge, "0", end + 80).rejected).toBe("too_soon");
  });
});

describe("a restart in the middle of play", () => {
  for (const played of [1, 2]) {
    it(`keeps the round open when ${played} of 3 answers are in, whatever order players drop in`, () => {
      for (const reverse of [false, true]) {
        let s = start({ n: 4 });
        s = playCards(s, others(s).slice(0, played), 1_000);
        const endsAt = s.phaseEndsAt;
        const ids = s.players.map((p) => p.id);
        for (const id of reverse ? ids.reverse() : ids) s = onPresence(s, id, false, 2_000, "restored");
        expect(s.phase).toBe("play");
        expect(s.phaseEndsAt).toBe(endsAt);
        for (const id of ids) s = onPresence(s, id, true, 3_000);
        s = playCards(s, others(s).slice(played), 4_000);
        expect(s.phase).toBe("reveal");
        expect(s.plays).toHaveLength(3);
      }
    });
  }

  it("waits for players who aren't back yet, until they return, are kicked, or time runs out", () => {
    let s = start({ n: 4 });
    const [a, b, c] = others(s) as [string, string, string];
    s = playCards(s, [a], 1_000);
    for (const p of s.players) s = onPresence(s, p.id, false, 2_000, "restored");
    for (const id of [judgeOf(s), a, b]) s = onPresence(s, id, true, 3_000);
    s = playCards(s, [b], 4_000);
    expect(s.phase).toBe("play");

    const kicked = onPresence(structuredClone(s), c, false, 5_000, "kicked");
    expect(kicked.phase).toBe("reveal");
    expect(onTimer(structuredClone(s), s.phaseEndsAt!).phase).toBe("reveal");
    let next = onSkip(structuredClone(s), 5_000);
    while (next.phase !== "play") next = onTimer(next, next.phaseEndsAt!);
    const here = others(next).filter((id) => id !== c);
    expect(playCards(next, here, next.phaseEndsAt! - 1_000).phase).toBe("reveal"); // the next round doesn't wait

    s = onPresence(s, c, true, 5_000);
    expect(s.phase).toBe("play");
    expect(onPresence(structuredClone(s), c, false, 6_000).phase).toBe("reveal"); // now they really left
    expect(playCards(s, [c], 6_000).plays).toHaveLength(3);
  });

  it("still ends play early when the last player to answer really leaves", () => {
    let s = start({ n: 4 });
    const [a, b, c] = others(s);
    s = playCards(s, [a!, b!], 1_000);
    s = onPresence(s, c!, false, 2_000);
    expect(s.phase).toBe("reveal");
  });
});
