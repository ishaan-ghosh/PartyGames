import { describe, expect, it } from "vitest";
import { cardKey, cleanText, codePoints, levenshtein } from "./text";

describe("text helpers", () => {
  it("computes edit distance", () => {
    expect(levenshtein("kitten", "sitting")).toBe(3);
    expect(levenshtein("", "abc")).toBe(3);
    expect(levenshtein("same", "same")).toBe(0);
  });
});

describe("cleanText", () => {
  it("collapses whitespace runs, newlines and tabs included, and trims", () => {
    expect(cleanText("  Answer \t\n  1.  ")).toBe("Answer 1.");
    expect(cleanText("a  b")).toBe("a b");
  });

  it("removes control and format characters but keeps emoji joiners", () => {
    expect(cleanText("Ans​wer\u0007")).toBe("Answer");
    expect(cleanText("👨‍👩‍👧")).toBe("👨‍👩‍👧");
    expect(cleanText("❤️")).toBe("❤️");
  });

  it("collapses a double space left by a removed character", () => {
    expect(cleanText("a ​ b")).toBe("a b");
  });

  it("drops a BOM and returns empty text for invisible input", () => {
    expect(cleanText("﻿Answer")).toBe("Answer");
    expect(cleanText("​​")).toBe("");
  });
});

describe("cardKey", () => {
  it("ignores case and whitespace runs", () => {
    expect(cardKey("Answer  ONE.")).toBe(cardKey(" answer one. "));
    expect(cardKey("Answer 1.")).not.toBe(cardKey("Answer 2."));
  });
});

describe("codePoints", () => {
  it("counts emoji once per code point", () => {
    expect(codePoints("abc")).toBe(3);
    expect(codePoints("😀😀")).toBe(2);
    expect(codePoints("👨‍👩‍👧")).toBe(5);
  });
});
