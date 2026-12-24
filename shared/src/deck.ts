import { cardKey, cleanText, codePoints } from "./text";

/** Deck files and the deck library (Fill Me In spec §3). Task 1 adds the parser and formatter here. */

export type Spice = "mild" | "spicy" | "wild";
export const SPICES: readonly Spice[] = ["mild", "spicy", "wild"];

export const DECK_LIMITS = {
  /** Deck name length, in code points. */
  nameMax: 40,
  /** Credit line length (who wrote the cards, and their licence), in code points. */
  creditMax: 200,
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
  /** Who wrote the cards and under what licence. Shown wherever the deck is listed. */
  credit?: string;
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
  credit?: string;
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
  credit?: string;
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

const HEADER_LINE = /^([A-Za-z]+)\s*:\s*(.*)$/;
const SECTION_LINE = /^\[\s*([^\]]*?)\s*\]$/;

type SectionName = "prompts" | "answers";

function isSectionName(s: string): s is SectionName {
  return s === "prompts" || s === "answers";
}

/**
 * Reads a deck file. It never throws and never cuts cards: line errors skip one line each, deck
 * errors say why the deck can't be saved. Each line is cleaned before it is classified, so a card
 * can never start with `#` or look like a `[section]` line (the formatter relies on that).
 */
export function parseDeck(text: string): DeckParse {
  if (utf8Bytes(text) > DECK_LIMITS.fileBytes) {
    return { name: null, spice: null, prompts: [], answers: [], deckErrors: ["The file is over 512 KB."], lineErrors: [], lineErrorCount: 0 };
  }

  const lineErrors: LineError[] = [];
  let lineErrorCount = 0;
  const fail = (line: number, reason: string) => {
    lineErrorCount++;
    if (lineErrors.length < DECK_LIMITS.lineErrorsListed) lineErrors.push({ line, reason });
  };

  let name: string | null = null;
  let spice: Spice | null = null;
  let nameGiven = false;
  let spiceGiven = false;
  let credit: string | undefined;
  let creditGiven = false;
  /** null: still in the header. "unknown": under a section we don't know. */
  let section: SectionName | "unknown" | null = null;
  const seenSections = new Set<SectionName>();
  const cards: Record<SectionName, string[]> = { prompts: [], answers: [] };
  const keys: Record<SectionName, Set<string>> = { prompts: new Set(), answers: new Set() };

  const rows = (text.startsWith("﻿") ? text.slice(1) : text).split(/\r?\n/);
  rows.forEach((row, i) => {
    const line = i + 1;
    if (row.trim() === "") return;
    const t = cleanText(row);
    if (t.startsWith("#")) return;

    const sec = SECTION_LINE.exec(t);
    if (sec) {
      const word = sec[1]!;
      const lower = word.toLowerCase();
      if (isSectionName(lower)) {
        if (seenSections.has(lower)) fail(line, `section [${lower}] appears twice`);
        seenSections.add(lower);
        section = lower;
      } else {
        fail(line, `unknown section [${word}]`);
        section = "unknown";
      }
      return;
    }

    if (section === null) {
      const m = HEADER_LINE.exec(t);
      if (!m) return fail(line, "not a header line");
      const key = m[1]!.toLowerCase();
      const value = m[2]!;
      if (key === "name") {
        if (nameGiven) return fail(line, "name is given twice");
        nameGiven = true;
        const cleaned = cleanText(value);
        if (cleaned === "") return fail(line, "name is empty");
        if (codePoints(cleaned) > DECK_LIMITS.nameMax) return fail(line, `name is over ${DECK_LIMITS.nameMax} characters`);
        name = cleaned;
      } else if (key === "spice") {
        if (spiceGiven) return fail(line, "spice is given twice");
        spiceGiven = true;
        const v = value.trim().toLowerCase();
        const found = SPICES.find((s) => s === v);
        if (!found) return fail(line, "spice must be mild, spicy or wild");
        spice = found;
      } else if (key === "credit") {
        if (creditGiven) return fail(line, "credit is given twice");
        creditGiven = true;
        const cleaned = cleanText(value);
        if (cleaned === "") return fail(line, "credit is empty");
        if (codePoints(cleaned) > DECK_LIMITS.creditMax) return fail(line, `credit is over ${DECK_LIMITS.creditMax} characters`);
        credit = cleaned;
      } else {
        fail(line, `unknown header "${key}"`);
      }
      return;
    }

    if (section === "unknown") return fail(line, "not in [prompts] or [answers]");
    if (t === "") return fail(line, "card has no visible text");
    if (codePoints(t) > DECK_LIMITS.cardMax) return fail(line, `card is over ${DECK_LIMITS.cardMax} characters`);
    if (section === "prompts") {
      const blanks = countBlanks(t);
      if (blanks > DECK_LIMITS.blanksMax) return fail(line, `prompt has ${blanks} blanks, max ${DECK_LIMITS.blanksMax}`);
    }
    const key = cardKey(t);
    if (keys[section].has(key)) return;
    keys[section].add(key);
    cards[section].push(t);
  });

  const deckErrors: string[] = [];
  if (name === null) deckErrors.push('Add a "name:" line before the first section.');
  if (spice === null) deckErrors.push('Add a "spice:" line (mild, spicy or wild) before the first section.');
  const total = cards.prompts.length + cards.answers.length;
  if (total === 0) deckErrors.push("The deck has no cards.");
  else if (total > DECK_LIMITS.cardsMax) {
    deckErrors.push(`The deck has ${total.toLocaleString("en-US")} cards; the most is ${DECK_LIMITS.cardsMax.toLocaleString("en-US")}.`);
  }

  return { name, spice, ...(credit !== undefined && { credit }), prompts: cards.prompts, answers: cards.answers, deckErrors, lineErrors, lineErrorCount };
}

/** The saveable deck, or null when the parse has deck errors. */
export function validDeck(p: DeckParse): Deck | null {
  if (p.deckErrors.length > 0 || p.name === null || p.spice === null) return null;
  return { name: p.name, spice: p.spice, ...(p.credit !== undefined && { credit: p.credit }), prompts: [...p.prompts], answers: [...p.answers] };
}

/** Deck to file text, for download. Both sections are always written. */
export function formatDeck(deck: Deck): string {
  const section = (cards: readonly string[]) => cards.map((c) => `${c}\n`).join("");
  const credit = deck.credit === undefined ? "" : `credit: ${deck.credit}\n`;
  return `name: ${deck.name}\nspice: ${deck.spice}\n${credit}\n[prompts]\n${section(deck.prompts)}\n[answers]\n${section(deck.answers)}`;
}

export function lineErrorText(e: LineError): string {
  return `line ${e.line}: ${e.reason}`;
}
