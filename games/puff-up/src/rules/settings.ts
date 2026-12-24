import { cardKey, cleanText, codePoints } from "@party/shared";
import { CUSTOM_MAX, MAX_CUSTOM, PACKS, POPS, SPEEDS } from "./constants";
import type { PuffSettings } from "./types";

export const defaultSettings: PuffSettings = { pops: 8, speed: "normal", packs: [...PACKS], customCategories: [] };

/** What everyone but the host's phone sees: how many custom categories there are, not what they say. */
export type PublicPuffSettings = Omit<PuffSettings, "customCategories"> & { customCategoryCount: number };

/**
 * Custom categories are a surprise, so only a host on a phone gets them, and only outside play (to edit
 * in the lobby). A TV host sees the count too, since the whole room can read the TV.
 */
export function publicSettings(
  s: PuffSettings,
  to: { isHost: boolean; kind: "screen" | "player"; phase: "lobby" | "playing" },
): PuffSettings | PublicPuffSettings {
  if (to.isHost && to.kind === "player" && to.phase !== "playing") return s;
  const { customCategories, ...rest } = s;
  return { ...rest, customCategoryCount: customCategories.length };
}

function cleanCustom(lines: unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of lines) {
    if (typeof line !== "string") continue;
    const text = cleanText(line);
    const key = cardKey(text);
    if (codePoints(text) > CUSTOM_MAX || !/[\p{L}\p{N}]/u.test(text) || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= MAX_CUSTOM) break;
  }
  return out;
}

/**
 * Cleans a settings update. A missing or invalid field keeps its previous value, so a form that only
 * sees the count of custom categories can change everything else; `addCustomCategories` appends to them.
 */
export function parseSettings(input: unknown, prev: PuffSettings = defaultSettings): PuffSettings {
  const o = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const customCategories = cleanCustom([
    ...(Array.isArray(o.customCategories) ? o.customCategories : prev.customCategories),
    ...list(o.addCustomCategories),
  ]);
  let packs = Array.isArray(o.packs) ? PACKS.filter((p) => list(o.packs).includes(p)) : prev.packs;
  // Something has to be left to play.
  if (packs.length === 0 && customCategories.length === 0) packs = prev.packs.length > 0 ? prev.packs : defaultSettings.packs;
  return {
    pops: POPS.find((n) => n === o.pops) ?? prev.pops,
    speed: SPEEDS.find((x) => x === o.speed) ?? prev.speed,
    packs: [...packs],
    customCategories,
  };
}
