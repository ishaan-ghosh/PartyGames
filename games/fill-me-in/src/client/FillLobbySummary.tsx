import type { LobbySummaryProps } from "@party/ui";
import { parseSettings } from "../rules/settings";
import { deckCredits, lobbyDecksText } from "./decks";
import { useDeckList } from "./useDeckList";

/**
 * Under the game's name on players' waiting cards: "All decks" or the chosen deck names. The names
 * come from the same public list as the host's form. Nothing here ever shows an error: while the
 * list loads or if it fails, the line just says how many decks were picked.
 */
export function FillLobbySummary({ settings }: LobbySummaryProps) {
  const s = parseSettings(settings);
  const list = useDeckList();
  const credits = deckCredits(s.decks, list.decks);
  return (
    <>
      <p className="fmi-lobby-decks" data-testid="lobby-decks">
        {lobbyDecksText(s.decks, list)}
      </p>
      {credits.length > 0 && <p className="fmi-credits" data-testid="lobby-credits">Cards: {credits.join(" · ")}</p>}
    </>
  );
}
