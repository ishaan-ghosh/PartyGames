import { JUDGE_TURNS, MAX_DECK_ID_LENGTH, MAX_DECK_IDS, PLAY_TIMES, WRITE_INS } from "./constants";
import type { FillSettings } from "./types";

export const defaultSettings: FillSettings = { decks: "all", judgeTurns: 1, playTime: 60, writeIns: 2 };

function oneOf<T extends number>(allowed: readonly T[], value: unknown, fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function deckIds(value: unknown, fallback: FillSettings["decks"]): FillSettings["decks"] {
  if (value === "all") return "all";
  if (!Array.isArray(value)) return fallback === "all" ? "all" : [...fallback];
  const ids: string[] = [];
  for (const id of value) {
    if (typeof id !== "string" || id.length < 1 || id.length > MAX_DECK_ID_LENGTH || ids.includes(id)) continue;
    ids.push(id);
    if (ids.length >= MAX_DECK_IDS) break;
  }
  return ids;
}

function clean(input: unknown, base: FillSettings): FillSettings {
  const o = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  return {
    decks: deckIds(o.decks, base.decks),
    judgeTurns: oneOf(JUDGE_TURNS, o.judgeTurns, base.judgeTurns),
    playTime: oneOf(PLAY_TIMES, o.playTime, base.playTime),
    writeIns: oneOf(WRITE_INS, o.writeIns, base.writeIns),
  };
}

/**
 * Cleans a settings update. It checks shapes only: which deck ids exist is checked at Start (spec §3).
 * A missing or invalid field keeps the previous value (`prev`, itself cleaned against the defaults),
 * so a form may send only what changed.
 */
export function parseSettings(input: unknown, prev?: FillSettings): FillSettings {
  return clean(input, prev === undefined ? defaultSettings : clean(prev, defaultSettings));
}
