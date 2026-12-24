import { DECK_LIMITS, cardKey, codePoints, parseDeck } from "@party/shared";
import { deckTextFromPdf, type PdfPageCards } from "./pdfCards";

/** Cards already in the library or in an earlier file of the batch, by comparison key. */
export interface SeenCards { prompts: Set<string>; answers: Set<string> }

export const noCards = (): SeenCards => ({ prompts: new Set(), answers: new Set() });

export interface BatchDeck {
  /** Only the cards that weren't seen before. */
  prompts: string[];
  answers: string[];
  /** Cards left out because they were seen before. */
  repeated: number;
}

/** Adds a deck file's cards to `seen`. */
export function markSeen(deckText: string, seen: SeenCards): void {
  const p = parseDeck(deckText);
  for (const c of p.prompts) seen.prompts.add(cardKey(c));
  for (const c of p.answers) seen.answers.add(cardKey(c));
}

/** One PDF's cards minus everything in `seen`, which then includes them. Uses the deck parser, so the card rules match the server's. */
export function takeNew(pages: readonly PdfPageCards[], seen: SeenCards): BatchDeck {
  const parsed = parseDeck(deckTextFromPdf(pages, pages.filter((p) => p.prompts).map((p) => p.page), "Import"));
  const fresh = (cards: string[], keys: Set<string>) =>
    cards.filter((c) => {
      const key = cardKey(c);
      if (keys.has(key)) return false;
      keys.add(key);
      return true;
    });
  const prompts = fresh(parsed.prompts, seen.prompts);
  const answers = fresh(parsed.answers, seen.answers);
  return { prompts, answers, repeated: parsed.prompts.length + parsed.answers.length - prompts.length - answers.length };
}

/** A starting name from the file's name. Downloads often have a meaningless id for a name: those become "Deck 3". */
export function nameFromFile(file: string, position: number): string {
  const base = file.replace(/\.pdf$/i, "").replace(/[_\-+]+/g, " ").replace(/\s+/g, " ").trim();
  const meaningless = base === "" || /^[0-9a-f]{16,}( ?\(\d+\))?$/i.test(base);
  return meaningless ? `Deck ${position}` : Array.from(base).slice(0, DECK_LIMITS.nameMax).join("").trim();
}

/** What stops these names being saved, or null. `taken` are the library's names. */
export function namesProblem(names: readonly string[], taken: readonly string[]): string | null {
  const used = new Set(taken.map((n) => n.toLowerCase()));
  for (const raw of names) {
    const name = raw.trim();
    if (!name) return "Give every deck a name.";
    if (codePoints(name) > DECK_LIMITS.nameMax) return `"${name}" is over ${DECK_LIMITS.nameMax} characters.`;
    if (used.has(name.toLowerCase())) return `There is already a deck called "${name}".`;
    used.add(name.toLowerCase());
  }
  return null;
}
