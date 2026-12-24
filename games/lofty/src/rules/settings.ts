import { PACES, ROUND_CHOICES } from "./constants";
import type { LoftySettings } from "./types";

export const defaultSettings: LoftySettings = { rounds: 10, pace: "relaxed" };

function oneOf<T>(allowed: readonly T[], value: unknown, fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function clean(input: unknown, base: LoftySettings): LoftySettings {
  const o = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  return { rounds: oneOf(ROUND_CHOICES, o.rounds, base.rounds), pace: oneOf(PACES, o.pace, base.pace) };
}

/** Cleans a settings update. A missing or invalid field keeps the previous value (`prev`, itself cleaned). */
export function parseSettings(input: unknown, prev?: LoftySettings): LoftySettings {
  return clean(input, prev === undefined ? defaultSettings : clean(prev, defaultSettings));
}
