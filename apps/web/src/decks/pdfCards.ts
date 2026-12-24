import { cleanText, countBlanks } from "@party/shared";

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
const HAS_WORDS = /[\p{L}\p{N}]/u;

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
/** A blank line inside a card leaves at most this between its paragraphs. */
const PARAGRAPH_DROP = 2.6;

/** How far `b` is below `a`, in font sizes, if they overlap sideways and are alike in size. Else null. */
function dropTo(a: Line, b: Line): number | null {
  const alike = b.x < a.right && a.x < b.right && Math.abs(a.size - b.size) <= 0.25 * a.size;
  return alike && a.y > b.y ? (a.y - b.y) / a.size : null;
}

const sameLeft = (a: Line, b: Line) => Math.abs(a.x - b.x) <= 0.5 * a.size;

/** This many paragraph-sized gaps in a row, one below the other, are a list and not one card's paragraphs. */
const LIST_GAPS = 3;

/**
 * What a page's gaps say about it. `list`: a list or a tight grid, with only a paragraph-sized gap between
 * its cards. `cards`: some cards are clearly further apart than paragraphs are.
 */
function layoutOf(lines: readonly Line[]): { list: boolean; cards: boolean } {
  const next = lines.map((line, i) => lines.findIndex((l, j) => j > i && sameLeft(line, l) && dropTo(line, l) !== null));
  const drops = next.map((n, i) => (n < 0 ? 0 : dropTo(lines[i]!, lines[n]!)!));
  const list = lines.some((_, first) => {
    let gaps = 0;
    for (let at = first; next[at]! >= 0 && drops[at]! <= PARAGRAPH_DROP; at = next[at]!) {
      if (drops[at]! > LINE_DROP && ++gaps >= LIST_GAPS) return true;
    }
    return false;
  });
  return { list, cards: drops.some((d) => d > PARAGRAPH_DROP) };
}

/**
 * Lines stacked closely, overlapping sideways and alike in size are one block of text. So are the
 * paragraphs of one card if the page has any (`paragraphs`), unless the lower one is an `extra`: a
 * footer or a pick mark.
 */
function toBlocks(lines: readonly Line[], extra: (line: Line) => boolean, paragraphs: boolean): Block[] {
  const blocks: Block[] = [];
  for (const line of lines) {
    const home = blocks.find((b) => {
      const last = b.lines.at(-1)!;
      const drop = dropTo(last, line);
      if (drop === null) return false;
      return drop <= LINE_DROP || (paragraphs && drop <= PARAGRAPH_DROP && sameLeft(last, line) && !extra(line));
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
    // No lookbehind: Safari before 16.4 can't parse one, and this file is in the script every phone loads.
    .replace(/(^|[^_])_{1,2}(?:\s+_{1,2})+(?!_)/g, "$1___")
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
  const lines = pages.map(toLines);
  const lineCount = new Map<string, number>();
  for (const l of lines.flat()) lineCount.set(l.text.trim(), (lineCount.get(l.text.trim()) ?? 0) + 1);
  // A line of only underscores may well repeat, and is part of its card.
  const extra = ({ text }: Line) => INSTRUCTION.test(text.trim()) || (HAS_WORDS.test(text) && lineCount.get(text.trim())! >= REPEATED);
  // A list's short last page doesn't look like one by itself, so a page that could be either goes by the
  // rest of the file. Pages of rules look like lists too, but say nothing about a page that has card gaps.
  const layouts = lines.map((page) => layoutOf(page.filter((l) => !extra(l))));
  const mostlyLists = layouts.filter((p) => p.list).length * 2 >= lines.filter((page) => page.length > 0).length;
  const paragraphs = layouts.map((p) => !p.list && (p.cards || !mostlyLists));
  const found = lines.map((page, i) => toBlocks(page, extra, paragraphs[i]!).map((b) => ({ text: blockText(b), size: b.size })));
  const all = found.flat();
  const count = new Map<string, number>();
  for (const b of all) count.set(b.text, (count.get(b.text) ?? 0) + 1);
  const usual = median(all.filter((b) => count.get(b.text)! < REPEATED).map((b) => b.size));
  return found.flatMap((blocks, i) => {
    const cards = blocks
      .filter((b) => count.get(b.text)! < REPEATED && b.size >= 0.7 * usual && !INSTRUCTION.test(b.text) && HAS_WORDS.test(b.text))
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
  // The parser reads "# …" as a comment and "[…]" as a section, so no card is written as either. Cleaned
  // first, as the parser does, or a hidden character in front would get one past this.
  const section = (list: string[]) => list.map((c) => cleanText(c).replace(/^#+\s*/, "").replace(/^\[.*\]$/, "$&.")).filter(Boolean).join("\n");
  return `name: ${name}\nspice: wild\ncredit: \n\n[prompts]\n${section(cards(true))}\n\n[answers]\n${section(cards(false))}\n`;
}
