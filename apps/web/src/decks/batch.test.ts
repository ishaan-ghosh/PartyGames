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
    expect(takeNew(pages(["Prompt 1 ___."], ["ANSWER  1.", "Answer 2."]), seen)).toEqual({ prompts: ["Prompt 1 ___."], answers: ["Answer 2."], repeated: 1 });
    expect(takeNew(pages(["prompt 1 ___."], ["Answer 2.", "Answer 3."]), seen)).toEqual({ prompts: [], answers: ["Answer 3."], repeated: 2 });
    expect(takeNew(pages(["Prompt 1 ___."], ["Answer 3."]), seen)).toEqual({ prompts: [], answers: [], repeated: 2 });
  });

  it("treats the same text as a prompt and as an answer separately", () => {
    const seen = noCards();
    takeNew([{ page: 1, cards: ["Same text."], prompts: false }], seen);
    expect(takeNew([{ page: 1, cards: ["Same text.", "Prompt ___."], prompts: true }], seen).prompts).toEqual(["Same text.", "Prompt ___."]);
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
