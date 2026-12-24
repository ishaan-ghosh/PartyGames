import { cardKey, codePoints } from "@party/shared";
import { describe, expect, it } from "vitest";
import { categoryPool } from "./categories";
import { EVERYDAY, SILLY, BRAINY } from "./packs";
import { BASE_SETTINGS } from "./testkit";

describe("the packs", () => {
  it.each([["everyday", EVERYDAY], ["silly", SILLY], ["brainy", BRAINY]])("%s has at least 40 short Name… lines", (_, pack) => {
    expect(pack.length).toBeGreaterThanOrEqual(40);
    for (const line of pack) {
      expect(line).toMatch(/^Name [a-z]/);
      expect(line).not.toMatch(/[.…]$/);
      expect(codePoints(line), line).toBeLessThanOrEqual(60);
    }
  });

  it("never repeat a line, across packs too", () => {
    const all = [...EVERYDAY, ...SILLY, ...BRAINY].map(cardKey);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("categoryPool", () => {
  it("has the chosen packs and the custom categories", () => {
    const pool = categoryPool({ ...BASE_SETTINGS, packs: ["silly"], customCategories: ["Name a cousin"] });
    expect(pool).toEqual([...SILLY, "Name a cousin"]);
  });

  it("leaves out a custom category that repeats a pack's", () => {
    const pool = categoryPool({ ...BASE_SETTINGS, packs: ["silly"], customCategories: [SILLY[0]!.toUpperCase()] });
    expect(pool).toEqual(SILLY);
  });

  it("can be custom categories only", () => {
    expect(categoryPool({ ...BASE_SETTINGS, packs: [], customCategories: ["Name a cousin"] })).toEqual(["Name a cousin"]);
  });

  it("is never empty", () => {
    expect(categoryPool({ ...BASE_SETTINGS, packs: [] })).toHaveLength(EVERYDAY.length + SILLY.length + BRAINY.length);
  });
});
