import { hasWebGL } from "@party/ui";
import { Component, Suspense, lazy, useCallback, useEffect, useState, type ReactNode } from "react";
import type { LoftyView } from "../rules/types";
import { FlatBoard } from "./FlatBoard";

const Board3D = lazy(() => import("./Board3D"));
const REDUCED = "(prefers-reduced-motion: reduce)";
// Probed once: each probe creates a GL context, and browsers cap how many may exist.
let webgl: boolean | undefined;

/** Shows the flat board instead of a 3D one that failed to load or threw. */
class Fallback extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => window.matchMedia?.(REDUCED).matches ?? false);
  useEffect(() => {
    const query = window.matchMedia?.(REDUCED);
    if (!query) return;
    const update = () => setReduced(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

/**
 * The TV's board: 3D when the browser can, flat with reduced motion, without WebGL, while the 3D
 * chunk loads, and for good once anything goes wrong with it (a failed load, an error, a lost context).
 */
export function BoardStage({ view }: { view: LoftyView }) {
  const reduced = useReducedMotion();
  const [lost, setLost] = useState(false);
  const onLost = useCallback(() => setLost(true), []);
  const flat = <FlatBoard view={view} />;
  if (reduced || lost || !(webgl ??= hasWebGL())) return flat;
  return (
    <Fallback fallback={flat}>
      <Suspense fallback={flat}>
        <Board3D view={view} onLost={onLost} />
      </Suspense>
    </Fallback>
  );
}
