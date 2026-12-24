import type { ClientGame } from "@party/ui";
import type { CSSProperties } from "react";
import { playersLabel } from "./gameInfo";

/** The chosen game and how it plays, for everyone who is waiting for the host. */
export function HowTo({ game }: { game: ClientGame }) {
  return (
    <section className="how-to" data-testid="how-to" aria-label={`How to play ${game.meta.name}`} style={{ "--card-accent": game.meta.accent } as CSSProperties}>
      <div className="how-to-head">
        <span className="how-to-emoji" aria-hidden>{game.emoji}</span>
        <div>
          <h2>{game.meta.name}</h2>
          <p className="game-tagline">{game.meta.tagline}</p>
          <p className="game-players">{playersLabel(game.meta)}</p>
        </div>
      </div>
      {game.howTo && (
        <ol>
          {game.howTo.map((step) => <li key={step}>{step}</li>)}
        </ol>
      )}
    </section>
  );
}
