import type { Rng } from "@party/shared";
import { FUSE_MS, LAST_STAGE_SHARE, STAGE_JITTER, STAGE_SHARES } from "./constants";
import type { Fuse, Speed } from "./types";

/**
 * Draws a round's fuse from the room's `rng` and lights it at `now` (spec §2 The fuse).
 *
 * Clients see each stage begin, so those times are clues to the length. Moved independently, four clues
 * would narrow the pop down to a second or two in some rounds. So stages 1–3 are placed at random
 * shares of the *last stage's* start, chosen to keep each within STAGE_JITTER of its own share: once
 * the last stage begins, the earlier ones add nothing, and all anyone knows is LAST_STAGE_SHARE.
 */
export function lightFuse(rng: Rng, speed: Speed, now: number): Fuse {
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
