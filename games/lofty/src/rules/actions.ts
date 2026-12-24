import { z } from "zod";
import { SPACES } from "./board";
import { MAX_COINS } from "./constants";
import type { LoftyAction } from "./types";

const SpaceId = z.int().min(0).max(SPACES - 1);
const Coins = z.int().min(0).max(MAX_COINS);
/** Which islands a side hands over: at most all 18, each once. */
const Islands = z.array(SpaceId).max(18).refine((xs) => new Set(xs).size === xs.length);
const DealId = z.int().min(0);

const Action = z.discriminatedUnion("t", [
  z.object({ t: z.literal("roll") }),
  z.object({ t: z.literal("move"), to: SpaceId }),
  z.object({ t: z.literal("storm"), space: SpaceId }),
  z.object({ t: z.literal("buy") }),
  z.object({ t: z.literal("pass") }),
  z.object({ t: z.literal("bid"), lot: SpaceId, amount: Coins }),
  z.object({ t: z.literal("build"), space: SpaceId }),
  z.object({ t: z.literal("done") }),
  z.object({ t: z.literal("offer"), to: z.string().min(1).max(64), giveSpaces: Islands, giveCoins: Coins, getSpaces: Islands, getCoins: Coins }),
  z.object({ t: z.literal("accept"), id: DealId }),
  z.object({ t: z.literal("decline"), id: DealId }),
  z.object({ t: z.literal("cancel") }),
]);

/** Checks shapes and ranges only; whether an action is allowed now is up to the rules. */
export function parseAction(input: unknown): LoftyAction | null {
  const r = Action.safeParse(input);
  return r.success ? r.data : null;
}
