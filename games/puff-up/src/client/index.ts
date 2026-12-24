import "./puff.css";
import type { ClientGame } from "@party/ui";
import { puffUp } from "../rules";
import { PuffPhone } from "./PuffPhone";
import { PuffScreen } from "./PuffScreen";
import { PuffSettingsForm } from "./PuffSettingsForm";

export const puffClient: ClientGame = {
  id: puffUp.id,
  meta: puffUp.meta,
  emoji: "🐡",
  howTo: [
    "When the puffer faces you, type something that fits the category to pass it on.",
    "Everyone else judges: Nope sends the puffer back, Nice! can earn a bonus point.",
    "It swells as you play, and nobody knows when it will pop.",
    "Facing it at the pop costs 2 points. The highest score at the end wins.",
  ],
  Screen: PuffScreen,
  Phone: PuffPhone,
  Settings: PuffSettingsForm,
};
