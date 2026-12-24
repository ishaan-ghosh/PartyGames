import type { GameMeta } from "@party/shared";

/** "2–12 players", as shown on a game's card. */
export function playersLabel(meta: Pick<GameMeta, "minPlayers" | "maxPlayers">): string {
  return meta.minPlayers === meta.maxPlayers ? `${meta.minPlayers} players` : `${meta.minPlayers}–${meta.maxPlayers} players`;
}

/** How many more connected players a game needs before it can start. */
export function playersMissing(meta: Pick<GameMeta, "minPlayers">, connected: number): number {
  return Math.max(0, meta.minPlayers - connected);
}
