import { describe, expect, it } from "vitest";
import { ARCHIPELAGOS, BOARD, EYE, HOME, MARKET, SKYPORT, SPACES, archipelagoOf, feeFor, islandAt, lanternCost, round5, spacesOf } from "./board";

describe("the board", () => {
  it("is 24 spaces: a special every fourth, and three islands of one archipelago after each", () => {
    expect(BOARD).toHaveLength(SPACES);
    expect(SPACES).toBe(24);
    BOARD.forEach((space, i) => {
      expect(space.kind === "island").toBe(i % 4 !== 0);
      expect(archipelagoOf(i)).toBe(i % 4 === 0 ? null : Math.floor(i / 4));
    });
    expect(BOARD.filter((s) => s.kind !== "island").map((s) => s.kind)).toEqual(["home", "gust", "skyport", "market", "gust", "eye"]);
    expect([HOME, SKYPORT, MARKET, EYE]).toEqual([0, 8, 12, 20]);
  });

  it("has the six archipelagos, their colors and prices", () => {
    expect(ARCHIPELAGOS.map((a) => [a.name, a.color])).toEqual([
      ["Mosswick", "#4fb06d"], ["Copperkettle", "#e08a3c"], ["Pillowreef", "#f08bb4"],
      ["Glasswater", "#3fb8c4"], ["Emberlight", "#e4573d"], ["Starfall", "#8b6cf0"],
    ]);
    const prices = ARCHIPELAGOS.map((_, a) => spacesOf(a).map((i) => islandAt(i)!.price));
    expect(prices).toEqual([[60, 70, 80], [90, 100, 110], [120, 130, 150], [160, 180, 200], [220, 240, 260], [280, 310, 350]]);
    expect(islandAt(1)!.name).toBe("Fernrest");
    expect(islandAt(23)!.name).toBe("The Observatory");
    expect(islandAt(4)).toBeNull();
  });
});

describe("docking fees", () => {
  // price × 0.25 × lantern factor (1, 2, 3.5, 5) × set factor (1, 1.5, 2), to the nearest 5.
  const TABLE: [price: number, byLanterns: number[][]][] = [
    [60, [[15, 25, 30], [30, 45, 60], [55, 80, 105], [75, 115, 150]]],
    [110, [[30, 40, 55], [55, 85, 110], [95, 145, 195], [140, 205, 275]]],
    [200, [[50, 75, 100], [100, 150, 200], [175, 265, 350], [250, 375, 500]]],
    [350, [[90, 130, 175], [175, 265, 350], [305, 460, 615], [440, 655, 875]]],
  ];
  it.each(TABLE)("a %i-coin island, for every lantern and set count", (price, byLanterns) => {
    byLanterns.forEach((bySet, lanterns) => bySet.forEach((fee, i) => expect([lanterns, i + 1, feeFor(price, lanterns, i + 1)]).toEqual([lanterns, i + 1, fee])));
  });

  it("matches the formula on every island", () => {
    for (let i = 0; i < SPACES; i++) {
      const island = islandAt(i);
      if (!island) continue;
      for (const [l, lf] of [1, 2, 3.5, 5].entries()) for (const [o, sf] of [1, 1.5, 2].entries()) {
        expect(feeFor(island.price, l, o + 1)).toBe(round5(island.price * 0.25 * lf * sf));
      }
    }
  });

  it("a lantern costs half the price, to the nearest 5", () => {
    expect([60, 70, 90, 110, 130, 150, 310, 350].map(lanternCost)).toEqual([30, 35, 45, 55, 65, 75, 155, 175]);
  });
});
