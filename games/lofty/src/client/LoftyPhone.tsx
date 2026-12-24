import { Button, type GameClientProps } from "@party/ui";
import { useEffect, useState } from "react";
import type { LoftyAction, LoftyView } from "../rules/types";
import { BoardList, Mine } from "./BoardTabs";
import { DealsTab } from "./DealsTab";
import { FlatBoard } from "./FlatBoard";
import { EMPTY_DRAFT, bidSteps, clampBid, myDecision, nameOf, playerOf, pruneDraft, spaceName, stopInfo, turnLine, upgradeLine, type Draft } from "./model";
import { BidList, Coin, Countdown, Dice, EventCard, LotCard, Podium } from "./parts";
import { SpacePicker } from "./SpacePicker";
import { useLoftySounds } from "./useLoftySounds";
import { islandAt } from "../rules/board";
import "./phone.css";

type Send = (a: LoftyAction) => void;
type Tab = "mine" | "deals" | "board";
/** Phases where the others just watch, so the latest news is worth a line. */
const WAITS = new Set<LoftyView["phase"]>(["roll", "move", "storm", "offer", "build"]);

/**
 * True for up to 2.5 s after `mark()`, or until `key` changes: a double tap can't send twice before
 * the view catches up (the server refuses repeats anyway).
 */
function useBusy(key: string): [boolean, () => void] {
  const [mark, setMark] = useState<{ key: string } | null>(null);
  useEffect(() => {
    if (!mark) return;
    const t = setTimeout(() => setMark(null), 2500);
    return () => clearTimeout(t);
  }, [mark]);
  return [mark !== null && mark.key === key, () => setMark({ key })];
}

/** Pick any space: where the storm goes, or where a free flight lands. */
function PickAnywhere({ view, meId, storm, busy, onPick, onBack }: {
  view: LoftyView;
  meId: string;
  storm: boolean;
  busy: boolean;
  onPick: (space: number) => void;
  onBack: () => void;
}) {
  const [space, setSpace] = useState<number | null>(null);
  return (
    <>
      <SpacePicker view={view} meId={meId} mode={storm ? "storm" : "fly"} selected={space} onSelect={setSpace} />
      <div className="lf-row">
        <Button variant="secondary" size="lg" data-testid={storm ? "storm-keep" : "fly-back"} disabled={busy} onClick={onBack}>
          {storm ? "Leave it" : "Back"}
        </Button>
        <Button size="lg" data-testid={storm ? "storm-place" : "fly-go"} disabled={busy || space === null} onClick={() => space !== null && onPick(space)}>
          {space === null ? "Pick a space" : storm ? `Storm to ${spaceName(space)}` : `Fly to ${spaceName(space)}`}
        </Button>
      </div>
    </>
  );
}

function MoveChoice({ view, meId, busy, send }: { view: LoftyView; meId: string; busy: boolean; send: Send }) {
  const [anywhere, setAnywhere] = useState(false);
  if (anywhere) {
    return <PickAnywhere view={view} meId={meId} storm={false} busy={busy} onPick={(to) => send({ t: "move", to })} onBack={() => setAnywhere(false)} />;
  }
  return (
    <>
      <div className="lf-ph-dice"><Dice view={view} /><h2>Where to?</h2></div>
      <div className="lf-options">
        {view.options.map((o) => {
          const stop = stopInfo(view, o.to, meId);
          return (
            <button key={o.by} type="button" className={`lf-option lf-choice-${stop.kind}`} data-testid="move-option" data-to={o.to} data-kind={stop.kind} disabled={busy} onClick={() => send({ t: "move", to: o.to })}>
              <b>{o.steps}</b>
              <span><strong>{stop.name}</strong><small>{stop.detail}</small></span>
            </button>
          );
        })}
        {view.anywhere && (
          <button type="button" className="lf-option lf-option-any" data-testid="move-anywhere" disabled={busy} onClick={() => setAnywhere(true)}>
            <b aria-hidden>✨</b>
            <span><strong>Anywhere!</strong><small>Your free flight, this move only</small></span>
          </button>
        )}
      </div>
    </>
  );
}

function BidForm({ view, meId, busy, send }: { view: LoftyView; meId: string; busy: boolean; send: Send }) {
  const coins = playerOf(view, meId)?.coins ?? 0;
  const [wanted, setWanted] = useState(0);
  const bid = clampBid(wanted, coins);
  const step = bidSteps(bid, coins);
  if (view.lot === null) return null;
  const lot = view.lot;
  return (
    <>
      <LotCard view={view} space={lot} forId={meId} />
      <div className="lf-stepper" role="group" aria-label="Your bid">
        <button type="button" data-testid="bid-down" aria-label="10 less" disabled={bid === 0} onClick={() => setWanted(step.down)}>−</button>
        <output data-testid="bid-amount">{bid}</output>
        <button type="button" data-testid="bid-up" aria-label="10 more" disabled={step.up === bid} onClick={() => setWanted(step.up)}>+</button>
      </div>
      <div className="lf-quick">
        <button type="button" data-testid="bid-plus-10" disabled={step.up === bid} onClick={() => setWanted(step.up)}>+10</button>
        <button type="button" data-testid="bid-plus-50" disabled={step.more === bid} onClick={() => setWanted(step.more)}>+50</button>
        <button type="button" data-testid="bid-all-in" disabled={step.all === bid} onClick={() => setWanted(step.all)}>All in</button>
      </div>
      <Button size="xl" data-testid="bid-submit" disabled={busy} onClick={() => send({ t: "bid", lot, amount: bid })}>
        {bid === 0 ? "No bid" : `Bid ${bid} in secret`}
      </Button>
    </>
  );
}

/** What this player decides right now. Only rendered while it is their decision. */
function Decision({ view, meId, send }: { view: LoftyView; meId: string; send: Send }) {
  // Busy until the game has moved on: a new turn, phase or island.
  const [busy, mark] = useBusy(`${view.round}:${view.turnId}:${view.phase}:${view.stormWhy}:${view.lot}`);
  const act: Send = (a) => {
    mark();
    send(a);
  };
  switch (view.phase) {
    case "roll":
      return (
        <>
          <h2 className="lf-ph-big">Your turn!</h2>
          <Button size="xl" className="lf-roll" data-testid="roll" disabled={busy} onClick={() => act({ t: "roll" })}>🎲 Roll</Button>
          {playerOf(view, meId)?.freeFlight && <p className="lf-ph-note">✨ This move can go anywhere.</p>}
        </>
      );
    case "move":
      return <MoveChoice view={view} meId={meId} busy={busy} send={act} />;
    case "storm":
      return (
        <>
          <h2 className="lf-ph-big">{view.stormWhy === "doubles" ? "Doubles! Move the storm" : "Move the storm"}</h2>
          {/* The key: a second storm in one turn starts with nothing picked, or a stray tap would spend it. */}
          <PickAnywhere key={view.stormWhy} view={view} meId={meId} storm busy={busy} onPick={(space) => act({ t: "storm", space })} onBack={() => act({ t: "storm", space: view.storm })} />
        </>
      );
    case "offer": {
      if (view.lot === null) return null;
      const price = islandAt(view.lot)!.price;
      const broke = (playerOf(view, meId)?.coins ?? 0) < price;
      return (
        <>
          <LotCard view={view} space={view.lot} forId={meId} />
          <div className="lf-row">
            <Button variant="secondary" size="lg" data-testid="pass" disabled={busy} onClick={() => act({ t: "pass" })}>Auction it</Button>
            <Button size="lg" data-testid="buy" disabled={busy || broke} onClick={() => act({ t: "buy" })}>Buy for {price}</Button>
          </div>
        </>
      );
    }
    case "auction":
      return <BidForm key={view.lot} view={view} meId={meId} busy={busy} send={act} />;
    case "build":
      return (
        <>
          <h2 className="lf-ph-big">{view.halfPrice ? "Half-price lantern?" : "Light a lantern?"}</h2>
          <div className="lf-options lf-builds">
            {view.you?.builds.map(({ space, cost }) => (
              <button key={space} type="button" className="lf-option" data-testid="build-option" data-space={space} disabled={busy} onClick={() => act({ t: "build", space })}>
                <b aria-hidden>🏮</b>
                <span><strong>{spaceName(space)}</strong><small>{upgradeLine(view, space)}</small></span>
                <em><Coin />{cost}</em>
              </button>
            ))}
          </div>
          <Button variant="secondary" size="lg" data-testid="build-done" disabled={busy} onClick={() => act({ t: "done" })}>End turn</Button>
        </>
      );
    default:
      return null;
  }
}

/** What's going on, for everyone whose decision it isn't. */
function Watching({ view, meId }: { view: LoftyView; meId: string }) {
  if (view.phase === "podium") return <Podium view={view} testId="phone-podium" />;
  if (view.phase === "paused") {
    return <div data-testid="phone-paused"><h2 className="lf-ph-big">Waiting for players…</h2><p className="lf-ph-note">The game goes on when two of you are back.</p></div>;
  }
  if (view.phase === "auction") {
    const inGame = view.players.filter((p) => !p.kicked);
    const bid = view.you?.bid ?? null;
    return (
      <div className="lf-ph-sealed" data-testid="bid-placed">
        {bid !== null && <h2 className="lf-ph-big">{bid === 0 ? "You sat this one out" : <>Your secret bid: <em data-testid="my-bid">{bid}</em></>}</h2>}
        <p className="lf-ph-note">{view.lot !== null && spaceName(view.lot)}: {inGame.filter((p) => p.bid).length} of {inGame.length} bids in</p>
      </div>
    );
  }
  if (view.phase === "bids" && view.auction) {
    const { winnerId, price, space } = view.auction;
    return (
      <div className="lf-ph-result" data-testid="phone-bids">
        <h2 className="lf-ph-big">{winnerId === null ? `Nobody wants ${spaceName(space)}` : `${winnerId === meId ? "You win" : `${nameOf(view, winnerId)} wins`} ${spaceName(space)} for ${price}`}</h2>
        <BidList view={view} testId="phone-bid-list" />
      </div>
    );
  }
  return (
    <div className="lf-ph-wait">
      {view.dice && <Dice view={view} />}
      <h2 data-testid="turn-line">{turnLine(view)}</h2>
    </div>
  );
}

const TABS: { id: Tab; label: string }[] = [{ id: "mine", label: "Mine" }, { id: "deals", label: "Deals" }, { id: "board", label: "Board" }];

export function LoftyPhone(p: GameClientProps<LoftyView>) {
  const { view, serverNow } = p;
  const meId = p.you.id;
  const you = view.you;
  const me = playerOf(view, meId);
  const send: Send = (a) => p.send(a);
  useLoftySounds(view, p.soundOn, serverNow);

  const [tab, setTab] = useState<Tab>(you ? "mine" : "board");
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [writing, setWriting] = useState(false);
  // The composer closes when the offer is really out. If the server refused it, the draft is still there.
  // An offer can also be answered while this phone is offline: then only its outcome shows, as news.
  const [sent, setSent] = useState<{ news: number | null } | null>(null);
  const news = you?.news ?? null;
  const offerOut = (you !== null && you.offer !== null) || (sent !== null && news !== null && news.mine && news.id !== sent.news);
  useEffect(() => {
    if (!offerOut) return;
    setDraft(EMPTY_DRAFT);
    setWriting(false);
    setSent(null);
  }, [offerOut]);
  const deciding = myDecision(view, meId);
  const incoming = you?.incoming ?? [];
  const over = view.phase === "podium" || view.phase === "over";
  const dealsClosed = view.phase === "auction" || view.phase === "paused" || over;
  // Writing an offer takes the whole phone. An auction or the podium comes first; the draft is kept.
  const writingNow = writing && you !== null && !dealsClosed && you.offer === null;
  const last = view.log.at(-1);

  return (
    <div className="phone lf-ph" data-testid="lofty-phone" data-phase={view.phase} data-deciding={String(deciding)} data-writing={String(writingNow)} data-tab={tab}>
      <header className="lf-ph-top">
        <span className="lf-ph-round">Round {view.round}/{view.rounds}</span>
        <span className="lf-ph-coins">{you && me && <><Coin /><span data-testid="my-coins">{me.coins}</span></>}</span>
        <span className="lf-ph-clock"><Countdown view={view} serverNow={serverNow} size={48} testId="phone-countdown" /></span>
      </header>

      {you === null && <p className="lf-ph-spectator" data-testid="spectator-note">You joined mid-game. You'll be in the next one!</p>}

      {writingNow ? (
        <button type="button" className={`lf-ph-strip ${deciding ? "yours" : ""}`} data-testid="back-to-game" onClick={() => setWriting(false)}>
          <span>{deciding ? "It's your move!" : turnLine(view)}</span>
          <b>{deciding ? "Go" : "Back"}</b>
        </button>
      ) : (
        <>
          <section className={`lf-ph-now ${deciding ? "yours" : ""}`} data-testid="now">
            <EventCard view={view} testId="phone-event" />
            {deciding ? <Decision view={view} meId={meId} send={send} /> : <Watching view={view} meId={meId} />}
            {!deciding && last && WAITS.has(view.phase) && <p className="lf-ph-last" data-testid="last-line">{last.text}</p>}
          </section>
          {p.mode === "phones" && !over && <div className="lf-ph-board"><FlatBoard view={view} compact testId="phone-board" /></div>}
        </>
      )}

      {!over && (
        <>
          {incoming.length > 0 && tab !== "deals" && !deciding && (
            <button type="button" className="lf-ph-strip yours" data-testid="deal-alert" onClick={() => setTab("deals")}>
              <span>🤝 {nameOf(view, incoming[0]!.from)} offers you a deal</span>
              <b>Look</b>
            </button>
          )}
          <nav className="lf-tabs" role="tablist" aria-label="More">
            {TABS.map((t) => (
              <button key={t.id} type="button" role="tab" id={`lf-tab-${t.id}`} aria-selected={tab === t.id} aria-controls="lf-panel" data-testid={`tab-${t.id}`} onClick={() => setTab(t.id)}>
                {t.label}
                {t.id === "deals" && incoming.length > 0 && <span className="lf-badge" data-testid="deals-badge">{incoming.length}</span>}
              </button>
            ))}
          </nav>
          <section className="lf-panel" id="lf-panel" role="tabpanel" aria-labelledby={`lf-tab-${tab}`} data-testid={`panel-${tab}`}>
            {tab === "mine" && <Mine view={view} meId={meId} />}
            {tab === "deals" && (
              <DealsTab
                view={view}
                meId={meId}
                closed={dealsClosed}
                serverNow={serverNow}
                send={send}
                draft={pruneDraft(draft, view, meId)}
                setDraft={setDraft}
                writing={writingNow}
                setWriting={setWriting}
                onOffer={(a) => { setSent({ news: news?.id ?? null }); send(a); }}
              />
            )}
            {tab === "board" && <BoardList view={view} meId={meId} />}
          </section>
        </>
      )}
    </div>
  );
}
