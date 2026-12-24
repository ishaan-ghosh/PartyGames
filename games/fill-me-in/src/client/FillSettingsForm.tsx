import { Button, type SettingsFormProps } from "@party/ui";
import { useEffect, useState } from "react";
import { JUDGE_TURNS, PLAY_TIMES, WRITE_INS } from "../rules/constants";
import { parseSettings } from "../rules/settings";
import type { FillSettings } from "../rules/types";
import { chosenDeckNames, countText, deckCredits, pickOption, toggleDeck } from "./decks";
import { useDeckList } from "./useDeckList";

/** How long an unanswered change stays on screen. */
const DRAFT_MS = 3_000;

/**
 * The host's settings: which decks, and how long and how many. It sits in the TV host panel and the
 * phone host panel, so it is one column of full-width controls. The deck list comes from the public
 * API and can fail or go stale; the form copes (spec §3, Review Focus 5) and never blocks the lobby.
 */
export function FillSettingsForm({ settings, onChange, disabled }: SettingsFormProps<FillSettings>) {
  const server = parseSettings(settings);
  // What was tapped but not echoed back yet. Each change sends the whole settings, so a quick second
  // tap must build on the first one, not on the server's last word.
  const [draft, setDraft] = useState<FillSettings | null>(null);
  const echoed = draft !== null && JSON.stringify(draft) === JSON.stringify(server);
  useEffect(() => {
    if (!draft) return;
    if (echoed) return setDraft(null);
    const id = setTimeout(() => setDraft(null), DRAFT_MS); // refused or lost: show what the room has
    return () => clearTimeout(id);
  }, [draft, echoed]);
  const s = draft ?? server;
  const list = useDeckList();
  const set = (patch: Partial<FillSettings>) => {
    const next = parseSettings({ ...s, ...patch });
    setDraft(next);
    onChange(next);
  };
  const decks = list.decks;
  const allIds = decks ? decks.map((d) => d.id) : [];
  const chosen = chosenDeckNames(s.decks, decks);
  const credits = deckCredits(s.decks, decks);
  const empty = decks !== null && decks.length === 0;

  // One link, always present: small in the header, and the prominent one when the library is empty.
  const manage = (
    <a
      className={empty ? "btn btn-primary fmi-manage-big" : "fmi-manage"}
      data-testid="manage-decks"
      href="/decks"
      target="_blank"
      rel="noopener"
    >
      Manage decks
    </a>
  );

  return (
    <div className="fmi-settings" data-testid="fmi-settings">
      <div className="fmi-field">
        <div className="fmi-field-head">
          <span className="fmi-field-label" id="fmi-decks-label">Decks</span>
          <span className="fmi-deck-tools">
            <button type="button" data-testid="decks-all" aria-pressed={s.decks === "all"} disabled={disabled} onClick={() => set({ decks: "all" })}>
              All
            </button>
            <button type="button" data-testid="decks-none" aria-pressed={Array.isArray(s.decks) && s.decks.length === 0} disabled={disabled} onClick={() => set({ decks: [] })}>
              None
            </button>
            {!empty && manage}
          </span>
        </div>

        {list.status === "loading" && <p className="fmi-muted" role="status">Loading decks…</p>}

        {list.status === "failed" && (
          <div className="fmi-deck-error" role="status">
            <p data-testid="decks-error">Couldn't load decks.</p>
            <Button variant="secondary" data-testid="decks-retry" onClick={list.retry}>Retry</Button>
          </div>
        )}

        {empty && (
          <div className="fmi-deck-empty">
            <p data-testid="decks-empty">No decks yet.</p>
            {manage}
          </div>
        )}

        {decks && decks.length > 0 && (
          <div className="fmi-decks" role="group" aria-labelledby="fmi-decks-label">
            {decks.map((d) => {
              const on = s.decks === "all" || s.decks.includes(d.id);
              return (
                <button
                  key={d.id}
                  type="button"
                  className={`fmi-deck ${on ? "on" : ""}`}
                  data-testid="deck-option"
                  data-deck-id={d.id}
                  aria-pressed={on}
                  disabled={disabled}
                  onClick={() => set({ decks: toggleDeck(s.decks, d.id, allIds) })}
                >
                  <span className="fmi-deck-check" aria-hidden>{on ? "✓" : ""}</span>
                  <span className="fmi-deck-name">{d.name}</span>
                  <span className={`fmi-spice fmi-spice-${d.spice}`}>{d.spice}</span>
                  <span className="fmi-deck-counts">{countText(d.promptCount, "prompt")} · {countText(d.answerCount, "answer")}</span>
                </button>
              );
            })}
          </div>
        )}

        {credits.length > 0 && <p className="fmi-credits" data-testid="deck-credits">Cards: {credits.join(" · ")}</p>}
        {chosen.kind === "list" && chosen.missing > 0 && (
          <p className="fmi-muted">{countText(chosen.missing, "chosen deck")} no longer {chosen.missing === 1 ? "exists" : "exist"} and will be skipped.</p>
        )}
        {Array.isArray(s.decks) && s.decks.length === 0 && <p className="fmi-muted">Pick at least one deck to start.</p>}
      </div>

      <label>
        Judge turns each
        <select data-testid="judge-turns" value={s.judgeTurns} disabled={disabled} onChange={(e) => set({ judgeTurns: pickOption(JUDGE_TURNS, e.target.value, s.judgeTurns) })}>
          {JUDGE_TURNS.map((n) => <option key={n} value={n}>{countText(n, "turn")}</option>)}
        </select>
      </label>
      <label>
        Play time
        <select data-testid="play-time" value={s.playTime} disabled={disabled} onChange={(e) => set({ playTime: pickOption(PLAY_TIMES, e.target.value, s.playTime) })}>
          {PLAY_TIMES.map((n) => <option key={n} value={n}>{n} seconds</option>)}
        </select>
      </label>
      <label>
        Write-ins each
        <select data-testid="write-ins" value={s.writeIns} disabled={disabled} onChange={(e) => set({ writeIns: pickOption(WRITE_INS, e.target.value, s.writeIns) })}>
          {WRITE_INS.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
    </div>
  );
}
