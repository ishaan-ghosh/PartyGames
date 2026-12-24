import { cardKey } from "@party/shared";
import { PACKS } from "./constants";
import { BRAINY, EVERYDAY, SILLY } from "./packs";
import type { Pack, PuffSettings } from "./types";

const LINES: Record<Pack, readonly string[]> = { everyday: EVERYDAY, silly: SILLY, brainy: BRAINY };

/**
 * Every category a game with these settings can play, always in the same order: the state stores
 * indices into it. Never empty: with nothing chosen it falls back to every pack.
 */
export function categoryPool(settings: PuffSettings): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of [...settings.packs.flatMap((p) => LINES[p]), ...settings.customCategories]) {
    const key = cardKey(line);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(line);
  }
  return out.length > 0 ? out : PACKS.flatMap((p) => LINES[p]);
}
