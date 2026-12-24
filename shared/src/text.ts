/** Edit distance. Games build their own matching on top (e.g. Doodle Dash's matchGuess). */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
    }
    prev = cur;
  }
  return prev[b.length]!;
}

/** Control (Cc) and format (Cf) characters. Global: use with `replace`, never with `test`. */
export const CONTROL_OR_FORMAT = /[\p{Cc}\p{Cf}]/gu;
/** Control/format characters except ZWJ (U+200D) and VS16 (U+FE0F), which emoji sequences need. */
export const CONTROL_OR_FORMAT_EXCEPT_EMOJI = /(?![‍️])[\p{Cc}\p{Cf}]/gu;

/**
 * Cleans text people write: write-ins, deck names, cards. Whitespace runs (newlines and tabs too)
 * become one space, control and format characters go (emoji joiners stay), a double space left by a
 * removal collapses, and the ends are trimmed.
 */
export function cleanText(raw: string): string {
  return raw.replace(/\s+/gu, " ").replace(CONTROL_OR_FORMAT_EXCEPT_EMOJI, "").replace(/ {2,}/g, " ").trim();
}

/** Duplicate-card comparison key: cleaned, case-insensitive (spec §2 Cards). */
export function cardKey(text: string): string {
  return cleanText(text).toLowerCase();
}

/** Length in code points, as every text limit in Fill Me In counts it. */
export function codePoints(text: string): number {
  return Array.from(text).length;
}
