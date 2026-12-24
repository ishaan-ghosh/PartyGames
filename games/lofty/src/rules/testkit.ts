import { Rng, type PlayerInfo, type Viewer } from "@party/shared";
import { MARKET } from "./board";
import { newGame, onRoll } from "./turn";
import type { LoftySettings, LoftyState } from "./types";

export const TV: Viewer = { kind: "screen" };
export const as = (playerId: string): Viewer => ({ kind: "player", playerId });

export function players(n: number): PlayerInfo[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    name: `P${i + 1}`,
    avatar: { emoji: "🦊", color: "#e53170" },
    connected: true,
  }));
}

/** A game on p1's first roll at `now` (default 0): 3 players, 10 rounds, relaxed. */
export function start(opts: { n?: number; settings?: Partial<LoftySettings>; now?: number; seed?: number } = {}): LoftyState {
  return newGame(players(opts.n ?? 3), { rounds: 10, pace: "relaxed", ...opts.settings }, opts.seed ?? 42, opts.now ?? 0);
}

const diceSeeds = new Map<string, number>();
/** Sets the seed so the next roll shows these two dice. */
export function rigDice(s: LoftyState, first: number, second: number): LoftyState {
  const key = `${first},${second}`;
  let seed = diceSeeds.get(key);
  for (let k = 1; seed === undefined; k++) {
    const rng = new Rng(k);
    if (rng.int(6) + 1 === first && rng.int(6) + 1 === second) diceSeeds.set(key, (seed = k));
  }
  s.seed = seed;
  return s;
}

/** Gives islands to a player, with this many lanterns on each. */
export function own(s: LoftyState, id: string, spaces: number[], lanterns = 0): LoftyState {
  for (const i of spaces) {
    s.owners[i] = id;
    s.lanterns[i] = lanterns;
  }
  return s;
}

/** Puts a player on a space without any landing effect. */
export function put(s: LoftyState, id: string, space: number): LoftyState {
  s.travel[id] = space;
  return s;
}

/** From roll: the player on turn rolls these dice at `now`. Ends in move. */
export function roll(s: LoftyState, first: number, second: number, now = 1_000): LoftyState {
  rigDice(s, first, second);
  const r = onRoll(s, s.players[s.turn]!.id, now);
  if (r.rejected) throw new Error(`roll refused: ${r.rejected}`);
  return s;
}

/** Moves the storm somewhere it changes nothing (the Lantern Market, where it starts). */
export function calmStorm(s: LoftyState): LoftyState {
  s.storm = MARKET;
  return s;
}

export const logKinds = (s: LoftyState): string[] => s.log.map((e) => e.kind);
export const totalCoins = (s: LoftyState): number => Object.values(s.coins).reduce((a, b) => a + b, 0);
