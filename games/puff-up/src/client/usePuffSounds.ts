import { playSound } from "@party/ui";
import { useEffect, useRef } from "react";
import type { PuffView } from "../rules";
import { soundCues } from "./model";

/** Plays what changed since the last view, when `enabled`; the platform mute applies on top. */
export function usePuffSounds(view: PuffView, enabled: boolean): void {
  const prev = useRef(view);
  useEffect(() => {
    if (enabled) for (const cue of soundCues(prev.current, view)) playSound(cue);
    // Updated even while disabled, so turning sound on doesn't replay what already happened.
    prev.current = view;
  }, [view, enabled]);
}
