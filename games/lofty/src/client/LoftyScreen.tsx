import type { GameClientProps } from "@party/ui";
import type { LoftyView } from "../rules/types";
import { BoardStage } from "./BoardStage";
import { nameOf, playerOf, spaceName, standings, stopInfo } from "./model";
import { Avatar, BidList, Coin, Countdown, Dice, EventCard, LotCard, Podium } from "./parts";
import { useLoftySounds } from "./useLoftySounds";
import "./screen.css";

/** The card in the middle of the ring: what's being decided, by whom, and how long is left. */
function CenterCard({ view, serverNow }: { view: LoftyView; serverNow: () => number }) {
  const player = playerOf(view, view.turnId);
  if (view.phase === "paused") {
    return (
      <div className="lf-card lf-card-paused" role="status" data-testid="screen-paused">
        <h2>Waiting for players…</h2>
        <p>The game goes on when two of you are back.</p>
      </div>
    );
  }
  if (!player || view.phase === "podium" || view.phase === "over") return null;
  const clock = <Countdown view={view} serverNow={serverNow} size={68} testId="screen-countdown" />;

  if (view.phase === "auction" && view.lot !== null) {
    const inGame = view.players.filter((p) => !p.kicked);
    return (
      <div className="lf-card lf-card-auction" data-testid="screen-auction">
        <header>
          <h2>Auction!</h2>
          <span className="lf-card-hint">Secret bids on your phone</span>
          {clock}
        </header>
        <LotCard view={view} space={view.lot} forId="" />
        <ul className="lf-bidders" aria-label="Who has bid">
          {inGame.map((p) => (
            <li key={p.id} data-testid="bidder" data-player={p.name} data-bid={String(p.bid)} className={`${p.bid ? "in" : ""} ${p.connected ? "" : "away"}`}>
              <Avatar player={p} size="sm" />
              <span>{p.name}</span>
              {p.bid && <b aria-label="has bid">✓</b>}
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (view.phase === "bids" && view.auction) {
    const { winnerId, price, space } = view.auction;
    return (
      <div className="lf-card lf-card-bids" data-testid="screen-bids">
        <h2>{winnerId === null ? `Nobody wants ${spaceName(space)}` : <>{nameOf(view, winnerId)} wins {spaceName(space)} for <em>{price}</em></>}</h2>
        <BidList view={view} testId="screen-bid-list" />
      </div>
    );
  }
  return (
    <div className="lf-card" data-testid="screen-turn">
      <header>
        <Avatar player={player} size="lg" />
        <div className="lf-card-title">
          <h2>{player.name}</h2>
          <p>{TURN_TEXT[view.phase]?.(view) ?? ""}</p>
        </div>
        {clock}
      </header>
      {view.phase === "move" && (
        <div className="lf-choices">
          <Dice view={view} />
          <ul>
            {view.options.map((o) => {
              const stop = stopInfo(view, o.to, player.id);
              return (
                <li key={o.by} className={`lf-choice-${stop.kind}`}>
                  <b>{o.steps}</b>
                  <span>{stop.name}</span>
                  <small>{stop.detail}</small>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {view.phase === "offer" && view.lot !== null && <LotCard view={view} space={view.lot} forId={player.id} />}
    </div>
  );
}

const TURN_TEXT: Partial<Record<LoftyView["phase"], (v: LoftyView) => string>> = {
  roll: () => "Roll the dice!",
  move: (v) => (v.anywhere ? "Pick a flight, or go anywhere" : "Pick your flight"),
  storm: (v) => (v.stormWhy === "doubles" ? "Doubles! Move the storm first" : "Move the storm anywhere"),
  offer: () => "Buy it, or send it to auction?",
  build: (v) => (v.halfPrice ? "Lanterns are half price!" : "Light a lantern?"),
};

function Standings({ view }: { view: LoftyView }) {
  const rows = standings(view);
  return (
    <aside className={`lf-side ${rows.length > 8 ? "lf-side-many" : ""}`}>
      <p className="lf-round" data-testid="screen-round">Round <strong>{view.round}</strong> of {view.rounds}</p>
      <ol data-testid="standings">
        {rows.map(({ player, islands }) => (
          <li key={player.id} className={`${player.id === view.turnId ? "turn" : ""} ${player.connected ? "" : "away"}`} data-testid="standing" data-player={player.name}>
            <Avatar player={player} size="sm" />
            <span className="lf-side-name">{player.name}</span>
            <strong data-testid={`worth-${player.name}`}>{player.worth}</strong>
            <small>
              <span><Coin /><span data-testid={`coins-${player.name}`}>{player.coins}</span></span>
              <span>🏝️ {islands}</span>
            </small>
          </li>
        ))}
      </ol>
      {view.calm !== null && <p className="lf-calm" data-testid="screen-calm">No fees until {nameOf(view, view.calm)} is up again</p>}
    </aside>
  );
}

function Ticker({ view }: { view: LoftyView }) {
  return (
    <ul className="lf-ticker" data-testid="ticker" aria-label="What just happened">
      {view.log.length === 0 && <li>Roll, fly, buy islands and charge for docking. Watch out for the storm!</li>}
      {[...view.log].reverse().slice(0, 6).map((e) => (
        <li key={e.id} className={`lf-log-${e.kind}`}>{e.text}</li>
      ))}
    </ul>
  );
}

export function LoftyScreen(p: GameClientProps<LoftyView>) {
  const { view, serverNow } = p;
  useLoftySounds(view, p.soundOn, serverNow);
  const winners = view.podium?.filter((e) => e.place === 1).map((e) => nameOf(view, e.playerId)) ?? [];
  return (
    <div className={`lf-tv ${p.isHost ? "lf-tv-host" : ""}`} data-testid="lofty-screen" data-phase={view.phase}>
      <div className="lf-tv-board"><BoardStage view={view} /></div>
      <div className="lf-tv-center">
        <EventCard view={view} testId="screen-event" />
        <CenterCard view={view} serverNow={serverNow} />
      </div>
      <Standings view={view} />
      <Ticker view={view} />
      {view.phase === "podium" && (
        <div className="lf-tv-podium">
          <h1>{winners.length === 0 ? "Nobody is left in the sky" : winners.length === 1 ? `${winners[0]} owns the sky!` : `${winners.slice(0, -1).join(", ")} and ${winners.at(-1)} share the sky!`}</h1>
          <Podium view={view} testId="podium" />
        </div>
      )}
    </div>
  );
}
