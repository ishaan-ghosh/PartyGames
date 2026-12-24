import { parseDeck } from "@party/shared";
import { describe, expect, it } from "vitest";
import { cardsFromPages, deckTextFromPdf, formatPages, parsePages, type PdfText } from "./pdfCards";

/** A card cell: its lines from the top down, then a small footer, as printable sheets have. */
function cell(col: number, row: number, lines: string[], footer = "Placeholder Footer"): PdfText[] {
  const x = 40 + col * 140;
  const top = 700 - row * 140;
  return [
    ...lines.map((text, i) => ({ text, x, y: top - i * 16, width: text.length * 6, size: 13 })),
    { text: footer, x: x + 10, y: top - 110, width: 50, size: 5 },
  ];
}

describe("cardsFromPages", () => {
  it("joins a card's lines, keeps neighbours apart, and drops footers", () => {
    const page = [...cell(0, 0, ["Answer 1", "goes on."]), ...cell(1, 0, ["Answer 2."]), ...cell(0, 1, ["Answer 3."]), ...cell(1, 1, ["Answer 4", "is also", "long."])];
    expect(cardsFromPages([page])).toEqual([{ page: 1, cards: ["Answer 1 goes on.", "Answer 2.", "Answer 3.", "Answer 4 is also long."], prompts: false }]);
  });

  it("joins a line split into several runs, with spaces only where there is a gap", () => {
    const runs: PdfText[] = [
      { text: "Ans", x: 40, y: 700, width: 18, size: 13 },
      { text: "wer", x: 58, y: 700, width: 18, size: 13 },
      { text: "one.", x: 80, y: 700, width: 24, size: 13 },
    ];
    expect(cardsFromPages([runs])[0]!.cards).toEqual(["Answer one."]);
  });

  it("marks a page with blanks as prompts and writes any blank as three underscores", () => {
    const prompts = [...cell(0, 0, ["Prompt 1", "__________."]), ...cell(1, 0, ["_ _ _ _ then", "Prompt 2?"]), ...cell(2, 0, ["Prompt 3 has no blank."])];
    const [first, second] = cardsFromPages([prompts, cell(0, 0, ["Answer 1."])]);
    expect(first).toEqual({ page: 1, cards: ["Prompt 1 ___.", "___ then Prompt 2?", "Prompt 3 has no blank."], prompts: true });
    expect(second).toMatchObject({ page: 2, prompts: false });
  });

  it("leaves out pick marks, small print and pages without cards", () => {
    const page = [...cell(0, 0, ["Prompt 1 ___ and ___."], "Small print A"), { text: "PICK 2", x: 120, y: 590, width: 30, size: 11 }];
    expect(cardsFromPages([[], page])).toEqual([{ page: 2, cards: ["Prompt 1 ___ and ___."], prompts: true }]);
  });
});

describe("a blank line inside a card", () => {
  const line = (text: string, x: number, y: number, size = 10): PdfText => ({ text, x, y, width: text.length * 6, size });
  const cards = (...pages: PdfText[][]) => cardsFromPages(pages).flatMap((p) => p.cards);

  it("keeps the card whole when the cards themselves are further apart", () => {
    // Lines 12 apart; the blank line makes that 24; the next cards start 40 below.
    const page = [line("Answer 1", 40, 700), line("goes on.", 40, 688), line("And on.", 40, 664), line("Answer 2.", 40, 624), line("Answer 3.", 40, 584)];
    expect(cards(page)).toEqual(["Answer 1 goes on. And on.", "Answer 2.", "Answer 3."]);
    // Text that starts elsewhere isn't the card's next paragraph.
    expect(cards([line("Answer 1.", 40, 700), line("Answer 2.", 60, 676), line("Answer 3.", 40, 600), line("Answer 4.", 60, 560)])).toHaveLength(4);
  });

  it("does so on sheets with few cards, or where every card has one", () => {
    const card = (n: number, x: number, top: number) => [line(`Answer ${n}`, x, top), line(`and on ${n}.`, x, top - 24)];
    const whole = (n: number) => `Answer ${n} and on ${n}.`;
    // A last page with one row; one card a page; a full sheet.
    expect(cards([...card(1, 40, 700), line("Answer 2.", 190, 700), line("Answer 3.", 340, 700)])).toEqual([whole(1), "Answer 2.", "Answer 3."]);
    expect(cards(card(1, 40, 700), card(2, 40, 700))).toEqual([whole(1), whole(2)]);
    const sheet = Array.from({ length: 12 }, (_, i) => card(i + 1, 40 + (i % 3) * 150, 700 - Math.floor(i / 3) * 150)).flat();
    expect(cards(sheet)).toHaveLength(12);
  });

  it("keeps the cards of an evenly spaced list or grid apart", () => {
    const list = Array.from({ length: 12 }, (_, i) => line(`Answer ${i + 1}.`, 40, 700 - i * 24));
    expect(cards(list)).toHaveLength(12);
    const grid = Array.from({ length: 12 }, (_, i) => line(`Answer ${i + 1}.`, 40 + (i % 3) * 150, 700 - Math.floor(i / 3) * 25));
    expect(cards(grid)).toHaveLength(12);
    expect(cards(list, [line("Answer 13.", 40, 700), line("Answer 14.", 40, 676)])).toHaveLength(14); // a short last page
  });

  it("isn't thrown by a page of rules in front of the cards", () => {
    const rules = Array.from({ length: 6 }, (_, i) => line(`Rule ${i + 1}.`, 40, 700 - i * 24));
    const sheet = [line("Answer 1", 40, 700), line("goes on.", 40, 676), line("Answer 2.", 40, 600)];
    expect(cards(rules, sheet, [line("Answer 3.", 40, 700)]).slice(6)).toEqual(["Answer 1 goes on.", "Answer 2.", "Answer 3."]);
    expect(cards(rules, sheet).slice(6)).toEqual(["Answer 1 goes on.", "Answer 2."]); // as many pages of rules as of cards
  });

  it("never takes a pick mark or a footer for the card's next paragraph", () => {
    const sheet = (foot: (n: number) => PdfText) => [0, 1, 2, 3].flatMap((n) => [line(`Prompt ${n + 1} ___ and ___.`, 40, 700 - n * 90), foot(n)]);
    const want = [1, 2, 3, 4].map((n) => `Prompt ${n} ___ and ___.`);
    expect(cards(sheet((n) => line("PICK 2", 40, 678 - n * 90)))).toEqual(want);
    expect(cards(sheet((n) => line("Placeholder Footer", 40, 678 - n * 90, 8)))).toEqual(want);
  });
});

describe("cards that need care", () => {
  const read = (...lines: string[]) => cardsFromPages([cell(0, 0, lines)])[0]?.cards ?? [];

  it("keeps two blanks side by side apart, and joins a drawn-out one", () => {
    expect(read("______ ______ Prompt 1.")).toEqual(["___ ___ Prompt 1."]);
    expect(read("_ _ _ _ Prompt 2.")).toEqual(["___ Prompt 2."]);
    expect(read("__ Prompt 3.")).toEqual(["___ Prompt 3."]);
  });

  it("drops stacked pick and draw marks", () => {
    expect(read("DRAW 2", "PICK 3")).toEqual([]);
    expect(read("Pick 3 cards.")).toEqual(["Pick 3 cards."]);
  });

  it("keeps a card in brackets, and every card after it", () => {
    const p = parseDeck(deckTextFromPdf([{ page: 1, cards: ["[Placeholder]", "Answer 2."], prompts: false }], [], "Deck"));
    expect(p.answers).toEqual(["[Placeholder].", "Answer 2."]);
    expect(p.lineErrorCount).toBe(1); // only the empty credit line, which the person fills in
    const hidden = parseDeck(deckTextFromPdf([{ page: 1, cards: ["\u200b[Placeholder]", "\u200b#2 Answer.", "Answer 3."], prompts: false }], [], "Deck"));
    expect(hidden.answers).toEqual(["[Placeholder].", "2 Answer.", "Answer 3."]);
  });
});

describe("page lists", () => {
  it("formats and reads ranges", () => {
    expect(formatPages([7, 1, 2, 3])).toBe("1-3, 7");
    expect(parsePages("1-3, 7", 9)).toEqual([1, 2, 3, 7]);
    expect(parsePages("", 9)).toEqual([]);
    for (const bad of ["x", "0", "3-1", "10", "1-", "1 2"]) expect(parsePages(bad, 9), bad).toBeNull();
  });
});

describe("deckTextFromPdf", () => {
  it("makes text the deck parser accepts, with prompts from the chosen pages", () => {
    const pages = [{ page: 1, cards: ["Prompt 1 ___."], prompts: true }, { page: 2, cards: ["#1 Answer.", "Answer 2."], prompts: false }];
    const p = parseDeck(deckTextFromPdf(pages, [1], "Placeholder Deck").replace("credit: ", "credit: Placeholder Author"));
    expect(p).toMatchObject({ name: "Placeholder Deck", credit: "Placeholder Author", prompts: ["Prompt 1 ___."], answers: ["1 Answer.", "Answer 2."], deckErrors: [], lineErrorCount: 0 });
  });
});
