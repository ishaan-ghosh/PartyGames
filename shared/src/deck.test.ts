import { describe, expect, it } from "vitest";
import { DECK_LIMITS, formatDeck, lineErrorText, parseDeck, validDeck } from "./deck";
import type { Deck } from "./deck";

const lines = (...l: string[]) => l.join("\n");

const BASIC = lines(
  "name: Placeholder Deck",
  "spice: mild",
  "",
  "[prompts]",
  "Prompt 1 ___.",
  "___ + ___ = Prompt 2.",
  "",
  "[answers]",
  "Answer 1.",
  "Answer 2.",
);

describe("parseDeck: header and sections", () => {
  it("reads the name, the spice and the cards in both sections", () => {
    const p = parseDeck(BASIC);
    expect(p).toEqual({
      name: "Placeholder Deck",
      spice: "mild",
      prompts: ["Prompt 1 ___.", "___ + ___ = Prompt 2."],
      answers: ["Answer 1.", "Answer 2."],
      deckErrors: [],
      lineErrors: [],
      lineErrorCount: 0,
    });
  });

  it("accepts the sections in either order and a deck with only one of them", () => {
    const answersFirst = parseDeck(lines("name: Placeholder Deck", "spice: wild", "[answers]", "Answer 1.", "[prompts]", "Prompt 1 ___."));
    expect(answersFirst.prompts).toEqual(["Prompt 1 ___."]);
    expect(answersFirst.answers).toEqual(["Answer 1."]);
    const promptsOnly = parseDeck(lines("name: Placeholder Deck", "spice: wild", "[prompts]", "Prompt 1 ___."));
    expect(validDeck(promptsOnly)).toEqual({ name: "Placeholder Deck", spice: "wild", prompts: ["Prompt 1 ___."], answers: [] });
    const answersOnly = parseDeck(lines("name: Placeholder Deck", "spice: spicy", "[answers]", "Answer 1."));
    expect(validDeck(answersOnly)).toEqual({ name: "Placeholder Deck", spice: "spicy", prompts: [], answers: ["Answer 1."] });
  });

  it("ignores keys', values' and section names' case and spaces inside the brackets", () => {
    const p = parseDeck(lines("NAME: Placeholder Deck", "Spice: MILD", "[PROMPTS]", "Prompt 1 ___.", "[ answers ]", "Answer 1."));
    expect(p.name).toBe("Placeholder Deck");
    expect(p.spice).toBe("mild");
    expect(p.prompts).toEqual(["Prompt 1 ___."]);
    expect(p.answers).toEqual(["Answer 1."]);
    expect(p.lineErrorCount).toBe(0);
  });

  it("ignores blank lines, # comments and surrounding whitespace", () => {
    const p = parseDeck(lines("# a comment", "  name:   Placeholder Deck  ", "", "   ", "spice: mild", "  # indented comment", "[answers]", "   Answer 1.   ", "# Answer 2."));
    expect(p.name).toBe("Placeholder Deck");
    expect(p.answers).toEqual(["Answer 1."]);
    expect(p.lineErrorCount).toBe(0);
  });

  it("reports header problems as line errors and keeps the first of a repeated header", () => {
    const p = parseDeck(
      lines(
        "name: Placeholder Deck", // 1
        "name: Other Deck", // 2
        "spice: hot", // 3
        "Colour: red", // 4
        "just some words", // 5
        "spice: wild", // 6
        "[prompts]", // 7
        "Prompt 1 ___.", // 8
      ),
    );
    expect(p.name).toBe("Placeholder Deck");
    expect(p.spice).toBeNull();
    expect(p.lineErrors.map(lineErrorText)).toEqual([
      "line 2: name is given twice",
      "line 3: spice must be mild, spicy or wild",
      'line 4: unknown header "colour"',
      "line 5: not a header line",
      "line 6: spice is given twice",
    ]);
    expect(p.deckErrors).toEqual(['Add a "spice:" line (mild, spicy or wild) before the first section.']);
    expect(validDeck(p)).toBeNull();
  });

  it("refuses an empty name and a name over 40 characters, and takes exactly 40", () => {
    const empty = parseDeck(lines("name:", "spice: mild", "[answers]", "Answer 1."));
    expect(empty.name).toBeNull();
    expect(empty.lineErrors).toEqual([{ line: 1, reason: "name is empty" }]);
    expect(empty.deckErrors).toEqual(['Add a "name:" line before the first section.']);

    const long = parseDeck(lines(`name: ${"n".repeat(41)}`, "spice: mild", "[answers]", "Answer 1."));
    expect(long.name).toBeNull();
    expect(long.lineErrors).toEqual([{ line: 1, reason: "name is over 40 characters" }]);

    const exact = parseDeck(lines(`name: ${"😀".repeat(40)}`, "spice: mild", "[answers]", "Answer 1."));
    expect(exact.name).toBe("😀".repeat(40));
    expect(exact.lineErrorCount).toBe(0);
  });

  it("treats header-looking lines inside a section as cards", () => {
    const p = parseDeck(lines("name: Placeholder Deck", "spice: mild", "[answers]", "name: Answer 1", "spice: Answer 2"));
    expect(p.answers).toEqual(["name: Answer 1", "spice: Answer 2"]);
    expect(p.lineErrorCount).toBe(0);
  });

  it("flags unknown and repeated sections; cards after a repeated section still join it", () => {
    const p = parseDeck(
      lines(
        "name: Placeholder Deck", // 1
        "spice: mild", // 2
        "[prompts]", // 3
        "Prompt 1 ___.", // 4
        "[ Extras ]", // 5
        "Extra 1.", // 6
        "# a comment", // 7
        "Extra 2.", // 8
        "[answers]", // 9
        "Answer 1.", // 10
        "[prompts]", // 11
        "Prompt 2 ___.", // 12
        "[ANSWERS]", // 13
        "Answer 2.", // 14
      ),
    );
    expect(p.lineErrors.map(lineErrorText)).toEqual([
      "line 5: unknown section [Extras]",
      "line 6: not in [prompts] or [answers]",
      "line 8: not in [prompts] or [answers]",
      "line 11: section [prompts] appears twice",
      "line 13: section [answers] appears twice",
    ]);
    expect(p.prompts).toEqual(["Prompt 1 ___.", "Prompt 2 ___."]);
    expect(p.answers).toEqual(["Answer 1.", "Answer 2."]);
    expect(p.deckErrors).toEqual([]);
  });

  it("applies the card rules and drops duplicates silently, keeping the first", () => {
    const p = parseDeck(
      lines(
        "name: Placeholder Deck", // 1
        "spice: mild", // 2
        "[prompts]", // 3
        "Prompt 1 ___ ___ ___ ___.", // 4
        "Prompt 2 ___ ___ ___.", // 5
        "​", // 6
        "[answers]", // 7
        "x".repeat(201), // 8
        "Answer 1.", // 9
        "answer    1.", // 10
        "ANSWER 1.", // 11
        "Answer 2.", // 12
      ),
    );
    expect(p.lineErrors.map(lineErrorText)).toEqual([
      "line 4: prompt has 4 blanks, max 3",
      "line 6: card has no visible text",
      "line 8: card is over 200 characters",
    ]);
    expect(p.prompts).toEqual(["Prompt 2 ___ ___ ___."]);
    expect(p.answers).toEqual(["Answer 1.", "Answer 2."]);
  });

  it("keeps the same text in both sections, and a deck with line errors but no deck errors is valid", () => {
    const p = parseDeck(lines("name: Placeholder Deck", "spice: mild", "[prompts]", "Same text.", "[answers]", "Same text.", "Prompt ___ ___ ___ ___."));
    expect(p.prompts).toEqual(["Same text."]);
    expect(p.answers).toEqual(["Same text.", "Prompt ___ ___ ___ ___."]);
    const ok = parseDeck(lines("name: Placeholder Deck", "spice: mild", "[prompts]", "Prompt ___ ___ ___ ___.", "Prompt 1 ___."));
    expect(ok.lineErrorCount).toBe(1);
    expect(ok.deckErrors).toEqual([]);
    expect(validDeck(ok)).toEqual({ name: "Placeholder Deck", spice: "mild", prompts: ["Prompt 1 ___."], answers: [] });
  });

  it("counts line numbers from the first line, with or without a BOM and with CRLF", () => {
    const p = parseDeck("﻿Colour: red\r\nname: Placeholder Deck\r\nspice: mild\r\n[answers]\r\nAnswer 1.\r\n");
    expect(p.lineErrors).toEqual([{ line: 1, reason: 'unknown header "colour"' }]);
    expect(p.name).toBe("Placeholder Deck");
    expect(p.answers).toEqual(["Answer 1."]);
  });

  it("pasted from a notes app", () => {
    const text = [
      "﻿name: Placeholder Deck  ",
      "spice:\tMILD ",
      "",
      "[prompts] ",
      "Prompt 1\t___.   ",
      "Prompt 2 __ is not a blank.",
      "Prompt 3 ______ and ___.",
      "[answers]",
      "\tAns​wer 1.\t",
      "<b>markup</b> Answer 2.",
      "Answer  3.",
    ].join("\r\n");
    const p = parseDeck(text);
    expect(p.name).toBe("Placeholder Deck");
    expect(p.spice).toBe("mild");
    expect(p.prompts).toEqual(["Prompt 1 ___.", "Prompt 2 __ is not a blank.", "Prompt 3 ______ and ___."]);
    expect(p.prompts.map((s) => s.match(/_{3,}/g)?.length ?? 0)).toEqual([1, 0, 2]);
    expect(p.answers).toEqual(["Answer 1.", "<b>markup</b> Answer 2.", "Answer 3."]);
    expect(p.lineErrorCount).toBe(0);
    expect(p.deckErrors).toEqual([]);
  });
});

describe("lineErrorText", () => {
  it("joins the line number and the reason", () => {
    expect(lineErrorText({ line: 14, reason: "prompt has 4 blanks, max 3" })).toBe("line 14: prompt has 4 blanks, max 3");
  });
});

describe("parseDeck: limits and deck errors", () => {
  const HEAD = "name: Placeholder Deck\nspice: mild\n";

  it("counts card length in code points: 200 emoji pass, 201 fail", () => {
    const p = parseDeck(`${HEAD}[answers]\n${"😀".repeat(200)}\n${"😀".repeat(201)}\n`);
    expect(p.answers).toEqual(["😀".repeat(200)]);
    expect(p.lineErrors).toEqual([{ line: 5, reason: "card is over 200 characters" }]);
  });

  it("allows 2,000 cards and marks 2,001 as a deck error without cutting any", () => {
    const build = (prompts: number, answers: number) => {
      const out = [HEAD, "[prompts]"];
      for (let i = 1; i <= prompts; i++) out.push(`Prompt ${i} ___.`);
      out.push("[answers]");
      for (let i = 1; i <= answers; i++) out.push(`Answer ${i}.`);
      return out.join("\n");
    };
    const ok = parseDeck(build(1000, 1000));
    expect(ok.deckErrors).toEqual([]);
    expect(validDeck(ok)?.answers).toHaveLength(1000);

    const over = parseDeck(build(1000, 1001));
    expect(over.deckErrors).toEqual(["The deck has 2,001 cards; the most is 2,000."]);
    expect(over.prompts).toHaveLength(1000);
    expect(over.answers).toHaveLength(1001);
    expect(validDeck(over)).toBeNull();
  });

  it("counts cards after merging duplicates", () => {
    const rows = [HEAD, "[answers]"];
    for (let i = 0; i < 2500; i++) rows.push(`Answer ${i % 10}.`);
    const p = parseDeck(rows.join("\n"));
    expect(p.answers).toHaveLength(10);
    expect(p.deckErrors).toEqual([]);
  });

  it("accepts a file of exactly 512 KB and refuses one byte more", () => {
    const base = `${HEAD}[answers]\nAnswer 1.\n# `;
    const pad = DECK_LIMITS.fileBytes - new TextEncoder().encode(base).byteLength;
    const exact = base + "x".repeat(pad);
    expect(new TextEncoder().encode(exact).byteLength).toBe(512 * 1024);
    expect(parseDeck(exact).deckErrors).toEqual([]);

    const over = parseDeck(`${exact}x`);
    expect(over).toEqual({ name: null, spice: null, prompts: [], answers: [], deckErrors: ["The file is over 512 KB."], lineErrors: [], lineErrorCount: 0 });
  });

  it("measures the file in bytes, not characters", () => {
    const wide = `${HEAD}[answers]\nAnswer 1.\n# ${"😀".repeat(DECK_LIMITS.fileBytes / 4)}`;
    expect(parseDeck(wide).deckErrors).toEqual(["The file is over 512 KB."]);
  });

  it("gives the deck errors in order: name, spice, no cards", () => {
    expect(parseDeck("").deckErrors).toEqual([
      'Add a "name:" line before the first section.',
      'Add a "spice:" line (mild, spicy or wild) before the first section.',
      "The deck has no cards.",
    ]);
    expect(parseDeck("name: Placeholder Deck\nspice: mild\n[prompts]\n[answers]\n").deckErrors).toEqual(["The deck has no cards."]);
  });

  it("lists at most 200 line errors in line order and reports the true total", () => {
    const rows = [HEAD, "[prompts]"];
    for (let i = 1; i <= 250; i++) rows.push(`Prompt ${i} ___ ___ ___ ___.`);
    const p = parseDeck(rows.join("\n"));
    expect(p.lineErrors).toHaveLength(200);
    expect(p.lineErrorCount).toBe(250);
    expect(p.lineErrors[0]).toEqual({ line: 5, reason: "prompt has 4 blanks, max 3" });
    expect(p.lineErrors[199]?.line).toBe(204);
    expect(p.deckErrors).toEqual(["The deck has no cards."]);
  });
});

describe("formatDeck", () => {
  it("writes the header, then both sections, one card per line", () => {
    const deck: Deck = { name: "Placeholder Deck", spice: "spicy", prompts: ["Prompt 1 ___.", "___ + ___ = Prompt 2."], answers: ["Answer 1."] };
    expect(formatDeck(deck)).toBe("name: Placeholder Deck\nspice: spicy\n\n[prompts]\nPrompt 1 ___.\n___ + ___ = Prompt 2.\n\n[answers]\nAnswer 1.\n");
  });

  it("writes an empty section header when a section has no cards", () => {
    const deck: Deck = { name: "Placeholder Deck", spice: "mild", prompts: [], answers: ["Answer 1."] };
    expect(formatDeck(deck)).toBe("name: Placeholder Deck\nspice: mild\n\n[prompts]\n\n[answers]\nAnswer 1.\n");
  });
});

describe("format then parse", () => {
  const roundTrip = (deck: Deck) => validDeck(parseDeck(formatDeck(deck)));

  it("returns the same deck", () => {
    const deck = validDeck(parseDeck(BASIC));
    expect(deck).not.toBeNull();
    expect(roundTrip(deck!)).toEqual(deck);
  });

  it("holds for a deck with only prompts and for one with only answers", () => {
    const prompts: Deck = { name: "Placeholder Deck", spice: "wild", prompts: ["Prompt 1 ___.", "Prompt 2."], answers: [] };
    const answers: Deck = { name: "Placeholder Deck", spice: "mild", prompts: [], answers: ["Answer 1.", "Answer 2."] };
    expect(roundTrip(prompts)).toEqual(prompts);
    expect(roundTrip(answers)).toEqual(answers);
  });

  it("holds for multi-blank prompts, emoji and cards at the length limit", () => {
    const deck: Deck = {
      name: "😀 Placeholder Deck",
      spice: "spicy",
      prompts: ["___ and ______ and ___.", "No blank here.", "😀".repeat(200)],
      answers: ["Answer 1. 😀", "👨‍👩‍👧 Answer 2.", "<b>Answer 3.</b>"],
    };
    expect(roundTrip(deck)).toEqual(deck);
  });

  it("never keeps a card that would be re-read as a comment or a section", () => {
    const parsed = validDeck(parseDeck("name: Placeholder Deck\nspice: mild\n[answers]\nAnswer 1.\n\u200b#1 Answer.\n\u200b[answers]\n"));
    expect(parsed?.answers).toEqual(["Answer 1."]);
    expect(roundTrip(parsed!)).toEqual(parsed);
  });

  it("holds for a deck parsed from messy input with line errors", () => {
    const messy = "﻿NAME:  Placeholder   Deck\r\nSPICE: Wild\r\n[ Prompts ]\r\nPrompt 1 ___.\r\nprompt 1   ___.\r\nPrompt ___ ___ ___ ___.\r\n[ANSWERS]\r\nAnswer 1.\r\n";
    const deck = validDeck(parseDeck(messy));
    expect(deck).toEqual({ name: "Placeholder Deck", spice: "wild", prompts: ["Prompt 1 ___."], answers: ["Answer 1."] });
    expect(roundTrip(deck!)).toEqual(deck);
    expect(parseDeck(formatDeck(deck!)).lineErrorCount).toBe(0);
  });
});

describe("credit line", () => {
  const withCredit = (...credit: string[]) => lines("name: Placeholder Deck", "spice: mild", ...credit, "[answers]", "Answer 1.");

  it("is optional, cleaned, and survives a format-then-parse round trip", () => {
    expect(validDeck(parseDeck(withCredit()))).not.toHaveProperty("credit");
    const deck = validDeck(parseDeck(withCredit("Credit:  Placeholder Author,   CC BY 4.0: example ")));
    expect(deck?.credit).toBe("Placeholder Author, CC BY 4.0: example");
    expect(formatDeck(deck!)).toContain("spice: mild\ncredit: Placeholder Author, CC BY 4.0: example\n\n[prompts]");
    expect(validDeck(parseDeck(formatDeck(deck!)))).toEqual(deck);
  });

  it("reports an empty, repeated or over-long credit without blocking the deck", () => {
    expect(parseDeck(withCredit("credit:")).lineErrors).toEqual([{ line: 3, reason: "credit is empty" }]);
    const twice = parseDeck(withCredit("credit: A", "credit: B"));
    expect(twice.credit).toBe("A");
    expect(twice.lineErrors).toEqual([{ line: 4, reason: "credit is given twice" }]);
    const long = parseDeck(withCredit(`credit: ${"c".repeat(201)}`));
    expect(long.lineErrors).toEqual([{ line: 3, reason: "credit is over 200 characters" }]);
    expect(validDeck(long)).not.toBeNull();
    expect(parseDeck(withCredit(`credit: ${"c".repeat(200)}`)).credit).toHaveLength(200);
  });
});
