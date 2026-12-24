import { CanvasTexture, LinearMipmapLinearFilter, SRGBColorSpace } from "three";

/** Names, prices and emoji for the 3D board, drawn on canvases: no fonts or images to download. */

const FONT = '"Fredoka Variable", ui-rounded, system-ui, sans-serif';
const EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
export const LABEL_W = 256;
export const LABEL_H = 118;

/** Resolves once canvases can use the display font (or right away if it can't be loaded). */
export async function labelFontReady(): Promise<void> {
  try {
    await document.fonts.load(`700 40px ${FONT}`);
  } catch {
    /* the fallback font will do */
  }
}

function texture(width: number, height: number, paint: (c: CanvasRenderingContext2D) => void): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext("2d");
  if (c) paint(c);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = 4;
  return t;
}

function disc(c: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, emoji: string): void {
  c.beginPath();
  c.arc(x, y, r, 0, 2 * Math.PI);
  c.fillStyle = fill;
  c.fill();
  c.lineWidth = r * 0.16;
  c.strokeStyle = "#fff";
  c.stroke();
  c.font = `${Math.round(r * 1.15)}px ${EMOJI}`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = "#fff";
  c.fillText(emoji, x, y + r * 0.08);
}

/** Text that shrinks to fit `max` pixels. */
function fit(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, max: number, weight: number): void {
  c.font = `${weight} ${size}px ${FONT}`;
  const width = c.measureText(text).width;
  if (width > max) c.font = `${weight} ${Math.floor((size * max) / width)}px ${FONT}`;
  c.fillText(text, x, y);
}

export interface LabelSpec { name: string; number: string; color: string; owner: { color: string; emoji: string } | null }

/** An island's sign: dark with its price while for sale, bright with the fee and its owner's badge once bought. */
export function labelTexture({ name, number, color, owner }: LabelSpec): CanvasTexture {
  return texture(LABEL_W, LABEL_H, (c) => {
    const tall = number !== "";
    const top = tall ? 4 : 30;
    const height = tall ? LABEL_H - 8 : 52;
    c.beginPath();
    c.roundRect(4, top, LABEL_W - 8, height, tall ? 30 : 26);
    c.fillStyle = owner ? color : "rgba(19, 23, 56, 0.93)";
    c.fill();
    c.lineWidth = 6;
    c.strokeStyle = owner ? "#fff" : color;
    c.stroke();
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = owner ? "#14122b" : "#fff";
    // White on dark spreads when it's scaled down, so it gets a lighter weight than dark on bright.
    const weight = owner ? 700 : 500;
    fit(c, name, LABEL_W / 2, tall ? 35 : 57, 32, LABEL_W - 26, weight);
    if (!tall) return;
    fit(c, number, LABEL_W / 2 + (owner ? 18 : 0), 82, 52, 126, weight);
    if (owner) disc(c, 56, 79, 26, owner.color, owner.emoji);
  });
}

export function badgeTexture(color: string, emoji: string): CanvasTexture {
  return texture(128, 128, (c) => disc(c, 64, 64, 54, color, emoji));
}

/** A soft round glow, for lanterns and the storm. */
export function glowTexture(): CanvasTexture {
  return texture(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, "rgba(255, 255, 255, 1)");
    g.addColorStop(0.35, "rgba(255, 255, 255, 0.45)");
    g.addColorStop(1, "rgba(255, 255, 255, 0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });
}
