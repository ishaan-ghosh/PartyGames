import type { SavePart } from "@party/shared";
import { SAVE_PART_CARDS } from "./constants";
import type { FillState } from "./types";

const PROMPTS = "cards.p.";
const ANSWERS = "cards.a.";

function chunk(list: readonly string[], prefix: string, rev: string, into: Record<string, SavePart>): void {
  for (let i = 0; i * SAVE_PART_CARDS < list.length; i++) {
    into[`${prefix}${i}`] = { rev: `${rev}:${prefix}${i}`, value: list.slice(i * SAVE_PART_CARDS, (i + 1) * SAVE_PART_CARDS) };
  }
}

function collect(parts: Record<string, unknown>, prefix: string, count: number): string[] | null {
  const out: string[] = [];
  for (let i = 0; i * SAVE_PART_CARDS < count; i++) {
    const v = parts[`${prefix}${i}`];
    if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) return null;
    out.push(...(v as string[]));
  }
  return out.length === count ? out : null;
}

/**
 * The kept cards go into parts of at most 500 (spec §4 Saving the game's cards). Their rev comes from
 * the game's seed and never changes, so they are written once at start and skipped by every later save.
 */
export function splitSave(s: FillState): { state: FillState; parts: Record<string, SavePart> } {
  const parts: Record<string, SavePart> = {};
  chunk(s.cards.prompts, PROMPTS, s.cardRev, parts);
  chunk(s.cards.answers, ANSWERS, s.cardRev, parts);
  return { state: { ...s, cards: { prompts: [], answers: [] } }, parts };
}

/** Puts the cards back. A missing or damaged part means the game can't continue: it ends with the scores as they stand. */
export function joinSave(s: FillState, parts: Record<string, unknown>): FillState {
  const prompts = collect(parts, PROMPTS, s.promptCount);
  const answers = collect(parts, ANSWERS, s.answerCount);
  if (!prompts || !answers) {
    s.phase = "over";
    s.phaseEndsAt = null;
    return s;
  }
  s.cards = { prompts, answers };
  return s;
}
