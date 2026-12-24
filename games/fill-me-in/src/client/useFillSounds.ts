import { playSound } from "@party/ui";
import { useEffect, useRef } from "react";
import type { FillView } from "../rules/types";
import { soundCues, soundSnap, timerFor } from "./phase";

/**
 * Card played, reveal pop, winner fanfare and the last-5-seconds tick (Doodle Dash's useDoodleSounds
 * does the same for its effects). Plays only when `enabled`; the platform mute applies on top.
 */
export function useFillSounds(view: FillView, enabled: boolean, serverNow: () => number): void {
  const prev = useRef(soundSnap(view));

  useEffect(() => {
    const next = soundSnap(view);
    if (enabled) for (const cue of soundCues(prev.current, next)) playSound(cue);
    // Updated even while disabled, so turning sound on doesn't replay what already happened.
    prev.current = next;
  }, [view, enabled]);

  const endsAt = timerFor(view)?.endsAt ?? null;
  useEffect(() => {
    if (!enabled || endsAt === null) return;
    let lastSecond = -1;
    const id = setInterval(() => {
      const left = Math.ceil((endsAt - serverNow()) / 1000);
      if (left > 0 && left <= 5 && left !== lastSecond) {
        lastSecond = left;
        playSound("tick");
      }
    }, 200);
    return () => clearInterval(id);
  }, [enabled, view.phase, endsAt, serverNow]);
}
