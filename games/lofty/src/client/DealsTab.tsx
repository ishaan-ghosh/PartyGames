import { Button } from "@party/ui";
import { useEffect, useState } from "react";
import { ARCHIPELAGOS, archipelagoOf } from "../rules/board";
import type { Deal, LoftyAction, LoftyView } from "../rules/types";
import { EMPTY_DRAFT, dealLine, draftAction, draftProblem, nameOf, newsLine, playerOf, spaceName, stepCoins, toggleSpace, type Draft } from "./model";
import { Avatar, Coin, cssVar } from "./parts";

function SecondsLeft({ until, serverNow }: { until: number; serverNow: () => number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(id);
  }, []);
  return <small className="lf-deal-time">{Math.max(0, Math.ceil((until - serverNow()) / 1000))}s</small>;
}

/** How long an offer's buttons wait. A deal is final, and the card can slide in under a second tap. */
const READ_MS = 600;

/** False for READ_MS whenever `key` changes, and at first. */
function useSettled(key: string): boolean {
  const [settled, setSettled] = useState<string | null>(null);
  useEffect(() => {
    const id = setTimeout(() => setSettled(key), READ_MS);
    return () => clearTimeout(id);
  }, [key]);
  return settled === key;
}

function Terms({ get, getCoins, give, giveCoins }: { get: number[]; getCoins: number; give: number[]; giveCoins: number }) {
  return (
    <dl className="lf-terms">
      <div><dt>You get</dt><dd data-testid="deal-get">{dealLine(get, getCoins)}</dd></div>
      <div><dt>You give</dt><dd data-testid="deal-give">{dealLine(give, giveCoins)}</dd></div>
    </dl>
  );
}

function Incoming({ deal, view, meId, closed, ready, serverNow, send }: { deal: Deal; view: LoftyView; meId: string; closed: boolean; ready: boolean; serverNow: () => number; send: (a: LoftyAction) => void }) {
  const from = playerOf(view, deal.from);
  const short = (playerOf(view, meId)?.coins ?? 0) < deal.getCoins;
  return (
    <article className="lf-deal" data-testid="incoming-deal" data-from={from?.name}>
      <header>{from && <Avatar player={from} size="sm" />}<strong>{nameOf(view, deal.from)} offers</strong><SecondsLeft until={deal.expiresAt} serverNow={serverNow} /></header>
      <Terms get={deal.giveSpaces} getCoins={deal.giveCoins} give={deal.getSpaces} giveCoins={deal.getCoins} />
      <div className="lf-row">
        <Button variant="secondary" size="lg" data-testid="deal-decline" disabled={!ready} onClick={() => send({ t: "decline", id: deal.id })}>No thanks</Button>
        <Button size="lg" data-testid="deal-accept" disabled={closed || short || !ready} onClick={() => send({ t: "accept", id: deal.id })}>{short ? "Too pricey" : "Deal!"}</Button>
      </div>
    </article>
  );
}

/** One side of an offer: islands to tick, and coins. */
function Side({ title, view, owner, chosen, coins, max, onSpaces, onCoins, testId }: {
  title: string;
  view: LoftyView;
  owner: string;
  chosen: number[];
  coins: number;
  max: number;
  onSpaces: (spaces: number[]) => void;
  onCoins: (coins: number) => void;
  testId: string;
}) {
  const islands = view.spaces.flatMap((s, i) => (s.owner === owner ? [i] : []));
  return (
    <fieldset className="lf-draft-side" data-testid={testId}>
      <legend>{title}</legend>
      <div className="lf-chips">
        {islands.length === 0 && <p className="lf-ph-note">No islands</p>}
        {islands.map((i) => (
          <button key={i} type="button" className="lf-chip" style={cssVar("--set", ARCHIPELAGOS[archipelagoOf(i)!]!.color)} data-testid="deal-island" data-space={i} aria-pressed={chosen.includes(i)} onClick={() => onSpaces(toggleSpace(chosen, i))}>
            {spaceName(i)} {"🏮".repeat(view.spaces[i]!.lanterns)}
          </button>
        ))}
      </div>
      <div className="lf-stepper lf-stepper-small" role="group" aria-label={`${title}: coins`}>
        <button type="button" aria-label="10 coins less" data-testid="coins-down" disabled={coins === 0} onClick={() => onCoins(stepCoins(coins, -10, max))}>−</button>
        <output><Coin /><span data-testid="coins-amount">{coins}</span></output>
        <button type="button" aria-label="10 coins more" data-testid="coins-up" disabled={coins >= max} onClick={() => onCoins(stepCoins(coins, 10, max))}>+</button>
        <button type="button" aria-label="50 coins more" data-testid="coins-up-50" disabled={coins >= max} onClick={() => onCoins(stepCoins(coins, 50, max))}>+50</button>
      </div>
    </fieldset>
  );
}

function Composer({ view, meId, draft, setDraft, onSend, onCancel }: {
  view: LoftyView;
  meId: string;
  draft: Draft;
  setDraft: (d: Draft) => void;
  onSend: (a: LoftyAction) => void;
  onCancel: () => void;
}) {
  const others = view.players.filter((p) => p.id !== meId && !p.kicked);
  const action = draftAction(draft);
  const partner = draft.to === null ? undefined : playerOf(view, draft.to);
  return (
    <div className="lf-draft" data-testid="deal-composer">
      <div className="lf-chips" role="group" aria-label="Trade with">
        {others.map((p) => (
          <button key={p.id} type="button" className="lf-chip lf-chip-player" data-testid="deal-partner" data-player={p.name} aria-pressed={draft.to === p.id} disabled={!p.connected} onClick={() => setDraft({ ...draft, to: p.id, get: [], getCoins: 0 })}>
            <Avatar player={p} size="sm" /> {p.name}
          </button>
        ))}
      </div>
      {partner && (
        <>
          <Side title="You give" testId="draft-give" view={view} owner={meId} chosen={draft.give} coins={draft.giveCoins} max={playerOf(view, meId)?.coins ?? 0} onSpaces={(give) => setDraft({ ...draft, give })} onCoins={(giveCoins) => setDraft({ ...draft, giveCoins })} />
          <Side title={`${partner.name} gives`} testId="draft-get" view={view} owner={partner.id} chosen={draft.get} coins={draft.getCoins} max={partner.coins} onSpaces={(get) => setDraft({ ...draft, get })} onCoins={(getCoins) => setDraft({ ...draft, getCoins })} />
        </>
      )}
      <div className="lf-row lf-draft-send">
        <Button variant="secondary" size="lg" data-testid="draft-cancel" onClick={onCancel}>Cancel</Button>
        <Button size="lg" data-testid="deal-send" disabled={action === null} onClick={() => action && onSend(action)}>{draftProblem(draft) ?? "Send offer"}</Button>
      </div>
    </div>
  );
}

export function DealsTab({ view, meId, closed, serverNow, send, draft, setDraft, writing, setWriting, onOffer }: {
  view: LoftyView;
  meId: string;
  /** No deals right now: an auction, a pause or the end. */
  closed: boolean;
  serverNow: () => number;
  send: (a: LoftyAction) => void;
  draft: Draft;
  setDraft: (d: Draft) => void;
  writing: boolean;
  setWriting: (on: boolean) => void;
  onOffer: (a: LoftyAction) => void;
}) {
  const you = view.you;
  // Offers that came in behind the composer are new to the player once it closes.
  const ready = useSettled(writing ? "writing" : (you?.incoming ?? []).map((d) => d.id).join());
  if (you === null) return <p className="lf-ph-note">Deals are for players.</p>;
  if (writing) {
    return (
      <Composer
        view={view}
        meId={meId}
        draft={draft}
        setDraft={setDraft}
        onCancel={() => { setDraft(EMPTY_DRAFT); setWriting(false); }}
        onSend={onOffer}
      />
    );
  }
  return (
    <div className="lf-deals">
      {you.incoming.map((d) => <Incoming key={d.id} deal={d} view={view} meId={meId} closed={closed} ready={ready} serverNow={serverNow} send={send} />)}
      {you.offer && (
        <article className="lf-deal" data-testid="my-offer">
          <header><strong>Your offer to {nameOf(view, you.offer.to)}</strong><SecondsLeft until={you.offer.expiresAt} serverNow={serverNow} /></header>
          <Terms get={you.offer.getSpaces} getCoins={you.offer.getCoins} give={you.offer.giveSpaces} giveCoins={you.offer.giveCoins} />
          <Button variant="secondary" size="lg" data-testid="deal-cancel" onClick={() => send({ t: "cancel" })}>Take it back</Button>
        </article>
      )}
      {!you.offer && (
        <Button size="lg" data-testid="deal-new" disabled={closed} onClick={() => setWriting(true)}>
          {closed ? "Deals reopen after this" : "🤝 Offer a deal"}
        </Button>
      )}
      {you.news && <p className="lf-ph-note" data-testid="deal-news">{newsLine(you.news, nameOf(view, you.news.otherId))}</p>}
      {you.incoming.length === 0 && !you.offer && !you.news && <p className="lf-ph-note">Swap islands and coins with anyone, any time. They get 45 seconds to answer.</p>}
    </div>
  );
}
