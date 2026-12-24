import { z } from "zod";
import type { FillAction } from "./types";

/** Answer ids are reveal positions: at most 11 answers (12 players minus the judge), so "0".."10". */
const AnswerId = z.string().regex(/^\d{1,2}$/);
/** Card ids are indices into the kept answers: at most 1,272 (spec §2 Cards), so up to 4 digits. */
const CardId = z.string().regex(/^\d{1,4}$/);
/** The raw write-in is capped generously here; the rules clean it and enforce 1–80 code points. */
const Entry = z.union([z.strictObject({ card: CardId }), z.strictObject({ writeIn: z.string().max(400) })]);

const Action = z.discriminatedUnion("t", [
  z.object({ t: z.literal("play"), answers: z.array(Entry).min(1).max(3) }),
  z.object({ t: z.literal("reveal") }),
  z.object({ t: z.literal("bet"), answerId: AnswerId }),
  z.object({ t: z.literal("pick"), answerId: AnswerId }),
]);

export function parseAction(input: unknown): FillAction | null {
  const r = Action.safeParse(input);
  return r.success ? (r.data as FillAction) : null;
}
