import { cleanText, levenshtein } from "@party/shared";

const ARTICLES = new Set(["a", "an", "the"]);
const LETTERS_ONLY = /^\p{L}+$/u;
/** Shortest word that may differ by a typo. */
const TYPO_MIN = 5;

/** Lower-case words. Apostrophes join ("mom's" is "moms"); other punctuation separates. */
function words(text: string): string[] {
  const list = text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/['’‘`]/g, "")
    .split(/[^\p{L}\p{N}\p{M}]+/u)
    .filter(Boolean);
  return list.length > 1 && ARTICLES.has(list[0]!) ? list.slice(1) : list;
}

/** What a word may be the plural of; the word itself if it doesn't look like one. */
function singulars(w: string): string[] {
  if (w.length < 3 || !w.endsWith("s") || /(ss|us|is)$/.test(w)) return [w];
  const out = [w.slice(0, -1)];
  if (/(s|x|z|ch|sh|o)es$/.test(w)) out.push(w.slice(0, -2));
  if (w.endsWith("ies")) out.push(`${w.slice(0, -3)}y`);
  if (w.endsWith("ves")) out.push(`${w.slice(0, -3)}f`, `${w.slice(0, -3)}fe`);
  return out;
}

function isTypo(a: string, b: string): boolean {
  // The lengths first: comparing letter by letter is slow on the long text some characters expand to.
  return Math.min(a.length, b.length) >= TYPO_MIN && Math.abs(a.length - b.length) <= 1 && LETTERS_ONLY.test(a) && LETTERS_ONLY.test(b) && levenshtein(a, b) === 1;
}

function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const as = singulars(a);
  const bs = singulars(b);
  if (as.includes(b) || bs.includes(a)) return true;
  return as.some((x) => bs.some((y) => x === y || isTypo(x, y)));
}

/**
 * Whether two answers are the same for "already said" (spec §2): ignoring case, punctuation, a leading
 * article, plural endings, and one typo in each word of 5+ letters. Typos are looked for in the singular,
 * so "boats" and "goats" stay as different as "boat" and "goat".
 */
export function sameAnswer(a: string, b: string): boolean {
  const as = words(a);
  const bs = words(b);
  // Nothing but emoji or punctuation: compare it as written.
  if (as.length === 0 || bs.length === 0) return as.length === bs.length && cleanText(a) === cleanText(b);
  if (as.join("") === bs.join("")) return true; // "icecream", "ice cream", "ice-cream"
  return as.length === bs.length && as.every((w, i) => sameWord(w, bs[i]!));
}
