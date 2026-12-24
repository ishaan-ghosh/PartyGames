import type { RoundResult, ViewAnswer, ViewPlayer } from "../rules/types";

/**
 * "4 of 6 played" for the judge: players the round is waiting on are the connected non-judge
 * players, plus anyone who played and then dropped (their answer still counts).
 */
export function playedProgress(players: readonly ViewPlayer[]): { played: number; total: number } {
  const counted = players.filter((p) => !p.judge && (p.connected || p.played));
  return { played: counted.filter((p) => p.played).length, total: counted.length };
}

/** Whole seconds left, rounded up, never below 0. */
export function secondsLeft(endsAt: number, now: number): number {
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}

export function gainOf(result: RoundResult | null, playerId: string): number {
  return result?.gained[playerId] ?? 0;
}

export function gainLabel(points: number): string {
  return `+${points}`;
}

/** The newest revealed answer, which the judge sees large. */
export function latestAnswer(revealed: readonly ViewAnswer[]): ViewAnswer | null {
  return revealed[revealed.length - 1] ?? null;
}

/** The winning answer and its author's id, once the round has a winner. */
export function winningAnswer(view: { result: RoundResult | null; revealed: readonly ViewAnswer[] }): { answer: ViewAnswer; authorId: string | undefined } | null {
  const id = view.result?.winnerId;
  if (!view.result || id === null || id === undefined) return null;
  const answer = view.revealed.find((a) => a.id === id);
  return answer ? { answer, authorId: view.result.authors[id] } : null;
}
