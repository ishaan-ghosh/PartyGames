import { DECK_LIMITS } from "@party/shared";
import { Button } from "@party/ui";
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { cardsFromPages, deckTextFromPdf, formatPages, parsePages, type PdfPageCards } from "./pdfCards";
import { readPdf } from "./pdfRead";
import { countText, previewOf } from "./preview";

export interface DeckEditorProps {
  heading: string;
  hint?: string;
  /** Resolves to an error text to show inline, or null when the save worked (the page then closes the editor). */
  onSave: (text: string) => Promise<string | null>;
  onCancel: () => void;
}

/** Paste or pick a deck file, see what the shared parser makes of it, then Save. */
export function DeckEditor({ heading, hint, onSave, onCancel }: DeckEditorProps) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileNote, setFileNote] = useState<string | null>(null);
  /** Set after a PDF was read: its cards by page, and which pages are prompts (as typed). */
  const [pdf, setPdf] = useState<{ name: string; pages: PdfPageCards[]; last: number } | null>(null);
  const [promptPages, setPromptPages] = useState("");
  const pagesOk = pdf === null || parsePages(promptPages, pdf.last) !== null;
  const preview = useMemo(() => (text.trim() ? previewOf(text) : null), [text]);
  // The editor opens above the list; on a phone the tapped row may be far below, so bring it into view.
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    formRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, []);

  /** Counts picks, so a slow PDF can't overwrite a file picked after it. */
  const pickSeq = useRef(0);

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    const seq = ++pickSeq.current;
    // So picking the same file again still fires a change.
    input.value = "";
    setError(null);
    setPdf(null);
    if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
      await pickPdf(file, seq);
    } else if (file.size > DECK_LIMITS.fileBytes) {
      setFileNote("That file is over 512 KB.");
    } else {
      try {
        const read = await file.text();
        if (seq !== pickSeq.current) return;
        setText(read);
        setFileNote(`Loaded ${file.name}.`);
      } catch {
        setFileNote("Couldn't read that file.");
      }
    }
  }

  async function pickPdf(file: File, seq: number) {
    setFileNote(`Reading ${file.name}…`);
    try {
      const read = await readPdf(file);
      if (seq !== pickSeq.current) return;
      const pages = cardsFromPages(read);
      if (pages.length === 0) {
        setFileNote("No cards found. The PDF may hold pictures of text instead of text.");
        return;
      }
      const name = file.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").slice(0, DECK_LIMITS.nameMax).trim() || "New deck";
      const prompts = pages.filter((p) => p.prompts).map((p) => p.page);
      setPdf({ name, pages, last: read.length });
      setPromptPages(formatPages(prompts));
      setText(deckTextFromPdf(pages, prompts, name));
      setFileNote(`Read ${file.name}. Check the cards below, then fill in the name, spice and credit lines.`);
    } catch (err) {
      if (seq !== pickSeq.current) return;
      console.error("PDF read failed", err);
      setFileNote(err instanceof Error && err.message.startsWith("That PDF") ? err.message : "Couldn't read that PDF.");
    }
  }

  /** Re-sorts the PDF's pages into prompts and answers. This rewrites the text, so it is a button, not a side effect of typing. */
  function applyPages() {
    const pages = pdf && parsePages(promptPages, pdf.last);
    if (pdf && pages) setText(deckTextFromPdf(pdf.pages, pages, pdf.name));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !preview?.canSave) return;
    setBusy(true);
    setError(null);
    const failure = await onSave(text);
    setBusy(false);
    if (failure) setError(failure);
  }

  return (
    <form ref={formRef} className="card deck-editor" data-testid="deck-editor" onSubmit={submit}>
      <h2>{heading}</h2>
      {hint && <p className="deck-hint">{hint}</p>}
      <label>
        Paste the deck text
        <textarea
          data-testid="deck-text"
          className="deck-text"
          value={text}
          rows={10}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          placeholder={"name: Placeholder Deck\nspice: mild\n\n[prompts]\nPrompt 1 ___.\n\n[answers]\nAnswer 1."}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <label>
        Or pick a .txt file, or a PDF of printable cards
        <input data-testid="deck-file" type="file" accept=".txt,text/plain,.pdf,application/pdf" onChange={pick} />
      </label>
      {fileNote && <p className="deck-hint" data-testid="deck-file-note">{fileNote}</p>}

      {pdf && (
        <div className="deck-pdf" data-testid="deck-pdf">
          <label>
            Which pages are prompts?
            <input data-testid="pdf-prompt-pages" value={promptPages} placeholder="1-3, 7" aria-invalid={!pagesOk} onChange={(e) => setPromptPages(e.target.value)} />
          </label>
          <Button variant="secondary" data-testid="pdf-apply" disabled={!pagesOk} onClick={applyPages}>Sort again</Button>
          <p className="deck-hint">
            {pagesOk ? "Sorting again replaces the text above, along with any edits." : `Use page numbers from 1 to ${pdf.last}, like 1-3, 7.`} The PDF stays on this device.
          </p>
        </div>
      )}

      {preview && (
        <section className="deck-preview" data-testid="deck-preview" aria-live="polite">
          {preview.errors.length > 0 && (
            <ul className="deck-errors">
              {preview.errors.map((m, i) => (
                <li key={i} className="error" data-testid="preview-error">{m}</li>
              ))}
            </ul>
          )}
          <p>
            <strong data-testid="preview-name">{preview.name ?? "No name yet"}</strong>
            {preview.spice && <span className="spice-badge" data-spice={preview.spice} data-testid="preview-spice">{preview.spice}</span>}
          </p>
          <p className="deck-hint" data-testid="preview-counts">
            {countText(preview.promptCount, "prompt")} · {countText(preview.answerCount, "answer")}
          </p>
          {preview.credit && <p className="deck-hint" data-testid="preview-credit">Cards: {preview.credit}</p>}
          {preview.prompts.length > 0 && (
            <>
              <h3>First prompts</h3>
              <ul className="deck-cards">
                {preview.prompts.map((c, i) => <li key={i} data-testid="preview-prompt">{c}</li>)}
              </ul>
            </>
          )}
          {preview.answers.length > 0 && (
            <>
              <h3>First answers</h3>
              <ul className="deck-cards">
                {preview.answers.map((c, i) => <li key={i} data-testid="preview-answer">{c}</li>)}
              </ul>
            </>
          )}
        </section>
      )}

      {error && <p className="error" role="alert" data-testid="deck-editor-error">{error}</p>}
      <div className="deck-actions">
        <Button type="submit" size="lg" data-testid="deck-save" disabled={busy || !preview?.canSave}>
          {busy ? "Saving…" : "Save"}
        </Button>
        <Button size="lg" variant="secondary" data-testid="deck-cancel" disabled={busy} onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}
