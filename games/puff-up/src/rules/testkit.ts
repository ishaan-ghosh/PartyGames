import type { PlayerInfo } from "@party/shared";
import { READY_MS } from "./constants";
import { newGame, onAnswer, onTimer } from "./round";
import type { PuffSettings, PuffState, Vote } from "./types";
import { onVote } from "./votes";

export const BASE_SETTINGS: PuffSettings = { pops: 5, speed: "normal", packs: ["everyday", "silly", "brainy"], customCategories: [] };

/** A realistic clock, so a leaked timestamp in a view is easy to tell from any other number. */
export const T0 = 1_800_000_000_000;

export function players(n: number): PlayerInfo[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    name: `P${i + 1}`,
    avatar: { emoji: "🦊", color: "#f5b83d" },
    connected: true,
  }));
}

/** A game in its first Ready, at T0. */
export function start(opts: { n?: number; settings?: Partial<PuffSettings>; seed?: number } = {}): PuffState {
  return newGame(players(opts.n ?? 4), { ...BASE_SETTINGS, ...opts.settings }, opts.seed ?? 42, T0);
}

/** When Puffing starts in a `puffing()` game. */
export const T1 = T0 + READY_MS;

/**
 * A game that has just started Puffing (at T1), with players going round in join order from p1 and a
 * fuse that pops at T1 + `left`, with its stages at 20, 40, 60 and 80%.
 */
export function puffing(opts: { n?: number; settings?: Partial<PuffSettings>; seed?: number; left?: number } = {}): PuffState {
  const s = onTimer(start(opts), T1);
  s.order = s.players.map((p) => p.id);
  s.holderId = "p1";
  setFuse(s, T1, opts.left ?? 40_000);
  return s;
}

/** Relights the fuse to pop `left` ms from `now`, back at stage 0. */
export function setFuse(s: PuffState, now: number, left: number): void {
  s.stage = 0;
  s.fuse = { popAt: now + left, marks: [0.2, 0.4, 0.6, 0.8].map((x) => now + left * x) };
}

/** The holder says something. Throws if it is refused. */
export function say(s: PuffState, text: string, now: number): PuffState {
  const r = onAnswer(s, s.holderId!, text, now);
  if (r.rejected) throw new Error(`${s.holderId} couldn't say ${text}: ${r.rejected}`);
  return r.state;
}

/** Each voter votes on the newest answer (or `answerId`). Throws if a vote is refused. */
export function vote(s: PuffState, voters: readonly string[], v: Vote, now: number, answerId = s.answers.at(-1)!.id): PuffState {
  for (const id of voters) {
    const r = onVote(s, id, answerId, v, now);
    if (r.rejected) throw new Error(`${id} couldn't vote: ${r.rejected}`);
  }
  return s;
}

/** Lets the fuse run out, with every step on the way. */
export function burnOut(s: PuffState): PuffState {
  return onTimer(s, s.fuse!.popAt);
}
