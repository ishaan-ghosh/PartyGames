import { SPACES, stepsBetween } from "./board";
import { HOME_PASS } from "./constants";
import { gain } from "./money";
import { current, nameOf, note } from "./state";
import type { LoftyState, MoveOption } from "./types";

export function posOf(s: LoftyState, id: string): number {
  return stepsBetween(0, s.travel[id] ?? 0);
}

/** Flies forward (or back, with negative steps). Passing or reaching Home Harbor going forward pays HOME_PASS. */
export function fly(s: LoftyState, id: string, steps: number): void {
  const passesHome = steps > 0 && posOf(s, id) + steps >= SPACES;
  s.travel[id] = (s.travel[id] ?? 0) + steps;
  if (!passesHome) return;
  gain(s, id, HOME_PASS);
  note(s, "home", `${nameOf(s, id)} passes Home Harbor: +${HOME_PASS}`, { who: id });
}

/** Where the dice can take the player on turn: the first die, the second, and their sum. Doubles give two choices. */
export function moveOptions(s: LoftyState): MoveOption[] {
  if (!s.dice) return [];
  const [a, b] = s.dice;
  const from = posOf(s, current(s));
  const option = (by: MoveOption["by"], steps: number): MoveOption => ({ by, steps, to: (from + steps) % SPACES });
  return [option("first", a), ...(a === b ? [] : [option("second", b)]), option("sum", a + b)];
}
