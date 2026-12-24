import type { CSSProperties } from "react";
import { ARCHIPELAGOS, BOARD, type SpecialKind } from "../rules/board";
import type { LoftyView, ViewPlayer } from "../rules/types";
import { SPECIAL_ICON, berths, playerOf, plaqueNumber } from "./model";
import { BOARD_H, BOARD_W, PLAQUE_H, PLAQUE_W, RING, ringPoint } from "./ring";

const ROUTE = Array.from({ length: 24 * 8 }, (_, k) => {
  const p = ringPoint(k / 8, { x: 0, y: 0 });
  return `${k === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
}).join("") + "Z";

const w = PLAQUE_W / 2;
const h = PLAQUE_H / 2;
/** The ragged rock under a floating island. */
const ROCK = `M${-w + 8} ${h - 8}L${-w * 0.55} ${h + 8}L${-w * 0.2} ${h + 6}L${-4} ${h + 17}L${w * 0.3} ${h + 7}L${w * 0.6} ${h + 9}L${w - 8} ${h - 8}Z`;
const SHORT_NAME: Record<SpecialKind, string> = { home: "Harbor", gust: "Gust", skyport: "Skyport", market: "Market", eye: "Storm Eye" };

const at = (x: number, y: number): CSSProperties => ({ transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)` });

/** A little airship in its player's color, with their emoji on the balloon. */
function Ship({ player, turn }: { player: ViewPlayer; turn: boolean }) {
  return (
    <g className={`lf-ship ${turn ? "turn" : ""}`} opacity={player.connected ? 1 : 0.45}>
      <path d="M-18 -7L-37 -15L-33 -2ZM-18 7L-37 15L-33 2Z" fill={player.avatar.color} stroke="#fff" strokeWidth={2} strokeLinejoin="round" />
      <path d="M-9 14L-7 24M9 14L7 24" stroke="#fff" strokeWidth={2} />
      <rect x={-11} y={21} width={22} height={9} rx={4} fill="#5b3f2b" stroke="#fff" strokeWidth={2} />
      <ellipse rx={27} ry={17} fill={player.avatar.color} stroke="#fff" strokeWidth={2.5} />
      <text className="lf-emoji" fontSize={21} y={1}>{player.avatar.emoji}</text>
    </g>
  );
}

/**
 * The whole board as one SVG: the TV's board without WebGL or with reduced motion, and (compact, with
 * bigger glyphs and no names) the board on phones when there is no TV. Dark plaques are for sale at the
 * price shown; bright ones are owned and show the fee, the owner and their lanterns.
 */
export function FlatBoard({ view, compact = false, testId = "board-flat" }: { view: LoftyView; compact?: boolean; testId?: string }) {
  const slots = berths(view);
  const focus = view.lot ?? playerOf(view, view.turnId)?.pos ?? null;
  const [stormX, stormY] = RING[view.storm]!;
  const shipScale = compact ? 1.4 : 1;
  /** How far above a space its first row of ships hovers. */
  const hover = compact ? h + 38 : h + 20;
  return (
    <svg
      className={`lf-flat ${compact ? "lf-flat-compact" : ""}`}
      viewBox={`${-BOARD_W / 2} ${-BOARD_H / 2} ${BOARD_W} ${BOARD_H}`}
      role="img"
      aria-label={`Board. The storm is on ${BOARD[view.storm]!.name}.`}
      data-testid={testId}
    >
      <path className="lf-flat-route" d={ROUTE} />
      {BOARD.map((space, i) => {
        const [x, y] = RING[i]!;
        const focused = i === focus;
        if (space.kind !== "island") {
          return (
            <g key={i} style={at(x, y)} data-testid="board-space" data-space={i}>
              {focused && <rect className="lf-focus" x={-39} y={-h - 7} width={78} height={PLAQUE_H + 14} rx={24} />}
              <rect className={`lf-special lf-special-${space.kind}`} x={-32} y={-h} width={64} height={PLAQUE_H} rx={18} />
              <text className="lf-emoji" fontSize={compact ? 40 : 27} y={compact ? 2 : -7}>{SPECIAL_ICON[space.kind]}</text>
              {!compact && <text className="lf-special-name" y={20}>{SHORT_NAME[space.kind]}</text>}
            </g>
          );
        }
        const { owner, lanterns } = view.spaces[i]!;
        const boss = owner === null ? undefined : playerOf(view, owner);
        const color = ARCHIPELAGOS[space.archipelago]!.color;
        return (
          <g key={i} style={at(x, y)} data-testid="board-space" data-space={i} data-owner={owner ?? ""} data-lanterns={lanterns}>
            {focused && <rect className="lf-focus" x={-w - 7} y={-h - 7} width={PLAQUE_W + 14} height={PLAQUE_H + 14} rx={22} />}
            <path d={ROCK} fill={color} className="lf-rock" />
            <rect className="lf-plaque" x={-w} y={-h} width={PLAQUE_W} height={PLAQUE_H} rx={16} fill={boss ? color : "#1b2145"} stroke={color} />
            {!compact && <text className={`lf-plaque-name ${boss ? "owned" : ""}`} y={-12} fontSize={space.name.length > 13 ? 12.8 : 14}>{space.name}</text>}
            <text className={`lf-plaque-num ${boss ? "owned" : ""}`} x={compact && boss ? 16 : 0} y={compact ? 2 : 13}>{plaqueNumber(view, i)}</text>
            {boss && (
              <g transform={compact ? `translate(${-w + 24} 0) scale(1.55)` : `translate(${-w + 19} 12)`}>
                <circle r={14} fill={boss.avatar.color} stroke="#fff" strokeWidth={2.5} />
                <text className="lf-emoji" fontSize={16} y={1}>{boss.avatar.emoji}</text>
              </g>
            )}
            {Array.from({ length: lanterns }, (_, k) => (
              <circle key={k} className="lf-lantern-dot" cx={w - (compact ? 14 + k * 22 : 17 + k * 17)} cy={h + (compact ? 0 : 5)} r={compact ? 9 : 7} />
            ))}
          </g>
        );
      })}
      <g className="lf-glide" style={at(stormX, stormY)} data-testid="board-storm" data-space={view.storm}>
        <g transform={compact ? "translate(22 -20) scale(1.5)" : "translate(40 -24)"}>
          <g className="lf-storm-cloud">
            <circle cx={-16} cy={4} r={14} />
            <circle cx={16} cy={5} r={13} />
            <circle cx={0} cy={-6} r={18} />
            <rect x={-28} y={4} width={56} height={14} rx={7} />
          </g>
          <path className="lf-bolt" d="M3 10L-7 27L0 27L-4 40L11 21L3 21L8 10Z" />
        </g>
      </g>
      {view.players.map((p) => {
        const berth = slots.get(p.id);
        if (!berth) return null;
        const [x, y] = RING[p.pos]!;
        // More than four on one space shrink into rows of six.
        const crowd = berth.of > 4;
        const perRow = crowd ? 6 : 4;
        const size = shipScale * (crowd ? 0.72 : 1);
        const col = (berth.slot % perRow) - (Math.min(perRow, berth.of) - 1) / 2;
        const row = Math.floor(berth.slot / perRow);
        return (
          <g key={p.id} className="lf-glide" style={at(x + col * 42 * size, y - hover - row * 38 * size)} data-testid="board-ship" data-player={p.name} data-space={p.pos}>
            <g transform={`scale(${size})`}>
              <Ship player={p} turn={p.id === view.turnId} />
            </g>
          </g>
        );
      })}
    </svg>
  );
}
