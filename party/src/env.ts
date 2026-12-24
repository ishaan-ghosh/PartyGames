import type { DeckLibrary } from "./deck-library";
import type { Room } from "./room";

export interface Env {
  Room: DurableObjectNamespace<Room>;
  DeckLibrary: DurableObjectNamespace<DeckLibrary>;
  /** Secret (`wrangler secret put DECKS_EDIT_KEY`). Deck editing fails closed without it (spec §3). */
  DECKS_EDIT_KEY?: string;
}
