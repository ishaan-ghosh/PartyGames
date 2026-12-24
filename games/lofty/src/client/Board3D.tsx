import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  AdditiveBlending, BoxGeometry, ConeGeometry, CustomBlending, CylinderGeometry, IcosahedronGeometry, MathUtils, MeshBasicMaterial,
  MeshLambertMaterial, OctahedronGeometry, OneFactor, OneMinusSrcAlphaFactor, SphereGeometry, TorusGeometry, Vector3, type Group,
  type PerspectiveCamera, type Texture,
} from "three";
import { ARCHIPELAGOS, BOARD, SPACES, type SpecialKind } from "../rules/board";
import type { LoftyView, ViewPlayer } from "../rules/types";
import { LABEL_H, LABEL_W, badgeTexture, glowTexture, labelFontReady, labelTexture } from "./labels";
import { berths, plaqueNumber, playerOf } from "./model";
import { ringPoint } from "./ring";

/**
 * The TV's board in 3D: every shape is built here from three.js primitives. This file is its own lazy
 * chunk (BoardStage loads it), so the rest of the game never pulls in three.js. Geometries and
 * materials are shared, and the frame loops only write into objects made up front.
 */

// ── layout ───────────────────────────────────────────────────────────────

/** Board units to world units; depth is stretched because the camera looks down at an angle. */
const SCALE_X = 1 / 31.5;
const SCALE_Z = 1 / 25.3;
const flat = { x: 0, y: 0 };
function toWorld(u: number, out: Vector3): Vector3 {
  ringPoint(u, flat);
  return out.set(flat.x * SCALE_X, 0, flat.y * SCALE_Z);
}
const SPOTS = Array.from({ length: SPACES }, (_, i) => toWorld(i, new Vector3()));
const ORIGIN = new Vector3();

// ── shared shapes and materials ──────────────────────────────────────────

const G = {
  top: new CylinderGeometry(1.12, 1.02, 0.34, 9),
  soil: new CylinderGeometry(1.0, 0.78, 0.4, 9),
  rock: new ConeGeometry(0.8, 1.35, 7).rotateX(Math.PI),
  crag: new ConeGeometry(0.34, 0.8, 5).rotateX(Math.PI),
  rim: new TorusGeometry(1.14, 0.085, 6, 28).rotateX(Math.PI / 2),
  box: new BoxGeometry(1, 1, 1),
  ball: new SphereGeometry(1, 14, 10),
  lowBall: new IcosahedronGeometry(1, 1),
  dome: new SphereGeometry(1, 14, 8, 0, 2 * Math.PI, 0, Math.PI / 2),
  cone: new ConeGeometry(1, 1, 7),
  tent: new ConeGeometry(1, 1, 4),
  tube: new CylinderGeometry(1, 1, 1, 10),
  gem: new OctahedronGeometry(1, 0),
  hoop: new TorusGeometry(1, 0.1, 6, 28),
  swirl: new TorusGeometry(1, 0.12, 6, 24, 4.6).rotateX(Math.PI / 2),
};
const lambert = (color: string, flatShading = true) => new MeshLambertMaterial({ color, flatShading });
const M = {
  soil: lambert("#7a5a4c"),
  rock: lambert("#6d5f86"),
  rockDark: lambert("#544870"),
  wood: lambert("#8a5a3b"),
  dark: lambert("#3b2f4f"),
  white: lambert("#fff6ea", false),
  cream: lambert("#ffe9c9"),
  cloud: new MeshLambertMaterial({ color: "#ffffff", emissive: "#8fb4d8", emissiveIntensity: 0.35 }),
  leaf: lambert("#2f8a55"),
  leafLight: lambert("#7ed08f"),
  copper: lambert("#c96a35"),
  brick: lambert("#a34b3a"),
  pillow: lambert("#ffd3e4", false),
  pillowDeep: lambert("#ee7fae", false),
  water: new MeshLambertMaterial({ color: "#8df0f4", emissive: "#1e8b98", emissiveIntensity: 0.5 }),
  ice: new MeshLambertMaterial({ color: "#c8fbff", emissive: "#2aa7b8", emissiveIntensity: 0.45, flatShading: true }),
  ember: new MeshBasicMaterial({ color: "#ffb03a" }),
  canvas: lambert("#ff8a5c"),
  star: new MeshBasicMaterial({ color: "#ffe98a" }),
  dome: lambert("#c9bcff", false),
  lamp: new MeshBasicMaterial({ color: "#fff0a8" }),
  storm: lambert("#3a3160"),
  stormDark: lambert("#241d42"),
  bolt: new MeshBasicMaterial({ color: "#fff27a" }),
  stormSwirl: new MeshBasicMaterial({ color: "#a18cff", transparent: true, opacity: 0.75 }),
};
const tints = ARCHIPELAGOS.map((a) => lambert(a.color));
/** Player colors repeat across a game: one material each. */
const paints = new Map<string, MeshLambertMaterial>();
function paint(color: string): MeshLambertMaterial {
  let m = paints.get(color);
  if (!m) paints.set(color, (m = lambert(color, false)));
  return m;
}
let glow: Texture | undefined;
const glowMap = () => (glow ??= glowTexture());

type Vec = [number, number, number];
/**
 * Draw order. Signs go over the islands whatever is in front of them, then airships and the storm go
 * over the signs, then an airship's badge over its hull.
 */
const SIGNS = 10;
const FLYERS = 11;
const BADGES = 12;

/** One shared shape, placed. */
function P({ g, m, at = [0, 0, 0], s = 1, r = [0, 0, 0], order = 0 }: {
  g: keyof typeof G;
  m: MeshLambertMaterial | MeshBasicMaterial;
  at?: Vec;
  s?: number | Vec;
  r?: Vec;
  order?: number;
}) {
  return <mesh geometry={G[g]} material={m} position={at} scale={s} rotation={r} renderOrder={order} />;
}

// ── islands ──────────────────────────────────────────────────────────────

/** What grows or stands on an archipelago's islands. `k` is the island's place in it, so no two look alike. */
function Scenery({ archipelago, k }: { archipelago: number; k: number }) {
  const y = 0.17;
  switch (archipelago) {
    case 0: // Mosswick: firs and mossy boulders
      return (
        <>
          <P g="tube" m={M.wood} at={[-0.35, y + 0.15, -0.35]} s={[0.07, 0.3, 0.07]} />
          <P g="cone" m={M.leaf} at={[-0.35, y + 0.75, -0.35]} s={[0.38, 1.0, 0.38]} />
          <P g="cone" m={M.leafLight} at={[-0.35, y + 1.15, -0.35]} s={[0.26, 0.6, 0.26]} />
          {k > 0 && <P g="cone" m={M.leaf} at={[0.45, y + 0.4, -0.45]} s={[0.28, 0.8, 0.28]} />}
          <P g="lowBall" m={k === 2 ? M.leafLight : M.rock} at={[0.4, y + 0.12, 0.05]} s={k === 2 ? [0.42, 0.34, 0.38] : 0.24} />
        </>
      );
    case 1: // Copperkettle: boilers, chimneys and steam
      return (
        <>
          <P g="tube" m={M.copper} at={[-0.25, y + 0.3, -0.3]} s={[0.42, 0.6, 0.42]} />
          <P g="dome" m={M.copper} at={[-0.25, y + 0.6, -0.3]} s={[0.42, 0.34, 0.42]} />
          <P g="tube" m={M.brick} at={[0.42, y + 0.45, -0.35]} s={[0.14, 0.9 + k * 0.15, 0.14]} />
          <P g="ball" m={M.white} at={[0.48, y + 1.12 + k * 0.1, -0.35]} s={0.17} />
          <P g="ball" m={M.white} at={[0.64, y + 1.36 + k * 0.1, -0.4]} s={0.12} />
        </>
      );
    case 2: // Pillowreef: a heap of cushions
      return (
        <>
          <P g="ball" m={M.pillow} at={[-0.28, y + 0.18, -0.25]} s={[0.55, 0.22, 0.42]} />
          <P g="ball" m={M.pillowDeep} at={[0.3, y + 0.16, -0.35]} s={[0.48, 0.2, 0.4]} r={[0, 0.5, 0]} />
          <P g="ball" m={M.white} at={[-0.02, y + 0.44, -0.3]} s={[0.46, 0.2, 0.36]} r={[0, -0.4, 0.12]} />
          {k > 0 && <P g="ball" m={M.pillowDeep} at={[0.02, y + 0.7, -0.3]} s={[0.36, 0.17, 0.3]} r={[0, 0.3, -0.1]} />}
          {k > 1 && <P g="ball" m={M.pillow} at={[0.05, y + 0.92, -0.3]} s={[0.26, 0.14, 0.22]} />}
        </>
      );
    case 3: // Glasswater: a pool and ice crystals
      return (
        <>
          <P g="tube" m={M.water} at={[0.15, y + 0.02, 0.1]} s={[0.62, 0.05, 0.5]} />
          <P g="gem" m={M.ice} at={[-0.45, y + 0.5, -0.35]} s={[0.24, 0.72, 0.24]} r={[0, 0.3, 0.12]} />
          <P g="gem" m={M.ice} at={[-0.1, y + 0.36, -0.55]} s={[0.17, 0.5, 0.17]} r={[0, 0.8, -0.1]} />
          {k > 0 && <P g="gem" m={M.ice} at={[0.42, y + 0.3 + k * 0.12, -0.5]} s={[0.18, 0.4 + k * 0.18, 0.18]} r={[0, 0.2, -0.16]} />}
        </>
      );
    case 4: // Emberlight: tents around a fire
      return (
        <>
          <P g="tent" m={M.canvas} at={[-0.4, y + 0.36, -0.35]} s={[0.46, 0.75, 0.46]} r={[0, 0.5, 0]} />
          {k > 0 && <P g="tent" m={M.cream} at={[0.42, y + 0.3, -0.4]} s={[0.38, 0.62, 0.38]} r={[0, 0.2, 0]} />}
          <P g="cone" m={M.ember} at={[0.08, y + 0.22, 0.05]} s={[0.16, 0.44, 0.16]} />
          <P g="tube" m={M.wood} at={[0.08, y + 0.03, 0.05]} s={[0.22, 0.06, 0.22]} />
        </>
      );
    default: // Starfall: a stargazing dome and hanging stars
      return (
        <>
          <P g="tube" m={M.white} at={[-0.1, y + 0.18, -0.3]} s={[0.5, 0.36, 0.5]} />
          <P g="dome" m={M.dome} at={[-0.1, y + 0.36, -0.3]} s={[0.5, 0.5, 0.5]} />
          <P g="tube" m={M.dark} at={[0.08, y + 0.78, -0.1]} s={[0.08, 0.5, 0.08]} r={[0.7, 0, -0.4]} />
          <P g="gem" m={M.star} at={[0.62, y + 1.0, -0.2]} s={0.15 + k * 0.03} />
          {k > 0 && <P g="gem" m={M.star} at={[-0.7, y + 1.15, -0.1]} s={0.11} />}
          {k > 1 && <P g="gem" m={M.star} at={[0.25, y + 1.45, -0.4]} s={0.13} />}
        </>
      );
  }
}

function Base({ archipelago }: { archipelago: number | null }) {
  return (
    <>
      <P g="top" m={archipelago === null ? M.cream : tints[archipelago]!} />
      <P g="soil" m={M.soil} at={[0, -0.34, 0]} />
      <P g="rock" m={M.rock} at={[0, -1.15, 0]} />
      <P g="crag" m={M.rockDark} at={[0.45, -0.85, 0.3]} />
      <P g="crag" m={M.rockDark} at={[-0.5, -0.8, 0.15]} s={0.8} />
    </>
  );
}

function Landmark({ kind }: { kind: SpecialKind }) {
  switch (kind) {
    case "home": // a lighthouse and a jetty
      return (
        <>
          <P g="tube" m={M.white} at={[-0.25, 0.75, -0.3]} s={[0.26, 1.2, 0.26]} />
          <P g="tube" m={M.brick} at={[-0.25, 0.75, -0.3]} s={[0.275, 0.26, 0.275]} />
          <P g="ball" m={M.lamp} at={[-0.25, 1.47, -0.3]} s={0.2} />
          <P g="cone" m={M.brick} at={[-0.25, 1.75, -0.3]} s={[0.3, 0.3, 0.3]} />
          <P g="box" m={M.wood} at={[0.75, 0.2, 0.25]} s={[1.3, 0.08, 0.4]} />
          <P g="box" m={M.copper} at={[0.35, 0.4, -0.4]} s={[0.5, 0.42, 0.4]} />
        </>
      );
    case "gust": // a spiral of wind over a puff of cloud
      return (
        <>
          <P g="ball" m={M.white} at={[-0.3, 0.3, 0]} s={[0.42, 0.3, 0.36]} />
          <P g="ball" m={M.white} at={[0.32, 0.3, -0.1]} s={[0.46, 0.34, 0.38]} />
          <P g="swirl" m={M.white} at={[0, 0.72, 0]} s={0.36} />
          <P g="swirl" m={M.white} at={[0, 1.0, 0]} s={0.52} r={[0, 2, 0]} />
          <P g="swirl" m={M.white} at={[0, 1.3, 0]} s={0.7} r={[0, 4, 0]} />
        </>
      );
    case "skyport": // a landing pad and a windsock
      return (
        <>
          <P g="tube" m={M.dark} at={[0, 0.22, 0]} s={[0.86, 0.1, 0.86]} />
          <P g="hoop" m={M.lamp} at={[0, 0.29, 0]} s={[0.6, 0.6, 0.6]} r={[Math.PI / 2, 0, 0]} />
          <P g="tube" m={M.white} at={[-0.75, 0.7, -0.4]} s={[0.05, 1.1, 0.05]} />
          <P g="cone" m={M.canvas} at={[-0.45, 1.2, -0.4]} s={[0.16, 0.62, 0.16]} r={[0, 0, -Math.PI / 2 - 0.15]} />
        </>
      );
    case "market": // a striped stall hung with lanterns
      return (
        <>
          <P g="box" m={M.wood} at={[0, 0.42, -0.1]} s={[1.2, 0.5, 0.6]} />
          {[-0.45, -0.15, 0.15, 0.45].map((x, i) => (
            <P key={x} g="box" m={i % 2 === 0 ? M.canvas : M.white} at={[x, 1.06, 0]} s={[0.3, 0.09, 0.95]} r={[0.28, 0, 0]} />
          ))}
          {[-0.45, 0, 0.45].map((x) => <P key={x} g="ball" m={M.lamp} at={[x, 0.82, 0.42]} s={0.12} />)}
        </>
      );
    case "eye": // a dark ring around a violet eye
      return (
        <>
          <P g="hoop" m={M.stormDark} at={[0, 0.95, 0]} s={0.72} />
          <P g="hoop" m={M.storm} at={[0, 0.95, 0]} s={0.52} r={[0, 0.5, 0]} />
          <P g="ball" m={M.stormSwirl} at={[0, 0.95, 0]} s={0.34} />
          <P g="tube" m={M.dark} at={[0, 0.22, 0]} s={[0.4, 0.2, 0.4]} />
        </>
      );
  }
}

/** Texture from `make`, remade when `key` changes; the old one is freed. */
function useTexture(key: string, make: () => Texture): Texture {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const t = useMemo(make, [key]);
  useEffect(() => () => t.dispose(), [t]);
  return t;
}

const LABEL_SIZE: Vec = [3.35, (3.35 * LABEL_H) / LABEL_W, 1];

const Spot = memo(function Spot({ space, number, owner, lanterns, fonts }: {
  space: number;
  number: string;
  /** "color|emoji" of the owner, or "". */
  owner: string;
  lanterns: number;
  fonts: boolean;
}) {
  const here = BOARD[space]!;
  const archipelago = here.kind === "island" ? here.archipelago : null;
  const color = archipelago === null ? "#fff6ea" : ARCHIPELAGOS[archipelago]!.color;
  const [ownerColor = "", emoji = ""] = owner.split("|");
  const label = useTexture(`${number}|${owner}|${fonts}`, () =>
    labelTexture({ name: here.name, number, color, owner: owner ? { color: ownerColor, emoji } : null }),
  );
  const flag = owner ? paint(ownerColor) : null;
  return (
    <>
      <Base archipelago={archipelago} />
      {here.kind === "island" ? <Scenery archipelago={here.archipelago} k={(space % 4) - 1} /> : <Landmark kind={here.kind} />}
      {flag && (
        <>
          <P g="rim" m={flag} at={[0, 0.12, 0]} />
          <P g="tube" m={M.white} at={[0.82, 0.95, -0.3]} s={[0.05, 1.7, 0.05]} />
          <P g="box" m={flag} at={[1.2, 1.5, -0.3]} s={[0.72, 0.5, 0.05]} />
        </>
      )}
      {Array.from({ length: lanterns }, (_, k) => (
        <group key={k} position={[-0.62 + k * 0.5, 0.17, 0.62 - Math.abs(k - 1) * 0.12]}>
          <P g="tube" m={M.dark} at={[0, 0.2, 0]} s={[0.035, 0.4, 0.035]} />
          <P g="ball" m={M.lamp} at={[0, 0.48, 0]} s={0.14} />
          <sprite position={[0, 0.48, 0.1]} scale={0.85}>
            <spriteMaterial map={glowMap()} color="#e08a1c" blending={AdditiveBlending} depthWrite={false} transparent />
          </sprite>
        </group>
      ))}
      <sprite position={[0, -0.62, 1.15]} scale={LABEL_SIZE} renderOrder={SIGNS}>
        {/* Blended by hand: `transparent` (a sprite's default) would draw it after every airship. */}
        <spriteMaterial map={label} transparent={false} depthTest={false} depthWrite={false} blending={CustomBlending} blendSrcAlpha={OneFactor} blendDstAlpha={OneMinusSrcAlphaFactor} />
      </sprite>
    </>
  );
});

function Islands({ view, fonts }: { view: LoftyView; fonts: boolean }) {
  const groups = useRef<(Group | null)[]>([]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    for (let i = 0; i < SPACES; i++) {
      const g = groups.current[i];
      if (g) g.position.y = Math.sin(t * 0.7 + i * 1.7) * 0.09;
    }
  });
  return (
    <>
      {BOARD.map((_, i) => {
        const { owner, lanterns } = view.spaces[i]!;
        const boss = owner === null ? undefined : playerOf(view, owner);
        return (
          <group key={i} position={SPOTS[i]} ref={(g) => { groups.current[i] = g; }}>
            <Spot space={i} number={plaqueNumber(view, i)} owner={boss ? `${boss.avatar.color}|${boss.avatar.emoji}` : ""} lanterns={lanterns} fonts={fonts} />
          </group>
        );
      })}
    </>
  );
}

// ── airships ─────────────────────────────────────────────────────────────

/** Fastest flight, in spaces per second. */
const FLY_SPEED = 6.5;
const ahead = new Vector3();

function Airship({ player, slot, of, turn, fonts }: { player: ViewPlayer; slot: number; of: number; turn: boolean; fonts: boolean }) {
  const ship = useRef<Group>(null);
  const prop = useRef<Group>(null);
  const marker = useRef<Group>(null);
  // Where it is now; the frame loop eases it to where the view says it should be.
  const now = useRef({ u: player.travel, x: 0, y: 0, z: 0, yaw: 0, placed: false });
  const badge = useTexture(`${player.avatar.color}|${player.avatar.emoji}|${fonts}`, () => badgeTexture(player.avatar.color, player.avatar.emoji));
  const crowd = of > 4;
  const perRow = crowd ? 6 : 4;
  const row = Math.floor(slot / perRow);
  const goalX = ((slot % perRow) - (Math.min(perRow, of) - 1) / 2) * (crowd ? 1.05 : 1.3);
  // Low and a little in front, so a ship covers its own island rather than the sign of the one behind.
  const goalY = 2.0 + row * 0.8;
  const goalZ = 0.55 - row * 0.45;
  const size = (crowd ? 0.52 : 0.78) * (turn ? 1.18 : 1);

  useFrame(({ clock }, delta) => {
    const g = ship.current;
    if (!g) return;
    const dt = Math.min(delta, 0.1);
    const n = now.current;
    const ease = n.placed ? 1 - Math.exp(-dt * 4) : 1;
    n.placed = true;
    const left = player.travel - n.u;
    // Cruise, then settle: never faster than FLY_SPEED, slowing over the last space or so.
    const move = MathUtils.clamp(left * 3.2, -FLY_SPEED, FLY_SPEED) * dt;
    n.u = Math.abs(left) < 0.002 ? player.travel : n.u + (Math.abs(move) > Math.abs(left) ? left : move);
    n.x += (goalX - n.x) * ease;
    n.y += (goalY - n.y) * ease;
    n.z += (goalZ - n.z) * ease;
    const flying = Math.min(1, Math.abs(left));
    toWorld(n.u, g.position);
    toWorld(n.u + (left < 0 ? -0.2 : 0.2), ahead);
    const yaw = Math.atan2(-(ahead.z - g.position.z), ahead.x - g.position.x) * flying;
    n.yaw += (Math.atan2(Math.sin(yaw - n.yaw), Math.cos(yaw - n.yaw))) * (1 - Math.exp(-dt * 7));
    const t = clock.elapsedTime;
    const bob = Math.sin(t * 1.6 + slot * 1.3) * 0.1;
    g.position.x += n.x * (1 - flying);
    g.position.y = n.y + bob + flying * 1.1;
    g.position.z += n.z * (1 - flying);
    g.rotation.set(0, n.yaw, Math.sin(t * 1.1 + slot) * 0.04 + flying * 0.1);
    g.scale.setScalar(g.scale.x + (size - g.scale.x) * ease);
    if (prop.current) prop.current.rotation.x = t * (6 + flying * 22);
    if (marker.current) marker.current.position.y = 1.95 + Math.sin(t * 4) * 0.14;
  });

  const hull = paint(player.avatar.color);
  return (
    <group ref={ship}>
      <P g="ball" m={hull} order={FLYERS} s={[1.05, 0.62, 0.62]} />
      <P g="hoop" m={M.white} order={FLYERS} at={[0.32, 0, 0]} s={[0.59, 0.59, 0.5]} r={[0, Math.PI / 2, 0]} />
      <P g="hoop" m={M.white} order={FLYERS} at={[-0.32, 0, 0]} s={[0.59, 0.59, 0.5]} r={[0, Math.PI / 2, 0]} />
      <P g="box" m={hull} order={FLYERS} at={[-1.0, 0.28, 0]} s={[0.42, 0.5, 0.07]} r={[0, 0, 0.35]} />
      <P g="box" m={hull} order={FLYERS} at={[-1.0, -0.22, 0]} s={[0.42, 0.42, 0.07]} r={[0, 0, -0.35]} />
      <P g="box" m={hull} order={FLYERS} at={[-1.0, 0.02, 0]} s={[0.42, 0.07, 0.95]} />
      <P g="box" m={M.wood} order={FLYERS} at={[0.05, -0.82, 0]} s={[0.78, 0.26, 0.34]} />
      <P g="box" m={M.dark} order={FLYERS} at={[-0.18, -0.66, 0]} s={[0.04, 0.24, 0.3]} />
      <P g="box" m={M.dark} order={FLYERS} at={[0.28, -0.66, 0]} s={[0.04, 0.24, 0.3]} />
      <group ref={prop} position={[-0.42, -0.82, 0]}>
        <P g="box" m={M.white} order={FLYERS} s={[0.04, 0.5, 0.07]} />
        <P g="box" m={M.white} order={FLYERS} s={[0.04, 0.07, 0.5]} />
      </group>
      <sprite position={[0, 0.06, 0]} scale={1.12} renderOrder={BADGES}>
        <spriteMaterial map={badge} depthTest={false} depthWrite={false} transparent opacity={player.connected ? 1 : 0.45} />
      </sprite>
      {turn && (
        <group ref={marker}>
          <P g="cone" m={M.star} order={FLYERS} s={[0.34, 0.6, 0.34]} r={[Math.PI, 0, 0]} />
        </group>
      )}
    </group>
  );
}

// ── the storm ────────────────────────────────────────────────────────────

const PUFFS: { at: Vec; s: Vec; dark: boolean }[] = [
  { at: [0, 0.15, 0], s: [0.9, 0.55, 0.8], dark: true },
  { at: [0.8, 0, 0.2], s: [0.62, 0.42, 0.55], dark: false },
  { at: [-0.8, 0.02, -0.1], s: [0.66, 0.44, 0.58], dark: false },
  { at: [0.3, 0.05, 0.7], s: [0.58, 0.4, 0.5], dark: false },
  { at: [-0.35, 0.08, -0.7], s: [0.6, 0.42, 0.5], dark: true },
  { at: [-0.4, 0.42, 0.35], s: [0.5, 0.36, 0.44], dark: false },
];

function Storm({ space }: { space: number }) {
  const cloud = useRef<Group>(null);
  const puffs = useRef<Group>(null);
  const rings = useRef<Group>(null);
  const bolt = useRef<Group>(null);
  const u = useRef(space);
  useFrame(({ clock }, delta) => {
    const g = cloud.current;
    if (!g || !puffs.current || !rings.current || !bolt.current) return;
    const dt = Math.min(delta, 0.1);
    // The short way round the ring.
    const left = MathUtils.euclideanModulo(space - u.current + SPACES / 2, SPACES) - SPACES / 2;
    u.current += left * (1 - Math.exp(-dt * 1.7));
    toWorld(u.current, g.position);
    const t = clock.elapsedTime;
    g.position.y = 1.5 + Math.sin(t * 0.9) * 0.12;
    g.position.x += 0.35;
    puffs.current.rotation.y = t * 0.7;
    rings.current.rotation.y = -t * 2.4;
    // Two quick flashes every few seconds.
    const beat = t % 3.4;
    bolt.current.visible = beat < 0.12 || (beat > 0.2 && beat < 0.42);
  });
  return (
    <group ref={cloud} scale={0.88}>
      <group ref={puffs}>
        {PUFFS.map((p, i) => <P key={i} g="lowBall" m={p.dark ? M.stormDark : M.storm} order={FLYERS} at={p.at} s={p.s} />)}
      </group>
      <group ref={rings}>
        <P g="swirl" m={M.stormSwirl} order={FLYERS} at={[0, -0.25, 0]} s={1.45} />
        <P g="swirl" m={M.stormSwirl} order={FLYERS} at={[0, -0.6, 0]} s={1.05} r={[0, 2.2, 0]} />
        <P g="swirl" m={M.stormSwirl} order={FLYERS} at={[0, -0.92, 0]} s={0.66} r={[0, 4.1, 0]} />
      </group>
      <group ref={bolt}>
        <P g="box" m={M.bolt} order={FLYERS} at={[0.1, -0.5, 0.75]} s={[0.12, 0.62, 0.05]} r={[0, 0, -0.45]} />
        <P g="box" m={M.bolt} order={FLYERS} at={[0.08, -0.85, 0.75]} s={[0.38, 0.1, 0.05]} r={[0, 0, -0.2]} />
        <P g="box" m={M.bolt} order={FLYERS} at={[0.02, -1.2, 0.75]} s={[0.11, 0.66, 0.05]} r={[0, 0, -0.45]} />
      </group>
    </group>
  );
}

// ── sky ──────────────────────────────────────────────────────────────────

const CLOUDS: { at: Vec; s: number; speed: number }[] = [
  { at: [-7, -4.2, -3], s: 1.7, speed: 0.12 },
  { at: [4, -5, 1], s: 2.1, speed: 0.09 },
  { at: [9, -4.4, -8], s: 1.8, speed: 0.1 },
  { at: [-12, -5.2, 6], s: 2.2, speed: 0.07 },
  { at: [0, -5.6, 9], s: 2.4, speed: 0.08 },
  { at: [13, -5, 7], s: 1.9, speed: 0.11 },
  { at: [-3, -4.6, -12], s: 2.0, speed: 0.1 },
];
const SKY_HALF = 19;

function Clouds() {
  const groups = useRef<(Group | null)[]>([]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    for (let i = 0; i < CLOUDS.length; i++) {
      const g = groups.current[i];
      if (!g) continue;
      const c = CLOUDS[i]!;
      g.position.x = MathUtils.euclideanModulo(c.at[0] + t * c.speed + SKY_HALF, 2 * SKY_HALF) - SKY_HALF;
      g.position.y = c.at[1] + Math.sin(t * 0.3 + i) * 0.2;
    }
  });
  return (
    <>
      {CLOUDS.map((c, i) => (
        <group key={i} position={c.at} scale={c.s} ref={(g) => { groups.current[i] = g; }}>
          <P g="ball" m={M.cloud} s={[1.0, 0.5, 0.7]} />
          <P g="ball" m={M.cloud} at={[0.85, -0.08, 0.1]} s={[0.7, 0.36, 0.55]} />
          <P g="ball" m={M.cloud} at={[-0.9, -0.1, 0]} s={[0.75, 0.38, 0.55]} />
          <P g="ball" m={M.cloud} at={[0.2, 0.22, -0.2]} s={[0.6, 0.42, 0.5]} />
        </group>
      ))}
    </>
  );
}

// ── camera ───────────────────────────────────────────────────────────────

const CAMERA = new Vector3(0, 35.8, 31.7);
const LOOK = new Vector3(0, 0.2, 1.4);
/** The stage's aspect ratio the framing was tuned for; narrower stages move the camera back. */
const ASPECT = 1.5;

/**
 * Frames the ring inside `stage` (the space between the TV's panels) while the canvas, and so the
 * sky, runs to the edges of the screen. Then leans toward where things are happening, never so far
 * that part of the ring leaves the stage.
 */
function Rig({ focus, stage }: { focus: number | null; stage: RefObject<HTMLDivElement | null> }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const lean = useRef(new Vector3());
  const back = useRef(1);
  useLayoutEffect(() => {
    const box = stage.current?.getBoundingClientRect();
    const canvas = gl.domElement.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0) return;
    // The camera's own view is the stage; the canvas shows that and what lies around it.
    (camera as PerspectiveCamera & { manual?: boolean }).manual = true;
    camera.aspect = box.width / box.height;
    camera.setViewOffset(box.width, box.height, canvas.left - box.left, canvas.top - box.top, canvas.width, canvas.height);
    back.current = Math.max(1, ASPECT / camera.aspect);
  }, [camera, gl, size, stage]);
  useFrame((_, delta) => {
    const target = focus === null ? ORIGIN : SPOTS[focus]!;
    lean.current.lerp(target, 1 - Math.exp(-Math.min(delta, 0.1) * 1.5));
    const { x, z } = lean.current;
    camera.position.set(CAMERA.x + x * 0.24, CAMERA.y * back.current, CAMERA.z * back.current + z * 0.05);
    camera.lookAt(LOOK.x + x * 0.05, LOOK.y, LOOK.z + z * 0.025);
  });
  return null;
}

/** Tells the stage when the browser takes the GL context away, so it can show the flat board. */
function ContextGuard({ onLost }: { onLost(): void }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const canvas = gl.domElement;
    const lost = () => onLost();
    canvas.addEventListener("webglcontextlost", lost);
    // Unmounting loses the context on purpose; by then this listener is gone.
    return () => canvas.removeEventListener("webglcontextlost", lost);
  }, [gl, onLost]);
  return null;
}

export default function Board3D({ view, onLost }: { view: LoftyView; onLost(): void }) {
  const [fonts, setFonts] = useState(false);
  useEffect(() => {
    let live = true;
    void labelFontReady().then(() => live && setFonts(true));
    return () => { live = false; };
  }, []);
  const stage = useRef<HTMLDivElement>(null);
  const slots = berths(view);
  const focus = view.lot ?? playerOf(view, view.turnId)?.pos ?? null;
  return (
    <div className="lf-board3d" ref={stage} data-testid="board-3d" role="img" aria-label={`Board. The storm is on ${BOARD[view.storm]!.name}.`}>
      <Canvas className="lf-board3d-sky" camera={{ position: CAMERA.toArray(), fov: 24, near: 5, far: 120 }} dpr={[1, 1.5]} flat gl={{ antialias: true, powerPreference: "high-performance" }}>
        <ContextGuard onLost={onLost} />
        <Rig focus={focus} stage={stage} />
        <hemisphereLight args={["#e4f2ff", "#6a4f8f", 1.75]} />
        <directionalLight position={[-8, 14, 9]} intensity={1.75} color="#fff0d8" />
        <Clouds />
        <Islands view={view} fonts={fonts} />
        <Storm space={view.storm} />
        {view.players.map((p) => {
          const berth = slots.get(p.id);
          return berth && <Airship key={p.id} player={p} slot={berth.slot} of={berth.of} turn={p.id === view.turnId} fonts={fonts} />;
        })}
      </Canvas>
    </div>
  );
}
