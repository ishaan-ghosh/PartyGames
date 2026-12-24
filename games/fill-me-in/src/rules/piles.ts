import { Rng } from "@party/shared";
import { HAND_SIZE } from "./constants";
import type { FillState } from "./types";

/** Draws one answer card. An empty draw pile is refilled by shuffling the discard pile into it. Null when both are empty. */
export function drawCard(s: FillState): number | null {
  if (s.draw.length === 0) {
    if (s.discard.length === 0) return null;
    const rng = new Rng(s.seed);
    s.draw = rng.sample(s.discard, s.discard.length);
    s.seed = rng.seed;
    s.discard = [];
  }
  return s.draw.pop() ?? null;
}

/** Tops every hand up to HAND_SIZE, in seat order. Kicked players are offline for good, so their hands stay as they are. */
export function refillHands(s: FillState): void {
  for (const p of s.players) {
    if (s.kicked.includes(p.id)) continue;
    const hand = (s.hands[p.id] ??= []);
    while (hand.length < HAND_SIZE) {
      const card = drawCard(s);
      if (card === null) return;
      hand.push(card);
    }
  }
}
