import { DECK_LIMITS, SPICES, cleanText, codePoints, formatDeck, type DeckSummary, type Spice } from "@party/shared";
import { Button } from "@party/ui";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { createDeck, downloadDeck } from "./api";
import { markSeen, nameFromFile, namesProblem, noCards, takeNew, type BatchDeck } from "./batch";
import { cardsFromPages } from "./pdfCards";
import { readPdf } from "./pdfRead";
import { countText } from "./preview";

interface Row extends BatchDeck {
  file: string;
  name: string;
  /** Why saving it failed. Saving can be tried again. */
  error: string | null;
}

/** Failures the next deck would meet too: no connection, a wrong key (each try counts toward the lockout), locked out. */
const STOPS = [0, 401, 429];

const total = (r: BatchDeck) => r.prompts.length + r.answers.length;

/** Several PDFs at once: each becomes a deck holding only the cards the library doesn't have yet. */
export function BatchImport({ library, editKey, onDone, onCancel }: {
  library: DeckSummary[];
  editKey: string;
  /** Called after a save; `saved` decks were added. The page closes this panel when nothing failed. */
  onDone(saved: number, failed: number): void;
  onCancel(): void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [spice, setSpice] = useState<Spice>("wild");
  const [credit, setCredit] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const saveable = rows.filter((r) => total(r) > 0 && r.problem === null);
  const problem =
    codePoints(cleanText(credit)) > DECK_LIMITS.creditMax
      ? `The credit is over ${DECK_LIMITS.creditMax} characters.`
      : namesProblem(saveable.map((r) => r.name), library.map((d) => d.name));

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const files = [...(input.files ?? [])];
    input.value = "";
    if (files.length === 0) return;
    setError(null);
    setRows([]);
    const seen = noCards();
    for (const [i, deck] of library.entries()) {
      setBusy(`Checking your library (${i + 1} of ${library.length})…`);
      const got = await downloadDeck(deck.id, editKey);
      if (!got.ok) {
        // Without the whole library, repeats would slip in unnoticed.
        setBusy(null);
        setError(`Couldn't check "${deck.name}" for repeats. ${got.error}`);
        return;
      }
      markSeen(got.value, seen);
    }
    const next: Row[] = [];
    for (const [i, file] of files.entries()) {
      setBusy(`Reading ${file.name} (${i + 1} of ${files.length})…`);
      const row: Row = { file: file.name, name: nameFromFile(file.name, i + 1), prompts: [], answers: [], repeated: 0, skipped: 0, problem: null, error: null };
      try {
        Object.assign(row, takeNew(cardsFromPages(await readPdf(file)), seen));
      } catch (err) {
        console.error("PDF read failed", err);
        row.problem = err instanceof Error && err.message.startsWith("That PDF") ? err.message : "Couldn't read this PDF.";
      }
      next.push(row);
    }
    setRows(next);
    setBusy(null);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy || problem || saveable.length === 0) return;
    setError(null);
    const line = cleanText(credit);
    const left: Row[] = [];
    let saved = 0;
    let stopped = false;
    for (const [i, r] of saveable.entries()) {
      if (stopped) {
        left.push({ ...r, error: null });
        continue;
      }
      setBusy(`Saving ${r.name} (${i + 1} of ${saveable.length})…`);
      const text = formatDeck({ name: cleanText(r.name), spice, ...(line && { credit: line }), prompts: r.prompts, answers: r.answers });
      const res = await createDeck(text, editKey);
      if (res.ok) saved++;
      else {
        left.push({ ...r, error: res.error });
        stopped = STOPS.includes(res.status);
      }
    }
    setBusy(null);
    setRows(left);
    onDone(saved, left.length);
  }

  return (
    <form className="card deck-editor" data-testid="batch-import" onSubmit={save}>
      <h2>Add several PDFs</h2>
      <p className="deck-hint">Each PDF becomes a deck. Cards you already have are left out. The files stay on this device.</p>
      <label>
        Pick the PDFs
        <input data-testid="batch-files" type="file" multiple accept=".pdf,application/pdf" disabled={busy !== null} onChange={pick} />
      </label>
      <p role="status" className="deck-hint" data-testid="batch-status">{busy}</p>

      {rows.length > 0 && (
        <>
          <ul className="batch-rows">
            {rows.map((r, i) => (
              <li key={`${r.file}-${i}`} data-testid="batch-row">
                {total(r) > 0 && !r.problem ? (
                  <input
                    aria-label={`Name for ${r.file}`}
                    data-testid="batch-name"
                    value={r.name}
                    disabled={busy !== null}
                    onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                  />
                ) : (
                  <strong>{r.file}</strong>
                )}
                <span className="deck-hint" data-testid="batch-counts">
                  {r.problem ? "" : total(r) > 0
                    ? `${countText(r.prompts.length, "new prompt")} · ${countText(r.answers.length, "new answer")}`
                    : "Nothing new, so it will be skipped"}
                  {!r.problem && r.repeated > 0 && ` · ${countText(r.repeated, "repeat")} left out`}
                  {!r.problem && r.skipped > 0 && ` · ${countText(r.skipped, "card")} too long or with too many blanks, left out`}
                </span>
                {total(r) > 0 && !r.problem && <span className="deck-hint batch-sample">{[r.prompts[0], r.answers[0]].filter(Boolean).join("  /  ")}</span>}
                {(r.problem ?? r.error) && <span className="error">{r.problem ?? r.error}</span>}
              </li>
            ))}
          </ul>
          <label>
            Spice, for all of them
            <select data-testid="batch-spice" value={spice} disabled={busy !== null} onChange={(e) => setSpice(SPICES.find((s) => s === e.target.value) ?? spice)}>
              {SPICES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label>
            Credit, for all of them
            <input data-testid="batch-credit" value={credit} disabled={busy !== null} placeholder="Author, licence" onChange={(e) => setCredit(e.target.value)} />
          </label>
        </>
      )}

      {(error ?? (saveable.length > 0 ? problem : null)) && <p className="error" role="alert" data-testid="batch-error">{error ?? problem}</p>}
      <div className="deck-actions">
        <Button type="submit" size="lg" data-testid="batch-save" disabled={busy !== null || problem !== null || saveable.length === 0}>
          {saveable.length > 0 ? `Save ${countText(saveable.length, "deck")}` : "Save"}
        </Button>
        <Button size="lg" variant="secondary" data-testid="batch-cancel" disabled={busy !== null} onClick={onCancel}>Close</Button>
      </div>
    </form>
  );
}
