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
  Screen: LoftyScreen,
  Phone: LoftyPhone,
  Settings: LoftySettingsForm,
};
