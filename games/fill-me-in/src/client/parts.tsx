import { countBlanks } from "@party/shared";
import { TimerRing } from "@party/ui";
import type { ReactNode } from "react";
import { fillPrompt } from "../rules/display";
import type { FillView, NoticeKind } from "../rules/types";
import { timerFor } from "./phase";

/** A player's name for a view, or "Someone" for an id the view doesn't list. */
export function nameOf(view: FillView, playerId: string): string {
  return view.players.find((p) => p.id === playerId)?.name ?? "Someone";
}

/**
 * The prompt in the accent colour. Blanks are a line to write on; once `parts` are given they show
 * dropped in, one per blank (a prompt with no blank shows its one answer after the prompt).
 * `blanks` is the prompt's blank count and falls back to counting the text.
 */
export function PromptCard({ text, parts, blanks, big = false, testId }: {
  text: string;
  parts?: readonly string[] | null;
  blanks?: number;
  big?: boolean;
  testId?: string;
}) {
  const segments = fillPrompt(text, parts ?? null);
  return (
    <div className={`fmi-prompt ${big ? "fmi-prompt-big" : ""}`} data-testid={testId} data-blanks={blanks ?? countBlanks(text)}>
      <p className="fmi-prompt-text">
        {segments.map((seg, i) =>
          !seg.fill ? (
            <span key={i}>{seg.text}</span>
          ) : seg.text === "" ? (
            <span key={i} className="fmi-fill fmi-fill-empty" role="img" aria-label="blank" />
          ) : (
            // The text is in the key so each newly dropped answer plays its drop-in again.
            <span key={`${i}:${seg.text}`} className="fmi-fill fmi-fill-filled">{seg.text}</span>
          ),
        )}
      </p>
    </div>
  );
}

/**
 * A light raised tile with large type. Several parts (a multi-blank answer) are joined with " / ".
 * It is a button when `onClick` is set, else a plain tile. `children` sit under the text (for
 * example the avatars of an answer's author and bettors on the TV).
 */
export function AnswerTile({ parts, testId, answerId, mine = false, selected, disabled = false, onClick, children }: {
  parts: readonly string[];
  testId?: string;
  answerId?: string;
  mine?: boolean;
  selected?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  children?: ReactNode;
}) {
  const cls = `fmi-tile ${selected ? "selected" : ""} ${mine ? "mine" : ""}`;
  const body = (
    <>
      <span className="fmi-tile-text">{parts.join(" / ")}</span>
      {children}
    </>
  );
  if (onClick) {
    return (
      <button type="button" className={cls} data-testid={testId} data-answer-id={answerId} data-mine={mine ? "true" : "false"} aria-pressed={selected} disabled={disabled} onClick={onClick}>
        {body}
      </button>
    );
  }
  return (
    <div className={cls} data-testid={testId} data-answer-id={answerId} data-mine={mine ? "true" : "false"} aria-disabled={disabled || undefined}>
      {body}
    </div>
  );
}

/** The play or pick countdown, or nothing when no clock is running. */
export function Countdown({ view, serverNow, size, testId }: {
  view: FillView;
  serverNow: () => number;
  size: number;
  testId: string;
}) {
  const t = timerFor(view);
  if (!t) return null;
  return (
    <div className="fmi-countdown" data-testid={testId}>
      <TimerRing endsAt={t.endsAt} totalMs={t.totalMs} serverNow={serverNow} size={size} />
    </div>
  );
}

/** One row per player, highest score first (equal scores keep seat order). */
export function Scoreboard({ view, compact = false, testId }: { view: FillView; compact?: boolean; testId?: string }) {
  const rows = [...view.players].sort((a, b) => b.score - a.score);
  return (
    <ol className={`fmi-scores ${compact ? "fmi-scores-compact" : ""} ${rows.length > 8 ? "fmi-scores-many" : ""}`} data-testid={testId}>
      {rows.map((p) => (
        <li key={p.id} className={`fmi-score-row ${p.judge ? "judge" : ""} ${p.connected ? "" : "chip-dim"}`}>
          <span className="fmi-score-name">
            <span aria-hidden>{p.avatar.emoji}</span> {p.name}
            {p.judge && (
              <>
                {" "}
                <span aria-hidden>👑</span>
                <span className="fmi-sr-only">(judge)</span>
              </>
            )}
          </span>
          <span className="fmi-score-num" data-testid={`score-${p.name}`}>{p.score}</span>
        </li>
      ))}
    </ol>
  );
}

const MEDALS: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };

/** The final standings from `view.podium`. Equal scores share a place (1, 1, 3), shown alike. */
export function Podium({ view, testId }: { view: FillView; testId: string }) {
  if (!view.podium) return null;
  const entries = [...view.podium].sort((a, b) => a.place - b.place);
  return (
    <ol className="fmi-podium" data-testid={testId}>
      {entries.map((e) => {
        const p = view.players.find((x) => x.id === e.playerId);
        return (
          <li key={e.playerId} className={`fmi-podium-place place-${Math.min(e.place, 4)}`} data-testid="podium-place" data-place={e.place}>
            <span className="fmi-podium-rank" aria-label={`Place ${e.place}`}>{MEDALS[e.place] ?? `#${e.place}`}</span>
            <span className="fmi-podium-who">
              <span aria-hidden>{p?.avatar.emoji ?? ""}</span> {p?.name ?? "Someone"}
            </span>
            <span className="fmi-podium-score">{e.score}</span>
          </li>
        );
      })}
    </ol>
  );
}

const NOTICE_TEXT: Record<NoticeKind, string> = { skipped: "Round skipped", noAnswers: "No answers" };

export function NoticeCard({ notice, testId }: { notice: NoticeKind | null; testId: string }) {
  if (!notice) return null;
  return (
    <div className="fmi-notice" role="status" data-testid={testId}>
      <p>{NOTICE_TEXT[notice]}</p>
    </div>
  );
}

export function PausedCard({ testId }: { testId: string }) {
  return (
    <div className="fmi-paused" role="status" data-testid={testId}>
      <span className="fmi-paused-dot" aria-hidden />
      <p>Waiting for players…</p>
    </div>
  );
}
