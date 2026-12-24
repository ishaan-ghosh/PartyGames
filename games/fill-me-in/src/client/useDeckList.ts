import type { DeckSummary } from "@party/shared";
import { useCallback, useEffect, useReducer, useRef } from "react";
import { deckListReducer, initialDeckList, parseDeckList, type DeckListState } from "./decks";

/**
 * The public deck list (`GET /api/decks`, a relative URL so it works from any host). It refetches
 * when the window regains focus (a deck may have been added in another tab) and on `retry()`, and
 * it never throws: a failure becomes the "failed" state. A newer request wins over an older one.
 * `enabled: false` skips the network (the lobby summary only needs names when decks were picked).
 */
export function useDeckList(enabled = true): DeckListState & { retry(): void } {
  const [state, dispatch] = useReducer(deckListReducer, initialDeckList);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    let decks: DeckSummary[] | null = null;
    try {
      const res = await fetch("/api/decks", { cache: "no-store" });
      if (res.ok) decks = parseDeckList(await res.json());
    } catch {
      /* offline, a bad body or an aborted request: the failed state below */
    }
    if (mine !== latest.current) return;
    dispatch(decks ? { type: "loaded", decks } : { type: "failed" });
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void load();
    const onFocus = () => {
      dispatch({ type: "focus" });
      void load();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      latest.current++; // drop any response that is still in flight
    };
  }, [enabled, load]);

  const retry = useCallback(() => {
    dispatch({ type: "retry" });
    void load();
  }, [load]);

  return { ...state, retry };
}
