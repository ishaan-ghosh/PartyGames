import { useLayoutEffect, useRef, type ReactNode } from "react";

/** Smallest scale tried. Below this the text would be unreadable across a room anyway. */
const MIN = 0.4;

/**
 * Shrinks its content just enough to fit the height it is given, so a TV shows every answer and every
 * place however many people play. The parent must give it a definite height.
 */
export function Fit({ children, className = "" }: { children: ReactNode; className?: string }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  // Runs after every render: the content changes with the view, and an already fitting one costs one measurement.
  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const fits = (scale: number) => {
      i.style.zoom = String(scale);
      return i.getBoundingClientRect().height <= o.clientHeight + 1;
    };
    const fit = () => {
      if (fits(1)) return;
      let [low, high] = [MIN, 1];
      for (let n = 0; n < 7; n++) {
        const mid = (low + high) / 2;
        if (fits(mid)) low = mid;
        else high = mid;
      }
      fits(low);
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(o);
    let live = true;
    void document.fonts?.ready.then(() => live && fit());
    return () => {
      live = false;
      watch.disconnect();
    };
  });
  return (
    <div ref={outer} className={`fmi-fit ${className}`}>
      <div ref={inner} className="fmi-fit-in">{children}</div>
    </div>
  );
}
