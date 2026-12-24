import { MIN_LEFT_MS } from "./constants";
import { setLeft } from "./fuse";
import type { PuffState } from "./types";

export function isSeated(s: PuffState, id: string): boolean {
  return s.players.some((p) => p.id === id) && !s.kicked.includes(id);
}

export function award(s: PuffState, id: string, points: number): void {
  s.scores[id] = Math.max(0, (s.scores[id] ?? 0) + points);
}

/** The next connected player after `id` in the order, or null if nobody else is connected. */
export function nextConnected(s: PuffState, id: string): string | null {
  const at = s.order.indexOf(id);
  for (let i = 1; i < s.order.length; i++) {
    const next = s.order[(at + i) % s.order.length]!;
    if (s.connected[next]) return next;
  }
  return null;
}

/** Turns the puffer to `id`. However it got there, they have a moment to react. */
export function turnTo(s: PuffState, id: string | null, now: number): void {
  s.holderId = id;
  s.turn += 1;
  if (s.fuse && s.fuse.popAt - now < MIN_LEFT_MS) setLeft(s.fuse, s.stage, now, MIN_LEFT_MS);
}
