import { describe, expect, it } from "vitest";
import {
  addWriteIn,
  canAddWriteIn,
  cleanWriteIn,
  pickNumber,
  playAction,
  previewParts,
  removePick,
  slotCount,
  toggleCard,
  writeInsAvailable,
  type Chosen,
} from "./picks";

const c = (n: number) => ({ id: `c${n}`, text: `Answer ${n}.` });

function tap(picks: Chosen[], blanks: number, ...cards: number[]): Chosen[] {
  return cards.reduce((acc, n) => toggleCard(acc, c(n), blanks), picks);
}

describe("slotCount", () => {
  it("is one for a prompt with no blank and the blank count otherwise", () => {
    expect([0, 1, 2, 3].map(slotCount)).toEqual([1, 1, 2, 3]);
  });
});

describe("picking cards on a multi-blank prompt", () => {
  it("numbers picks 1, 2, 3 in tap order", () => {
    const picks = tap([], 3, 5, 2, 7);
    expect(pickNumber(picks, "c5")).toBe(1);
    expect(pickNumber(picks, "c2")).toBe(2);
    expect(pickNumber(picks, "c7")).toBe(3);
    expect(pickNumber(picks, "c1")).toBeNull();
  });

  it("removes a picked card when it is tapped again and renumbers the rest", () => {
    const picks = tap([], 3, 5, 2, 7, 2);
    expect(picks.map((p) => (p.kind === "card" ? p.id : "w"))).toEqual(["c5", "c7"]);
    expect(pickNumber(picks, "c7")).toBe(2);
    expect(pickNumber(picks, "c2")).toBeNull();
  });

  it("never holds more picks than blanks", () => {
    const full = tap([], 2, 1, 2);
    const again = toggleCard(full, c(3), 2);
    expect(again).toBe(full);
    expect(again).toHaveLength(2);
  });

  it("refills a freed slot with the next tap", () => {
    const picks = tap([], 2, 1, 2, 1, 3);
    expect(picks.map((p) => (p.kind === "card" ? p.id : "w"))).toEqual(["c2", "c3"]);
  });
});

describe("a prompt with one slot", () => {
  it.each([0, 1])("replaces the pick when another card is tapped (blanks: %i)", (blanks) => {
    const picks = tap([], blanks, 1, 4);
    expect(picks).toHaveLength(1);
    expect(pickNumber(picks, "c4")).toBe(1);
    expect(pickNumber(picks, "c1")).toBeNull();
  });

  it("unpicks when the picked card is tapped again", () => {
    expect(tap([], 1, 3, 3)).toEqual([]);
  });
});

describe("write-ins", () => {
  it("fill the next blank, after the cards already picked", () => {
    const picks = addWriteIn(tap([], 3, 1), "My own.", 3, 2);
    expect(picks.map((p) => p.text)).toEqual(["Answer 1.", "My own."]);
    expect(picks[1]).toEqual({ kind: "writeIn", text: "My own." });
  });

  it("may be mixed with cards in any order and keep tap order", () => {
    let picks = addWriteIn([], "First.", 3, 3);
    picks = tap(picks, 3, 9);
    picks = addWriteIn(picks, "Third.", 3, 3);
    expect(picks.map((p) => p.text)).toEqual(["First.", "Answer 9.", "Third."]);
  });

  it("cannot exceed the write-ins left", () => {
    let picks = addWriteIn([], "One.", 3, 1);
    expect(writeInsAvailable(picks, 1)).toBe(0);
    expect(canAddWriteIn(picks, 3, 1)).toBe(false);
    const same = addWriteIn(picks, "Two.", 3, 1);
    expect(same).toBe(picks);
    picks = addWriteIn(picks, "Two.", 3, 2);
    expect(picks).toHaveLength(2);
  });

  it("are refused when there is no budget at all", () => {
    expect(canAddWriteIn([], 1, 0)).toBe(false);
    expect(addWriteIn([], "Nope.", 1, 0)).toEqual([]);
  });

  it("cannot exceed the number of blanks", () => {
    const picks = tap([], 2, 1, 2);
    expect(canAddWriteIn(picks, 2, 3)).toBe(false);
    expect(addWriteIn(picks, "Extra.", 2, 3)).toBe(picks);
  });

  it("hand the budget back when a write-in is removed", () => {
    let picks = addWriteIn([], "One.", 2, 1);
    expect(canAddWriteIn(picks, 2, 1)).toBe(false);
    picks = removePick(picks, 0);
    expect(picks).toEqual([]);
    expect(writeInsAvailable(picks, 1)).toBe(1);
    expect(canAddWriteIn(picks, 2, 1)).toBe(true);
  });

  it("replace the pick on a one-slot prompt, and a replaced write-in costs nothing", () => {
    let picks = addWriteIn([], "One.", 1, 1);
    picks = addWriteIn(picks, "Two.", 1, 1);
    expect(picks).toEqual([{ kind: "writeIn", text: "Two." }]);
    picks = tap(picks, 1, 4);
    expect(picks).toEqual([{ kind: "card", id: "c4", text: "Answer 4." }]);
    expect(writeInsAvailable(picks, 1)).toBe(1);
  });
});

describe("removePick", () => {
  it("removes by position and ignores a position that does not exist", () => {
    const picks = tap([], 3, 1, 2, 3);
    expect(removePick(picks, 1).map((p) => p.text)).toEqual(["Answer 1.", "Answer 3."]);
    expect(removePick(picks, 7)).toBe(picks);
  });
});

describe("cleanWriteIn", () => {
  it("cleans like the server: collapses whitespace and trims", () => {
    expect(cleanWriteIn("  a \n\t b  ")).toEqual({ ok: true, text: "a b" });
  });

  it("refuses text that is empty after cleaning", () => {
    expect(cleanWriteIn("   \n ")).toEqual({ ok: false, reason: "empty" });
    expect(cleanWriteIn("​​")).toEqual({ ok: false, reason: "empty" });
  });

  it("counts code points: 80 emoji pass, 81 do not", () => {
    expect(cleanWriteIn("😀".repeat(80)).ok).toBe(true);
    expect(cleanWriteIn("😀".repeat(81))).toEqual({ ok: false, reason: "long" });
  });

  it("keeps markup as literal text", () => {
    expect(cleanWriteIn("<b>hi</b>")).toEqual({ ok: true, text: "<b>hi</b>" });
  });
});

describe("previewParts", () => {
  it("has one slot per blank, empty until filled", () => {
    expect(previewParts([], 3)).toEqual(["", "", ""]);
    expect(previewParts(tap([], 3, 4), 3)).toEqual(["Answer 4.", "", ""]);
    expect(previewParts([], 0)).toEqual([""]);
  });
});

describe("playAction", () => {
  it("is null until every blank is filled", () => {
    expect(playAction([], 2)).toBeNull();
    expect(playAction(tap([], 2, 1), 2)).toBeNull();
    expect(playAction(tap([], 2, 1, 2), 2)).not.toBeNull();
  });

  it("needs exactly one entry for a prompt with no blank", () => {
    expect(playAction([], 0)).toBeNull();
    expect(playAction(tap([], 0, 3), 0)).toEqual({ t: "play", answers: [{ card: "c3" }] });
  });

  it("lists entries in blank order, cards by id and write-ins by text", () => {
    let picks = tap([], 3, 6);
    picks = addWriteIn(picks, "Mine.", 3, 2);
    picks = tap(picks, 3, 1);
    expect(playAction(picks, 3)).toEqual({
      t: "play",
      answers: [{ card: "c6" }, { writeIn: "Mine." }, { card: "c1" }],
    });
  });

  it("follows the renumbered order after a removal", () => {
    const picks = tap([], 2, 1, 2, 1, 3);
    expect(playAction(picks, 2)).toEqual({ t: "play", answers: [{ card: "c2" }, { card: "c3" }] });
  });
});
