import { BLANK } from "@party/shared";

export interface Segment {
  text: string;
  /** True for a blank (an answer part, or "" while empty). */
  fill: boolean;
}

/** One trailing "." is dropped mid-sentence; an ellipsis ("..") keeps its dots. */
const dropPeriod = (t: string) => (t.endsWith(".") && !t.endsWith("..") ? t.slice(0, -1) : t);

/**
 * A prompt with answer parts dropped into its blanks (spec §2 Display of answers). With `parts` null,
 * or for a missing part, the blank stays empty (`text: ""`). A part loses one trailing "." when its
 * blank isn't at the very end of the prompt. A prompt with no blank shows its one part after the prompt.
 */
export function fillPrompt(prompt: string, parts: readonly string[] | null): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  let i = 0;
  for (const m of prompt.matchAll(BLANK)) {
    const start = m.index;
    const end = start + m[0].length;
    if (start > last) out.push({ text: prompt.slice(last, start), fill: false });
    const part = parts?.[i] ?? "";
    out.push({ text: end < prompt.length ? dropPeriod(part) : part, fill: true });
    last = end;
    i += 1;
  }
  if (i === 0) return [{ text: prompt, fill: false }, { text: " ", fill: false }, { text: parts?.[0] ?? "", fill: true }];
  if (last < prompt.length) out.push({ text: prompt.slice(last), fill: false });
  return out;
}

/** fillPrompt as plain text, with empty blanks shown as "____" (for labels and tests). */
export function filledText(prompt: string, parts: readonly string[] | null): string {
  return fillPrompt(prompt, parts).map((s) => (s.fill && s.text === "" ? "____" : s.text)).join("");
}
