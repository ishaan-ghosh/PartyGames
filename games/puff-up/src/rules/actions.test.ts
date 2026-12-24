import { describe, expect, it } from "vitest";
import { parseAction } from "./actions";

describe("parseAction", () => {
  it("accepts answers and votes", () => {
    expect(parseAction({ t: "answer", text: "cat" })).toEqual({ t: "answer", text: "cat" });
    expect(parseAction({ t: "vote", answerId: "12", vote: "nope" })).toEqual({ t: "vote", answerId: "12", vote: "nope" });
    expect(parseAction({ t: "vote", answerId: "0", vote: "nice" })).not.toBeNull();
  });

  it("refuses anything else", () => {
    for (const bad of [
      null, "answer", {}, { t: "answer" }, { t: "answer", text: 5 }, { t: "answer", text: "x".repeat(201) },
      { t: "vote", answerId: "x", vote: "nope" }, { t: "vote", answerId: "1", vote: "meh" }, { t: "vote", answerId: 1, vote: "nope" },
      { t: "pop" },
    ]) {
      expect(parseAction(bad)).toBeNull();
    }
  });
});
