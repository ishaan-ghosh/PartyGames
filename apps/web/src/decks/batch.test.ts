import { describe, expect, it } from "vitest";
import { markSeen, nameFromFile, namesProblem, noCards, takeNew } from "./batch";

const pages = (prompts: string[], answers: string[]) => [
  { page: 1, cards: prompts, prompts: true },
  { page: 2, cards: answers, prompts: false },
];

describe("takeNew", () => {
  it("keeps a card only the first time it appears, across files and the library", () => {
    const seen = noCards();
    markSeen("name: Placeholder\nspice: mild\n[answers]\nAnswer 1.\n", seen);
    expect(takeNew(pages(["Prompt 1 ___."], ["ANSWER  1.", "Answer 2."]), seen)).toEqual({ prompts: ["Prompt 1 ___."], answers: ["Answer 2."], repeated: 1, skipped: 0, problem: null });
    expect(takeNew(pages(["prompt 1 ___."], ["Answer 2.", "Answer 3."]), seen)).toEqual({ prompts: [], answers: ["Answer 3."], repeated: 2, skipped: 0, problem: null });
    expect(takeNew(pages(["Prompt 1 ___."], ["Answer 3."]), seen)).toEqual({ prompts: [], answers: [], repeated: 2, skipped: 0, problem: null });
  });

  it("treats the same text as a prompt and as an answer separately", () => {
    const seen = noCards();
    takeNew([{ page: 1, cards: ["Same text."], prompts: false }], seen);
    expect(takeNew([{ page: 1, cards: ["Same text.", "Prompt ___."], prompts: true }], seen).prompts).toEqual(["Same text.", "Prompt ___."]);
  });
});

describe("cards that can't be imported", () => {
  const many = (n: number, from = 1) => Array.from({ length: n }, (_, i) => `Answer ${from + i}.`);

  it("counts the cards the deck rules refuse", () => {
    const got = takeNew(pages(["Prompt 1 ___.", "___ ___ ___ ___ Prompt 2."], ["x".repeat(201), "Answer 1."]), noCards());
    expect(got).toEqual({ prompts: ["Prompt 1 ___."], answers: ["Answer 1."], repeated: 0, skipped: 2, problem: null });
  });

  it("leaves the cards of a file that can't be a deck for the files after it", () => {
    const seen = noCards();
    expect(takeNew(pages([], many(2_001)), seen).problem).toBe("Has 2001 new cards; a deck holds 2000.");
    expect(takeNew(pages([], many(50)), seen)).toMatchObject({ repeated: 0, problem: null });
  });

  it("says when a file has too much text, or no cards", () => {
    const long = Array.from({ length: 2_700 }, (_, i) => `${i} `.padEnd(199, "x"));
    expect(takeNew(pages([], long), noCards()).problem).toBe("Has over 512 KB of card text, too much for one deck.");
    expect(takeNew([], noCards()).problem).toBe("No cards found in this file.");
  });
});

describe("batch names", () => {
  it("uses a readable file name and replaces a meaningless one", () => {
    expect(nameFromFile("Placeholder_Deck-v2.pdf", 1)).toBe("Placeholder Deck v2");
    expect(nameFromFile("0123456789abcdef0123456789abcdef01234567.pdf", 3)).toBe("Deck 3");
    expect(nameFromFile(".pdf", 2)).toBe("Deck 2");
  });

  it("finds empty, long, taken and repeated names", () => {
    expect(namesProblem(["A", "B"], ["C"])).toBeNull();
    expect(namesProblem(["A", " "], [])).toBe("Give every deck a name.");
    expect(namesProblem(["n".repeat(41)], [])).toContain("over 40 characters");
    expect(namesProblem(["c"], ["C"])).toBe('There is already a deck called "c".');
    expect(namesProblem(["A", "a"], [])).toBe('There is already a deck called "a".');
  });
});
