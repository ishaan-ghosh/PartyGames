import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { PuffView } from "../rules";
import { momentOf, type Moment } from "./model";

export const reducedMotion = (): boolean => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** The last thing that happened to an answer this round, with a key that is new each time. */
export function useMoment(view: PuffView): (Moment & { key: number }) | null {
  const prev = useRef(view);
  const [moment, setMoment] = useState<(Moment & { key: number }) | null>(null);
  useEffect(() => {
    const next = momentOf(prev.current, view);
    const ended = view.round !== prev.current.round || view.phase !== "puffing";
    prev.current = view;
    if (next) setMoment((m) => ({ ...next, key: (m?.key ?? 0) + 1 }));
    else if (ended) setMoment(null);
  }, [view]);
  return moment;
}

/** A finger rather than a mouse: typing needs an on-screen keyboard. */
export const touchFirst = (): boolean => window.matchMedia?.("(pointer: coarse)").matches ?? false;

export interface VisibleBox {
  top: number;
  height: number;
  /** An on-screen keyboard lies over the page, and over the shell's bottom buttons. */
  keyboard: boolean;
}

function measure(): VisibleBox {
  const vv = window.visualViewport;
  const layout = Math.max(window.innerHeight, document.documentElement.clientHeight);
  // Zoomed in, the visual viewport is a crop of the page rather than what the keyboard leaves of it.
  if (!vv || vv.scale > 1.05) return { top: 0, height: layout, keyboard: false };
  return { top: Math.max(0, vv.offsetTop), height: vv.height, keyboard: layout - (vv.offsetTop + vv.height) > 72 };
}

/**
 * The part of the page that isn't under the on-screen keyboard. iOS (and Android Chrome by default) lays
 * the keyboard over the page instead of resizing it, so CSS viewport units don't know about it.
 */
export function useVisibleBox(): VisibleBox {
  const [box, setBox] = useState(measure);
  useEffect(() => {
    const update = () =>
      setBox((old) => {
        const next = measure();
        return old.top === next.top && old.height === next.height && old.keyboard === next.keyboard ? old : next;
      });
    update();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  return box;
}

/** While `on`, shrinks an element's font (from its CSS size) until its content fits its height. */
export function useFitText(ref: RefObject<HTMLElement | null>, on: boolean): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.fontSize = "";
    if (!on) return;
    const full = parseFloat(getComputedStyle(el).fontSize);
    for (let scale = 1; scale > 0.35 && el.scrollHeight > el.clientHeight + 1; scale -= 0.06) el.style.fontSize = `${full * scale}px`;
  }, [ref, on]);
}
