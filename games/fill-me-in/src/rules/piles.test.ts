import { describe, expect, it } from "vitest";
import { HAND_SIZE } from "./constants";
import { drawCard, refillHands } from "./piles";
import { start } from "./testkit";

describe("card piles", () => {
  it("deals 7 distinct cards to every player at setup, from the draw pile", () => {
    const s = start({ n: 4, answers: 100 });
    const dealt = Object.values(s.hands).flat();
    for (const id of ["p1", "p2", "p3", "p4"]) expect(s.hands[id]).toHaveLength(HAND_SIZE);
    expect(new Set(dealt).size).toBe(28);
    expect(s.draw).toHaveLength(72);
    expect(s.discard).toEqual([]);
  });

  it("tops hands back up to 7 from the draw pile", () => {
    const s = start({ n: 4 });
    s.hands.p2 = s.hands.p2!.slice(2);
    refillHands(s);
    expect(s.hands.p2).toHaveLength(HAND_SIZE);
  });

  it("shuffles the discard pile into the draw pile when the draw pile is empty", () => {
    const s = start({ n: 4, answers: 30 });
    expect(s.draw).toHaveLength(2);
    s.discard.push(...s.hands.p2!.splice(0, 5));
    refillHands(s);
    expect(s.hands.p2).toHaveLength(HAND_SIZE);
    expect(s.draw.length + s.discard.length).toBe(2); // 30 cards, 28 in hands
    expect(new Set(Object.values(s.hands).flat()).size).toBe(28);
  });

  it("never leaves a hand short with exactly 7 cards per player, because played cards are discarded first", () => {
    const s = start({ n: 4, answers: 28 });
    expect(s.draw).toEqual([]);
    for (const id of ["p2", "p3", "p4"]) s.discard.push(s.hands[id]!.shift()!);
    refillHands(s);
    for (const id of ["p1", "p2", "p3", "p4"]) expect(s.hands[id]).toHaveLength(HAND_SIZE);
  });

  it("returns null when both piles are empty, and leaves kicked players' hands alone", () => {
    const s = start({ n: 4, answers: 28 });
    expect(drawCard(s)).toBeNull();
    s.kicked.push("p3");
    s.discard.push(s.hands.p3!.shift()!);
    refillHands(s);
    expect(s.hands.p3).toHaveLength(HAND_SIZE - 1);
  });

  it("reshuffles deterministically from the game's seed", () => {
    const a = start({ n: 4, answers: 28 });
    const b = start({ n: 4, answers: 28 });
    for (const s of [a, b]) s.discard.push(...s.hands.p2!.splice(0, 4));
    expect(drawCard(a)).toBe(drawCard(b));
  });
});
