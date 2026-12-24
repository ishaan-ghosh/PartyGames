import { lineErrorText, parseDeck, validDeck, type Spice } from "@party/shared";

/** How many prompts and answers the preview lists. */
export const PREVIEW_CARDS = 5;

export interface DeckPreview {
  name: string | null;
  spice: Spice | null;
  credit: string | null;
  promptCount: number;
  answerCount: number;
  /** The first PREVIEW_CARDS of each. */
  prompts: string[];
  answers: string[];
  /** Deck errors first, then line errors, then "and N more" when the parser capped its list. */
  errors: string[];
  /** The same test the server applies: no deck errors. Line errors never block. */
  canSave: boolean;
}

export function countText(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** What the editor shows before Save. Uses the shared parser, so it agrees with the server. */
export function previewOf(text: string): DeckPreview {
  const parsed = parseDeck(text);
  const errors = [...parsed.deckErrors, ...parsed.lineErrors.map(lineErrorText)];
  const left = parsed.lineErrorCount - parsed.lineErrors.length;
  if (left > 0) errors.push(`and ${left} more`);
  return {
    name: parsed.name,
    spice: parsed.spice,
    credit: parsed.credit ?? null,
    promptCount: parsed.prompts.length,
    answerCount: parsed.answers.length,
    prompts: parsed.prompts.slice(0, PREVIEW_CARDS),
    answers: parsed.answers.slice(0, PREVIEW_CARDS),
    errors,
    canSave: validDeck(parsed) !== null,
  };
}
