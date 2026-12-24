import { cleanText, codePoints } from "@party/shared";
import { Button, type GameClientProps } from "@party/ui";
import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type MouseEvent } from "react";
import type { PuffAction, PuffView, ViewAnswer, Vote } from "../rules";
import { ANSWER_MAX } from "../rules/constants";
import { answerSend, playerOf, ringSpot, spikedLine, turnNote, votable, voteSend, whoLine } from "./model";
import { touchFirst, useVisibleBox } from "./motion";
import { AnswerRow, Avatar, Paused, Podium, winnersLine } from "./parts";
import { PopBurst, Puffer } from "./Puffer";
import { usePuffSounds } from "./usePuffSounds";
import "./phone.css";

/** Votes ignore taps for this long after a new answer takes the buttons over, so a tap meant for the last one can't hit it. */
const VOTE_GUARD_MS = 400;
/** How much a visible height has room for. "tight" (the keyboard is up, or it is sideways) is only what a turn needs. */
const sizeOf = (height: number) => (height < 480 ? "tight" : height < 720 ? "small" : "tall");
/** Below this, votes are one row each. The puffer takes the room a phone has to spare when there is no TV. */
const ROWS_BELOW = { phones: 720, screen: 600 } as const;

const buzz = (pattern: number | number[]) => {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* not allowed or not supported */
  }
};

export function PuffPhone(p: GameClientProps<PuffView>) {
  const { view } = p;
  usePuffSounds(view, p.soundOn);
  const box = useVisibleBox();
  const me = view.you ? p.you.id : null;
  // Facing you: in Ready you're about to start, in Puffing it's your turn.
  const holding = me !== null && view.holderId === me && (view.phase === "puffing" || view.phase === "ready");
  const mine = holding && view.phase === "puffing";
  const spiked = me !== null && view.result?.spikedId === me;
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Already focused if they typed last turn, which is the point: iOS keeps the keyboard up. Elsewhere this opens it.
    if (holding) inputRef.current?.focus({ preventScroll: true });
  }, [holding]);
  useEffect(() => {
    if (mine) buzz(90);
  }, [mine]);
  useEffect(() => {
    if (spiked) buzz([90, 60, 220]);
  }, [spiked]);

  /**
   * On your turn a tap anywhere opens the keyboard. An input can have the focus with no keyboard (iOS
   * ignores a focus that didn't come from a tap), and then only a fresh focus brings it up.
   */
  const onTap = (e: MouseEvent) => {
    const el = inputRef.current;
    if (!holding || !el || (e.target as Element).closest("button, input")) return;
    if (!box.keyboard) el.blur();
    el.focus({ preventScroll: true });
  };

  const over = view.phase === "podium" || view.phase === "over";
  const player = playerOf(view, me);
  const style = { "--pu-top": `${box.top}px`, "--pu-height": `${box.height}px` } as CSSProperties;
  return (
    <div
      className="pu-ph"
      style={style}
      data-testid="pu-phone"
      data-phase={view.phase}
      data-turn={mine ? "mine" : "other"}
      data-spiked={spiked}
      data-size={sizeOf(box.height)}
      data-votes={box.height < ROWS_BELOW[p.mode] ? "rows" : "panel"}
      data-keyboard={box.keyboard}
      // Taps on buttons and empty space must not take the focus from the input: that closes the keyboard.
      onMouseDown={(e) => { if (!(e.target as Element).closest("input")) e.preventDefault(); }}
      onClick={onTap}
    >
      <header className="pu-ph-top">
        <span>{over ? "Final scores" : `Pop ${view.pop} of ${view.pops}`}</span>
        {player && <span className="pu-ph-score">⭐ <span data-testid="my-score">{player.score}</span></span>}
      </header>
      {over ? (
        <div className="pu-ph-final">
          <h1 className="pu-ph-title">{winnersLine(view)}</h1>
          <Podium view={view} testId="phone-podium" me={me} />
        </div>
      ) : (
        <PhoneRound p={p} me={me} mine={mine} keyboard={box.keyboard} inputRef={inputRef} />
      )}
    </div>
  );
}

/**
 * One layout from Ready to the pop and into the next round. Every slot keeps its place in the tree, so
 * the input is the same element for the whole game: the keyboard, once open, stays open.
 */
function PhoneRound({ p, me, mine, keyboard, inputRef }: {
  p: GameClientProps<PuffView>;
  me: string | null;
  mine: boolean;
  keyboard: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const { view } = p;
  const send = p.send as (a: PuffAction, opts?: Parameters<typeof p.send>[1]) => void;
  const popped = view.phase === "pop";
  const paused = view.phase === "paused";
  const who = whoLine(view, me);
  const holder = playerOf(view, view.holderId);
  const said = [...view.answers].reverse();

  return (
    <>
      {p.mode === "phones" && !paused ? <PhonePuffer view={view} me={me} /> : null}
      {paused ? (
        <Paused testId="phone-paused" />
      ) : popped ? (
        <div className="pu-ph-pop" data-testid="phone-pop">
          <h1 className="pu-ph-title">{spikedLine(view, me)}</h1>
          <p className="pu-ph-gain">{popLine(view, me)}</p>
        </div>
      ) : (
        <div className="pu-ph-head">
          <h1 className="pu-ph-cat" data-testid="phone-category">{view.category}</h1>
          <p className="pu-ph-who" data-testid="phone-who">
            <span className="pu-ph-holder"><Avatar player={holder} /> <strong>{who.title}</strong></span>
            <span className="pu-ph-sub">{who.sub}</span>
          </p>
        </div>
      )}
      {me === null ? (
        <p className="pu-ph-watch" data-testid="spectator-note">You joined mid-game. You'll be in the next one!</p>
      ) : (
        <AnswerForm view={view} me={me} mine={mine} keyboard={keyboard} inputRef={inputRef} onAnswer={(text) => send({ t: "answer", text }, answerSend(view))} />
      )}
      {me !== null && view.phase === "puffing" ? (
        <VotePanel view={view} me={me} onVote={(answerId, vote) => send({ t: "vote", answerId, vote }, voteSend(answerId))} />
      ) : null}
      {said.length > 0 && !paused ? (
        <ol className="pu-said-list pu-ph-said" data-testid="phone-answers" aria-label="Said so far">
          {said.map((a) => <AnswerRow key={a.id} view={view} answer={a} testId="phone-answer" />)}
        </ol>
      ) : null}
    </>
  );
}

function popLine(view: PuffView, me: string | null): string {
  const r = view.result;
  if (!r || me === null) return "";
  const lost = r.spikedId === me ? (r.lost > 0 ? `−${r.lost}` : "Nothing to lose") : "";
  const bonus = r.bonusIds.includes(me) ? "+1 for two good answers" : "";
  return [lost, bonus].filter(Boolean).join(" · ") || "You're safe";
}

/** Phones-only: the puffer, looking at you on your turn, and otherwise at where they'd sit if you were at the bottom of the ring. */
function PhonePuffer({ view, me }: { view: PuffView; me: string | null }) {
  const at = view.holderId === null ? -1 : view.order.indexOf(view.holderId);
  const from = me === null ? 0 : view.order.indexOf(me);
  const n = view.order.length;
  const spot = at < 0 ? { x: 0, y: 0 } : ringSpot(at - from + n / 2, n);
  return (
    <div className="pu-ph-puffer" data-testid="phone-puffer" data-stage={view.stage}>
      {view.phase === "pop" ? <><Puffer stage={0} mood="spent" /><PopBurst /></> : (
        <Puffer stage={view.stage} facing={view.holderId === me ? { x: 0, y: 0.45 } : spot} sighs={view.answers.filter((a) => a.deep).length} />
      )}
    </div>
  );
}

function AnswerForm({ view, me, mine, keyboard, inputRef, onAnswer }: {
  view: PuffView;
  me: string;
  mine: boolean;
  keyboard: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onAnswer: (text: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  // The turn (and refusal) an answer was sent in: until the view moves past it, it is on its way.
  const [sent, setSent] = useState<string | null>(null);
  const refusals = view.you?.refused?.n ?? 0;
  const moment = `${view.turn}:${refusals}`;
  const passing = mine && sent === moment;

  // A word thought up for the last category is no use for this one.
  useEffect(() => {
    setDraft("");
    setProblem(null);
  }, [view.round]);
  useEffect(() => setProblem(null), [moment]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    inputRef.current?.focus({ preventScroll: true });
    const text = cleanText(draft);
    if (!mine) return setProblem(view.phase === "puffing" ? "Hold that thought. It isn't your turn yet." : null);
    if (text === "") return;
    if (codePoints(text) > ANSWER_MAX) return setProblem(`Keep it to ${ANSWER_MAX} characters.`);
    onAnswer(text);
    setSent(moment);
    setDraft("");
  };

  // Not simply "not focused": iOS lets us focus the input without a tap, but shows no keyboard for it.
  const needsTap = touchFirst() ? !keyboard : !focused;
  const placeholder = passing
    ? "Passing it on…"
    : needsTap
      ? mine ? "Tap to type!" : "Tap here to get ready"
      : mine
        ? "Type an answer"
        : view.phase === "ready" || view.phase === "puffing"
          ? "Think of one now"
          : "Next one's coming…";
  const note = problem ?? (view.phase === "puffing" ? turnNote(view, me) : null);
  return (
    <div className="pu-ph-answer">
      <form className="pu-ph-form" data-tap={needsTap} onSubmit={submit}>
        <input
          ref={inputRef}
          data-testid="answer-input"
          aria-label="Your answer"
          value={draft}
          maxLength={ANSWER_MAX * 2}
          placeholder={placeholder}
          enterKeyHint="send"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => {
            setDraft(e.target.value);
            setProblem(null);
          }}
        />
        {/* Never `disabled`: a tap on a disabled button would take the focus, and the keyboard with it. */}
        <Button type="submit" size="lg" data-testid="answer-send" aria-disabled={!mine}>Send</Button>
      </form>
      <p className="pu-ph-note" role="status" data-testid="answer-note">{note}</p>
    </div>
  );
}

/** The newest answer you can vote on, big, and the one before it if that is still open. */
function VotePanel({ view, me, onVote }: { view: PuffView; me: string; onVote: (answerId: string, vote: Vote) => void }) {
  const [newest, ...older] = votable(view, me);
  const newestId = newest?.id ?? null;
  const since = useRef({ id: newestId, at: 0 });
  if (since.current.id !== newestId) since.current = { id: newestId, at: performance.now() };
  const cast = (id: string, vote: Vote) => {
    if (performance.now() - since.current.at < VOTE_GUARD_MS || view.you?.votes[id] === vote) return;
    onVote(id, vote);
  };
  if (!newest) {
    const mine = view.answers.filter((a) => a.open && a.playerId === me).at(-1);
    return (
      <div className="pu-ph-votes pu-ph-votes-none">
        <p data-testid="vote-none">{mine ? `Your “${mine.text}”: ${mine.nope} nope, ${mine.nice} nice` : "Nothing to vote on right now."}</p>
      </div>
    );
  }
  return (
    <div className="pu-ph-votes" data-testid="vote-panel">
      <VoteRow key={newest.id} view={view} answer={newest} onVote={cast} big />
      {older.slice(0, 1).map((a) => <VoteRow key={a.id} view={view} answer={a} onVote={cast} />)}
    </div>
  );
}

function VoteRow({ view, answer, onVote, big = false }: {
  view: PuffView;
  answer: ViewAnswer;
  onVote: (answerId: string, vote: Vote) => void;
  big?: boolean;
}) {
  const author = playerOf(view, answer.playerId);
  const yours = view.you?.votes[answer.id];
  return (
    <div className={`pu-vote ${big ? "pu-vote-big" : ""}`} data-testid="vote-row">
      <p className="pu-vote-what">
        <Avatar player={author} /> <span className="pu-sr">{author?.name} said</span> <strong>{answer.text}</strong>
        {answer.deep && <span className="pu-tag pu-tag-deep">deep cut</span>}
      </p>
      <button type="button" className="pu-vote-btn pu-vote-nope" data-testid="vote-nope" aria-pressed={yours === "nope"} onClick={() => onVote(answer.id, "nope")}>
        Nope <small>{answer.nope}/{answer.needNope}</small>
      </button>
      <button type="button" className="pu-vote-btn pu-vote-nice" data-testid="vote-nice" aria-pressed={yours === "nice"} onClick={() => onVote(answer.id, "nice")}>
        Nice! <small>{answer.nice}/{answer.needNice}</small>
      </button>
    </div>
  );
}
