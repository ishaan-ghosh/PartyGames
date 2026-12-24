import { SPICES, type DeckSummary } from "@party/shared";
import { MAX_DECK_IDS } from "../rules/constants";
import type { FillSettings } from "../rules/types";

/**
 * The next `decks` setting after a tap on one deck. While on "all", any tap switches to an explicit
 * list of every other deck (spec §3). A list can't grow past the settings cap.
 */
export function toggleDeck(current: FillSettings["decks"], id: string, allIds: readonly string[]): string[] {
  if (current === "all") return allIds.filter((x) => x !== id);
  if (current.includes(id)) return current.filter((x) => x !== id);
  return current.length >= MAX_DECK_IDS ? [...current] : [...current, id];
}

export type ChosenDecks =
  | { kind: "all" }
  /** `names` are in library order; `missing` counts chosen ids that no longer exist. */
  | { kind: "list"; names: string[]; missing: number }
  /** The library hasn't loaded, so names can't be looked up yet. */
  | { kind: "unknown"; count: number };

export function chosenDeckNames(setting: FillSettings["decks"], decks: DeckSummary[] | null): ChosenDecks {
  if (setting === "all") return { kind: "all" };
  const wanted = new Set(setting);
  if (!decks) return { kind: "unknown", count: wanted.size };
  const names = decks.filter((d) => wanted.has(d.id)).map((d) => d.name);
  return { kind: "list", names, missing: wanted.size - names.length };
}

/** Credit lines of the chosen decks, each once, in library order. Decks without one add nothing. */
export function deckCredits(setting: FillSettings["decks"], decks: DeckSummary[] | null): string[] {
  const chosen = (decks ?? []).filter((d) => setting === "all" || setting.includes(d.id));
  return [...new Set(chosen.flatMap((d) => (d.credit ? [d.credit] : [])))];
}

export const countText = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The deck list as the form and the lobby summary see it. `decks` is set exactly when loaded. */
export type DeckListState =
  | { status: "loading"; decks: null }
  | { status: "failed"; decks: null }
  | { status: "loaded"; decks: DeckSummary[] };

export const initialDeckList: DeckListState = { status: "loading", decks: null };

export type DeckListEvent =
  | { type: "loaded"; decks: DeckSummary[] }
  | { type: "failed" }
  /** The Retry button. */
  | { type: "retry" }
  /** The window regained focus (a refetch starts; a deck may have been added in another tab). */
  | { type: "focus" };

/**
 * A loaded list stays on screen during a refetch and when a refetch fails, so a flaky connection
 * never replaces a working list with an error. A failed first load shows the failed state, and
 * Retry or a focus returns to loading.
 */
export function deckListReducer(state: DeckListState, event: DeckListEvent): DeckListState {
  switch (event.type) {
    case "loaded":
      return { status: "loaded", decks: event.decks };
    case "failed":
      return state.status === "loaded" ? state : { status: "failed", decks: null };
    case "retry":
    case "focus":
      return state.status === "failed" ? initialDeckList : state;
  }
}

function isSummary(d: unknown): d is DeckSummary {
  if (typeof d !== "object" || d === null) return false;
  const r = d as Record<string, unknown>;
  return (
    typeof r.id === "string" &&
    typeof r.name === "string" &&
    SPICES.includes(r.spice as DeckSummary["spice"]) &&
    typeof r.promptCount === "number" &&
    typeof r.answerCount === "number" &&
    typeof r.updatedAt === "number" &&
    (r.credit === undefined || typeof r.credit === "string")
  );
}

/** The decks in a `GET /api/decks` body, or null when the body isn't that shape. */
export function parseDeckList(body: unknown): DeckSummary[] | null {
  if (typeof body !== "object" || body === null) return null;
  const list = (body as { decks?: unknown }).decks;
  if (!Array.isArray(list)) return null;
  return list.every(isSummary) ? (list as DeckSummary[]) : null;
}

/** One quiet line for players' waiting cards. Loading and failed states never read as errors. */
export function lobbyDecksText(setting: FillSettings["decks"], state: DeckListState): string {
  const c = chosenDeckNames(setting, state.decks);
  if (c.kind === "all") return "All decks";
  if (c.kind === "unknown") {
    if (c.count === 0) return "No decks chosen";
    return state.status === "failed" ? `${countText(c.count, "deck")} chosen` : "Loading decks…";
  }
  if (c.names.length === 0) return c.missing === 0 ? "No decks chosen" : "The chosen decks no longer exist";
  return c.names.join(", ") + (c.missing > 0 ? ` (+${c.missing} no longer exist)` : "");
}

/** A `<select>` value as one of the allowed numbers, else the fallback. */
export function pickOption<T extends number>(allowed: readonly T[], value: string, fallback: T): T {
  return allowed.find((x) => String(x) === value) ?? fallback;
}
