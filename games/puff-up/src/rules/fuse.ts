import { Rng } from "@party/shared";
import { FUSE_MS, LAST_STAGE_SHARE, STAGE_JITTER, STAGE_SHARES } from "./constants";
import type { Fuse, Speed } from "./types";

/** Steps per deriveSeed call: well under a millisecond here, but it multiplies the cost of every guess. */
const STRETCH = 1 << 16;

/**
 * A 32-bit seed for one purpose (`salt`), made slowly from the room's seed.
 *
 * Everyone sees the player order and the categories, and those come from the seed too. If the fuse came
 * from the same Rng, a client could try all 2^32 seeds, keep the one that fits what it saw, and read off
 * every fuse to come. So the visible draws and each round's fuse get seeds of their own. The room's seed
 * is mixed in at every step, so one derived seed can't be run backwards to it, and guessing the room's
 * seed costs STRETCH steps a try, which is far longer than a game.
 */
export function deriveSeed(seed: number, salt: number): number {
  let h = salt | 0;
  for (let i = 0; i < STRETCH; i++) {
    h = Math.imul(h ^ seed ^ i, 0x2c1b3c6d);
    h ^= h >>> 15;
  }
  return h | 0;
}

/** The salt of the visible draws (order and categories). Rounds count from 1 and use their number. */
export const DEAL_SALT = 0;

/**
 * Draws round `round`'s fuse and lights it at `now` (spec §2 The fuse).
 *
 * Clients see each stage begin, so those times are clues to the length. Moved independently, four clues
 * would narrow the pop down to a second or two in some rounds. So stages 1–3 are placed at random
 * shares of the *last stage's* start, chosen to keep each within STAGE_JITTER of its own share: once
 * the last stage begins, the earlier ones add nothing, and all anyone knows is LAST_STAGE_SHARE.
 */
export function lightFuse(secret: number, round: number, speed: Speed, now: number): Fuse {
  const rng = new Rng(deriveSeed(secret, round));
  const between = (min: number, max: number) => min + rng.next() * (max - min);
  const length = between(...FUSE_MS[speed]);
  const [lastMin, lastMax] = LAST_STAGE_SHARE;
  const last = between(lastMin, lastMax);
  const shares = [...STAGE_SHARES.map((x) => last * between((x - STAGE_JITTER) / lastMin, (x + STAGE_JITTER) / lastMax)), last];
  return { popAt: now + Math.round(length), marks: shares.map((x) => now + Math.round(length * x)) };
}

/**
 * Changes the time left to `left` ms. The stages still to come keep their shares of it, so a shorter
 * or longer fuse never makes the stages say more about the pop than they did.
 */
export function setLeft(fuse: Fuse, stage: number, now: number, left: number): void {
  const factor = left / Math.max(1, fuse.popAt - now);
  fuse.marks = fuse.marks.map((m, i) => (i < stage ? m : now + Math.round((m - now) * factor)));
  fuse.popAt = now + Math.round(left);
}
