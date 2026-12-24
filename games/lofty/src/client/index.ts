import "./lofty.css";
import type { ClientGame } from "@party/ui";
import { GAME_ID } from "../rules/constants";
import { lofty } from "../rules";
import { LoftyPhone } from "./LoftyPhone";
import { LoftyScreen } from "./LoftyScreen";
import { LoftySettingsForm } from "./LoftySettingsForm";

export const loftyClient: ClientGame = {
  id: GAME_ID,
  meta: lofty.meta,
  emoji: "🏝️",
  howTo: [
    "Roll, then choose: fly the first die, the second, or both together.",
    "Buy the islands you land on, or let everyone bid for them in secret.",
    "Light lanterns to raise your fees, and make deals on your phone at any time.",
    "Nobody is knocked out. The most valuable fleet of islands and coins wins.",
  ],
  Screen: LoftyScreen,
  Phone: LoftyPhone,
  Settings: LoftySettingsForm,
};
