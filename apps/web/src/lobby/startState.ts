import type { ErrorCode } from "@party/shared";

/** How long the host's button shows "Starting…" with nothing back from the server (spec §4). */
export const STARTING_MS = 8_000;

/** The error a refused Start left in the room state (CANT_START or NOT_ENOUGH_PLAYERS). */
export interface StartError {
  code: ErrorCode;
  message: string;
}

/**
 * The host's Start button. `gameName` is null until a game is picked; `missing` is how many more
 * connected players the game needs; `online` is false while the connection isn't welcomed (host
 * commands would be dropped); `starting` is true between a Start press and its outcome.
 */
export function startButton(p: { gameName: string | null; missing: number; online: boolean; starting: boolean }): {
  label: string;
  disabled: boolean;
} {
  if (p.gameName === null) return { label: "Pick a game", disabled: true };
  if (p.starting) return { label: "Starting…", disabled: true };
  if (p.missing > 0) return { label: `Need ${p.missing} more player${p.missing === 1 ? "" : "s"}`, disabled: true };
  if (!p.online) return { label: "Reconnecting…", disabled: true };
  return { label: `Start ${p.gameName}`, disabled: false };
}
