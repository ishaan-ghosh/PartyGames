import { describe, expect, it } from "vitest";
import type { FillView, RoundResult, ViewAnswer, ViewPlayer } from "../rules/types";
import { authorOf, bettorsOf, splitAnswers } from "./screenModel";

const player = (id: string): ViewPlayer => ({
  id,
  name: `Player ${id}`,
  avatar: { emoji: "🙂", color: "#336699" },
  score: 0,
  connected: true,
  played: false,
  judge: false,
});

const answers: ViewAnswer[] = [0, 1, 2].map((i) => ({ id: String(i), parts: [`Answer ${i}.`] }));

const view = (o: Partial<FillView> = {}): FillView => ({
  phase: "reveal",
  paused: false,
  deadline: null,
  deadlineMs: null,
  nextRevealAt: null,
  round: 1,
  rounds: 4,
  judgeId: "j",
  prompt: { text: "Prompt 1 ___.", blanks: 1 },
  players: ["j", "a", "b", "c"].map(player),
  answerCount: 3,
  revealed: answers,
  betting: true,
  betCount: 0,
  notice: null,
  result: null,
  podium: null,
  you: null,
  ...o,
});

const result: RoundResult = {
  winnerId: "1",
  crowd: false,
  authors: { "0": "a", "1": "b", "2": "c" },
  bets: { c: "1", a: "1", j: "0" },
  gained: { b: 3, c: 1, a: 1 },
};

describe("splitAnswers", () => {
  it("puts the newest revealed answer in the prompt and the earlier ones in the row", () => {
    for (const phase of ["reveal", "pick"] as const) {
      const s = splitAnswers(view({ phase }));
      expect(s.current?.id).toBe("2");
      expect(s.others.map((a) => a.id)).toEqual(["0", "1"]);
    }
  });

  it("has nothing in the prompt before the first reveal", () => {
    const s = splitAnswers(view({ revealed: [] }));
    expect(s.current).toBeNull();
    expect(s.others).toEqual([]);
  });

  it("shows nothing during play, where no answer is revealed yet", () => {
    expect(splitAnswers(view({ phase: "play", revealed: [] }))).toEqual({ current: null, others: [] });
  });

  it("puts the winner in the prompt at Score and every answer in the row", () => {
    const s = splitAnswers(view({ phase: "score", result }));
    expect(s.current?.id).toBe("1");
    expect(s.others.map((a) => a.id)).toEqual(["0", "1", "2"]);
  });

  it("leaves the prompt empty at Score when nobody won, but still lists every answer", () => {
    const none: RoundResult = { ...result, winnerId: null, crowd: true };
    const s = splitAnswers(view({ phase: "score", result: none }));
    expect(s.current).toBeNull();
    expect(s.others).toHaveLength(3);
  });

  it("shows no answers on a notice, paused or the podium", () => {
    for (const phase of ["notice", "paused", "podium", "over"] as const) {
      expect(splitAnswers(view({ phase, revealed: answers }))).toEqual({ current: null, others: [] });
    }
  });
});

describe("bettorsOf", () => {
  it("lists the players who bet on an answer, in seat order", () => {
    const v = view({ phase: "score", result });
    expect(bettorsOf(v, "1").map((p) => p.id)).toEqual(["a", "c"]);
    expect(bettorsOf(v, "0").map((p) => p.id)).toEqual(["j"]);
    expect(bettorsOf(v, "2")).toEqual([]);
  });

  it("is empty before the result exists, so bets are never leaked early", () => {
    expect(bettorsOf(view(), "1")).toEqual([]);
  });

  it("skips bettors that are not seated", () => {
    const v = view({ phase: "score", result: { ...result, bets: { ghost: "1" } } });
    expect(bettorsOf(v, "1")).toEqual([]);
  });
});

describe("authorOf", () => {
  it("finds the author once the result exists", () => {
    const v = view({ phase: "score", result });
    expect(authorOf(v, "2")?.id).toBe("c");
  });

  it("is undefined before the result, and for an unknown answer", () => {
    expect(authorOf(view(), "2")).toBeUndefined();
    expect(authorOf(view({ phase: "score", result }), "9")).toBeUndefined();
  });
});
