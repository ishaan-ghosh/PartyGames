import type { GameClientProps } from "@party/ui";
import type { FillView, ViewPlayer } from "../rules/types";
import { Fit } from "./Fit";
import { AnswerTile, Countdown, NoticeCard, PausedCard, Podium, PromptCard, Scoreboard, nameOf } from "./parts";
import { authorOf, bettorsOf, splitAnswers } from "./screenModel";
import { useFillSounds } from "./useFillSounds";
import "./screen.css";

function Avatar({ player, className = "" }: { player: ViewPlayer; className?: string }) {
  return (
    <span className={`fmi-sc-avatar ${className}`} style={{ background: player.avatar.color }} title={player.name}>
      <span aria-hidden>{player.avatar.emoji}</span>
      <span className="fmi-sr-only">{player.name}</span>
    </span>
  );
}

/** One chip per player: a ✓ once they've played, a crown on the judge. */
function PlayedStrip({ view }: { view: FillView }) {
  return (
    <ul className="fmi-sc-strip" data-testid="played-strip">
      {view.players.map((pl) => (
        <li
          key={pl.id}
          className="fmi-sc-player"
          data-testid="strip-player"
          data-played={String(pl.played)}
          data-judge={String(pl.judge)}
          data-away={String(!pl.connected)}
        >
          <Avatar player={pl} />
          <span className="fmi-sc-pname">{pl.name}</span>
          {pl.judge && <span className="fmi-sc-mark" title="Judge"><span aria-hidden>👑</span><span className="fmi-sr-only">judge</span></span>}
          {pl.played && <span className="fmi-sc-mark fmi-sc-check" title="Played"><span aria-hidden>✓</span><span className="fmi-sr-only">played</span></span>}
        </li>
      ))}
    </ul>
  );
}

export function FillScreen(p: GameClientProps<FillView>) {
  const { view, serverNow } = p;
  useFillSounds(view, p.soundOn, serverNow);

  const { current, others } = splitAnswers(view);
  const judge = view.players.find((x) => x.id === view.judgeId);
  const inRound = view.phase === "play" || view.phase === "reveal" || view.phase === "pick" || view.phase === "score";
  const result = view.result;
  const winnerPlayer = current ? authorOf(view, current.id) : undefined;
  const gains = result ? view.players.filter((x) => (result.gained[x.id] ?? 0) > 0).sort((a, b) => (result.gained[b.id] ?? 0) - (result.gained[a.id] ?? 0)) : [];

  return (
    <div className="fmi-sc" data-testid="fmi-screen" data-phase={view.phase}>
      <header className="fmi-sc-top">
        <span className="fmi-sc-round">Round {view.round} / {view.rounds}</span>
        {inRound && judge && (
          <span className="fmi-sc-judge"><span aria-hidden>👑</span> {judge.name} is judging</span>
        )}
        <Countdown view={view} serverNow={serverNow} size={96} testId="screen-countdown" />
      </header>

      {inRound && <PlayedStrip view={view} />}

      <main className="fmi-sc-main">
        {view.phase === "notice" && view.notice && <NoticeCard notice={view.notice} testId="screen-notice" />}
        {view.phase === "paused" && <PausedCard testId="screen-paused" />}
        {view.phase === "podium" && <Fit><Podium view={view} testId="podium" /></Fit>}

        {inRound && view.prompt && (
          <Fit>
            <div className="fmi-sc-stage">
              {view.phase === "score" && (
                <div className="fmi-sc-verdict">
                  {result?.crowd && <span className="fmi-sc-crowd" data-testid="crowd-pick">Crowd pick</span>}
                  {current && winnerPlayer ? (
                    <div className="fmi-sc-winner" data-testid="round-winner" role="status">
                      <span className="fmi-sc-burst" aria-hidden />
                      <Avatar player={winnerPlayer} className="fmi-sc-avatar-lg" />
                      <strong>{winnerPlayer.name}</strong>
                      <span className="fmi-sc-pts">+{result?.gained[winnerPlayer.id] ?? 0}</span>
                    </div>
                  ) : (
                    <span className="fmi-sc-nowinner" data-testid="no-winner">No winner</span>
                  )}
                </div>
              )}

              <div className="fmi-sc-drop" key={`${view.round}:${current?.id ?? "none"}:${view.phase === "score" ? "s" : "r"}`}>
                <PromptCard text={view.prompt.text} blanks={view.prompt.blanks} parts={current?.parts} big testId="screen-prompt" />
              </div>

              {(view.phase === "reveal" || view.phase === "pick") && (
                <p className="fmi-sc-bets">
                  {view.betting ? (
                    <>🎲 <span data-testid="bet-count">{view.betCount}</span> of {view.players.length - 1} have bet</>
                  ) : (
                    view.revealed.length > 0 && <span data-testid="no-betting">No betting this round</span>
                  )}
                </p>
              )}

              {others.length > 0 && (
                <ul className="fmi-sc-answers" aria-label="Answers">
                  {others.map((a) => {
                    const author = view.phase === "score" ? authorOf(view, a.id) : undefined;
                    const bettors = view.phase === "score" ? bettorsOf(view, a.id) : [];
                    const won = view.phase === "score" && result?.winnerId === a.id;
                    return (
                      <li key={a.id} className="fmi-sc-answer-cell" data-winner={String(won)}>
                        <AnswerTile parts={a.parts} testId="screen-answer" answerId={a.id}>
                          {author && (
                            <span className="fmi-sc-by" data-testid="answer-author">
                              <Avatar player={author} /> {author.name}
                            </span>
                          )}
                          {bettors.length > 0 && (
                            <span className="fmi-sc-bettors" aria-label={`Bets: ${bettors.map((b) => nameOf(view, b.id)).join(", ")}`}>
                              {bettors.map((b) => <Avatar key={b.id} player={b} />)}
                            </span>
                          )}
                        </AnswerTile>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </Fit>
        )}

        {view.phase === "score" && (
          <aside className="fmi-sc-side">
            <Scoreboard view={view} testId="scoreboard" />
            {gains.length > 0 && (
              <ul className="fmi-sc-gains" data-testid="score-gains">
                {gains.map((g) => (
                  <li key={g.id}>
                    <strong>+{result?.gained[g.id]}</strong> {g.name}
                  </li>
                ))}
              </ul>
            )}
          </aside>
        )}
      </main>
    </div>
  );
}
