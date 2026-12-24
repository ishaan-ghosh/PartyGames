import { describe, expect, it } from "vitest";
import { BOARD_H, BOARD_W, PLAQUE_H, PLAQUE_W, RING, ringPoint } from "./ring";

const width = (i: number) => (i % 4 === 0 ? 64 : PLAQUE_W);

describe("the ring", () => {
  it("has a spot per space, all inside the board", () => {
    expect(RING).toHaveLength(24);
    RING.forEach(([x, y], i) => {
      expect(Math.abs(x) + width(i) / 2).toBeLessThanOrEqual(BOARD_W / 2);
      expect(Math.abs(y) + PLAQUE_H / 2).toBeLessThanOrEqual(BOARD_H / 2);
    });
  });

  it("leaves space between every two spots, and room for a card in the middle", () => {
    for (let i = 0; i < 24; i++) {
      for (let j = i + 1; j < 24; j++) {
        const dx = Math.abs(RING[i]![0] - RING[j]![0]) - (width(i) + width(j)) / 2;
        const dy = Math.abs(RING[i]![1] - RING[j]![1]) - PLAQUE_H;
        expect(Math.max(dx, dy), `${i} and ${j}`).toBeGreaterThanOrEqual(4);
      }
      const [x, y] = RING[i]!;
      expect(Math.abs(x) - width(i) / 2 > 195 || Math.abs(y) - PLAQUE_H / 2 > 120, `middle clear of ${i}`).toBe(true);
    }
  });

  it("runs clockwise on screen, starting bottom left", () => {
    expect(RING[0]![0]).toBeLessThan(0);
    expect(RING[0]![1]).toBeGreaterThan(0);
    const angle = ([x, y]: readonly [number, number]) => Math.atan2(y, x);
    for (let i = 0; i < 24; i++) {
      const turn = (angle(RING[(i + 1) % 24]!) - angle(RING[i]!) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
      expect(turn).toBeGreaterThan(0);
    }
  });
});

describe("ringPoint", () => {
  const out = { x: 0, y: 0 };
  it("goes through every spot, for any lap, forwards or backwards", () => {
    for (const u of [0, 5, 23, 24, 29, -2, 101]) {
      ringPoint(u, out);
      const [x, y] = RING[((u % 24) + 24) % 24]!;
      expect(out.x).toBeCloseTo(x);
      expect(out.y).toBeCloseTo(y);
    }
  });

  it("is smooth: no jumps between spots", () => {
    let last = ringPoint(0, { x: 0, y: 0 });
    for (let u = 0.05; u <= 24.001; u += 0.05) {
      const p = ringPoint(u, { x: 0, y: 0 });
      expect(Math.hypot(p.x - last.x, p.y - last.y)).toBeLessThan(14);
      last = p;
    }
  });
});
