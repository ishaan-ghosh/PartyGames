import { describe, expect, it } from "vitest";
import { Rng } from "./rng";

describe("Rng", () => {
  it("is deterministic for a seed", () => {
    const a = new Rng(42);
    const b = new Rng(42);
    expect([a.next(), a.next(), a.next()]).toEqual([b.next(), b.next(), b.next()]);
  });
  it("returns values in [0, 1)", () => {
    const r = new Rng(1);
    for (let i = 0; i < 1000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
  it("advances its seed so it can be saved and resumed", () => {
    const a = new Rng(9);
    a.next();
    const resumed = new Rng(a.seed);
    expect(resumed.next()).toBe(a.next());
  });
  it("takes a 128-bit seed, and every part of it matters", () => {
    const seed = "00112233445566778899aabbccddeeff";
    const draws = (s: string) => {
      const r = new Rng(s);
      return Array.from({ length: 30 }, () => r.int(6)).join("");
    };
    expect(draws(seed)).toBe(draws(seed));
    const others = [0, 8, 16, 24].map((i) => draws(`${seed.slice(0, i)}f${seed.slice(i + 1)}`));
    expect(new Set([draws(seed), ...others]).size).toBe(5);
    const a = new Rng(seed);
    a.next();
    expect(a.seed).toMatch(/^[0-9a-f]{32}$/);
    const resumed = new Rng(JSON.parse(JSON.stringify(a.seed)));
    expect([resumed.next(), resumed.next()]).toEqual([a.next(), a.next()]);
    expect(() => new Rng("42")).toThrow("32 hex digits");
  });
  it("matches the published sfc32 step", () => {
    // By hand from the reference: out = a+b+n; a = b^(b>>>9); b = c+(c<<3); c = rotl(c,21)+out; n++.
    const r = new Rng("00000001000000020000000300000004");
    expect(r.next() * 4294967296).toBe(7);
    expect(r.seed).toBe("000000020000001b0060000700000005");
  });
  it("spreads a 128-bit seed's draws evenly", () => {
    const r = new Rng("0f1e2d3c4b5a69788796a5b4c3d2e1f0");
    const sides = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 60_000; i++) sides[r.int(6)]!++;
    for (const n of sides) expect(Math.abs(n - 10_000)).toBeLessThan(400);
  });
  it("samples distinct items", () => {
    const s = new Rng(3).sample(["a", "b", "c", "d", "e"], 3);
    expect(s).toHaveLength(3);
    expect(new Set(s).size).toBe(3);
  });
  it("returns every item when asked for more than exist", () => {
    expect(new Rng(3).sample([1, 2], 5).sort()).toEqual([1, 2]);
  });
  it("returns nothing for a negative count", () => {
    expect(new Rng(3).sample([1, 2, 3], -1)).toEqual([]);
  });
});
