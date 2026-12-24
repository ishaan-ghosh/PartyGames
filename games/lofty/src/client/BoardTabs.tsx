import { ARCHIPELAGOS, BOARD } from "../rules/board";
import type { LoftyView } from "../rules/types";
import { SPECIAL_ICON, SPECIAL_TEXT, feeCharged, mySets, playerOf, spaceName } from "./model";
import { Avatar, cssVar } from "./parts";

const lanterns = (n: number) => (n > 0 ? "🏮".repeat(n) : "");

/** The Mine tab: net worth, and your islands by archipelago. */
export function Mine({ view, meId }: { view: LoftyView; meId: string }) {
  const me = playerOf(view, meId);
  if (!me || view.you === null) return <p className="lf-ph-note">You have no airship in this game.</p>;
  const sets = mySets(view, meId);
  return (
    <div className="lf-mine">
      <p className="lf-worth">
        <span>Net worth <strong data-testid="my-worth">{me.worth}</strong></span>
        <span>On {spaceName(me.pos)}</span>
      </p>
      {sets.length === 0 && <p className="lf-ph-note" data-testid="no-islands">No islands yet. Land on one that's for sale, or win an auction.</p>}
      {sets.map((g) => (
        <div key={g.name} className="lf-set" style={cssVar("--set", g.color)}>
          <h3>{g.name} <small>{g.spaces.length} of 3</small></h3>
          <ul>
            {g.spaces.map((i, k) => (
              <li key={i} data-testid="my-island" data-space={i}>
                <span>{spaceName(i)} <i aria-label={`${view.spaces[i]!.lanterns} lanterns`}>{lanterns(view.spaces[i]!.lanterns)}</i></span>
                <strong>{view.storm === i ? "⛈️ 0" : `Fee ${g.fee[k]}`}</strong>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** The Board tab: every space in order, with who owns it, who's there and what it costs. */
export function BoardList({ view, meId }: { view: LoftyView; meId: string }) {
  return (
    <ol className="lf-spaces" data-testid="space-list">
      {BOARD.map((space, i) => {
        const { owner, lanterns: lit } = view.spaces[i]!;
        const boss = owner === null ? undefined : playerOf(view, owner);
        const visitors = view.players.filter((p) => !p.kicked && p.pos === i);
        return (
          <li key={i} className={space.kind === "island" ? "" : "special"} style={cssVar("--set", space.kind === "island" ? ARCHIPELAGOS[space.archipelago]!.color : "#aab4d4")} data-space={i}>
            <span className="lf-space-name">
              {space.kind !== "island" && <span aria-hidden>{SPECIAL_ICON[space.kind]} </span>}
              {space.name} <i>{lanterns(lit)}{view.storm === i ? "⛈️" : ""}</i>
              <small>{space.kind !== "island" ? SPECIAL_TEXT[space.kind] : boss ? (boss.id === meId ? "Yours" : `${boss.name}'s`) : "For sale"}</small>
            </span>
            <span className="lf-space-here">{visitors.map((p) => <Avatar key={p.id} player={p} size="sm" />)}</span>
            {space.kind === "island" && <strong>{boss ? `Fee ${feeCharged(view, i)}` : space.price}</strong>}
          </li>
        );
      })}
    </ol>
  );
}
