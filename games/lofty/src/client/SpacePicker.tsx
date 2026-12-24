import { ARCHIPELAGOS, BOARD } from "../rules/board";
import type { LoftyView } from "../rules/types";
import { SPECIAL_ICON, playerOf, plaqueNumber } from "./model";
import { cssVar } from "./parts";

/** All 24 spaces as buttons, one archipelago per row behind the special that comes before it. */
export function SpacePicker({ view, meId, mode, selected, onSelect }: {
  view: LoftyView;
  meId: string;
  mode: "storm" | "fly";
  selected: number | null;
  onSelect: (space: number) => void;
}) {
  const here = mode === "storm" ? view.storm : playerOf(view, meId)?.pos;
  return (
    <div className="lf-picker" role="group" aria-label={mode === "storm" ? "Where the storm goes" : "Where to fly"}>
      {BOARD.map((space, i) => {
        const owner = view.spaces[i]?.owner ?? null;
        const boss = owner === null ? undefined : playerOf(view, owner);
        const color = space.kind === "island" ? ARCHIPELAGOS[space.archipelago]!.color : "#aab4d4";
        return (
          <button
            key={i}
            type="button"
            className={`lf-pick ${space.kind === "island" ? "" : "special"} ${owner === meId ? "mine" : ""}`}
            style={cssVar("--set", color)}
            data-testid="pick-space"
            data-space={i}
            aria-pressed={selected === i}
            aria-label={space.name}
            disabled={i === here}
            onClick={() => onSelect(i)}
          >
            {space.kind === "island" ? (
              <>
                <span className="lf-pick-name">{space.name}</span>
                <span className="lf-pick-num">{i === view.storm ? "⛈️" : ""}{boss && <i aria-hidden>{boss.avatar.emoji}</i>}{plaqueNumber(view, i)}</span>
              </>
            ) : (
              <span className="lf-pick-icon" aria-hidden>{i === view.storm ? "⛈️" : SPECIAL_ICON[space.kind]}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
