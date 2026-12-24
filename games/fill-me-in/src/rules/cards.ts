import { cardKey, countBlanks, type GameContent, type PlayerInfo, type Rng } from "@party/shared";
import { HAND_SIZE, MIN_ANSWERS_PER_PLAYER } from "./constants";
import type { FillSettings } from "./types";

export interface Cards {
  prompts: string[];
  answers: string[];
}

function addUnique(into: Map<string, string>, cards: readonly string[]): void {
  for (const card of cards) {
    const key = cardKey(card);
    if (!into.has(key)) into.set(key, card);
  }
}

/** Every prompt and answer across the decks, with duplicate text dropped (spec §2 Cards). The first copy wins. */
export function mergeCards(content: GameContent): Cards {
  const prompts = new Map<string, string>();
  const answers = new Map<string, string>();
  for (const deck of content.decks) {
    addUnique(prompts, deck.prompts);
    addUnique(answers, deck.answers);
  }
  return { prompts: [...prompts.values()], answers: [...answers.values()] };
}

export function roundsFor(playerCount: number, settings: FillSettings): number {
  return playerCount * settings.judgeTurns;
}

/** Answers a game keeps so nobody runs dry: a full hand each, plus one card per blank for every non-judge in every round. */
export function answersNeeded(playerCount: number, prompts: readonly string[]): number {
  let n = HAND_SIZE * playerCount;
  for (const p of prompts) n += Math.max(1, countBlanks(p)) * (playerCount - 1);
  return n;
}

/** The cards a game keeps (spec §2 Cards): `rounds` shuffled prompts, then the answers they need, shuffled. Advances `rng`. */
export function keepCards(content: GameContent, playerCount: number, rounds: number, rng: Rng): Cards {
  const all = mergeCards(content);
  const prompts = rng.sample(all.prompts, rounds);
  return { prompts, answers: rng.sample(all.answers, answersNeeded(playerCount, prompts)) };
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** GameModule.content.check: why these decks can't start a game for these players, or null. */
export function checkContent(settings: FillSettings, content: GameContent, players: readonly PlayerInfo[]): string | null {
  if (Array.isArray(settings.decks) && settings.decks.length === 0) return "Pick at least one deck.";
  if (content.decks.length === 0) {
    return settings.decks === "all"
      ? "There are no decks yet. Add one on the Manage decks page."
      : "None of the chosen decks exist any more. Pick decks again.";
  }
  const { prompts, answers } = mergeCards(content);
  const rounds = roundsFor(players.length, settings);
  if (prompts.length < rounds) {
    const fix = settings.judgeTurns > 1 ? "Pick more decks or fewer judge turns." : "Pick more decks.";
    return `The chosen decks have ${count(prompts.length, "prompt")}; this game needs ${rounds}. ${fix}`;
  }
  const needed = MIN_ANSWERS_PER_PLAYER * players.length;
  if (answers.length < needed) {
    return `The chosen decks have ${count(answers.length, "answer")}; this game needs ${needed}. Pick more decks.`;
  }
  return null;
}
