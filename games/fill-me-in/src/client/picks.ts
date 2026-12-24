import { cleanText, codePoints } from "@party/shared";
import { WRITE_IN_MAX } from "../rules/constants";
import type { FillAction, PlayEntry } from "../rules/types";

/** One filled blank on the player's phone: a hand card or a write-in. Array position is the blank. */
export type Chosen = { kind: "card"; id: string; text: string } | { kind: "writeIn"; text: string };

export type PlayAction = Extract<FillAction, { t: "play" }>;

/** A play has one entry per blank, and one entry for a prompt with no blank. */
export function slotCount(blanks: number): number {
  return Math.max(1, blanks);
}

/** The 1-based number shown on a picked card, or null when it isn't picked. */
export function pickNumber(picks: readonly Chosen[], cardId: string): number | null {
  const i = picks.findIndex((p) => p.kind === "card" && p.id === cardId);
  return i < 0 ? null : i + 1;
}

/** Write-ins left to spend after the ones already picked. */
export function writeInsAvailable(picks: readonly Chosen[], writeInsLeft: number): number {
  return Math.max(0, writeInsLeft - picks.filter((p) => p.kind === "writeIn").length);
}

/**
 * Taps a hand card. A picked card is removed (later picks move up). On a one-slot prompt another
 * card replaces the pick, so a wrong tap costs one tap. Otherwise a full set of picks is returned
 * unchanged (same reference).
 */
export function toggleCard(picks: Chosen[], card: { id: string; text: string }, blanks: number): Chosen[] {
  if (pickNumber(picks, card.id) !== null) return picks.filter((p) => !(p.kind === "card" && p.id === card.id));
  const entry: Chosen = { kind: "card", id: card.id, text: card.text };
  const slots = slotCount(blanks);
  if (slots === 1) return [entry];
  if (picks.length >= slots) return picks;
  return [...picks, entry];
}

/** Whether another write-in fits: a free blank (or a replaceable single slot) and budget left. */
export function canAddWriteIn(picks: readonly Chosen[], blanks: number, writeInsLeft: number): boolean {
  const slots = slotCount(blanks);
  const base = slots === 1 ? [] : picks;
  return base.length < slots && writeInsAvailable(base, writeInsLeft) > 0;
}

/** Adds an already-cleaned write-in as the next pick; returns `picks` itself when it doesn't fit. */
export function addWriteIn(picks: Chosen[], text: string, blanks: number, writeInsLeft: number): Chosen[] {
  if (!canAddWriteIn(picks, blanks, writeInsLeft)) return picks;
  const entry: Chosen = { kind: "writeIn", text };
  return slotCount(blanks) === 1 ? [entry] : [...picks, entry];
}

export function removePick(picks: Chosen[], index: number): Chosen[] {
  if (index < 0 || index >= picks.length) return picks;
  return picks.filter((_, i) => i !== index);
}

/**
 * Checks write-in text the way the server will (spec §6): clean it, then 1–80 code points. The
 * server cleans again and is the authority.
 */
export function cleanWriteIn(raw: string): { ok: true; text: string } | { ok: false; reason: "empty" | "long" } {
  const text = cleanText(raw);
  if (text === "") return { ok: false, reason: "empty" };
  if (codePoints(text) > WRITE_IN_MAX) return { ok: false, reason: "long" };
  return { ok: true, text };
}

/** The picks as one text per blank ("" while unfilled), to show them inside the prompt. */
export function previewParts(picks: readonly Chosen[], blanks: number): string[] {
  return Array.from({ length: slotCount(blanks) }, (_, i) => picks[i]?.text ?? "");
}

/** The play to send once every blank is filled, else null. */
export function playAction(picks: readonly Chosen[], blanks: number): PlayAction | null {
  if (picks.length !== slotCount(blanks)) return null;
  const answers: PlayEntry[] = picks.map((p) => (p.kind === "card" ? { card: p.id } : { writeIn: p.text }));
  return { t: "play", answers };
}
