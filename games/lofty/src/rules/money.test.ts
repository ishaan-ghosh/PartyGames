import { describe, expect, it } from "vitest";
import { charge, gain, netWorth } from "./money";
import { logKinds, own, start } from "./testkit";

describe("net worth", () => {
  it("is coins + island prices + what the lanterns cost", () => {
    const s = start();
    expect(netWorth(s, "p1")).toBe(500);
    own(s, "p1", [1], 2); // 60 + 2 × 30
    own(s, "p1", [23]); // 350
    expect(netWorth(s, "p1")).toBe(500 + 60 + 60 + 350);
    expect(netWorth(s, "p2")).toBe(500);
  });
});

describe("charge", () => {
  it("moves coins to the other player, or to nobody", () => {
    const s = start();
    expect(charge(s, "p1", "p2", 120)).toBe(120);
    expect(s.coins).toMatchObject({ p1: 380, p2: 620 });
    charge(s, "p1", null, 80);
    expect(s.coins.p1).toBe(300);
    expect(logKinds(s)).not.toContain("sale");
  });

  it("sells lanterns first, cheapest first, for half their cost, until it's covered", () => {
    const s = start();
    s.coins.p1 = 10;
    own(s, "p1", [1], 1); // lantern cost 30, sells for 15
    own(s, "p1", [21], 2); // lantern cost 140, sells for 70
    charge(s, "p1", "p2", 60);
    // 10 + 15 = 25, then one Comet's Tail lantern: 95. Both islands stay.
    expect(s.lanterns[1]).toBe(0);
    expect(s.lanterns[21]).toBe(1);
    expect([s.owners[1], s.owners[21]]).toEqual(["p1", "p1"]);
    expect(s.coins).toMatchObject({ p1: 35 + 150, p2: 560 }); // 35 is under 50: the lifeline
    expect(logKinds(s)).toContain("sale");
  });

  it("then sells islands, cheapest first, for half their price; they go back to unowned", () => {
    const s = start();
    s.coins.p1 = 0;
    own(s, "p1", [1, 5, 9]); // sell for 30, 45, 60
    charge(s, "p1", "p2", 70);
    expect([s.owners[1], s.owners[5], s.owners[9]]).toEqual([null, null, "p1"]);
    expect(s.coins.p2).toBe(570);
    expect(s.coins.p1).toBe(5 + 150);
  });

  it("forgives what's still owed: the other player gets only what there was", () => {
    const s = start();
    s.coins.p1 = 20;
    own(s, "p1", [1], 1); // 15 + 30
    expect(charge(s, "p1", "p2", 500)).toBe(65);
    expect(s.owners[1]).toBeNull();
    expect(s.lanterns[1]).toBe(0);
    expect(s.coins).toMatchObject({ p1: 150, p2: 565 });
  });

  it("gives the lifeline once per player, only after a payment they couldn't cover", () => {
    const s = start();
    charge(s, "p1", null, 480); // covered: 20 left, no lifeline
    expect(s.coins.p1).toBe(20);
    charge(s, "p1", null, 100);
    expect(s.coins.p1).toBe(150);
    expect(s.lifelines).toEqual(["p1"]);
    charge(s, "p1", null, 400);
    expect(s.coins.p1).toBe(0);
    expect(logKinds(s).filter((k) => k === "lifeline")).toHaveLength(1);
  });

  it("gives no lifeline when the sales leave 50 or more, and keeps it for later", () => {
    const s = start();
    s.coins.p1 = 0;
    own(s, "p1", [23]); // sells for 175
    charge(s, "p1", null, 100);
    expect(s.coins.p1).toBe(75);
    expect(s.lifelines).toEqual([]);
  });
});

describe("gain", () => {
  it("adds coins", () => {
    const s = start();
    gain(s, "p3", 45);
    expect(s.coins.p3).toBe(545);
  });
});
