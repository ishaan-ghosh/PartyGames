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
  Screen: FillScreen,
  Phone: FillPhone,
  Settings: FillSettingsForm,
  LobbySummary: FillLobbySummary,
};
