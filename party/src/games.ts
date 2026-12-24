import { doodleDash } from "@party/doodle-dash/rules";
import { fillMeIn } from "@party/fill-me-in/rules";
import { lofty } from "@party/lofty/rules";
import { puffUp } from "@party/puff-up/rules";
import type { AnyGame } from "./room-core";

export const games: Record<string, AnyGame> = {
  [doodleDash.id]: doodleDash,
  [fillMeIn.id]: fillMeIn,
  [lofty.id]: lofty,
  [puffUp.id]: puffUp,
};
export const DEFAULT_GAME_ID = doodleDash.id;
