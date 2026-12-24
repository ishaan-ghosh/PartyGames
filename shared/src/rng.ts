/**
 * The state of an Rng. Rooms use 32 hex digits (128 bits): with a 32-bit number, a script that watched a few
 * dice could try every seed in seconds and know every roll to come. Numbers are for tests and older saves.
 */
export type Seed = number | string;

const HEX_SEED = /^[0-9a-f]{32}$/;

/**
 * Seeded PRNG: sfc32 for a 128-bit seed, mulberry32 for a number. `seed` advances on every call so state
 * can be persisted and resumed. A number must be an integer; `| 0` truncates it to 32 bits.
 */
export class Rng {
  constructor(public seed: Seed) {
    if (typeof seed === "string" && !HEX_SEED.test(seed)) throw new Error("A text seed must be 32 hex digits.");
  }

  next(): number {
    return (typeof this.seed === "number" ? this.mulberry32(this.seed) : this.sfc32(this.seed)) / 4294967296;
  }

  private mulberry32(seed: number): number {
    let t = (seed + 0x6d2b79f5) | 0;
    this.seed = t;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }

  private sfc32(seed: string): number {
    const [a, b, c, n] = [0, 8, 16, 24].map((i) => parseInt(seed.slice(i, i + 8), 16)) as [number, number, number, number];
    const out = (a + b + n) >>> 0;
    const next = [b ^ (b >>> 9), c + (c << 3), ((c << 21) | (c >>> 11)) + out, n + 1];
    this.seed = next.map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
    return out;
  }

  int(maxExclusive: number): number {
    return Math.floor(this.next() * maxExclusive);
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error("Rng.pick on empty list");
    return items[this.int(items.length)]!;
  }

  sample<T>(items: readonly T[], n: number): T[] {
    const copy = [...items];
    const count = Math.max(0, Math.min(n, copy.length));
    for (let i = 0; i < count; i++) {
      const j = i + this.int(copy.length - i);
      [copy[i], copy[j]] = [copy[j]!, copy[i]!];
    }
    return copy.slice(0, count);
  }
}
