import type { DeckApiError, DeckSummary } from "@party/shared";
import { Banner, Button } from "@party/ui";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { storage } from "../lib/storage";
import { createDeck, deleteDeck, downloadDeck, listDecks, replaceDeck } from "./api";
import { BatchImport } from "./BatchImport";
import { DeckEditor } from "./DeckEditor";
import { saveText } from "./download";
import { countText, previewOf } from "./preview";
import "./decks.css";

type ListState =
  | { status: "loading" }
  | { status: "error"; error: string }
  | { status: "ready"; decks: DeckSummary[] };

type EditorTarget = { kind: "add" } | { kind: "replace"; deck: DeckSummary };

interface Notice { tone: "good" | "bad"; text: string }

/**
 * A failed call in plain words. A 401 says how to fix the key (every wrong-key try counts toward the
 * per-IP lockout, which friends on the same Wi-Fi share); a 400 adds the server's deck errors.
 */
function failureText(r: { status: number; error: string; detail: DeckApiError | null }): string {
  if (r.status === 401) return `${r.error} Tap "Forget key" and enter it again.`;
  return [r.error, ...(r.detail?.deckErrors ?? [])].join(" ");
}

function updatedText(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, { dateStyle: "medium" });
}

/** /decks: list, add, replace, download and delete decks. Read-only until the edit key is entered. */
export function DecksPage() {
  const [key, setKey] = useState<string | null>(() => storage.getDecksKey());
  const [keyInput, setKeyInput] = useState("");
  const [list, setList] = useState<ListState>({ status: "loading" });
  /** The decks last loaded. The bulk import stays open on them if a reload fails, so nothing typed is lost. */
  const [known, setKnown] = useState<DeckSummary[]>([]);
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [batch, setBatch] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  // Notices sit above the list; after a tap on a row far down a phone screen, scroll the new one into view.
  const noticeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (notice) noticeRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [notice]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    // Only the newest request may set the list (a slow older one must not overwrite it).
    const seq = ++loadSeq.current;
    const r = await listDecks();
    if (seq !== loadSeq.current) return;
    if (r.ok) setKnown(r.value);
    setList(r.ok ? { status: "ready", decks: r.value } : { status: "error", error: r.error });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function saveKey(e: FormEvent) {
    e.preventDefault();
    // Trimmed: a key pasted with a stray space or newline would otherwise never match.
    const trimmed = keyInput.trim();
    if (!trimmed) return;
    storage.setDecksKey(trimmed);
    setKey(trimmed);
    setKeyInput("");
    setNotice(null);
  }

  function forgetKey() {
    storage.clearDecksKey();
    setKey(null);
    setEditor(null);
    setBatch(false);
    setConfirmId(null);
    setNotice(null);
  }

  async function download(deck: DeckSummary) {
    if (!key) return;
    setBusyId(deck.id);
    setNotice(null);
    const r = await downloadDeck(deck.id, key);
    setBusyId(null);
    if (!r.ok) {
      setNotice({ tone: "bad", text: failureText(r) });
      if (r.status === 404) void load();
      return;
    }
    saveText(deck.name, r.value);
  }

  async function remove(deck: DeckSummary) {
    if (!key) return;
    setBusyId(deck.id);
    setNotice(null);
    const r = await deleteDeck(deck.id, key);
    setBusyId(null);
    setConfirmId(null);
    setNotice(r.ok ? { tone: "good", text: `Deleted "${deck.name}".` } : { tone: "bad", text: failureText(r) });
    await load();
  }

  async function save(target: EditorTarget, text: string): Promise<string | null> {
    if (!key) return "Enter the edit key first.";
    const r = target.kind === "add" ? await createDeck(text, key) : await replaceDeck(target.deck.id, text, key);
    if (!r.ok) return failureText(r);
    const skipped = r.value.warningCount > 0 ? ` ${countText(r.value.warningCount, "line")} skipped.` : "";
    setEditor(null);
    setNotice({ tone: "good", text: `Saved "${previewOf(text).name ?? "the deck"}".${skipped}` });
    await load();
    return null;
  }

  return (
    <main className="decks" data-testid="decks-page">
      <header className="decks-head">
        <a className="btn btn-secondary" href="/" data-testid="decks-home">← Back to start</a>
        <h1>Decks</h1>
      </header>

      <section className="card decks-key">
        {key ? (
          <div className="decks-key-row">
            <p data-testid="decks-key-status">Edit key saved on this device.</p>
            <Button variant="secondary" data-testid="decks-key-forget" onClick={forgetKey}>Forget key</Button>
          </div>
        ) : (
          <form className="decks-key-form" data-testid="decks-key-form" onSubmit={saveKey}>
            <label>
              Edit key
              <input
                data-testid="decks-key-input"
                type="password"
                value={keyInput}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                onChange={(e) => setKeyInput(e.target.value)}
              />
            </label>
            <Button type="submit" data-testid="decks-key-save" disabled={!keyInput.trim()}>Save key</Button>
            <p className="deck-hint" data-testid="decks-readonly">
              Without the key you can look at the decks but not change them. The key is kept on this device only.
            </p>
          </form>
        )}
      </section>

      {notice && (
        <div data-testid="decks-notice" ref={noticeRef}>
          <Banner tone={notice.tone}>{notice.text}</Banner>
        </div>
      )}

      <section className="decks-list">
        <div className="decks-list-head">
          <h2>Library</h2>
          {key && !editor && !batch && (
            <div className="deck-actions">
              <Button data-testid="deck-add" onClick={() => { setEditor({ kind: "add" }); setConfirmId(null); }}>Add a deck</Button>
              {/* Needs the loaded list: it checks the library for repeats first. */}
              <Button variant="secondary" data-testid="deck-add-many" disabled={list.status !== "ready"} onClick={() => { setBatch(true); setConfirmId(null); setNotice(null); }}>
                Add several PDFs
              </Button>
            </div>
          )}
        </div>

        {batch && key && (
          <BatchImport
            library={known}
            editKey={key}
            onCancel={() => setBatch(false)}
            onDone={(saved, failed) => {
              if (failed === 0) setBatch(false);
              setNotice(failed === 0
                ? { tone: "good", text: `Saved ${countText(saved, "deck")}.` }
                : { tone: "bad", text: `Saved ${countText(saved, "deck")}; ${countText(failed, "deck")} failed. See below.` });
              void load();
            }}
          />
        )}

        {editor && key && (
          <DeckEditor
            key={editor.kind === "add" ? "add" : editor.deck.id}
            heading={editor.kind === "add" ? "Add a deck" : `Replace "${editor.deck.name}"`}
            hint={editor.kind === "replace" ? "The deck keeps its place, so lobbies that picked it still have it." : undefined}
            onSave={(text) => save(editor, text)}
            onCancel={() => setEditor(null)}
          />
        )}

        {list.status === "loading" && <p className="loading">Loading…</p>}
        {list.status === "error" && (
          <div className="card decks-state">
            <p className="error" role="alert" data-testid="decks-list-error">{list.error}</p>
            <Button variant="secondary" data-testid="decks-retry" onClick={() => { setList({ status: "loading" }); void load(); }}>Retry</Button>
          </div>
        )}
        {list.status === "ready" && list.decks.length === 0 && (
          <p className="card decks-state" data-testid="decks-empty">No decks yet.{key ? " Add one above." : ""}</p>
        )}
        {list.status === "ready" && list.decks.length > 0 && (
          <ul className="deck-rows">
            {list.decks.map((d) => (
              <li key={d.id} className="card deck-row" data-testid="deck-row" data-deck-id={d.id} data-deck-name={d.name}>
                <div className="deck-row-info">
                  <strong className="deck-name">{d.name}</strong>
                  <span className="spice-badge" data-spice={d.spice} data-testid="deck-spice">{d.spice}</span>
                  <span className="deck-hint" data-testid="deck-counts">
                    {countText(d.promptCount, "prompt")} · {countText(d.answerCount, "answer")}
                  </span>
                  {d.credit && <span className="deck-hint" data-testid="deck-credit">Cards: {d.credit}</span>}
                  <span className="deck-hint" data-testid="deck-updated">Updated {updatedText(d.updatedAt)}</span>
                </div>
                {key && confirmId === d.id ? (
                  <div className="deck-actions">
                    <p className="deck-confirm">Delete "{d.name}"? This can't be undone.</p>
                    <Button variant="danger" data-testid="deck-delete-confirm" disabled={busyId === d.id} onClick={() => remove(d)}>
                      {busyId === d.id ? "Deleting…" : "Yes, delete"}
                    </Button>
                    <Button variant="secondary" data-testid="deck-delete-cancel" disabled={busyId === d.id} onClick={() => setConfirmId(null)}>Cancel</Button>
                  </div>
                ) : key ? (
                  <div className="deck-actions">
                    <Button variant="secondary" data-testid="deck-download" disabled={busyId === d.id} onClick={() => download(d)}>Download</Button>
                    <Button variant="secondary" data-testid="deck-replace" disabled={busyId === d.id || editor !== null || batch} onClick={() => { setEditor({ kind: "replace", deck: d }); setConfirmId(null); }}>Replace</Button>
                    <Button variant="ghost" data-testid="deck-delete" disabled={busyId === d.id} onClick={() => setConfirmId(d.id)}>Delete</Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
