import { describe, expect, it } from "vitest";
import { parseAction } from "./actions";

describe("parseAction", () => {
  it("accepts every action", () => {
    for (const a of [
      { t: "roll" }, { t: "move", to: 5 }, { t: "storm", space: 0 }, { t: "buy" }, { t: "pass" },
      { t: "bid", lot: 5, amount: 0 }, { t: "bid", lot: 5, amount: 120 }, { t: "build", space: 23 }, { t: "done" },
      { t: "offer", to: "p2", giveSpaces: [1], giveCoins: 0, getSpaces: [], getCoins: 40 },
      { t: "accept", id: 3 }, { t: "decline", id: 3 }, { t: "cancel" },
    ]) expect(parseAction(a)).toEqual(a);
  });

  it("refuses unknown, malformed and out-of-range actions", () => {
    const offer = { t: "offer", to: "p2", giveSpaces: [], giveCoins: 10, getSpaces: [], getCoins: 0 };
    for (const a of [
      null, "roll", {}, { t: "fly" }, { t: "move" }, { t: "move", to: 24 }, { t: "move", to: -1 }, { t: "move", to: 1.5 },
      { t: "bid", lot: 5, amount: -10 }, { t: "bid", lot: 5, amount: 12.5 }, { t: "bid", lot: 5, amount: 1e9 }, { t: "bid", amount: 10 },
      { ...offer, giveCoins: -1 }, { ...offer, getCoins: 0.5 }, { ...offer, giveSpaces: [1, 1] }, { ...offer, getSpaces: [30] },
      { ...offer, giveSpaces: Array.from({ length: 19 }, (_, i) => i) }, { ...offer, to: "" }, { t: "accept" }, { t: "accept", id: "3" },
    ]) expect(parseAction(a)).toBeNull();
  });
});
