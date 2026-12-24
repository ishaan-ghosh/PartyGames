import { DECK_LIMITS } from "@party/shared";
import { Button } from "@party/ui";
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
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
  const preview = useMemo(() => (text.trim() ? previewOf(text) : null), [text]);
  // The editor opens above the list; on a phone the tapped row may be far below, so bring it into view.
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    formRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, []);

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setError(null);
    if (file.size > DECK_LIMITS.fileBytes) {
      setFileNote("That file is over 512 KB.");
    } else {
      try {
        setText(await file.text());
        setFileNote(`Loaded ${file.name}.`);
      } catch {
        setFileNote("Couldn't read that file.");
      }
    }
    // So picking the same file again still fires a change.
    input.value = "";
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
        Or pick a .txt file
        <input data-testid="deck-file" type="file" accept=".txt,text/plain" onChange={pick} />
      </label>
      {fileNote && <p className="deck-hint" data-testid="deck-file-note">{fileNote}</p>}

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
