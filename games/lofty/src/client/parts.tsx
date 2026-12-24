import { TimerRing } from "@party/ui";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ARCHIPELAGOS, feeFor, islandAt, ownedInSet } from "../rules/board";
import { MAX_LANTERNS } from "../rules/constants";
import type { EventNews, LoftyView, ViewPlayer } from "../rules/types";
import { nameOf, playerOf, timerFor } from "./model";

/** Sets a CSS custom property inline. */
export const cssVar = (name: `--${string}`, value: string): CSSProperties => ({ [name]: value }) as CSSProperties;

export function Avatar({ player, size = "md" }: { player: ViewPlayer; size?: "sm" | "md" | "lg" }) {
  return (
    <span className={`lf-avatar lf-avatar-${size}`} style={{ background: player.avatar.color }} aria-hidden>
      {player.avatar.emoji}
    </span>
  );
}

/** A gold coin. Drawn, because the coin emoji is missing on older devices and grey on others. */
export const Coin = () => <i className="lf-coin" aria-hidden />;

const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

export function Die({ value, delay = 0 }: { value: number; delay?: number }) {
  return (
    <span className="lf-die" style={{ animationDelay: `${delay}ms` }} role="img" aria-label={`Die: ${value}`}>
      {Array.from({ length: 9 }, (_, i) => <span key={i} className={PIPS[value]!.includes(i) ? "lf-pip" : ""} />)}
    </span>
  );
}

export function Dice({ view }: { view: LoftyView }) {
  if (!view.dice) return null;
  const [a, b] = view.dice;
  return (
    <div className="lf-dice" data-testid="dice" data-dice={`${a},${b}`} key={`${view.turnId}:${view.round}`}>
      <Die value={a} />
      <Die value={b} delay={90} />
    </div>
  );
}

export function Countdown({ view, serverNow, size, testId }: { view: LoftyView; serverNow: () => number; size: number; testId: string }) {
  const t = timerFor(view);
  if (!t) return null;
  return (
    <div className="lf-countdown" data-testid={testId}>
      <TimerRing endsAt={t.endsAt} totalMs={t.totalMs} serverNow={serverNow} size={size} />
    </div>
  );
}

/** An island for sale: its archipelago, price, and what it would earn `forId` with 0 to 3 lanterns. */
export function LotCard({ view, space, forId }: { view: LoftyView; space: number; forId: string }) {
  const island = islandAt(space);
  if (!island) return null;
  const set = ARCHIPELAGOS[island.archipelago]!;
  const owned = ownedInSet(view.spaces.map((s) => s.owner), space, forId);
  const already = view.spaces[space]?.owner === forId ? owned : owned + 1;
  return (
    <div className="lf-lot" style={cssVar("--set", set.color)} data-testid="lot-card" data-space={space}>
      <div className="lf-lot-head">
        <span className="lf-lot-set">{set.name}</span>
        <strong className="lf-lot-name">{island.name}</strong>
        <span className="lf-lot-price"><Coin />{island.price}</span>
      </div>
      <ul className="lf-lot-fees" aria-label="Docking fee by lanterns">
        {Array.from({ length: MAX_LANTERNS + 1 }, (_, n) => (
          <li key={n}>
            <span aria-label={`${n} lanterns`}>{n === 0 ? "Fee" : "🏮".repeat(n)}</span>
            <strong>{feeFor(island.price, n, already)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** True for `ms` after `news` changes to something new; false for what was already there on mount. */
function useFresh(id: number | null, ms: number): boolean {
  const seen = useRef(id);
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (id === null || id === seen.current) return;
    seen.current = id;
    setFresh(true);
    const t = setTimeout(() => setFresh(false), ms);
    return () => clearTimeout(t);
  }, [id, ms]);
  return fresh;
}

/** The event just drawn, for a few seconds. */
export function EventCard({ view, testId }: { view: LoftyView; testId: string }) {
  const event: EventNews | null = view.lastEvent;
  const fresh = useFresh(event?.id ?? null, 7000);
  if (!event || !fresh || view.phase === "podium") return null;
  return (
    <div className="lf-event" role="status" data-testid={testId} key={event.id}>
      <span className="lf-event-icon" aria-hidden>💨</span>
      <div>
        <strong>{event.title}</strong>
        <p>{event.text}</p>
        <span className="lf-event-who">{nameOf(view, event.playerId)} drew this</span>
      </div>
    </div>
  );
}

/** Every bid, once they're open. */
export function BidList({ view, testId }: { view: LoftyView; testId: string }) {
  const result = view.auction;
  if (!result) return null;
  const top = Math.max(1, result.price);
  return (
    <ol className={`lf-bids ${result.bids.length > 6 ? "lf-bids-many" : ""}`} data-testid={testId}>
      {result.bids.map((b, i) => {
        const p = playerOf(view, b.playerId);
        if (!p) return null;
        const won = b.playerId === result.winnerId;
        return (
          <li key={b.playerId} className={won ? "won" : ""} data-testid="bid-row" data-player={p.name} data-amount={b.amount} style={{ animationDelay: `${i * 90}ms` }}>
            <span className="lf-bid-bar" style={{ width: `${(100 * b.amount) / top}%`, background: p.avatar.color }} aria-hidden />
            <Avatar player={p} size="sm" />
            <span className="lf-bid-name">{p.name}</span>
            <strong>{b.amount > 0 ? b.amount : "–"}</strong>
          </li>
        );
      })}
    </ol>
  );
}

const MEDALS: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };

/** The final standings. Equal scores share a place (1, 1, 3), shown alike. */
export function Podium({ view, testId }: { view: LoftyView; testId: string }) {
  if (!view.podium) return null;
  return (
    <ol className={`lf-podium ${view.podium.length > 6 ? "lf-podium-many" : ""}`} data-testid={testId}>
      {view.podium.map((e, i) => {
        const p = playerOf(view, e.playerId);
        if (!p) return null;
        return (
          <li key={e.playerId} className={`lf-podium-row place-${Math.min(e.place, 4)}`} data-testid="podium-place" data-place={e.place} style={{ animationDelay: `${i * 90}ms` }}>
            <span className="lf-podium-rank" aria-label={`Place ${e.place}`}>{MEDALS[e.place] ?? e.place}</span>
            <Avatar player={p} size="sm" />
            <span className="lf-podium-name">{p.name}</span>
            <strong className="lf-podium-score"><Coin />{e.score}</strong>
          </li>
        );
      })}
    </ol>
  );
}
