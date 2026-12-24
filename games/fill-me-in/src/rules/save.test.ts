import { describe, expect, it } from "vitest";
import { joinSave, splitSave } from "./save";
import type { FillState } from "./types";

/** A minimal mid-game state holding `p` prompts and `a` answers (Task 8's engine is not needed here). */
function stateWith(p: number, a: number): FillState {
  const prompts = Array.from({ length: p }, (_, i) => `Prompt ${i + 1} ___.`);
  const answers = Array.from({ length: a }, (_, i) => `Answer ${i + 1}.`);
  return {
    seed: 99, cardRev: "c42",
    settings: { decks: "all", judgeTurns: 1, playTime: 60, writeIns: 2 },
    players: [], scores: { p1: 3 }, connected: {}, offlineSince: {}, kicked: [],
    cards: { prompts, answers }, promptCount: p, answerCount: a,
    draw: [3, 2], discard: [1], hands: { p1: [0] }, writeInsLeft: { p1: 2 },
    round: 0, rounds: p, phase: "play", phaseEndsAt: 60_000, notice: null,
    plays: [], order: [], revealed: 0, lastRevealAt: null, bets: {}, winner: null, crowd: false, gained: {},
  };
}

describe("saving the game's cards", () => {
  it("moves the cards into parts of at most 500, leaving only indices in the record", () => {
    const s = stateWith(36, 1272);
    const { state, parts } = splitSave(s);
    expect(state.cards).toEqual({ prompts: [], answers: [] });
    expect(state.hands).toEqual({ p1: [0] });
    expect(Object.keys(parts).sort()).toEqual(["cards.a.0", "cards.a.1", "cards.a.2", "cards.p.0"]);
    expect((parts["cards.a.2"]!.value as string[]).length).toBe(272);
    expect(s.cards.answers).toHaveLength(1272); // the state itself is untouched
  });

  it("gives parts a rev from the game's seed, so later saves skip them", () => {
    const s = stateWith(4, 600);
    const first = splitSave(s).parts;
    s.scores.p1 = 9;
    s.draw.pop();
    const later = splitSave(s).parts;
    for (const k of Object.keys(first)) expect(later[k]!.rev).toBe(first[k]!.rev);
    expect(first["cards.a.0"]!.rev).toContain("c42");
  });

  it("restores the cards from their parts", () => {
    const s = stateWith(36, 1272);
    const { state, parts } = splitSave(s);
    const record = structuredClone(state);
    const values = Object.fromEntries(Object.entries(parts).map(([k, p]) => [k, structuredClone(p.value)]));
    const back = joinSave(record, values);
    expect(back.cards).toEqual(s.cards);
    expect(back.phase).toBe("play");
  });

  it("ends the game when a card part is missing or damaged", () => {
    for (const damage of [
      (v: Record<string, unknown>) => delete v["cards.a.1"],
      (v: Record<string, unknown>) => (v["cards.p.0"] = "junk"),
      (v: Record<string, unknown>) => (v["cards.a.0"] = [1, 2, 3]),
      (v: Record<string, unknown>) => (v["cards.a.2"] = (v["cards.a.2"] as string[]).slice(1)),
    ]) {
      const { state, parts } = splitSave(stateWith(36, 1272));
      const values: Record<string, unknown> = Object.fromEntries(Object.entries(parts).map(([k, p]) => [k, p.value]));
      damage(values);
      const back = joinSave(structuredClone(state), values);
      expect(back.phase).toBe("over");
      expect(back.phaseEndsAt).toBeNull();
      expect(back.scores).toEqual({ p1: 3 }); // the scores stand
    }
  });
});
