import { cleanText } from "@party/shared";

/** Longest base name, in code points. Deck names are at most 40; this only guards odd input. */
const NAME_MAX = 60;

/** `<name>.txt`, with characters that are unsafe in file names replaced. Never empty. */
export function downloadName(deckName: string): string {
  // cleanText collapses whitespace (tabs and newlines too) and drops control/format characters, keeping emoji joiners.
  const safe = cleanText(deckName)
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/^\.+/, "_");
  // Trailing dots and spaces go after the cap, so a cut name can't end in one either.
  const capped = Array.from(safe).slice(0, NAME_MAX).join("").replace(/[. ]+$/, "");
  return `${capped || "deck"}.txt`;
}

/** Saves text as a file through a temporary link (works in Chromium and Safari). */
export function saveText(deckName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = downloadName(deckName);
  a.style.display = "none";
  document.body.append(a);
  a.click();
  a.remove();
  // Give the browser a moment to start the download before the URL goes away.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
