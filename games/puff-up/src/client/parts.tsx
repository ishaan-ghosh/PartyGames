import type { PuffView, ViewAnswer, ViewPlayer } from "../rules";
import { playerOf } from "./model";

export function Avatar({ player, className = "" }: { player: ViewPlayer | undefined; className?: string }) {
  if (!player) return null;
  return (
    <span className={`pu-avatar ${className}`} style={{ background: player.avatar.color }} aria-hidden>{player.avatar.emoji}</span>
  );
}

/** One answer: who said it, and what the table made of it. */
export function AnswerRow({ view, answer, testId }: { view: PuffView; answer: ViewAnswer; testId: string }) {
  const author = playerOf(view, answer.playerId);
  return (
    <li className="pu-said" data-testid={testId} data-struck={answer.struck} data-deep={answer.deep} data-open={answer.open}>
      <Avatar player={author} />
      <span className="pu-sr">{author?.name}: </span>
      <span className="pu-said-text">{answer.text}</span>
      {answer.struck && <span className="pu-tag pu-tag-nope">nope</span>}
      {answer.deep && !answer.struck && <span className="pu-tag pu-tag-deep">deep cut</span>}
      {!answer.struck && answer.open && answer.nope > 0 && <span className="pu-tally">👎 {answer.nope}</span>}
      {!answer.struck && answer.open && !answer.deep && answer.nice > 0 && <span className="pu-tally">✨ {answer.nice}</span>}
    </li>
  );
}

const MEDALS: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };

/** The final standings. Equal scores share a place and look alike. */
export function Podium({ view, testId, me = null }: { view: PuffView; testId: string; me?: string | null }) {
  return (
    <ol className="pu-podium" data-testid={testId} data-count={view.podium?.length ?? 0}>
      {view.podium?.map((e) => {
        const p = playerOf(view, e.playerId);
        return (
          <li key={e.playerId} className="pu-place" data-testid="podium-place" data-place={e.place} data-me={e.playerId === me}>
            <span className="pu-place-rank" aria-label={`Place ${e.place}`}>{MEDALS[e.place] ?? e.place}</span>
            <Avatar player={p} />
            <span className="pu-place-name">{p?.name}</span>
            <span className="pu-place-score">{e.score}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** "Ana wins!", or everyone who shares first place. */
export function winnersLine(view: PuffView): string {
  const names = (view.podium ?? []).filter((e) => e.place === 1).map((e) => playerOf(view, e.playerId)?.name ?? "Someone");
  if (names.length === 1) return `${names[0]} wins!`;
  if (names.length === 2) return `${names[0]} and ${names[1]} win!`;
  return `${names.length} players share the win!`;
}

export function Paused({ testId }: { testId: string }) {
  return (
    <div className="pu-paused" role="status" data-testid={testId}>
      <p className="pu-paused-title">Waiting for players…</p>
      <p>The next round starts when 2 are connected.</p>
    </div>
  );
}
