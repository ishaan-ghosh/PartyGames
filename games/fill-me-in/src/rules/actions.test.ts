import { describe, expect, it } from "vitest";
import { parseAction } from "./actions";

describe("parseAction", () => {
  it("accepts the four actions", () => {
    expect(parseAction({ t: "play", answers: [{ card: "12" }, { writeIn: "Answer 1." }] })).toEqual({
      t: "play",
      answers: [{ card: "12" }, { writeIn: "Answer 1." }],
    });
    expect(parseAction({ t: "reveal" })).toEqual({ t: "reveal" });
    expect(parseAction({ t: "bet", answerId: "2" })).toEqual({ t: "bet", answerId: "2" });
    expect(parseAction({ t: "pick", answerId: "10" })).toEqual({ t: "pick", answerId: "10" });
  });

  it("refuses malformed actions", () => {
    const bad: unknown[] = [
      null,
      "play",
      {},
      { t: "nope" },
      { t: "play" },
      { t: "play", answers: [] },
      { t: "play", answers: [{ card: "1" }, { card: "2" }, { card: "3" }, { card: "4" }] },
      { t: "play", answers: [{ card: 1 }] },
      { t: "play", answers: [{ card: "-1" }] },
      { t: "play", answers: [{ card: "12345" }] },
      { t: "play", answers: [{ card: "1", writeIn: "x" }] },
      { t: "play", answers: [{ writeIn: 5 }] },
      { t: "play", answers: [{ writeIn: "x".repeat(401) }] },
      { t: "bet", answerId: "a" },
      { t: "bet", answerId: "123" },
      { t: "bet" },
      { t: "pick", answerId: 1 },
    ];
    for (const input of bad) expect(parseAction(input), JSON.stringify(input)).toBeNull();
  });
});
