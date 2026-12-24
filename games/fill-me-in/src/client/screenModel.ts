import type { FillView, ViewAnswer, ViewPlayer } from "../rules/types";

/**
 * Which answers go where on the TV. `current` fills the big prompt card: the newest revealed answer
 * during reveal and pick, the winner at Score. `others` is the row of tiles: the earlier answers
 * during reveal and pick, every answer at Score. Other phases show none.
 */
export function splitAnswers(view: FillView): { current: ViewAnswer | null; others: ViewAnswer[] } {
  if (view.phase === "reveal" || view.phase === "pick") {
    const current = view.revealed[view.revealed.length - 1] ?? null;
    return { current, others: view.revealed.slice(0, -1) };
  }
  if (view.phase === "score") {
    const id = view.result?.winnerId ?? null;
    const current = id === null ? null : (view.revealed.find((a) => a.id === id) ?? null);
    return { current, others: [...view.revealed] };
  }
  return { current: null, others: [] };
}

/** Players who bet on an answer, in seat order. Empty until the result exists. */
export function bettorsOf(view: FillView, answerId: string): ViewPlayer[] {
  const bets = view.result?.bets;
  if (!bets) return [];
  return view.players.filter((p) => bets[p.id] === answerId);
}

/** An answer's author. Undefined until the result exists. */
export function authorOf(view: FillView, answerId: string): ViewPlayer | undefined {
  const id = view.result?.authors[answerId];
  return id === undefined ? undefined : view.players.find((p) => p.id === id);
}
