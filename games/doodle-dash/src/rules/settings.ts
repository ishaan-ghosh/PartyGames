import { hasLetter } from "./chars";
import type { Difficulty, DoodleSettings } from "./types";
import { EASY, HARD, MEDIUM } from "./words";

export const defaultSettings: DoodleSettings = { rounds: 3, drawTime: 80, difficulty: "mixed", customWords: [] };
const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard", "mixed"];

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
}

/**
 * What a connection sees of the settings. Custom words are the host's secret: only a host on a phone
 * gets them, and only outside play (to edit in the lobby); everyone else, the TV included even when it
 * is the host, gets their count. During play the host phone gets the count too: the host can pass to a
 * phone that is guessing, and the words would give away what is being drawn.
 */
export type PublicDoodleSettings = Omit<DoodleSettings, "customWords"> & { customWordCount: number };

export function publicSettings(
  s: DoodleSettings,
  to: { isHost: boolean; kind: "screen" | "player"; phase: "lobby" | "playing" },
): DoodleSettings | PublicDoodleSettings {
  if (to.isHost && to.kind === "player" && to.phase !== "playing") return s;
  return { rounds: s.rounds, drawTime: s.drawTime, difficulty: s.difficulty, customWordCount: s.customWords.length };
}

/**
 * Cleans a settings update. A field it leaves out keeps its current value (`prev`), so a form can send
 * only what changed, and one that only sees the count of custom words can change everything else; `addCustomWords` appends to them.
 */
export function parseSettings(input: unknown, prev?: DoodleSettings): DoodleSettings {
  const o = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const difficulty = DIFFICULTIES.includes(o.difficulty as Difficulty)
    ? (o.difficulty as Difficulty)
    : (prev ?? defaultSettings).difficulty;
  const base: unknown[] = Array.isArray(o.customWords) ? o.customWords : (prev?.customWords ?? []);
  const added: unknown[] = Array.isArray(o.addCustomWords) ? o.addCustomWords : [];
  const seen = new Set<string>();
  const customWords: string[] = [];
  for (const w of [...base, ...added]) {
    if (typeof w !== "string") continue;
    const t = w.trim().replace(/\s+/g, " ");
    const k = t.toLowerCase();
    if (t.length < 1 || t.length > 30 || !hasLetter(t) || seen.has(k)) continue;
    seen.add(k);
    customWords.push(t);
    if (customWords.length >= 200) break;
  }
  return {
    rounds: clampInt(o.rounds, 1, 6, (prev ?? defaultSettings).rounds),
    drawTime: clampInt(o.drawTime, 30, 180, (prev ?? defaultSettings).drawTime),
    difficulty,
    customWords,
  };
}

export function wordPool(settings: DoodleSettings): string[] {
  const base =
    settings.difficulty === "easy" ? EASY
    : settings.difficulty === "medium" ? MEDIUM
    : settings.difficulty === "hard" ? HARD
    : [...EASY, ...MEDIUM, ...HARD];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const w of [...base, ...settings.customWords]) {
    const k = w.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(w);
  }
  return out;
}
