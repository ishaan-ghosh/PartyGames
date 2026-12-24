import { countBlanks } from "@party/shared";

/** One run of text on a PDF page. PDF coordinates: x grows right, y grows up, both in points. */
export interface PdfText {
  text: string;
  x: number;
  y: number;
  width: number;
  /** Font size in points. */
  size: number;
}

/** The cards read from one page, and whether they look like prompts. */
export interface PdfPageCards {
  /** 1-based page number in the file. */
  page: number;
  cards: string[];
  prompts: boolean;
}

interface Line { text: string; x: number; right: number; y: number; size: number }
interface Block { lines: Line[]; size: number }

/** Text that appears at least this often in a file is a footer or a logo, not a card. */
const REPEATED = 3;
/** "Pick 2" or "Draw 2 Pick 3" printed on a card. */
const INSTRUCTION = /^(?:(?:pick|draw)\s*\d+\s*)+$/i;

function toLines(items: readonly PdfText[]): Line[] {
  const sorted = items.filter((i) => i.text.trim() !== "" && i.size > 0).sort((a, b) => b.y - a.y || a.x - b.x);
  // Items on one baseline first, whatever cell they are in; then split each row at wide gaps.
  const rows: PdfText[][] = [];
  for (const item of sorted) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0]!.y - item.y) <= 0.3 * item.size) row.push(item);
    else rows.push([item]);
  }
  const lines: Line[] = [];
  for (const row of rows) {
    let line: Line | null = null;
    for (const i of row.sort((a, b) => a.x - b.x)) {
      const gap: number = line ? i.x - line.right : 0;
      if (line && gap <= 1.2 * i.size && Math.abs(line.size - i.size) <= 0.25 * line.size) {
        line.text += (gap > 0.15 * i.size && !/\s$/.test(line.text) && !/^\s/.test(i.text) ? " " : "") + i.text;
        line.right = Math.max(line.right, i.x + i.width);
      } else {
        line = { text: i.text, x: i.x, right: i.x + i.width, y: i.y, size: i.size };
        lines.push(line);
      }
    }
  }
  return lines;
}

/** Lines this close, in font sizes, are one paragraph. */
const LINE_DROP = 1.8;
/** Lines this close are paragraphs of one card if they start at the same x. Cards on a sheet are further apart. */
const PARAGRAPH_DROP = 2.6;

/** Lines stacked closely, overlapping sideways and alike in size are one block of text. */
function toBlocks(lines: readonly Line[]): Block[] {
  const blocks: Block[] = [];
  for (const line of lines) {
    const home = blocks.find((b) => {
      const last = b.lines.at(-1)!;
      const drop = last.y - line.y;
      const most = Math.abs(last.x - line.x) <= 0.5 * last.size ? PARAGRAPH_DROP : LINE_DROP;
      return drop > 0 && drop <= most * last.size && line.x < last.right && last.x < line.right && Math.abs(last.size - line.size) <= 0.25 * last.size;
    });
    if (home) home.lines.push(line);
    else blocks.push({ lines: [line], size: line.size });
  }
  return blocks;
}

/**
 * One card's text: lines joined, and each blank written as three underscores. Short dashes in a row
 * ("_ _ _") are one drawn-out blank; two long runs side by side are two blanks.
 */
function blockText(b: Block): string {
  return b.lines
    .map((l) => l.text.trim())
    .join(" ")
    .replace(/(?<!_)_{1,2}(?:\s+_{1,2})+(?!_)/g, "___")
    .replace(/_{2,}/g, "___")
    .replace(/\s+/g, " ")
    .trim();
}

function median(ns: readonly number[]): number {
  return [...ns].sort((a, b) => a - b)[Math.floor(ns.length / 2)] ?? 0;
}

/**
 * Finds the cards on each page of a printable sheet of cards. Repeated text (footers, logos), small
 * print and "Pick 2" marks are left out. A page counts as prompts when any card on it has a blank.
 * It is a best guess: the editor shows the result, and which pages are prompts can be changed.
 */
export function cardsFromPages(pages: readonly (readonly PdfText[])[]): PdfPageCards[] {
  const found = pages.map((items) => toBlocks(toLines(items)).map((b) => ({ text: blockText(b), size: b.size })));
  const all = found.flat();
  const count = new Map<string, number>();
  for (const b of all) count.set(b.text, (count.get(b.text) ?? 0) + 1);
  const usual = median(all.filter((b) => count.get(b.text)! < REPEATED).map((b) => b.size));
  return found.flatMap((blocks, i) => {
    const cards = blocks
      .filter((b) => count.get(b.text)! < REPEATED && b.size >= 0.7 * usual && !INSTRUCTION.test(b.text) && /[\p{L}\p{N}]/u.test(b.text))
      .map((b) => b.text);
    return cards.length ? [{ page: i + 1, cards, prompts: cards.some((c) => countBlanks(c) > 0) }] : [];
  });
}

/** Page numbers as "1-3, 7". */
export function formatPages(pages: readonly number[]): string {
  const out: string[] = [];
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  for (let i = 0; i < sorted.length; i++) {
    const start = sorted[i]!;
    while (sorted[i + 1] === sorted[i]! + 1) i++;
    out.push(sorted[i] === start ? `${start}` : `${start}-${sorted[i]}`);
  }
  return out.join(", ");
}

/** Reads "1-3, 7" back. Null if any part isn't a page or a range. Empty text is no pages. */
export function parsePages(text: string, max: number): number[] | null {
  const pages = new Set<number>();
  for (const part of text.split(",").map((p) => p.trim()).filter(Boolean)) {
    const m = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(part);
    if (!m) return null;
    const from = Number(m[1]);
    const to = Number(m[2] ?? m[1]);
    if (from < 1 || to < from || to > max) return null;
    for (let p = from; p <= to; p++) pages.add(p);
  }
  return [...pages].sort((a, b) => a - b);
}

/** A deck file's text from the pages' cards. The name, spice and credit lines are left for the person to fill in. */
export function deckTextFromPdf(pages: readonly PdfPageCards[], promptPages: readonly number[], name: string): string {
  const isPrompt = new Set(promptPages);
  const cards = (prompts: boolean) => pages.filter((p) => isPrompt.has(p.page) === prompts).flatMap((p) => p.cards);
  // The parser reads "# …" as a comment and "[…]" as a section, so no card is written as either.
  const section = (list: string[]) => list.map((c) => c.replace(/^#+\s*/, "").replace(/^\[.*\]$/, "$&.")).filter(Boolean).join("\n");
  return `name: ${name}\nspice: wild\ncredit: \n\n[prompts]\n${section(cards(true))}\n\n[answers]\n${section(cards(false))}\n`;
}
