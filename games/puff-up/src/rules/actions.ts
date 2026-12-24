import { z } from "zod";
import type { PuffAction } from "./types";

const Action = z.discriminatedUnion("t", [
  // Capped generously here; the rules clean the text and enforce 1–40 code points.
  z.object({ t: z.literal("answer"), text: z.string().max(200) }),
  z.object({ t: z.literal("vote"), answerId: z.string().regex(/^\d{1,6}$/), vote: z.enum(["nope", "nice"]) }),
]);

export function parseAction(input: unknown): PuffAction | null {
  const r = Action.safeParse(input);
  return r.success ? r.data : null;
}
