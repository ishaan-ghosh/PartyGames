import type { DeckSummary } from "@party/shared";
import { describe, expect, it } from "vitest";
import { deckCredits,
  chosenDeckNames,
  countText,
  deckListReducer,
  initialDeckList,
  lobbyDecksText,
  parseDeckList,
  pickOption,
  toggleDeck,
  type DeckListState } from "./decks";

const deck = (id: string, name = `Placeholder ${id}`): DeckSummary => ({
  id,
  name,
  spice: "mild",
  promptCount: 3,
  answerCount: 9,
  updatedAt: 1,
});

describe("toggleDeck", () => {
  const all = ["a", "b", "c"];

  it("switches from all to an explicit list of every other deck", () => {
    expect(toggleDeck("all", "b", all)).toEqual(["a", "c"]);
  });

  it("removes a chosen deck and adds an unchosen one", () => {
    expect(toggleDeck(["a", "b"], "a", all)).toEqual(["b"]);
    expect(toggleDeck(["a"], "c", all)).toEqual(["a", "c"]);
  });

  it("can empty the list", () => {
    expect(toggleDeck(["a"], "a", all)).toEqual([]);
  });

  it("does not build a list over the 100-id cap", () => {
    const full = Array.from({ length: 100 }, (_, i) => `old-${i}`);
    expect(toggleDeck(full, "new", all)).toEqual(full);
  });
});

describe("chosenDeckNames", () => {
  const decks = [deck("a", "Alpha Deck"), deck("b", "Beta Deck"), deck("c", "Gamma Deck")];

  it("reports all", () => {
    expect(chosenDeckNames("all", decks)).toEqual({ kind: "all" });
    expect(chosenDeckNames("all", null)).toEqual({ kind: "all" });
  });

  it("lists the names of chosen decks in library order", () => {
    expect(chosenDeckNames(["c", "a"], decks)).toEqual({ kind: "list", names: ["Alpha Deck", "Gamma Deck"], missing: 0 });
  });

  it("counts chosen decks that no longer exist", () => {
    expect(chosenDeckNames(["a", "gone-1", "gone-2"], decks)).toEqual({ kind: "list", names: ["Alpha Deck"], missing: 2 });
  });

  it("does not guess before the library has loaded", () => {
    expect(chosenDeckNames(["a", "b"], null)).toEqual({ kind: "unknown", count: 2 });
  });
});

describe("lobbyDecksText", () => {
  const loaded: DeckListState = { status: "loaded", decks: [deck("a", "Alpha Deck"), deck("b", "Beta Deck")] };

  it("says All decks without needing the list", () => {
    expect(lobbyDecksText("all", initialDeckList)).toBe("All decks");
  });

  it("names the chosen decks", () => {
    expect(lobbyDecksText(["b"], loaded)).toBe("Beta Deck");
    expect(lobbyDecksText(["a", "b"], loaded)).toBe("Alpha Deck, Beta Deck");
  });

  it("notes decks that were deleted", () => {
    expect(lobbyDecksText(["a", "x"], loaded)).toBe("Alpha Deck (+1 no longer exist)");
    expect(lobbyDecksText(["x"], loaded)).toBe("The chosen decks no longer exist");
  });

  it("stays quiet while loading and after a failure", () => {
    expect(lobbyDecksText(["a", "b"], initialDeckList)).toBe("Loading decks…");
    expect(lobbyDecksText(["a", "b"], { status: "failed", decks: null })).toBe("2 decks chosen");
    expect(lobbyDecksText(["a"], { status: "failed", decks: null })).toBe("1 deck chosen");
  });

  it("says when no deck is chosen", () => {
    expect(lobbyDecksText([], loaded)).toBe("No decks chosen");
    expect(lobbyDecksText([], initialDeckList)).toBe("No decks chosen");
  });
});

describe("deckListReducer", () => {
  const list = [deck("a")];

  it("starts loading and moves to loaded", () => {
    expect(initialDeckList).toEqual({ status: "loading", decks: null });
    expect(deckListReducer(initialDeckList, { type: "loaded", decks: list })).toEqual({ status: "loaded", decks: list });
  });

  it("shows the failed state when the first load fails", () => {
    expect(deckListReducer(initialDeckList, { type: "failed" })).toEqual({ status: "failed", decks: null });
  });

  it("goes back to loading on Retry, and a good response then loads", () => {
    const failed: DeckListState = { status: "failed", decks: null };
    const retrying = deckListReducer(failed, { type: "retry" });
    expect(retrying).toEqual({ status: "loading", decks: null });
    expect(deckListReducer(retrying, { type: "loaded", decks: list }).status).toBe("loaded");
  });

  it("retries a failed load when the tab regains focus", () => {
    expect(deckListReducer({ status: "failed", decks: null }, { type: "focus" }).status).toBe("loading");
  });

  it("keeps showing the list while a focus refetch runs, then swaps in a list with a deck added elsewhere", () => {
    const loaded: DeckListState = { status: "loaded", decks: list };
    const refetching = deckListReducer(loaded, { type: "focus" });
    expect(refetching).toBe(loaded);
    const next = deckListReducer(refetching, { type: "loaded", decks: [deck("a"), deck("b")] });
    expect(next.decks?.map((d) => d.id)).toEqual(["a", "b"]);
  });

  it("keeps the list when a background refetch fails", () => {
    const loaded: DeckListState = { status: "loaded", decks: list };
    expect(deckListReducer(loaded, { type: "failed" })).toBe(loaded);
  });

  it("ignores Retry when nothing failed", () => {
    const loaded: DeckListState = { status: "loaded", decks: list };
    expect(deckListReducer(loaded, { type: "retry" })).toBe(loaded);
    expect(deckListReducer(initialDeckList, { type: "retry" })).toBe(initialDeckList);
  });
});

describe("parseDeckList", () => {
  it("accepts the API body", () => {
    const d = deck("a");
    expect(parseDeckList({ decks: [d] })).toEqual([d]);
    expect(parseDeckList({ decks: [] })).toEqual([]);
  });

  it("rejects anything that isn't the API body, so the form shows the failed state", () => {
    expect(parseDeckList(null)).toBeNull();
    expect(parseDeckList("<html>")).toBeNull();
    expect(parseDeckList({})).toBeNull();
    expect(parseDeckList({ decks: "no" })).toBeNull();
    expect(parseDeckList({ decks: [{ id: "a" }] })).toBeNull();
    expect(parseDeckList({ decks: [{ ...deck("a"), spice: "hot" }] })).toBeNull();
  });
});

describe("small helpers", () => {
  it("pluralises counts", () => {
    expect(countText(1, "prompt")).toBe("1 prompt");
    expect(countText(0, "answer")).toBe("0 answers");
    expect(countText(12, "answer")).toBe("12 answers");
  });

  it("pickOption reads a select value back as one of the allowed numbers", () => {
    expect(pickOption([45, 60, 90] as const, "90", 60)).toBe(90);
    expect(pickOption([45, 60, 90] as const, "75", 60)).toBe(60);
    expect(pickOption([45, 60, 90] as const, "", 45)).toBe(45);
  });
});

describe("deckCredits", () => {
  const deck = (id: string, credit?: string): DeckSummary => ({ id, name: `Deck ${id}`, spice: "mild", promptCount: 1, answerCount: 1, updatedAt: 0, ...(credit && { credit }) });
  const decks = [deck("a", "Author A"), deck("b"), deck("c", "Author C"), deck("d", "Author A")];

  it("lists each chosen deck's credit once, and nothing before the list loads", () => {
    expect(deckCredits("all", decks)).toEqual(["Author A", "Author C"]);
    expect(deckCredits(["b", "c"], decks)).toEqual(["Author C"]);
    expect(deckCredits(["b"], decks)).toEqual([]);
    expect(deckCredits("all", null)).toEqual([]);
  });
});
