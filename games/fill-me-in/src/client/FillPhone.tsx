import { Button, type GameClientProps } from "@party/ui";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { NEXT_GUARD_MS, REVEAL_STEP_MS } from "../rules/constants";
import { filledText } from "../rules/display";
import type { FillAction, FillView, ViewAnswer } from "../rules/types";
import { AnswerTile, Countdown, NoticeCard, PausedCard, Podium, PromptCard, Scoreboard, nameOf } from "./parts";
import {
  addWriteIn,
  canAddWriteIn,
  cleanWriteIn,
  pickNumber,
  playAction,
  previewParts,
  removePick,
  slotCount,
  toggleCard,
  writeInsAvailable,
  type Chosen,
} from "./picks";
import { gainLabel, gainOf, latestAnswer, playedProgress, secondsLeft, winningAnswer } from "./phoneModel";
import { useFillSounds } from "./useFillSounds";
import "./phone.css";

/**
 * True for up to 2.5 s after `mark()`, or until `key` changes. It keeps a double tap from sending
 * Play, Next or Pick twice before the view catches up (the server refuses repeats anyway).
 */
function useBusy(key: unknown): [boolean, () => void] {
  const [mark, setMark] = useState<{ key: unknown } | null>(null);
  useEffect(() => {
    if (!mark) return;
    const t = setTimeout(() => setMark(null), 2500);
    return () => clearTimeout(t);
  }, [mark]);
  return [mark !== null && Object.is(mark.key, key), () => setMark({ key })];
}

/** Ticks twice a second so a seconds label follows the server clock. */
function useSecondsLeft(endsAt: number | null, serverNow: () => number): number | null {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (endsAt === null) return;
    const id = setInterval(() => setTick((t) => t + 1), 500);
    return () => clearInterval(id);
  }, [endsAt]);
  return endsAt === null ? null : secondsLeft(endsAt, serverNow());
}

/** True until the server clock reaches `at`, then re-renders once to turn false. */
function useBefore(at: number | null, serverNow: () => number): boolean {
  const [, wake] = useState(0);
  useEffect(() => {
    if (at === null) return;
    const wait = at - serverNow();
    if (wait <= 0) return;
    const id = setTimeout(() => wake((n) => n + 1), wait + 20);
    return () => clearTimeout(id);
  }, [at, serverNow]);
  return at !== null && serverNow() < at;
}

export function FillPhone(p: GameClientProps<FillView>) {
  useFillSounds(p.view, p.soundOn, p.serverNow);
  // Keyed by round: the local picks and the write-in box start fresh every round.
  return <PhoneRound key={p.view.round} p={p} />;
}

function PhoneRound({ p }: { p: GameClientProps<FillView> }) {
  const { view, serverNow } = p;
  const you = view.you;
  const send = (a: FillAction) => p.send(a);
  const me = view.players.find((x) => x.id === p.you.id);
  const judging = you?.judging === true;
  const phonesOnly = p.mode === "phones";
  const [picks, setPicks] = useState<Chosen[]>([]);

  const blanks = view.prompt?.blanks ?? 0;
  const latest = latestAnswer(view.revealed);
  const winner = winningAnswer(view);
  const composing = you !== null && !judging && view.phase === "play" && you.played === null;

  // What the prompt card at the top fills with: the player's own picks, or (phones-only) the reveal.
  let promptParts: string[] | null = null;
  if (composing) promptParts = previewParts(picks, blanks);
  else if (phonesOnly && (view.phase === "reveal" || view.phase === "pick")) promptParts = latest?.parts ?? null;
  else if (phonesOnly && view.phase === "score") promptParts = winner?.answer.parts ?? null;

  const hasRound = view.phase === "play" || view.phase === "reveal" || view.phase === "pick" || view.phase === "score";
  const judge = view.players.find((x) => x.id === view.judgeId);

  return (
    <div className="phone fmi-phone" data-testid="fmi-phone" data-phase={view.phase}>
      <header className="fmi-ph-top">
        <span className="fmi-ph-round">Round {view.round}/{view.rounds}</span>
        {me && <span className="fmi-ph-myscore">⭐ <span data-testid="my-score">{me.score}</span></span>}
        <Countdown view={view} serverNow={serverNow} size={48} testId="phone-countdown" />
      </header>
      {you === null && (
        <p className="fmi-ph-spectator" data-testid="spectator-note">You joined mid-game. You'll be in the next one!</p>
      )}
      {view.prompt && (
        <div className="fmi-ph-prompt">
          <PromptCard text={view.prompt.text} blanks={view.prompt.blanks} parts={promptParts ?? undefined} testId="phone-prompt" />
        </div>
      )}
      {hasRound && judge && (
        <p className="fmi-ph-role">{judging ? "You're the judge" : `Judge: ${judge.name}`}</p>
      )}
      <section className="fmi-ph-body">
        {view.phase === "play" && (
          <PlayPanel p={p} picks={picks} setPicks={setPicks} send={send} composing={composing} blanks={blanks} />
        )}
        {(view.phase === "reveal" || view.phase === "pick") && <RevealPanel p={p} send={send} judging={judging} />}
        {view.phase === "score" && <ScorePanel p={p} />}
        {view.phase === "notice" && view.notice && <NoticeCard notice={view.notice} testId="phone-notice" />}
        {view.phase === "paused" && <PausedCard testId="phone-paused" />}
        {view.phase === "podium" && <Podium view={view} testId="phone-podium" />}
      </section>
      {phonesOnly && hasRound && <Scoreboard view={view} compact testId="phone-scoreboard" />}
    </div>
  );
}

function PlayPanel({ p, picks, setPicks, send, composing, blanks }: {
  p: GameClientProps<FillView>;
  picks: Chosen[];
  setPicks: (next: Chosen[]) => void;
  send: (a: FillAction) => void;
  composing: boolean;
  blanks: number;
}) {
  const { view } = p;
  const you = view.you;
  const [busy, markBusy] = useBusy(view.phase);
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const progress = playedProgress(view.players);

  if (you === null) {
    return <p className="fmi-ph-status">{progress.played} of {progress.total} played</p>;
  }
  if (you.judging) {
    return (
      <div className="fmi-ph-judge">
        <p className="fmi-ph-big" data-testid="judge-played">{progress.played} of {progress.total} played</p>
        <p className="fmi-ph-status">Answers appear here when everyone has played or time runs out.</p>
      </div>
    );
  }
  if (!composing || you.played !== null) {
    const parts = you.played;
    return (
      <div className="fmi-ph-waiting">
        <p className="fmi-ph-big">Waiting for others</p>
        {parts && view.prompt && (
          <div className="fmi-ph-mine" data-testid="my-answer">{filledText(view.prompt.text, parts)}</div>
        )}
        <p className="fmi-ph-status">{progress.played} of {progress.total} played</p>
      </div>
    );
  }

  const multi = slotCount(blanks) > 1;
  const action = playAction(picks, blanks);
  const left = writeInsAvailable(picks, you.writeInsLeft);
  const writeInFits = canAddWriteIn(picks, blanks, you.writeInsLeft);

  const openWriteIn = () => {
    setWriting(true);
    setProblem(null);
    requestAnimationFrame(() => inputRef.current?.focus());
  };
  const addDraft = (e?: FormEvent) => {
    e?.preventDefault();
    const checked = cleanWriteIn(draft);
    if (!checked.ok) {
      setProblem(checked.reason === "empty" ? "Write something first." : "That's too long. Keep it to 80 characters.");
      return;
    }
    if (!writeInFits) {
      setProblem("Every blank is filled. Tap a picked card to take it out first.");
      return;
    }
    setPicks(addWriteIn(picks, checked.text, blanks, you.writeInsLeft));
    setDraft("");
    setWriting(false);
    setProblem(null);
  };

  return (
    <div className="fmi-ph-play">
      <div className="fmi-ph-hand">
        <div className="fmi-ph-grid" role="group" aria-label="Your cards">
          {you.hand.map((card) => {
            const n = pickNumber(picks, card.id);
            return (
              <button
                key={card.id}
                type="button"
                className="fmi-ph-card"
                data-testid="hand-card"
                data-pick={n ?? undefined}
                aria-pressed={n !== null}
                onClick={() => setPicks(toggleCard(picks, card, blanks))}
              >
                {multi && n !== null && <span className="fmi-ph-num" aria-hidden>{n}</span>}
                {card.text}
              </button>
            );
          })}
        </div>
      </div>
      <div className="fmi-ph-actions">
        {picks.some((c) => c.kind === "writeIn") && (
          <ul className="fmi-ph-writeins" aria-label="Your write-ins">
            {picks.map((c, i) =>
              c.kind === "writeIn" ? (
                <li key={i}>
                  <button type="button" className="fmi-ph-chip" data-testid="write-in-pick" onClick={() => setPicks(removePick(picks, i))}>
                    {multi && <span className="fmi-ph-chipnum">{i + 1}</span>}
                    <span className="fmi-ph-chiptext">{c.text}</span>
                    <span aria-hidden>✕</span>
                    <span className="fmi-sr-only">Remove</span>
                  </button>
                </li>
              ) : null,
            )}
          </ul>
        )}
        {you.writeInsLeft > 0 &&
          (writing ? (
            <form className="fmi-ph-writeform" onSubmit={addDraft}>
              <input
                ref={inputRef}
                data-testid="write-in-input"
                value={draft}
                maxLength={240}
                enterKeyHint="done"
                autoComplete="off"
                placeholder="Your own answer"
                aria-label="Write-in text"
                onChange={(e) => {
                  setDraft(e.target.value);
                  setProblem(null);
                }}
              />
              <Button type="submit" size="lg" variant="secondary" data-testid="write-in-add">Add</Button>
            </form>
          ) : (
            <Button variant="secondary" size="lg" data-testid="write-in-open" disabled={!writeInFits} onClick={openWriteIn}>
              ✏️ Write-in ({left} left)
            </Button>
          ))}
        {problem && <p className="error" role="alert">{problem}</p>}
        <Button
          size="lg"
          data-testid="play-submit"
          disabled={action === null || busy}
          onClick={() => {
            if (!action) return;
            markBusy();
            send(action);
          }}
        >
          {multi && action === null ? `Fill ${slotCount(blanks) - picks.length} more` : "Play"}
        </Button>
      </div>
    </div>
  );
}

function RevealPanel({ p, send, judging }: { p: GameClientProps<FillView>; send: (a: FillAction) => void; judging: boolean }) {
  const { view, serverNow } = p;
  const you = view.you;
  const [nextBusy, markNext] = useBusy(view.revealed.length);
  const [pickBusy, markPick] = useBusy(view.phase);
  const autoSecs = useSecondsLeft(view.phase === "reveal" ? view.nextRevealAt : null, serverNow);
  // The server refuses Next for NEXT_GUARD_MS after a reveal, so keep the button off until it would work.
  const guarded = useBefore(view.nextRevealAt === null ? null : view.nextRevealAt - REVEAL_STEP_MS + NEXT_GUARD_MS, serverNow);
  // In the pick, the countdown started at the last reveal.
  const pickOpensAt = view.phase === "pick" && view.deadline !== null && view.deadlineMs !== null ? view.deadline - view.deadlineMs + NEXT_GUARD_MS : null;
  const pickGuarded = useBefore(pickOpensAt, serverNow);
  const latest = latestAnswer(view.revealed);
  const betNote = `${view.betCount} bet so far`;

  if (judging) {
    if (view.phase === "reveal") {
      return (
        <div className="fmi-ph-judge">
          {latest ? (
            <div className="fmi-ph-current" data-testid="judge-current" data-answer-id={latest.id} key={latest.id}>
              {latest.parts.join(" / ")}
            </div>
          ) : (
            <p className="fmi-ph-status">The first answer is on its way.</p>
          )}
          <p className="fmi-ph-status">
            {view.revealed.length} of {view.answerCount} shown · <span data-testid="judge-bets">{betNote}</span>
          </p>
          <Button size="xl" data-testid="judge-next" disabled={nextBusy || guarded} onClick={() => { markNext(); send({ t: "reveal" }); }}>
            Next
          </Button>
          {autoSecs !== null && <p className="fmi-ph-status" data-testid="judge-auto">Next one shows by itself in {autoSecs}s</p>}
        </div>
      );
    }
    return (
      <div className="fmi-ph-judge">
        <p className="fmi-ph-big">Pick the winner</p>
        <p className="fmi-ph-status" data-testid="judge-bets">{betNote}</p>
        <ol className="fmi-ph-answers">
          {[...view.revealed].reverse().map((a) => (
            <li key={a.id}>
              <AnswerTile parts={a.parts} testId="judge-answer" answerId={a.id}>
                <Button size="lg" data-testid="pick-answer" data-answer-id={a.id} disabled={pickBusy || pickGuarded} onClick={() => { markPick(); send({ t: "pick", answerId: a.id }); }}>
                  Pick this one
                </Button>
              </AnswerTile>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  const canBet = you !== null && view.betting;
  return (
    <div className="fmi-ph-reveal">
      <p className="fmi-ph-status">
        {you === null
          ? "Watching the reveal"
          : !view.betting
            ? "No betting this round"
            : view.phase === "pick"
              ? "The judge is picking. Your bet is locked in soon."
              : "Tap the answer you think the judge will pick."}
      </p>
      {view.revealed.length === 0 && <p className="fmi-ph-status">The first answer is on its way.</p>}
      <ol className="fmi-ph-answers">
        {[...view.revealed].reverse().map((a) => (
          <li key={a.id}>
            <BetTile a={a} canBet={canBet} bet={you?.bet === a.id} onBet={() => send({ t: "bet", answerId: a.id })} />
          </li>
        ))}
      </ol>
    </div>
  );
}

function BetTile({ a, canBet, bet, onBet }: { a: ViewAnswer; canBet: boolean; bet: boolean; onBet: () => void }) {
  const mine = a.mine === true;
  return (
    <AnswerTile
      parts={a.parts}
      testId="answer-option"
      answerId={a.id}
      mine={mine}
      selected={bet}
      disabled={mine}
      onClick={canBet ? () => { if (!bet) onBet(); } : undefined}
    >
      {mine && <span className="fmi-ph-tag">yours</span>}
      {bet && <span className="fmi-ph-tag fmi-ph-tag-bet">your bet</span>}
    </AnswerTile>
  );
}

function ScorePanel({ p }: { p: GameClientProps<FillView> }) {
  const { view } = p;
  const result = view.result;
  const winner = winningAnswer(view);
  const you = view.you;
  const gain = gainOf(result, p.you.id);
  return (
    <div className="fmi-ph-score">
      {you !== null && <p className="fmi-ph-gain" data-testid="round-gain">{gainLabel(gain)}</p>}
      {result?.crowd && <p className="fmi-ph-status">Crowd pick</p>}
      {winner ? (
        <>
          <p className="fmi-ph-status">
            {winner.authorId ? `${nameOf(view, winner.authorId)} wins the round` : "Winning answer"}
          </p>
          <AnswerTile parts={winner.answer.parts} testId="phone-winner" answerId={winner.answer.id} mine={winner.answer.mine === true} />
        </>
      ) : (
        <p className="fmi-ph-big">No winner</p>
      )}
    </div>
  );
}
