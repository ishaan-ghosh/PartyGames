import { describe, expect, it } from "vitest";
import { fillPrompt, filledText } from "./display";

describe("fillPrompt", () => {
  it("drops an answer into the blank, and drops its trailing period when the blank isn't at the end", () => {
    expect(fillPrompt("Prompt 1 ___.", ["Answer 7."])).toEqual([
      { text: "Prompt 1 ", fill: false },
      { text: "Answer 7", fill: true },
      { text: ".", fill: false },
    ]);
  });

  it("keeps the period when the blank is the very end of the prompt", () => {
    expect(fillPrompt("Prompt 2 ___", ["Answer 7."])).toEqual([
      { text: "Prompt 2 ", fill: false },
      { text: "Answer 7.", fill: true },
    ]);
  });

  it("fills several blanks in order", () => {
    expect(filledText("___ + ___ = Prompt 3.", ["Answer 1.", "Answer 2."])).toBe("Answer 1 + Answer 2 = Prompt 3.");
  });

  it("drops only one period, and keeps other end marks and ellipses", () => {
    expect(filledText("Prompt ___ now.", ["Answer!"])).toBe("Prompt Answer! now.");
    expect(filledText("Prompt ___ now.", ["Answer?"])).toBe("Prompt Answer? now.");
    expect(filledText("Prompt ___ now.", ["Answer..."])).toBe("Prompt Answer... now.");
  });

  it("shows a no-blank prompt's answer after the prompt", () => {
    expect(fillPrompt("Prompt 4.", ["Answer 1."])).toEqual([
      { text: "Prompt 4.", fill: false },
      { text: " ", fill: false },
      { text: "Answer 1.", fill: true },
    ]);
  });

  it("leaves blanks empty without parts, and for missing parts", () => {
    expect(fillPrompt("Prompt 5 ___.", null)).toEqual([
      { text: "Prompt 5 ", fill: false },
      { text: "", fill: true },
      { text: ".", fill: false },
    ]);
    expect(filledText("___ and ___.", ["Answer 1."])).toBe("Answer 1 and ____.");
    expect(filledText("Prompt 6.", null)).toBe("Prompt 6. ____");
  });

  it("keeps markup as literal text (React escapes it on render)", () => {
    expect(filledText("Prompt ___", ["<b>Answer</b>"])).toBe("Prompt <b>Answer</b>");
  });
});
