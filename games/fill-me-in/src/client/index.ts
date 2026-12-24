import "./fill.css";
import type { ClientGame } from "@party/ui";
import { fillMeIn } from "../rules";
import { FillLobbySummary } from "./FillLobbySummary";
import { FillPhone } from "./FillPhone";
import { FillScreen } from "./FillScreen";
import { FillSettingsForm } from "./FillSettingsForm";

export const fillClient: ClientGame = {
  id: fillMeIn.id,
  meta: fillMeIn.meta,
  emoji: "✍️",
  howTo: [
    "One player judges. Everyone else fills the blank with a card, or writes their own.",
    "As the answers appear, bet on the one you think the judge will pick.",
    "The winning answer scores 3. Every right bet scores 1.",
  ],
  Screen: FillScreen,
  Phone: FillPhone,
  Settings: FillSettingsForm,
  LobbySummary: FillLobbySummary,
};
