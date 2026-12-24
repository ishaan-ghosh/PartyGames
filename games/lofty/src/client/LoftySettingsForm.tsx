import type { SettingsFormProps } from "@party/ui";
import { ROUND_CHOICES } from "../rules/constants";
import { parseSettings } from "../rules/settings";
import type { LoftySettings, Pace } from "../rules/types";

const PACE_TEXT: Record<Pace, string> = { relaxed: "Relaxed", quick: "Quick (half the thinking time)" };

export function LoftySettingsForm({ settings, onChange, disabled }: SettingsFormProps<LoftySettings>) {
  const s = parseSettings(settings);
  return (
    <div className="lf-settings" data-testid="lofty-settings">
      <label>
        Rounds
        <select data-testid="lofty-rounds" value={s.rounds} disabled={disabled} onChange={(e) => onChange(parseSettings({ rounds: Number(e.target.value) }, s))}>
          {ROUND_CHOICES.map((n) => <option key={n} value={n}>{n} rounds</option>)}
        </select>
      </label>
      <label>
        Pace
        <select data-testid="lofty-pace" value={s.pace} disabled={disabled} onChange={(e) => onChange(parseSettings({ pace: e.target.value }, s))}>
          {(Object.keys(PACE_TEXT) as Pace[]).map((k) => <option key={k} value={k}>{PACE_TEXT[k]}</option>)}
        </select>
      </label>
    </div>
  );
}
