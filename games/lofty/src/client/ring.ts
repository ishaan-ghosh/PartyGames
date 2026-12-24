import { SPACES } from "../rules/board";

/**
 * Where the 24 spaces sit, for the flat board and the 3D one: a rounded loop with every other space
 * pulled inward, so names and prices get twice the room a plain circle would leave. In board units
 * (a 900 × 600 box centred on 0,0, y down).
 */
export const BOARD_W = 900;
export const BOARD_H = 600;
/** Size of an island's plaque on the flat board; the spots are far enough apart for it. */
export const PLAQUE_W = 114;
export const PLAQUE_H = 58;

const WAVE = 46;
const ROUNDNESS = 2.5; // superellipse exponent: 2 is an ellipse
const START = 0.6 * Math.PI + 0.63; // bottom left; angles grow clockwise on screen
const RX = BOARD_W / 2 - PLAQUE_W / 2 - WAVE - 2;
const RY = BOARD_H / 2 - PLAQUE_H / 2 - WAVE - 10;

export type Point = readonly [x: number, y: number];

function layRing(): Point[] {
  const SAMPLES = 2400;
  const at = (k: number): Point => {
    const t = START + (2 * Math.PI * k) / SAMPLES;
    const bend = (c: number) => Math.sign(c) * Math.abs(c) ** (2 / ROUNDNESS);
    return [RX * bend(Math.cos(t)), RY * bend(Math.sin(t))];
  };
  const samples = Array.from({ length: SAMPLES }, (_, k) => at(k));
  const lengths = [0];
  for (let k = 1; k <= SAMPLES; k++) {
    const [ax, ay] = samples[k - 1]!;
    const [bx, by] = samples[k % SAMPLES]!;
    lengths.push(lengths[k - 1]! + Math.hypot(bx - ax, by - ay));
  }
  // Even steps along the loop, then in or out along its normal.
  return Array.from({ length: SPACES }, (_, i): Point => {
    const k = lengths.findIndex((l) => l >= (lengths[SAMPLES]! * i) / SPACES);
    const [x, y] = samples[k]!;
    const [ax, ay] = samples[(k + SAMPLES - 2) % SAMPLES]!;
    const [bx, by] = samples[(k + 2) % SAMPLES]!;
    const h = Math.hypot(bx - ax, by - ay);
    const out = i % 2 === 0 ? -WAVE : WAVE;
    return [x + ((by - ay) / h) * out, y - ((bx - ax) / h) * out];
  });
}

export const RING: readonly Point[] = layRing();

function spline(a: number, b: number, c: number, d: number, t: number): number {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

/**
 * The point `u` spaces along the ring (any real number; whole numbers are the spaces), on a smooth
 * closed curve through all of them. Writes into `out` and returns it, so a frame loop allocates nothing.
 */
export function ringPoint<T extends { x: number; y: number }>(u: number, out: T): T {
  const wrapped = ((u % SPACES) + SPACES) % SPACES;
  const i = Math.floor(wrapped) % SPACES;
  const t = wrapped - Math.floor(wrapped);
  const a = RING[(i + SPACES - 1) % SPACES]!;
  const b = RING[i]!;
  const c = RING[(i + 1) % SPACES]!;
  const d = RING[(i + 2) % SPACES]!;
  out.x = spline(a[0], b[0], c[0], d[0], t);
  out.y = spline(a[1], b[1], c[1], d[1], t);
  return out;
}
