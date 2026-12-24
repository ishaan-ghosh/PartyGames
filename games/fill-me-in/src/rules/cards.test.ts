import { Rng, type ContentDeck, type GameContent, type PlayerInfo } from "@party/shared";
import { describe, expect, it } from "vitest";
import { answersNeeded, checkContent, keepCards, mergeCards, roundsFor } from "./cards";
import { defaultSettings } from "./settings";
import type { FillSettings } from "./types";

const deck = (id: string, prompts: string[], answers: string[]): ContentDeck => ({ id, name: `Placeholder ${id}`, spice: "mild", prompts, answers });
const promptsN = (n: number, blank = " ___") => Array.from({ length: n }, (_, i) => `Prompt ${i + 1}${blank}.`);
const answersN = (n: number) => Array.from({ length: n }, (_, i) => `Answer ${i + 1}.`);
const content = (...decks: ContentDeck[]): GameContent => ({ decks });
const people = (n: number): PlayerInfo[] =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}`, avatar: { emoji: "🦊", color: "#e53170" }, connected: true }));
const settings = (s: Partial<FillSettings> = {}): FillSettings => ({ ...defaultSettings, ...s });

describe("mergeCards", () => {
  it("merges decks and drops duplicate text, ignoring case and whitespace runs; the first copy wins", () => {
    const merged = mergeCards(content(
      deck("a", ["Prompt 1 ___.", "Prompt 2 ___."], ["Answer 1.", "Answer  TWO."]),
      deck("b", ["prompt 1  ___."], ["answer two.", "Answer 3."]),
    ));
    expect(merged.prompts).toEqual(["Prompt 1 ___.", "Prompt 2 ___."]);
    expect(merged.answers).toEqual(["Answer 1.", "Answer  TWO.", "Answer 3."]);
  });

  it("keeps prompts and answers apart: the same text may be both", () => {
    const merged = mergeCards(content(deck("a", ["Same text."], ["Same text."])));
    expect(merged).toEqual({ prompts: ["Same text."], answers: ["Same text."] });
  });
});

describe("how many cards a game keeps", () => {
  it("needs a full hand each plus one card per blank for every non-judge in every round", () => {
    expect(answersNeeded(4, ["Prompt 1 ___.", "___ and ___.", "Prompt 3."])).toBe(4 * 7 + (1 + 2 + 1) * 3);
    expect(roundsFor(4, settings({ judgeTurns: 3 }))).toBe(12);
  });

  it("is 1,272 answers in the worst case: 12 players, 3 judge turns, all 3-blank prompts", () => {
    expect(answersNeeded(12, Array.from({ length: 36 }, () => "___ ___ ___"))).toBe(1272);
  });

  it("keeps the first `rounds` shuffled prompts and exactly the answers needed, never repeating a card", () => {
    const c = content(deck("a", promptsN(20), answersN(200)));
    const kept = keepCards(c, 4, 4, new Rng(1));
    expect(kept.prompts).toHaveLength(4);
    expect(kept.answers).toHaveLength(answersNeeded(4, kept.prompts));
    expect(new Set(kept.prompts).size).toBe(4);
    expect(new Set(kept.answers).size).toBe(kept.answers.length);
    for (const p of kept.prompts) expect(promptsN(20)).toContain(p);
  });

  it("keeps exactly the formula count for no-blank prompts (one answer each)", () => {
    const c = content(deck("a", promptsN(3, ""), answersN(40)));
    const kept = keepCards(c, 3, 3, new Rng(9));
    expect(kept.answers).toHaveLength(3 * 7 + 3 * 1 * 2);
  });

  it("keeps every answer when the decks hold fewer than needed", () => {
    const c = content(deck("a", promptsN(4), answersN(30)));
    expect(keepCards(c, 4, 4, new Rng(3)).answers).toHaveLength(30);
  });

  it("is deterministic for a seed and advances the rng", () => {
    const c = content(deck("a", promptsN(20), answersN(200)));
    const r1 = new Rng(5);
    const r2 = new Rng(5);
    expect(keepCards(c, 4, 4, r1)).toEqual(keepCards(c, 4, 4, r2));
    expect(r1.seed).not.toBe(5);
    expect(keepCards(c, 4, 4, new Rng(6)).prompts).not.toEqual(keepCards(c, 4, 4, new Rng(5)).prompts);
  });
});

describe("checkContent (refused starts)", () => {
  const four = people(4);

  it("allows a start with exactly `rounds` prompts and exactly 8 answers per player", () => {
    expect(checkContent(settings(), content(deck("a", promptsN(4), answersN(32))), four)).toBeNull();
  });

  it("counts merged totals: a prompts-only deck and an answers-only deck together are enough", () => {
    expect(checkContent(settings(), content(deck("a", promptsN(4), []), deck("b", [], answersN(32))), four)).toBeNull();
  });

  it("refuses too few prompts, suggesting fewer judge turns only when there is more than one", () => {
    expect(checkContent(settings({ judgeTurns: 2 }), content(deck("a", promptsN(6), answersN(40))), four)).toBe(
      "The chosen decks have 6 prompts; this game needs 8. Pick more decks or fewer judge turns.",
    );
    expect(checkContent(settings(), content(deck("a", promptsN(1), answersN(40))), four)).toBe(
      "The chosen decks have 1 prompt; this game needs 4. Pick more decks.",
    );
  });

  it("refuses fewer than 8 answers per player, after dropping duplicates", () => {
    const answers = [...answersN(31), "answer 1."];
    expect(checkContent(settings(), content(deck("a", promptsN(4), answers)), four)).toBe(
      "The chosen decks have 31 answers; this game needs 32. Pick more decks.",
    );
  });

  it("refuses an empty choice, an empty library and a choice whose decks were all deleted", () => {
    expect(checkContent(settings({ decks: [] }), content(), four)).toBe("Pick at least one deck.");
    expect(checkContent(settings({ decks: "all" }), content(), four)).toBe("There are no decks yet. Add one on the Manage decks page.");
    expect(checkContent(settings({ decks: ["gone"] }), content(), four)).toBe("None of the chosen decks exist any more. Pick decks again.");
  });
});
