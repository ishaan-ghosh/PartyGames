import { describe, expect, it } from "vitest";
import { puffUp, type PuffView } from "../rules";
import { onPresence } from "../rules/presence";
import { onAnswer, onTimer } from "../rules/round";
import { burnOut, puffing, say, T1, vote } from "../rules/testkit";
import type { PuffState } from "../rules/types";
import { answerSend, momentOf, ringSpot, soundCues, spikedLine, turnNote, turnsUntil, voteSend, votable, whoLine } from "./model";

const seen = (s: PuffState, id?: string): PuffView =>
  structuredClone(puffUp.view(s, id ? { kind: "player", playerId: id } : { kind: "screen" })) as PuffView;

describe("turnsUntil", () => {
  it("counts connected players round the order", () => {
    const s = puffing({ n: 4 });
    const v = () => seen(s);
    expect(["p1", "p2", "p3", "p4"].map((id) => turnsUntil(v(), id))).toEqual([0, 1, 2, 3]);
    onPresence(s, "p2", false, T1);
    expect(["p1", "p2", "p3", "p4"].map((id) => turnsUntil(v(), id))).toEqual([0, null, 1, 2]);
    say(s, "cat", T1);
    expect(turnsUntil(v(), "p1")).toBe(2);
    expect(turnsUntil(v(), "late")).toBeNull();
  });
});

describe("whoLine", () => {
  it("says who has it and when you're up", () => {
    const s = puffing({ n: 3 });
    expect(whoLine(seen(s), "p1")).toEqual({ title: "Your turn!", sub: "Say one and pass it on." });
    expect(whoLine(seen(s), "p2")).toEqual({ title: "P1 has it", sub: "You're next!" });
    expect(whoLine(seen(s), "p3")).toEqual({ title: "P1 has it", sub: "You're up in 2 turns." });
    expect(whoLine(seen(s), null)).toEqual({ title: "P1 has it", sub: "" });
  });

  it("says who starts during ready", () => {
    const s = puffing({ n: 2 });
    burnOut(s);
    onTimer(s, s.phaseEndsAt!);
    expect(whoLine(seen(s), "p1")).toEqual({ title: "You start!", sub: "Get one ready." });
    expect(whoLine(seen(s), "p2")).toEqual({ title: "P1 starts", sub: "Get one ready." });
  });
});

describe("turnNote", () => {
  it("explains a refusal", () => {
    const s = puffing({ n: 2 });
    say(s, "a cat", T1);
    onAnswer(s, "p2", "A CAT", T1);
    expect(turnNote(seen(s, "p2"), "p2")).toBe("“A CAT” was already said.");
    onAnswer(s, "p2", "cats", T1);
    expect(turnNote(seen(s, "p2"), "p2")).toBe("“cats” is too close to “a cat”.");
    vote(s, ["p2"], "nope", T1);
    onAnswer(s, "p1", "cat", T1);
    expect(turnNote(seen(s, "p1"), "p1")).toBe("“a cat” was voted out this round.");
  });

  it("explains being sent back, until the next answer", () => {
    const s = puffing({ n: 2 });
    say(s, "cat", T1);
    expect(turnNote(seen(s, "p1"), "p1")).toBeNull();
    vote(s, ["p2"], "nope", T1);
    expect(turnNote(seen(s, "p1"), "p1")).toBe("Nobody bought “cat”. Try another!");
    say(s, "dog", T1);
    expect(turnNote(seen(s, "p1"), "p1")).toBeNull();
  });
});

describe("votable", () => {
  it("lists open answers by other people, newest first", () => {
    const s = puffing({ n: 3 });
    for (const [i, word] of ["cat", "dog", "owl"].entries()) say(s, word, T1 + i * 1_000);
    const texts = (id: string) => votable(seen(s, id), id).map((a) => a.text);
    expect(texts("p1")).toEqual(["owl", "dog"]);
    expect(texts("p3")).toEqual(["dog", "cat"]);
    onTimer(s, T1 + 5_500);
    expect(texts("p3")).toEqual(["dog"]);
  });
});

describe("spikedLine", () => {
  it("names who was hit", () => {
    const s = puffing({ n: 2 });
    burnOut(s);
    expect(spikedLine(seen(s), "p1")).toBe("You got spiked!");
    expect(spikedLine(seen(s), "p2")).toBe("P1 got spiked!");
    const t = puffing({ n: 2 });
    onPresence(t, "p1", false, t.fuse!.popAt - 100);
    burnOut(t);
    expect(spikedLine(seen(t), "p2")).toBe("It hit nobody!");
  });
});

describe("what happened between two views", () => {
  const steps = () => {
    const s = puffing({ n: 4 });
    const views = [seen(s)];
    const step = (f: () => void) => {
      f();
      views.push(seen(s));
    };
    step(() => say(s, "cat", T1));
    step(() => vote(s, ["p2", "p3"], "nice", T1));
    step(() => say(s, "dog", T1));
    step(() => vote(s, ["p1", "p3"], "nope", T1));
    step(() => onTimer(s, s.fuse!.marks[0]!));
    step(() => burnOut(s));
    step(() => onTimer(s, s.phaseEndsAt!));
    return views;
  };

  it("has a sound for answers, deep cuts, nopes and the pop, and none for the puffer growing", () => {
    const v = steps();
    expect(v.slice(1).map((next, i) => soundCues(v[i]!, next))).toEqual([["card"], ["correct"], ["card"], ["turnEnd"], [], ["pop"], []]);
    const podium = { ...v[0]!, phase: "podium" as const, answers: [] };
    expect(soundCues(v[0]!, podium)).toEqual(["fanfare"]);
    expect(soundCues(podium, podium)).toEqual([]);
  });

  it("has a moment to show for answers, deep cuts and nopes", () => {
    const v = steps();
    const moments = v.slice(1).map((next, i) => momentOf(v[i]!, next));
    expect(moments.map((m) => (m ? [m.kind, m.answer.text] : null))).toEqual([["said", "cat"], ["deep", "cat"], ["said", "dog"], ["nope", "dog"], null, null, null]);
  });
});

describe("ringSpot", () => {
  it("starts at the top and goes clockwise", () => {
    const at = (i: number, n: number) => { const p = ringSpot(i, n); return [Math.round(p.x * 100) / 100 + 0, Math.round(p.y * 100) / 100 + 0]; };
    expect([0, 1, 2, 3].map((i) => at(i, 4))).toEqual([[0, -1], [1, 0], [0, 1], [-1, 0]]);
  });
});

describe("waiting out a reconnect", () => {
  it("an answer is only sent if it is still the same turn", () => {
    const s = puffing({ n: 3 });
    const opts = answerSend(seen(s));
    expect(opts.stillValid!(seen(s))).toBe(true);
    say(s, "cat", T1);
    expect(opts.stillValid!(seen(s))).toBe(false);
    expect(opts.stillValid!(null)).toBe(false);
  });

  it("a vote is only sent if that answer is still open", () => {
    const s = say(puffing({ n: 3 }), "cat", T1);
    const opts = voteSend(s.answers[0]!.id);
    expect(opts.stillValid!(seen(s))).toBe(true);
    onTimer(s, T1 + 5_000);
    expect(opts.stillValid!(seen(s))).toBe(false);
    expect(opts.stillValid!(null)).toBe(false);
    expect(opts.stillValid!({})).toBe(false);
  });
});
