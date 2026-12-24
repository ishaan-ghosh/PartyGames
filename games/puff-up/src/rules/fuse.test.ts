import { describe, expect, it } from "vitest";
import { FUSE_MS, LAST_STAGE_SHARE, SPEEDS, STAGE_JITTER, STAGE_SHARES } from "./constants";
import { deriveSeed, lightFuse, setLeft } from "./fuse";
import type { Fuse } from "./types";

const NOW = 5_000_000;
const SEEDS = Array.from({ length: 300 }, (_, i) => i * 7919 + 1);

describe("lightFuse", () => {
  it.each(SPEEDS)("stays in the %s range and uses all of it", (speed) => {
    const [min, max] = FUSE_MS[speed];
    const lengths = SEEDS.map((seed) => lightFuse(seed, 1, speed, NOW).popAt - NOW);
    expect(Math.min(...lengths)).toBeGreaterThanOrEqual(min);
    expect(Math.max(...lengths)).toBeLessThanOrEqual(max);
    const tenth = (max - min) / 10;
    expect(Math.min(...lengths)).toBeLessThan(min + tenth);
    expect(Math.max(...lengths)).toBeGreaterThan(max - tenth);
  });

  it("starts each stage near its share, in order, and the last one between 70 and 90%", () => {
    for (const seed of SEEDS) {
      const { popAt, marks } = lightFuse(seed, 1, "normal", NOW);
      const shares = marks.map((m) => (m - NOW) / (popAt - NOW));
      expect(shares).toHaveLength(4);
      STAGE_SHARES.forEach((share, i) => expect(Math.abs(shares[i]! - share)).toBeLessThanOrEqual(STAGE_JITTER + 1e-4));
      expect(shares[3]).toBeGreaterThanOrEqual(LAST_STAGE_SHARE[0] - 1e-4);
      expect(shares[3]).toBeLessThanOrEqual(LAST_STAGE_SHARE[1] + 1e-4);
      expect([...marks].sort((a, b) => a - b)).toEqual(marks);
      expect(marks.concat(popAt).every(Number.isInteger)).toBe(true);
    }
  });

  it("is the same for the same seed and round, and different for the next round", () => {
    expect(lightFuse(9, 1, "normal", NOW)).toEqual(lightFuse(9, 1, "normal", NOW));
    expect(lightFuse(9, 2, "normal", NOW)).not.toEqual(lightFuse(9, 1, "normal", NOW));
  });

  // A client that knows these rules and notes when every stage began: which fuse lengths still fit?
  it("can't be read from the stage times: the earlier stages add nothing to what the last one says", () => {
    const [min, max] = FUSE_MS.normal;
    const doubts = SEEDS.map((seed) => {
      const { marks } = lightFuse(seed, 1, "normal", NOW);
      const fits = marks.map((m, i) => {
        const [a, b] = i < 3 ? [STAGE_SHARES[i]! - STAGE_JITTER, STAGE_SHARES[i]! + STAGE_JITTER] : LAST_STAGE_SHARE;
        return { from: (m - NOW) / b, to: (m - NOW) / a };
      });
      const last = fits[3]!;
      for (const f of fits) {
        expect(f.from).toBeLessThanOrEqual(last.from + 10); // rounding
        expect(f.to).toBeGreaterThanOrEqual(last.to - 10);
      }
      return Math.min(max, last.to) - Math.max(min, last.from);
    });
    // Seconds of doubt, with about 9 s to go on average.
    expect(doubts.reduce((a, b) => a + b, 0) / doubts.length).toBeGreaterThan(8_000);
  });
});

describe("deriveSeed", () => {
  it("gives unrelated 32-bit seeds for neighbouring inputs", () => {
    const out = new Set<number>();
    for (let seed = 0; seed < 40; seed++) for (let salt = 0; salt < 5; salt++) out.add(deriveSeed(seed, salt));
    expect(out.size).toBe(200);
    for (const n of out) expect(n | 0).toBe(n);
  });
});

describe("setLeft", () => {
  const fuse = (): Fuse => ({ popAt: NOW + 10_000, marks: [NOW - 5_000, NOW + 2_000, NOW + 5_000, NOW + 8_000] });

  it("moves the pop and the stages to come by the same proportion, and never a stage already begun", () => {
    const f = fuse();
    setLeft(f, 1, NOW, 5_000);
    expect(f).toEqual({ popAt: NOW + 5_000, marks: [NOW - 5_000, NOW + 1_000, NOW + 2_500, NOW + 4_000] });
  });

  it("stretches as well as shortens", () => {
    const f = fuse();
    setLeft(f, 1, NOW, 20_000);
    expect(f).toEqual({ popAt: NOW + 20_000, marks: [NOW - 5_000, NOW + 4_000, NOW + 10_000, NOW + 16_000] });
  });

  it("copes with a pop that is already overdue", () => {
    const f: Fuse = { popAt: NOW - 100, marks: [NOW - 400, NOW - 300, NOW - 200, NOW - 150] };
    setLeft(f, 4, NOW, 1_500);
    expect(f.popAt).toBe(NOW + 1_500);
  });
});
