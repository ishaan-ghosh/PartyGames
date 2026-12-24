/** Deck files and the deck library (Fill Me In spec §3). Task 1 adds the parser and formatter here. */

export type Spice = "mild" | "spicy" | "wild";
export const SPICES: readonly Spice[] = ["mild", "spicy", "wild"];

export const DECK_LIMITS = {
  /** Deck name length, in code points. */
  nameMax: 40,
  /** Card length, in code points. */
  cardMax: 200,
  /** Deck file size, in UTF-8 bytes. */
  fileBytes: 512 * 1024,
  /** Prompts + answers in one deck, after merging duplicates. */
  cardsMax: 2000,
  blanksMax: 3,
  /** Line errors listed in a parse result; lineErrorCount always has the total. */
  lineErrorsListed: 200,
} as const;

export const LIBRARY_LIMITS = {
  decks: 100,
  cards: 30_000,
  /** UTF-8 bytes of cleaned card text across the whole library. */
  cardBytes: 6 * 1024 * 1024,
} as const;

/** A run of 3 or more underscores is one blank. Global: use with `match`/`matchAll`/`replace` only. */
export const BLANK = /_{3,}/g;

export function countBlanks(prompt: string): number {
  return prompt.match(BLANK)?.length ?? 0;
}

export function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

/** A saveable deck: cleaned, de-duplicated cards. */
export interface Deck {
  name: string;
  spice: Spice;
  prompts: string[];
  answers: string[];
}

/** A skipped line. Shown as "line 14: prompt has 4 blanks, max 3". */
export interface LineError {
  line: number;
  reason: string;
}

/** What parseDeck read. Deck errors block saving; line errors only skip their line. */
export interface DeckParse {
  name: string | null;
  spice: Spice | null;
  prompts: string[];
  answers: string[];
  deckErrors: string[];
  /** At most DECK_LIMITS.lineErrorsListed, in line order. */
  lineErrors: LineError[];
  lineErrorCount: number;
}

/** One deck in the public list (GET /api/decks). No card text. */
export interface DeckSummary {
  id: string;
  name: string;
  spice: Spice;
  promptCount: number;
  answerCount: number;
  /** Epoch ms of the last create or replace. */
  updatedAt: number;
}

/** Body of a successful POST (201) or PUT (200) on /api/decks. */
export interface DeckSaved {
  id: string;
  warnings: LineError[];
  warningCount: number;
}

/** Body of every error response from /api/decks. */
export interface DeckApiError {
  error: string;
  deckErrors?: string[];
  lineErrors?: LineError[];
  lineErrorCount?: number;
}
