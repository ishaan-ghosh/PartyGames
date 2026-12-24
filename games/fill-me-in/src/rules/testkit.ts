import type { PlayerInfo } from "@party/shared";
import { entriesNeeded, judgeOf, newGame, onPlay, onReveal, promptOf } from "./round";
import type { FillSettings, FillState } from "./types";

export const BASE_SETTINGS: FillSettings = { decks: "all", judgeTurns: 1, playTime: 60, writeIns: 2 };

export function players(n: number): PlayerInfo[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    name: `P${i + 1}`,
    avatar: { emoji: "🦊", color: "#e53170" },
    connected: true,
  }));
}

/** Placeholder prompts with these blank counts, e.g. [1, 2, 0]. */
export function prompts(blanks: readonly number[]): string[] {
  return blanks.map((b, i) => (b === 0 ? `Prompt ${i + 1}.` : `Prompt ${i + 1} ${Array.from({ length: b }, () => "___").join(" and ")}.`));
}

export function answers(n: number): string[] {
  return Array.from({ length: n }, (_, i) => `Answer ${i + 1}.`);
}

/**
 * A game in round 1's play phase, p1 judging, at `now` (default 0). Defaults: 4 players, a 1-blank
 * prompt per round (or `blanks`, one count per round), and 100 answers.
 */
export function start(
  opts: { n?: number; settings?: Partial<FillSettings>; blanks?: number[]; answers?: number; now?: number; seed?: number } = {},
): FillState {
  const n = opts.n ?? 4;
  const settings = { ...BASE_SETTINGS, ...opts.settings };
  const blanks = opts.blanks ?? Array.from({ length: n * settings.judgeTurns }, () => 1);
  return newGame(players(n), settings, opts.seed ?? 42, opts.now ?? 0, { prompts: prompts(blanks), answers: answers(opts.answers ?? 100) });
}

/** The seated players who aren't judging this round. */
export const others = (s: FillState): string[] => s.players.map((p) => p.id).filter((id) => id !== judgeOf(s));

/** The ids (as sent in `play`) of the first `k` cards in a player's hand. */
export function cardIds(s: FillState, playerId: string, k = 1): string[] {
  return (s.hands[playerId] ?? []).slice(0, k).map(String);
}

/** Each listed player plays the first cards of their hand. Throws if a play is refused. */
export function playCards(s: FillState, ids: readonly string[], now = 1_000): FillState {
  for (const id of ids) {
    const r = onPlay(s, id, cardIds(s, id, entriesNeeded(promptOf(s))).map((card) => ({ card })), now);
    if (r.rejected) throw new Error(`${id} couldn't play: ${r.rejected}`);
  }
  return s;
}

/** From play: everyone but the judge plays at `now`, then the judge reveals the rest at 1 s steps. Ends in pick. */
export function toPick(s: FillState, now = 1_000): FillState {
  if (s.phase === "play") playCards(s, others(s), now);
  for (let t = (s.lastRevealAt ?? now) + 1_000; s.phase === "reveal"; t += 1_000) {
    const r = onReveal(s, judgeOf(s), t);
    if (r.rejected) throw new Error(`toPick: reveal refused (${r.rejected})`);
  }
  return s;
}

/** The reveal position of a player's answer this round, or -1. */
export function posOf(s: FillState, playerId: string): number {
  return s.order.findIndex((i) => s.plays[i]!.playerId === playerId);
}
