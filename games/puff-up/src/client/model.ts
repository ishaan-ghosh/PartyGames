import { cardKey } from "@party/shared";
import type { SendOptions, SoundName } from "@party/ui";
import type { PuffView, ViewAnswer, ViewPlayer } from "../rules";

export function playerOf(view: PuffView, id: string | null): ViewPlayer | undefined {
  return id === null ? undefined : view.players.find((p) => p.id === id);
}

/** Turns until `id` is up, going round the connected players: 0 is now, null is never (offline or watching). */
export function turnsUntil(view: PuffView, id: string): number | null {
  const start = view.holderId === null ? -1 : view.order.indexOf(view.holderId);
  if (start < 0) return null;
  let turns = 0;
  for (let i = 0; i < view.order.length; i++) {
    const at = view.order[(start + i) % view.order.length]!;
    if (at === id) return i === 0 || playerOf(view, id)?.connected ? turns : null;
    if (i === 0 || playerOf(view, at)?.connected) turns++;
  }
  return null;
}

/** The phone's headline: who has the puffer, and when you're up. `me` is null for someone watching. */
export function whoLine(view: PuffView, me: string | null): { title: string; sub: string } {
  const name = playerOf(view, view.holderId)?.name ?? "Nobody";
  const mine = me !== null && view.holderId === me;
  if (view.phase === "ready") return { title: mine ? "You start!" : `${name} starts`, sub: me === null ? "" : "Get one ready." };
  if (mine) return { title: "Your turn!", sub: "Say one and pass it on." };
  const turns = me === null ? null : turnsUntil(view, me);
  return { title: `${name} has it`, sub: turns === null ? "" : turns === 1 ? "You're next!" : `You're up in ${turns} turns.` };
}

/** What the player holding the puffer needs to know about their last try, if it didn't work out. */
export function turnNote(view: PuffView, me: string): string | null {
  if (view.holderId !== me) return null;
  const r = view.you?.refused;
  if (r) {
    if (r.struck) return `“${r.match}” was voted out this round.`;
    return cardKey(r.text) === cardKey(r.match) ? `“${r.text}” was already said.` : `“${r.text}” is too close to “${r.match}”.`;
  }
  const last = view.answers.filter((a) => a.playerId === me).at(-1);
  return last?.struck ? `Nobody bought “${last.text}”. Try another!` : null;
}

/** The answers `me` can vote on, newest first. */
export function votable(view: PuffView, me: string): ViewAnswer[] {
  return view.answers.filter((a) => a.open && a.playerId !== me).reverse();
}

export function spikedLine(view: PuffView, me: string | null): string {
  const id = view.result?.spikedId ?? null;
  if (id === null) return "It hit nobody!";
  return id === me ? "You got spiked!" : `${playerOf(view, id)?.name ?? "Someone"} got spiked!`;
}

/** Something that happened to an answer, shown big on the TV for a moment. */
export interface Moment {
  kind: "said" | "deep" | "nope";
  answer: ViewAnswer;
}

/** What changed in the answers from one view to the next. A nope beats a deep cut beats a new answer. */
export function momentOf(prev: PuffView, next: PuffView): Moment | null {
  if (next.round !== prev.round || next.phase !== "puffing") return null;
  const before = new Map(prev.answers.map((a) => [a.id, a]));
  const find = (test: (a: ViewAnswer, was: ViewAnswer | undefined) => boolean) => next.answers.filter((a) => test(a, before.get(a.id))).at(-1);
  const nope = find((a, was) => a.struck && !was?.struck);
  if (nope) return { kind: "nope", answer: nope };
  const deep = find((a, was) => a.deep && !was?.deep);
  if (deep) return { kind: "deep", answer: deep };
  const said = find((_, was) => was === undefined);
  return said ? { kind: "said", answer: said } : null;
}

const MOMENT_SOUND: Record<Moment["kind"], SoundName> = { said: "card", deep: "correct", nope: "turnEnd" };

/** Nothing plays when the puffer grows: a sound there would help time the fuse (spec §5). */
export function soundCues(prev: PuffView, next: PuffView): SoundName[] {
  if (next.phase !== prev.phase && next.phase === "pop") return ["pop"];
  if (next.phase !== prev.phase && next.phase === "podium") return ["fanfare"];
  const moment = momentOf(prev, next);
  return moment ? [MOMENT_SOUND[moment.kind]] : [];
}

/** Where player `i` of `n` sits on a ring of radius 1: the first at the top, then clockwise. */
export function ringSpot(i: number, n: number): { x: number; y: number } {
  const angle = (i / Math.max(1, n)) * 2 * Math.PI - Math.PI / 2;
  return { x: Math.cos(angle), y: Math.sin(angle) };
}

const isView = (v: unknown): v is PuffView => typeof v === "object" && v !== null && "phase" in v && Array.isArray((v as PuffView).answers);

/**
 * An answer typed during a dropped connection may wait for the reconnect (the puffer stays 3 s), but only
 * goes out if the first fresh view is still the same turn. Otherwise it would land on a later one.
 */
export function answerSend({ turn }: PuffView): SendOptions {
  return { keepMs: 10_000, stillValid: (v) => isView(v) && v.phase === "puffing" && v.turn === turn };
}

export function voteSend(answerId: string): SendOptions {
  return { keepMs: 5_000, stillValid: (v) => isView(v) && v.answers.some((a) => a.id === answerId && a.open) };
}
