import type { SettingsFormProps } from "@party/ui";
import { cleanText, codePoints } from "@party/shared";
import { useEffect, useRef, useState } from "react";
import type { Pack, Pops, PublicPuffSettings, PuffSettings, Speed } from "../rules";
import { CUSTOM_MAX, MAX_CUSTOM, PACKS, POPS, SPEEDS } from "../rules/constants";

type Settings = PuffSettings | PublicPuffSettings;
/** `addCustomCategories` appends to the room's list, for a host who can't see it (see parseSettings). */
type Patch = Partial<PuffSettings> & { addCustomCategories?: string[] };

const SPEED_NAMES: Record<Speed, string> = { chill: "Chill", normal: "Normal", frantic: "Frantic" };
const PACK_NAMES: Record<Pack, string> = { everyday: "Everyday", silly: "Silly", brainy: "Brainy" };

const splitLines = (text: string): string[] => text.split("\n").map((x) => x.trim()).filter(Boolean);

/**
 * The host's settings, in the TV and the phone lobby. A phone host edits the custom categories; a TV host
 * only gets their count (everyone can read the TV), so there they can be added or cleared but not shown.
 */
export function PuffSettingsForm({ settings, onChange, disabled }: SettingsFormProps<Settings>) {
  // Only what changed: the room keeps the rest. One tap can send twice (leaving the text field sends its
  // lines, then the button its setting), and the second must not carry the settings from before the first.
  const set = (patch: Patch) => onChange(patch as Settings);
  const custom = "customCategories" in settings ? settings.customCategories : null;
  const count = custom ? custom.length : (settings as PublicPuffSettings).customCategoryCount;
  const togglePack = (pack: Pack) => set({ packs: PACKS.filter((x) => (x === pack) !== settings.packs.includes(x)) });

  return (
    <div className="pu-settings" data-testid="pu-settings">
      <Choice<Pops> label="Pops" options={POPS} value={settings.pops} name={String} disabled={disabled} onPick={(pops) => set({ pops })} />
      <Choice<Speed> label="Fuse" options={SPEEDS} value={settings.speed} name={(x) => SPEED_NAMES[x]} disabled={disabled} onPick={(speed) => set({ speed })} />
      <div className="pu-field" role="group" aria-label="Categories">
        <span className="pu-field-label">Categories</span>
        <div className="pu-options">
          {PACKS.map((pack) => {
            const on = settings.packs.includes(pack);
            // Something has to be left to play: the last pack only goes if there are custom ones.
            const last = on && settings.packs.length === 1 && count === 0;
            return (
              <button key={pack} type="button" data-testid={`pack-${pack}`} aria-pressed={on} disabled={disabled || last} onClick={() => togglePack(pack)}>
                {PACK_NAMES[pack]}
              </button>
            );
          })}
        </div>
      </div>
      {custom ? (
        <CustomField lines={custom} disabled={disabled} onCommit={(customCategories) => set({ customCategories })} />
      ) : (
        <HiddenCustomField count={count} disabled={disabled} onAdd={(addCustomCategories) => set({ addCustomCategories })} onClear={() => set({ customCategories: [] })} />
      )}
    </div>
  );
}

function Choice<T extends string | number>({ label, options, value, name, disabled, onPick }: {
  label: string;
  options: readonly T[];
  value: T;
  name: (option: T) => string;
  disabled: boolean;
  onPick: (option: T) => void;
}) {
  return (
    <div className="pu-field">
      <span className="pu-field-label">{label}</span>
      <div className="pu-options" role="radiogroup" aria-label={label}>
        {options.map((x) => (
          <button key={x} type="button" role="radio" aria-checked={x === value} data-testid={`${label.toLowerCase()}-${x}`} disabled={disabled} onClick={() => onPick(x)}>
            {name(x)}
          </button>
        ))}
      </div>
    </div>
  );
}

const HINT = `one per line, up to ${MAX_CUSTOM}, ${CUSTOM_MAX} characters each`;

/** Counted as the room counts it (parseSettings), or it would warn about lines the room takes. */
const tooLong = (line: string): boolean => codePoints(cleanText(line)) > CUSTOM_MAX;

/** The room leaves these lines out, so say so while they can still be shortened. */
function TooLong({ text }: { text: string }) {
  const n = splitLines(text).filter(tooLong).length;
  if (n === 0) return null;
  return <span className="error" role="status" data-testid="custom-too-long">{n === 1 ? "One line is" : `${n} lines are`} over {CUSTOM_MAX} characters and won't be used.</span>;
}

/** A phone host's own list. It follows the room unless it's being edited, and is sent when the field is left. */
function CustomField({ lines, disabled, onCommit }: { lines: string[]; disabled: boolean; onCommit: (lines: string[]) => void }) {
  // What is being typed; null while it just shows the room's list.
  const [draft, setDraft] = useState<string | null>(null);
  const focused = useRef(false);
  const incoming = lines.join("\n");
  // Kept until the room answers, so a sent list doesn't flicker back to the old one. Unsent typing survives
  // a room update, and a reconnect (which disables the field, and that fires no blur).
  useEffect(() => {
    if (!focused.current) setDraft(null);
  }, [incoming]);
  useEffect(() => {
    if (disabled) focused.current = false;
  }, [disabled]);
  return (
    <label>
      Your own categories <span className="pu-hint">{HINT}</span>
      <textarea
        rows={3}
        data-testid="custom-categories"
        value={draft ?? incoming}
        disabled={disabled}
        placeholder={"Name something Dad says\nName a place we've been"}
        onFocus={() => {
          focused.current = true;
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          focused.current = false;
          if (draft !== null) onCommit(splitLines(draft));
        }}
      />
      <TooLong text={draft ?? incoming} />
    </label>
  );
}

function HiddenCustomField({ count, disabled, onAdd, onClear }: {
  count: number;
  disabled: boolean;
  onAdd: (lines: string[]) => void;
  onClear: () => void;
}) {
  const [text, setText] = useState("");
  return (
    <div className="pu-field">
      <label>
        Your own categories <span className="pu-hint" data-testid="custom-count">{count > 0 ? `${count} added, hidden on the TV` : HINT}</span>
        <textarea
          rows={2}
          data-testid="custom-categories"
          value={text}
          disabled={disabled}
          placeholder="Name something Dad says"
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            const lines = splitLines(text);
            if (lines.length > 0) onAdd(lines);
            // What the room won't take stays, to be shortened.
            setText(lines.filter(tooLong).join("\n"));
          }}
        />
        <TooLong text={text} />
      </label>
      {count > 0 && <button type="button" className="pu-clear" disabled={disabled} onClick={onClear}>Clear your categories</button>}
    </div>
  );
}
