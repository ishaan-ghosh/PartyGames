import type { CSSProperties } from "react";
import { clientGames } from "../games";
import { playersLabel, playersMissing } from "./gameInfo";

/** One card per game. A game that needs more players can still be picked: friends may be on their way. */
export function GameLibrary({ selected, connected, onSelect, disabled = false }: {
  selected: string;
  /** Connected players, to show which games are ready. */
  connected: number;
  onSelect(id: string): void;
  disabled?: boolean;
}) {
  return (
    <div className="game-library" role="radiogroup" aria-label="Game">
      {Object.values(clientGames).map((g) => {
        const missing = playersMissing(g.meta, connected);
        return (
          <button
            key={g.id}
            type="button"
            role="radio"
            aria-checked={selected === g.id}
            disabled={disabled}
            className={`game-card ${selected === g.id ? "on" : ""}`}
            style={{ "--card-accent": g.meta.accent } as CSSProperties}
            onClick={() => onSelect(g.id)}
          >
            <span className="game-emoji" aria-hidden>{g.emoji}</span>
            <strong>{g.meta.name}</strong>
            <span className="game-tagline">{g.meta.tagline}</span>
            <span className={`game-players ${missing ? "short" : ""}`}>{missing ? `Needs ${missing} more` : playersLabel(g.meta)}</span>
          </button>
        );
      })}
    </div>
  );
}
