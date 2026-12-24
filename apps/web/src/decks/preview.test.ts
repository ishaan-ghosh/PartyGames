import { describe, expect, it } from "vitest";
import { countText, previewOf } from "./preview";

const VALID = [
  "name: Placeholder Deck",
  "spice: spicy",
  "",
  "[prompts]",
  "Prompt 1 ___.",
  "___ + ___ = Prompt 2.",
  "",
  "[answers]",
  "Answer 1.",
  "Answer 2.",
  "Answer 3.",
].join("\n");

describe("previewOf", () => {
  it("summarises a valid deck", () => {
    const p = previewOf(VALID);
    expect(p).toMatchObject({
      name: "Placeholder Deck",
      spice: "spicy",
      promptCount: 2,
      answerCount: 3,
      prompts: ["Prompt 1 ___.", "___ + ___ = Prompt 2."],
      answers: ["Answer 1.", "Answer 2.", "Answer 3."],
      errors: [],
      canSave: true,
    });
  });

  it("shows only the first 5 prompts and answers but counts them all", () => {
    const prompts = Array.from({ length: 8 }, (_, i) => `Prompt ${i + 1} ___.`);
    const answers = Array.from({ length: 7 }, (_, i) => `Answer ${i + 1}.`);
    const p = previewOf(["name: Placeholder Deck", "spice: mild", "[prompts]", ...prompts, "[answers]", ...answers].join("\n"));
    expect(p.promptCount).toBe(8);
    expect(p.answerCount).toBe(7);
    expect(p.prompts).toEqual(prompts.slice(0, 5));
    expect(p.answers).toEqual(answers.slice(0, 5));
  });

  it("lists deck errors before line errors, and blocks saving", () => {
    const p = previewOf(["[prompts]", "Prompt 1 ___ ___ ___ ___.", "[answers]", "Answer 1."].join("\n"));
    expect(p.canSave).toBe(false);
    expect(p.name).toBeNull();
    const lineAt = p.errors.indexOf("line 2: prompt has 4 blanks, max 3");
    expect(lineAt).toBeGreaterThan(0);
    // Everything before the line error is a deck error.
    expect(p.errors.slice(0, lineAt).length).toBeGreaterThan(0);
  });

  it("keeps a deck with only line errors saveable and still lists them", () => {
    const p = previewOf(["name: Placeholder Deck", "spice: mild", "[prompts]", "Prompt 1 ___ ___ ___ ___.", "Prompt 2 ___.", "[answers]", "Answer 1."].join("\n"));
    expect(p.canSave).toBe(true);
    expect(p.errors).toEqual(["line 4: prompt has 4 blanks, max 3"]);
    expect(p.promptCount).toBe(1);
  });

  it("says how many line errors were left out when the parser capped them", () => {
    const bad = Array.from({ length: 250 }, () => "Prompt ___ ___ ___ ___.");
    const p = previewOf(["name: Placeholder Deck", "spice: mild", "[prompts]", ...bad, "Prompt 1 ___.", "[answers]", "Answer 1."].join("\n"));
    expect(p.canSave).toBe(true);
    expect(p.errors).toHaveLength(201);
    expect(p.errors[200]).toBe("and 50 more");
    expect(p.errors[0]).toMatch(/^line 4: /);
  });

  it("reports empty or unreadable text as an unsaveable deck", () => {
    expect(previewOf("").canSave).toBe(false);
    expect(previewOf("just some words").canSave).toBe(false);
  });
});

describe("countText", () => {
  it("pluralises", () => {
    expect(countText(1, "prompt")).toBe("1 prompt");
    expect(countText(0, "answer")).toBe("0 answers");
    expect(countText(2, "answer")).toBe("2 answers");
  });
});
