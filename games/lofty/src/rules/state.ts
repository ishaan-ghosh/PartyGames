import type { ActionResult } from "@party/shared";
import { LOG_SIZE } from "./constants";
import type { LogKind, LoftyPlayer, LoftyState } from "./types";

export type Result = ActionResult<LoftyState>;
/** A refused action leaves the state as it was, so the room neither saves nor rebroadcasts (see GameModule). */
export const refuse = (s: LoftyState, reason: string): Result => ({ state: s, quiet: true, rejected: reason });

/** Players still in the game: seated and not kicked, in turn order. */
export function seats(s: LoftyState): LoftyPlayer[] {
  return s.players.filter((p) => !s.kicked.includes(p.id));
}

export function isSeated(s: LoftyState, id: string): boolean {
  return s.players.some((p) => p.id === id) && !s.kicked.includes(id);
}

/** The player on turn. */
export function current(s: LoftyState): string {
  return s.players[s.turn]!.id;
}

/** Players still in the game, in turn order counting from (and including) this one. */
export function seatsFrom(s: LoftyState, id: string): LoftyPlayer[] {
  const i = s.players.findIndex((p) => p.id === id);
  return [...s.players.slice(i), ...s.players.slice(0, i)].filter((p) => !s.kicked.includes(p.id));
}

export function nameOf(s: LoftyState, id: string): string {
  return s.players.find((p) => p.id === id)?.name ?? "Someone";
}

/** Adds a line to the log everyone sees. Never put anything private in it. */
export function note(s: LoftyState, kind: LogKind, text: string, about: { who?: string; space?: number } = {}): void {
  s.log.push({ id: s.nextId++, kind, text, ...about });
  if (s.log.length > LOG_SIZE) s.log.splice(0, s.log.length - LOG_SIZE);
}

/** The item with the highest score; the first of equals. Undefined for an empty list. */
export function best<T>(items: readonly T[], score: (item: T) => number): T | undefined {
  let top: T | undefined;
  let topScore = -Infinity;
  for (const item of items) {
    const n = score(item);
    if (n > topScore) [top, topScore] = [item, n];
  }
  return top;
}
