import { useEffect, useId, useRef, type CSSProperties } from "react";
import type { Stage } from "../rules";
import { reducedMotion } from "./motion";

/*
 * Our own pufferfish, drawn for this game: a round teal fish with a curl of fin on its head, stubby paddle
 * fins and heavy worried brows, that blushes through violet and pink to hot red as it swells. Everything
 * it does follows from the puff stage alone, so it can't hint at anything the stage doesn't say.
 */

/** Per stage: body radius and spike length, in viewBox units (the box is 400 wide). */
const SIZE: Record<Stage, { r: number; spike: number }> = {
  0: { r: 62, spike: 5 },
  1: { r: 80, spike: 13 },
  2: { r: 99, spike: 22 },
  3: { r: 118, spike: 33 },
  4: { r: 136, spike: 46 },
};
const SPIKES = Array.from({ length: 20 }, (_, i) => i * 18 + 9);
/** A spike pointing up from the origin, 40 long. */
const SPIKE = "M-11 6 C-7 -10 -3 -28 0 -40 C3 -28 7 -10 11 6 Z";

const MOUTHS: Record<Stage, string> = {
  0: "M-13 1 Q-6 7 0 2 Q6 -3 13 3",
  1: "M-10 4 Q0 -4 10 4",
  2: "M-8 2 A8 8 0 1 0 8 2 A8 8 0 1 0 -8 2 Z",
  3: "M-11 2 A11 9 0 1 0 11 2 A11 9 0 1 0 -11 2 Z",
  4: "M-19 -5 Q0 -11 19 -5 L17 9 Q0 14 -17 9 Z",
};

/** Not swelling: "spent" is the deflated fish left after a pop, "happy" the relieved one at the end of the game. */
type Mood = "spent" | "happy";

/** The same angle as `deg`, written as the one closest to the last, so CSS turns the short way round. */
function useShortWay(deg: number): number {
  const last = useRef(deg);
  last.current += ((((deg - last.current) % 360) + 540) % 360) - 180;
  return last.current;
}

/**
 * `facing` is the direction it looks in: a vector up to 1 long, y down; (0, 0) looks straight out.
 * Each change of `sighs` makes it breathe out once.
 */
export function Puffer({ stage, facing = { x: 0, y: 0 }, mood, sighs = 0 }: {
  stage: Stage;
  facing?: { x: number; y: number };
  mood?: Mood;
  sighs?: number;
}) {
  const { r, spike } = SIZE[stage];
  const skin = useId();
  const lung = useRef<SVGGElement>(null);
  const breaths = useRef(sighs);
  useEffect(() => {
    if (sighs !== breaths.current && !reducedMotion()) {
      lung.current?.animate?.([{ transform: "scale(1)" }, { transform: "scale(0.8, 0.86)", offset: 0.35 }, { transform: "scale(1)" }], { duration: 900, easing: "ease-in-out" });
    }
    breaths.current = sighs;
  }, [sighs]);

  const away = useShortWay((Math.atan2(facing.y, facing.x || 0.001) * 180) / Math.PI);
  const k = r / 100;
  const look = { x: facing.x * r * 0.42, y: facing.y * r * 0.34 };
  const px = (n: number) => `${Math.round(n * 10) / 10}px`;
  const move = (x: number, y: number, scale = 1): CSSProperties => ({ transform: `translate(${px(x)}, ${px(y)}) scale(${Math.round(scale * 1000) / 1000})` });
  const spent = mood === "spent";

  return (
    <svg className="pu-puffer" viewBox="-200 -200 400 400" data-stage={stage} data-mood={mood ?? stage} role="img" aria-label={spent ? "A popped pufferfish" : "A pufferfish"}>
      <defs>
        <radialGradient id={skin} cx="38%" cy="30%" r="78%">
          <stop offset="0" className="pu-skin-light" />
          <stop offset="0.62" className="pu-skin-mid" />
          <stop offset="1" className="pu-skin-dark" />
        </radialGradient>
      </defs>
      <g className="pu-wobble">
        <g ref={lung}>
          {/* The tail trails behind, opposite to where it looks. */}
          <g className="pu-ease" style={{ transform: `rotate(${Math.round(away)}deg)` }}>
            <g className="pu-ease" style={move(-r * 0.94, 0, 0.55 + k * 0.45)}>
              <path className="pu-fin" d="M8 0 C-14 -10 -30 -40 -52 -38 C-46 -20 -42 -10 -36 0 C-42 10 -46 20 -52 38 C-30 40 -14 10 8 0 Z" />
              <path className="pu-fin-line" d="M-8 -6 Q-26 -16 -42 -28 M-10 0 H-34 M-8 6 Q-26 16 -42 28" />
            </g>
          </g>

          {!spent && (
            <g className="pu-spikes">
              {SPIKES.map((deg) => (
                <g key={deg} transform={`rotate(${deg})`}>
                  <path className="pu-spike pu-ease" d={SPIKE} style={{ transform: `translateY(${px(-r + 3)}) scale(${Math.round((0.5 + spike / 70) * 100) / 100}, ${Math.round((spike / 40) * 100) / 100})` }} />
                </g>
              ))}
            </g>
          )}

          {/* The curl on its head. */}
          <g className="pu-ease" style={move(-r * 0.06, -r * 0.94, 0.6 + k * 0.4)}>
            <path className="pu-fin" d="M-16 10 C-20 -14 -8 -36 14 -36 C30 -36 34 -18 22 -13 C14 -10 9 -17 14 -22 C2 -20 0 -4 14 10 Z" />
          </g>

          <circle className="pu-ease" r="100" fill={`url(#${skin})`} style={move(0, 0, k)} />
          <g className="pu-ease" style={move(look.x * 0.35, look.y * 0.35, k)}>
            <path className="pu-belly" d="M-90 34 C-56 -4 56 -4 90 34 C78 72 42 96 0 96 C-42 96 -78 72 -90 34 Z" />
            <path className="pu-belly-line" d="M-56 66 Q0 84 56 66 M-34 81 Q0 91 34 81" />
            <circle className="pu-spot" cx="-58" cy="-42" r="9" />
            <circle className="pu-spot" cx="-38" cy="-66" r="6" />
            <circle className="pu-spot" cx="60" cy="-46" r="7" />
            <circle className="pu-spot" cx="42" cy="-70" r="10" />
          </g>

          {[-1, 1].map((side) => (
            <g key={side} className="pu-ease" style={move(side * r * 0.95, r * 0.22, 0.6 + k * 0.4)}>
              <g transform={`scale(${side} 1)`}>
                <g className="pu-flap">
                  <path className="pu-fin" d="M-6 -13 C12 -24 36 -18 38 -2 C39 12 16 20 -6 12 Z" />
                  <path className="pu-fin-line" d="M8 -9 Q20 -10 29 -5 M8 3 Q20 4 28 4" />
                </g>
              </g>
            </g>
          ))}

          <Face stage={stage} mood={mood} look={look} facing={facing} k={k} move={move} />
        </g>
      </g>
    </svg>
  );
}

function Face({ stage, mood, look, facing, k, move }: {
  stage: Stage;
  mood: Mood | undefined;
  look: { x: number; y: number };
  facing: { x: number; y: number };
  k: number;
  move: (x: number, y: number, scale?: number) => CSSProperties;
}) {
  // The face grows more slowly than the body, so a swollen fish looks swollen rather than just closer.
  const scale = 0.62 + k * 0.36;
  const spent = mood === "spent";
  const happy = mood === "happy";
  return (
    <g className="pu-ease" style={move(look.x, look.y - 6 * k, scale)}>
      <ellipse className="pu-cheek" cx="-50" cy="26" rx={12 + stage * 3} ry={8 + stage * 2} />
      <ellipse className="pu-cheek" cx="50" cy="26" rx={12 + stage * 3} ry={8 + stage * 2} />
      {[-1, 1].map((side) => (
        <g key={side} transform={`translate(${side * 27} -6)`}>
          {spent ? (
            <path className="pu-line" d="M-12 -4 L12 8 M12 -4 L-12 8" />
          ) : (
            <>
              <ellipse className="pu-eye" rx={18} ry={20 + stage * 1.5} />
              <g className="pu-ease" style={move(facing.x * 8, facing.y * 9 + 2, 1 - stage * 0.1)}>
                <circle className="pu-pupil" r="10" />
                <circle cx="-3.5" cy="-4" r="3.2" fill="#fff" />
              </g>
            </>
          )}
          {/* Brows up in the middle: worried, and more so with each stage. */}
          <path className="pu-brow" d={happy ? `M${side * 14} -28 Q0 -36 ${side * -12} -29` : `M${side * 17} ${-22 - stage} Q${side * 4} ${-33 - stage * 2} ${side * -11} ${-34 - stage * 3}`} />
        </g>
      ))}
      <g transform="translate(0 38)">
        {spent ? (
          <path className="pu-line" d="M-14 4 Q-7 -4 0 3 Q7 10 14 2" />
        ) : happy ? (
          <path className="pu-mouth" d="M-17 -5 Q0 1 17 -5 Q12 15 0 15 Q-12 15 -17 -5 Z" />
        ) : (
          <>
            <path className={stage < 2 ? "pu-line" : "pu-mouth"} d={MOUTHS[stage]} />
            {stage === 4 && <path className="pu-teeth" d="M-17 1 Q0 -3 17 1 M-9 -7 V10 M0 -8 V12 M9 -7 V10" />}
          </>
        )}
      </g>
      {spent && (
        <g transform="translate(34 -46) rotate(28)">
          <rect className="pu-plaster" x="-20" y="-8" width="40" height="16" rx="8" />
          <rect className="pu-plaster-pad" x="-7" y="-8" width="14" height="16" />
        </g>
      )}
      {!spent && stage >= 2 && <path className="pu-sweat" d="M66 -34 C72 -24 75 -20 75 -14 A9 9 0 0 1 57 -14 C57 -20 60 -24 66 -34 Z" />}
      {!spent && stage >= 3 && <path className="pu-sweat pu-sweat-2" d="M-66 -26 C-60 -16 -57 -12 -57 -6 A9 9 0 0 1 -75 -6 C-75 -12 -72 -16 -66 -26 Z" />}
    </g>
  );
}

const SHARDS = Array.from({ length: 22 }, (_, i) => ({ deg: i * (360 / 22), far: i % 2 === 0 }));

/** The pop: a starburst and spikes flying out, over in under a second. With reduced motion it only fades. */
export function PopBurst() {
  return (
    <svg className="pu-burst" viewBox="-200 -200 400 400" aria-hidden>
      <path className="pu-burst-star" d={starPath(14, 150, 88)} />
      <path className="pu-burst-star pu-burst-core" d={starPath(14, 104, 62)} />
      {SHARDS.map(({ deg, far }) => (
        <g key={deg} transform={`rotate(${Math.round(deg)})`}>
          <path className={`pu-shard ${far ? "pu-shard-far" : ""}`} d={SPIKE} />
        </g>
      ))}
    </svg>
  );
}

function starPath(points: number, outer: number, inner: number): string {
  const at = (i: number) => {
    const angle = (i * Math.PI) / points;
    const r = i % 2 === 0 ? outer * (i % 4 === 0 ? 1 : 0.86) : inner;
    return `${(Math.sin(angle) * r).toFixed(1)} ${(-Math.cos(angle) * r).toFixed(1)}`;
  };
  return `M${Array.from({ length: points * 2 }, (_, i) => at(i)).join(" L")} Z`;
}
