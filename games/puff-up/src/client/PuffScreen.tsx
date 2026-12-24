import type { GameClientProps } from "@party/ui";
import { useRef, type CSSProperties } from "react";
import type { PuffView } from "../rules";
import { playerOf, ringSpot, spikedLine, whoLine, type Moment } from "./model";
import { useFitText, useMoment } from "./motion";
import { AnswerRow, Avatar, Paused, Podium, winnersLine } from "./parts";
import { PopBurst, Puffer } from "./Puffer";
import { usePuffSounds } from "./usePuffSounds";
import "./screen.css";

/** How far out the seats are, as shares of the ring's box. */
const RX = 37.5;
const RY = 40;

export function PuffScreen(p: GameClientProps<PuffView>) {
  const { view } = p;
  usePuffSounds(view, p.soundOn);
  const moment = useMoment(view);

  if (view.phase === "podium" || view.phase === "over") {
    return (
      <div className="pu-sc" data-testid="pu-screen" data-phase={view.phase}>
        <header className="pu-sc-top">
          <p className="pu-sc-pop">Final scores</p>
          <h1 className="pu-sc-title">{winnersLine(view)}</h1>
        </header>
        <main className="pu-sc-final">
          <div className="pu-sc-mascot"><Puffer stage={1} mood="happy" /></div>
          <Podium view={view} testId="podium" />
        </main>
      </div>
    );
  }
  if (view.phase === "paused") {
    return (
      <div className="pu-sc" data-testid="pu-screen" data-phase={view.phase}>
        <main className="pu-sc-final"><div className="pu-sc-mascot"><Puffer stage={0} /></div><Paused testId="screen-paused" /></main>
      </div>
    );
  }

  const popped = view.phase === "pop";
  return (
    // The ring stays mounted from round to round, so seats glide to their new places.
    <div className="pu-sc" data-testid="pu-screen" data-phase={view.phase} data-stage={view.stage}>
      <header className="pu-sc-top">
        <p className="pu-sc-pop">
          <span data-testid="pop-count">Pop {view.pop} of {view.pops}</span>
          {popped && <span className="pu-sc-was">{view.category}</span>}
        </p>
        {popped ? (
          <h1 className="pu-sc-title pu-sc-spiked" data-testid="spiked">{spikedLine(view, null)}</h1>
        ) : (
          <h1 className="pu-sc-title" key={view.round} data-testid="screen-category">{view.category}</h1>
        )}
      </header>
      <main className="pu-sc-main">
        <Ring view={view} moment={moment} />
        <Said view={view} />
      </main>
    </div>
  );
}

function Ring({ view, moment }: { view: PuffView; moment: (Moment & { key: number }) | null }) {
  const spots = new Map(view.order.map((id, i) => [id, ringSpot(i, view.order.length)]));
  const holder = view.holderId === null ? undefined : spots.get(view.holderId);
  const popped = view.phase === "pop";
  const who = whoLine(view, null);
  const deepCuts = view.answers.filter((a) => a.deep).length;
  const at = (x: number, y: number): CSSProperties => ({ left: `${50 + RX * x}%`, top: `${50 + RY * y}%` });

  return (
    <div className="pu-ring" data-count={view.order.length}>
      {holder && !popped && (
        // The beam from the puffer to whoever it faces. The box stretches with the ring.
        <svg className="pu-beam" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden key={view.holderId}>
          <polygon points={beam(holder)} />
        </svg>
      )}
      <div className="pu-ring-mid">
        {popped ? (
          <>
            <Puffer stage={0} mood="spent" />
            <PopBurst />
            <strong className="pu-pop-word" aria-hidden>POP!</strong>
          </>
        ) : (
          <Puffer stage={view.stage} facing={holder} sighs={deepCuts} />
        )}
      </div>
      {view.order.map((id) => {
        const player = playerOf(view, id);
        const spot = spots.get(id)!;
        if (!player) return null;
        const facing = !popped && view.holderId === id;
        const spiked = popped && view.result?.spikedId === id;
        const changes = popped ? popChanges(view, id) : [];
        return (
          <div key={id} className="pu-seat" style={at(spot.x, spot.y)} data-testid="seat" data-player={player.name} data-facing={facing} data-spiked={spiked} data-away={!player.connected}>
            <Avatar player={player} />
            <span className="pu-seat-label">
              <span className="pu-seat-name">{player.name}</span>
              <span className="pu-seat-score" data-testid={`score-${player.name}`}>{player.score}</span>
            </span>
            {changes.length > 0 && (
              <span className="pu-changes">{changes.map((c) => <span key={c} className={c.startsWith("+") ? "pu-change-up" : ""}>{c}</span>)}</span>
            )}
          </div>
        );
      })}
      {moment && !popped && (
        <div className={`pu-moment pu-moment-${moment.kind}`} key={moment.key} style={momentAt(spots.get(moment.answer.playerId))}>
          {moment.kind === "deep" && <span className="pu-moment-tag">Deep cut! +1</span>}
          {moment.kind === "nope" && <span className="pu-moment-tag">Nope!</span>}
          <span className="pu-moment-text"><Avatar player={playerOf(view, moment.answer.playerId)} /> {moment.answer.text}</span>
        </div>
      )}
      <p className="pu-sr" role="status" data-testid="who">{who.title}</p>
      {view.phase === "ready" && <p className="pu-ready" data-testid="ready">{who.title}</p>}
    </div>
  );
}

/** What the pop did to a player's score, e.g. −2 for the spikes and +1 for the bonus. */
function popChanges(view: PuffView, id: string): string[] {
  const r = view.result;
  if (!r) return [];
  return [...(r.spikedId === id && r.lost > 0 ? [`−${r.lost}`] : []), ...(r.bonusIds.includes(id) ? ["+1"] : [])];
}

/** A wedge from the middle to a seat, in the ring's 0–100 box. */
function beam({ x, y }: { x: number; y: number }): string {
  const tip = { x: 50 + RX * x * 0.95, y: 50 + RY * y * 0.95 };
  const wide = 5;
  return `50,50 ${tip.x - y * wide},${tip.y + x * wide * 1.4} ${tip.x + y * wide},${tip.y - x * wide * 1.4}`;
}

/**
 * An answer's bubble sits over its author's seat, clear of the puffer. It hangs from the matching point
 * of its own width (its left edge at the far left of the ring, its middle at the centre), so a long
 * answer never sticks out of the ring.
 */
function momentAt({ x, y }: { x: number; y: number } = { x: 0, y: 0 }): CSSProperties {
  return { left: `${50 + 50 * x}%`, top: `${50 + (RY + 2) * y}%`, "--hang": `${-50 - 50 * x}%` } as CSSProperties;
}

function Said({ view }: { view: PuffView }) {
  const popped = view.phase === "pop";
  const n = view.answers.length;
  // During play the newest is on top and old ones run off the bottom; at the pop every answer has to fit.
  const listRef = useRef<HTMLOListElement>(null);
  useFitText(listRef, popped);
  const list = popped ? view.answers : [...view.answers].reverse().slice(0, 12);
  return (
    <aside className="pu-sc-said">
      <h2>{popped ? (n === 0 ? "Nobody said a thing" : `${n} answer${n === 1 ? "" : "s"}`) : n === 0 ? "Say anything that fits" : "Said so far"}</h2>
      <ol className="pu-said-list" data-testid="screen-answers" ref={listRef}>
        {list.map((a) => <AnswerRow key={a.id} view={view} answer={a} testId="screen-answer" />)}
      </ol>
    </aside>
  );
}
