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
  Screen: PuffScreen,
  Phone: PuffPhone,
  Settings: PuffSettingsForm,
};
