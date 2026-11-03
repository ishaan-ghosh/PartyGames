# Fill Me In — Design

- **Date:** 2026-11-04
- **Status:** Draft for review
- **Scope:** The second game, Fill Me In (fill-in-the-blank cards), plus the shared deck library it
  draws its cards from and the platform hook that hands those cards to a game.
- **Builds on:** [Party Platform + Doodle Dash](2026-11-03-party-platform-design.md). Platform rules
  (device roles, modes, identity, reconnection, hibernation, the 12-player cap) apply unchanged unless
  this spec says otherwise.

## 1. Purpose

A fill-in-the-blank party game for the owner's friend group. Each round one player judges and
everyone else plays a card into a prompt's blank. Our own twist: while the judge decides, the other
players bet on which answer the judge will pick, so you score for being funny and for reading the
judge.

Remote play is a first-class case: the host shares the TV view over a call (e.g. Discord), which runs a
second or more behind. So **everything a player must act on in time is on their own phone**; the TV is
for the shared laugh.

### Content policy

Fill Me In ships with **no cards**. All card content lives in the deck library (§3) and is added by the
site owner. The repo holds no playable card content: tests use placeholder fixtures such as
`Prompt 1 ___` and `Answer 7`. (Decided 2026-11-04. The owner asked that no cards be written for the
game, and bundling another game's published cards was ruled out to keep the game original.)

### Success criteria

1. With at least one deck in the library, a host starts Fill Me In with 3+ players and plays to the end,
   both in **screen + phones** mode and in **phones-only** mode.
2. A phone that sleeps or reloads mid-round rejoins with its hand, write-ins left, played answer, bet
   and score intact.
3. Decks can be added, replaced, downloaded and deleted at `/decks` with the edit key, and never
   without it.
4. Everything runs on Cloudflare's free plan, with no new paid services.

### Non-goals

Built-in or generated cards, importing PDFs, editing single cards in the browser (edit = download,
change, replace), moderation or filtering of write-ins, per-player deck permissions, teams, saving
game history.

## 2. Rules

### Players and setup

- 3–12 players (`minPlayers: 3`, `maxPlayers: 12`). Late joiners watch until the next game (platform rule).
- Each player is dealt **7 answer cards** and gets **write-ins** for the whole game (setting, default 2).
- **Judge order** is the seated order (join order). The game lasts `seated players × judgeTurns`
  rounds, so everyone judges the same number of times.

### Settings (host, in the lobby)

| Setting | Values | Default |
|---|---|---|
| Decks | `"all"` or a list of deck ids (max 100) | `"all"` |
| Judge turns per player | 1, 2, 3 | 1 |
| Play time | 45, 60, 90 s | 60 s |
| Write-ins per player | 0, 1, 2, 3 | 2 |

`"all"` resolves at Start to every deck in the library, so it picks up decks added later.

### A round

1. **Play** (play-time setting).
   - The prompt and the judge's name show on the TV and on every phone.
   - Every seated player except the judge plays one answer per blank. A blank takes a hand card or a
     write-in (typed text, 1–80 characters after trimming; each write-in used costs one from the
     budget). A 2-blank prompt takes 2 answers, in order, and they may mix cards and write-ins.
   - A played answer is locked.
   - The phase ends when every *connected* non-judge seated player has played, or when time runs out.
     Players who haven't played by then sit the round out (they can still bet).
2. **Reveal** (judge-paced).
   - The played answers are shuffled and anonymous. On the judge's phone **Next** reveals the next
     answer; on the TV it drops into the blank.
   - If the judge doesn't tap, the next answer reveals itself after 8 s.
   - **Betting opens as each answer appears**: every seated player except the judge may bet on any
     revealed answer except their own, and may change their bet until the pick. Players who sat out
     may bet on any answer.
3. **Pick** (45 s, starting when the last answer is revealed).
   - The judge picks the winning answer on their phone. Bets close at the pick.
   - **Crowd pick:** if the judge runs out of time, the answer with the most bets wins (ties broken by
     the game's seeded random). If nobody bet either, the round ends with no winner.
4. **Score** (6 s).
   - The winning answer's author gets **+3**. Each correct bet gets **+1** (crowd picks included).
   - The TV and phones show the winner, who wrote every answer, and who bet on what.
   - Hands refill to 7 and the judge role passes on.

### Small rounds

- **No answers played:** the round is skipped straight to the next one.
- **One answer:** it is revealed and wins automatically (+3). No betting.
- **Two answers:** the judge picks as usual, but betting is off (each player's only legal bet would be
  the other answer).
- Betting needs **at least 3 answers**.

### End

After the last round's score phase the game is over. Highest score wins; equal scores share a place.

### Disconnects and skips

- **Judge offline:** a judge who is offline at the start of their round, or drops during it, gets 10 s
  of grace measured from when they dropped (so a judge already gone for 10 s is skipped at once). If
  they're not back when the grace ends, the round is **skipped**: no points, bets are void, played hand
  cards go back to their owners' hands and spent write-ins are refunded. The skipped round still counts
  toward the game length. If the pick timer runs out before the grace does, the crowd pick happens as
  usual instead.
- **Player offline:** an answer played before dropping still counts. Their bet (if any) still counts.
- **Host Skip** (platform `skip` command): skips the current round the same way.
- Dropping below 3 connected players mid-game uses the platform's continue-or-end prompt. Play still
  works with fewer answers (see Small rounds).

### Cards

- Decks are merged and **duplicate text is dropped**: comparison ignores case and collapses whitespace.
- The game keeps **only the cards it can use**. At setup it shuffles the merged prompts and keeps the
  first `rounds`, then shuffles the merged answers and keeps
  `7 × players + Σ over kept prompts of blanks × (players − 1)`: enough that nobody ever runs dry.
  Worst case (12 players, 3 judge turns, all 3-blank prompts) is 1,272 answers.
- If the decks hold fewer answers than that, the game keeps them all and reshuffles played answers back
  into the draw pile when it empties.
- **Start is refused** if the chosen decks have fewer prompts than rounds, or fewer than `8 × players`
  answers. The host sees what's missing, e.g. "The chosen decks have 6 prompts; this game needs 8. Pick
  more decks or fewer judge turns."
- No prompt or answer repeats within a game (except through the reshuffle above).

### Display of answers

- An answer fills a blank inline. One trailing `.` is dropped when the blank isn't at the very end of
  the prompt.
- A prompt with no blank takes one answer, shown after the prompt.

## 3. Decks

### Deck file

Plain UTF-8 text, pasted in or picked as a `.txt` file:

```
name: Office Life
spice: spicy

[prompts]
Nobody at work knows about my ___.
___ + ___ = my whole weekend.

[answers]
A forgotten lunch in the office fridge.
```

- **Header:** `name:` (1–40 characters) and `spice:` (`mild`, `spicy` or `wild`), each once, before the
  first section. Keys are case-insensitive.
- **Sections:** `[prompts]` and `[answers]`, each at most once, in either order. Each non-empty line in a
  section is one card.
- **Blanks:** a run of 3 or more underscores is one blank. A prompt has 0–3 blanks; more is an error.
- **Ignored:** blank lines, lines starting with `#`, and surrounding whitespace. A UTF-8 BOM is ignored.
  Line endings may be `\n` or `\r\n`.
- **Duplicates** within a deck are merged silently (same comparison as §2 Cards).
- **Limits:** cards 1–200 characters; at most 2,000 cards per deck (prompts + answers); files at most
  512 KB.
- **Valid deck:** has a name, a spice level, and at least one card. A deck may hold only prompts or only
  answers; Start checks the merged totals.
- **Errors** carry a line number and a short reason ("line 14: prompt has 4 blanks, max 3"). Invalid
  lines are reported but don't block saving as long as the deck stays valid; the preview shows them
  first.
- The parser and its formatter (deck → text, used for download) live in `shared/`, so the browser
  preview and the server agree exactly.

### Deck library

- **Storage:** one new SQLite-backed Durable Object class, `DeckLibrary`, with a single instance named
  `main`. Each deck is stored under its own key (`deck:<id>` → `{id, name, spice, prompts, answers,
  updatedAt}`) plus a small index of metadata. A full deck is at most ~400 KB, under the 2 MB value limit.
- **Library caps:** at most 100 decks; deck names unique ignoring case.
- **Ids:** random, made by the server on create.
- **Free plan:** the library uses the same Durable Object allowance as rooms (5 GB stored, 100,000
  requests a day, checked 2026-11-04). A large collection is a few MB at most.

### HTTP API (on the existing Worker)

| Method and path | Key | Result |
|---|---|---|
| `GET /api/decks` | no | `{decks: [{id, name, spice, prompts, answers, updatedAt}]}` (counts only, no card text) |
| `GET /api/decks/:id` | yes | the deck as text (the formatter's output), for download |
| `POST /api/decks` | yes | body = deck text → `201 {id, warnings}` |
| `PUT /api/decks/:id` | yes | body = deck text, replaces the deck → `200 {id, warnings}` |
| `DELETE /api/decks/:id` | yes | `204` |

- **Key:** `Authorization: Bearer <key>`, compared in constant time with the `DECKS_EDIT_KEY` secret.
  If the secret isn't set, every keyed request gets `503 {"error":"Deck editing isn't set up."}`:
  editing fails closed.
- **Errors:** `400` with line errors when the text isn't a valid deck; `401` for a missing or wrong key;
  `404` unknown deck; `409` duplicate name or more than 100 decks; `413` body over 512 KB; `429` after
  5 wrong keys within a minute from one IP (tracked in the library object's memory; it resets if the
  object is evicted, which is acceptable for a friend site).
- The Worker routes `/api/decks*` to the library object; nothing else under `/api/` changes.
- The room reads decks by calling the library object directly (Durable Object RPC), not over HTTP.

### Deck manager page (`/decks`)

- A new route in `apps/web`, usable on phones and laptops.
- Lists every deck: name, spice badge, prompt and answer counts, last updated.
- **Edit key:** typed once per device, remembered in that browser (`localStorage`, wrapped in
  try/catch), with a "Forget key" button. Without a key the page is read-only.
- **Add / Replace:** paste text or pick a `.txt` file. A live preview, from the shared parser, shows
  the name, spice, counts, the first 5 prompts and answers, and every line error, before **Save**.
  Replace keeps the deck's id, so lobbies that picked it keep it.
- **Download:** saves the deck as `<name>.txt` (keyed request).
- **Delete:** asks to confirm.
- Server errors show inline in plain words.

### Picking decks in the lobby

- The Fill Me In settings form fetches `GET /api/decks` and lists every deck with its spice badge and
  counts. Tapping toggles a deck. **All** sets `decks: "all"`; **None** clears the list. Toggling any deck
  while on All switches to an explicit list of every other deck.
- An empty library shows "No decks yet." with a **Manage decks** link. The link opens `/decks` in a new
  tab, so a TV host doesn't leave the lobby.
- Players' waiting screens show the chosen deck names, looked up from the same public list.
- A deck deleted after it was picked is skipped at Start. If nothing is left, Start is refused.
- `parseSettings` validates shapes only (ids are 1–64 characters, at most 100). It can't know which ids
  exist.

## 4. Platform changes

### Content hook on `GameModule`

An optional hook in `shared/src/game.ts` lets a game ask the room for library content before setup:

```ts
type Spice = "mild" | "spicy" | "wild";
interface ContentRequest { decks: "all" | string[] }
interface GameContent { decks: { id: string; name: string; spice: Spice; prompts: string[]; answers: string[] }[] }

interface GameModule<S, A, Settings> {
  // ...existing members...
  content?: {
    request(settings: Settings): ContentRequest;
    /** A user-facing reason this content can't start a game, or null to go ahead. */
    check(settings: Settings, content: GameContent, players: PlayerInfo[]): string | null;
  };
  setup(players: PlayerInfo[], settings: Settings, seed: number, now: number, content?: GameContent): S;
}
```

The rules stay pure: content arrives as data, like `seed` and `now`. Doodle Dash doesn't declare
`content`, and its start path stays synchronous and unchanged.

### Start flow for a game with content

1. The host sends `start`. The room checks what it checks today (lobby phase, host, enough players).
   If a start is already in flight, the new one is ignored.
2. The room asks `game.content.request(settings)` and calls the library (`DeckLibrary` RPC), with a 5 s
   timeout. The library returns the decks that still exist.
3. **Re-check after the wait:** other messages can run while the room waits. If the phase is no longer
   lobby, the host changed, the settings changed, or there are now too few players, the start is
   dropped and the host gets "Settings changed while starting. Press Start again."
4. `game.content.check(...)`: a non-null reason goes to the host as an error, and the room stays in the
   lobby.
5. Otherwise `setup(players, settings, seed, now, content)` runs and the game starts exactly as today.

- A library failure (timeout, error, or the free plan's daily limit) sends the host "Couldn't load
  decks. Try again." and leaves the room in the lobby.
- New error code `CANT_START` carries these messages. `NOT_ENOUGH_PLAYERS` stays as it is.
- The host's Start button shows "Starting…" until the phase changes or an error arrives.
- The room can't hibernate mid-wait (it's busy), so the in-flight flag can live in memory.

### Saving the game's cards

The kept cards (§2 Cards) go in the game state, but `splitSave` moves them into parts of at most 500
cards each, with a rev fixed for the whole game. They're written once at start and skipped by every
later save, like Doodle Dash's stroke chunks. The room record holds only indices (hands, piles,
answers played) and the write-in texts.

### Config and packaging changes (need the owner's approval before the plan runs)

- `party/wrangler.jsonc` and `party/wrangler.local.jsonc`: add the `DeckLibrary` Durable Object binding
  and a `v2` migration with `new_sqlite_classes: ["DeckLibrary"]`.
- `party/src/env.ts`: the `DeckLibrary` namespace and `DECKS_EDIT_KEY?: string`.
- `playwright.config.ts`: the e2e server gets a fixed test key (`wrangler dev --var
  DECKS_EDIT_KEY:<test key>`), so e2e can create decks through the API. CI needs no secret.
- Workers-pool tests: whatever binding config the library tests need (`party/vitest.workers.config.ts`).
- New workspace package `games/fill-me-in` with its own `package.json` and `tsconfig.json`, plus
  `@party/fill-me-in` dependencies in `apps/web` and `party` and the matching lockfile update.
- **Production secret:** the owner sets `DECKS_EDIT_KEY` once with `wrangler secret put`. Until then the
  library is read-only (fails closed).

## 5. Screens and phones

- **Look:** our own style, not black-and-white cards. Accent `#e53170` (the `--pink` token), emoji ✍️,
  tagline "Fill the blank. Read the room." Prompt cards use the accent; answer cards are light raised
  tiles with large type; the platform's dark theme and springy motion carry through.
- **TV:** a big prompt card; a player strip with a ✓ for each player who has played and a crown on the
  judge; a timer ring. On reveal each answer drops into the blank; a counter shows how many have bet
  (never on what). At the pick the winner bursts out, then authors and bettors' avatars appear on each
  answer. A scoreboard shows between rounds and a podium at the end.
- **Player phone:** the prompt is always at the top. The hand is a 2-column grid of tappable cards (each
  ≥ 48 px tall), then "✏️ Write-in (2 left)". On a multi-blank prompt picks are numbered 1, 2, 3 and
  **Play** enables once every blank is filled. After playing: "Waiting for others" with your answer
  shown. During reveal and pick: the revealed answers as a list; tap one to bet; your own is greyed
  out as "yours". Score: the points you gained.
- **Judge phone:** "4 of 6 played" during play; then the current answer large with **Next**; then
  every answer listed with **Pick this one**. The judge never sees bets.
- **Phones-only:** phones already show the prompt and answers, so they add a compact scoreboard
  and the reveal.
- **Sound:** card played, reveal pop, winner fanfare, timer tick, made the same way as Doodle Dash's
  effects. They play on the TV, or on phones when there's no TV; the platform mute applies.
- One-thumb use, no page scroll during play except inside the hand grid on small phones.

## 6. Actions and views

### Actions (validated with zod in `parseAction`)

- `play {answers: ({card: string} | {writeIn: string})[]}`: one entry per blank, `card` is a hand card id.
- `reveal {}`: judge only, reveal the next answer.
- `bet {answerId: string}`: any seated non-judge player, during reveal and pick, not their own answer.
- `pick {answerId: string}`: judge only, after every answer is revealed.

Anything out of turn or invalid is refused with a short `rejected` reason and logged (platform rule).

### Views (`view()` is the only path to clients)

- **Everyone** (screen, spectators, players): phase and deadline, round number and total, judge id,
  prompt text and blank count, who has played (yes/no per player), revealed answers in reveal order
  (text only), bet count, scores. After the pick: winner id, each answer's author, every bet, and the
  points each player gained.
- **A player** additionally sees their own hand (`{id, text}` ×7), write-ins left, which revealed answer
  is theirs (`mine: true` on that one only), their own bet, and whether they're judging.
- **Hidden until the pick:** authors (except your own), bets (except your own), the unrevealed answers.
  The judge's view has no bets at all.
- No view carries the card piles.

Everything a reconnecting phone needs is in its view, so the game needs no `sync` event.

## 7. Error handling

- Library unreachable, over its free daily limit or timing out at Start: "Couldn't load decks. Try
  again." The room stays in the lobby.
- Too few cards: Start is refused with a reason (§2 Cards).
- Bad deck text: line errors in the preview, and `400` with the same errors from the server.
- Wrong key: `401`, then `429` after repeated failures. Missing secret: `503`, writes refused.
- Out-of-turn or invalid actions: refused and logged; no error to the player (platform rule).
- Write-in text: trimmed and capped at 80 characters, with control characters removed. React escapes it
  on render.

## 8. Testing

- **Rules (Vitest):** deal and refill; judge rotation and the N-turn game length; multi-blank order and
  mixing cards with write-ins; the write-in budget; play timeout and sit-outs; judge-paced reveal and
  the 8 s auto-reveal; betting (not your own, change until the pick, opens per revealed answer, needs 3+
  answers); crowd pick, including ties and no bets; scoring; the small-round cases; judge grace and
  skipped rounds (cards and write-ins returned); host skip; redaction in `view()` for screen, player and
  judge; dedupe; keeping only the cards it can use; reshuffle; and refused starts for too few cards.
- **Deck parser and formatter (Vitest):** the format rules, limits, line errors, BOM and CRLF, and
  formatting and re-parsing round-trips.
- **Library and room (Vitest + workers pool):** create, replace, download and delete with the key; every
  error status; the 429 limit; fail-closed without the secret; the room's start fetch, including a
  settings change while it waits, a deck deleted after it was picked, library failure and timeout, and
  a double Start; saving and restoring card parts across hibernation.
- **End to end (Playwright, Chromium + WebKit):** create a placeholder deck through the API with the test
  key; one screen plus three phones play a full round with a write-in and bets, and the scores update;
  a phones-only round; the `/decks` page adds and deletes a deck.
- **Manual:** real iPhones (Safari) on the deployed site, with one remote player watching a shared
  screen over a call.

## 9. Future work

- Puff Up, reworked (own spec, next): hot-potato categories with a 3D timer, no elimination, and answer
  checks through Workers AI's free tier with a group vote as fallback. Its category packs may reuse the
  deck library as a second kind of deck.
- Remembering the host's last deck choice per device.
- Small extras from the brainstorm: *Who Wrote That?* and a drawing telephone game that reuses Doodle
  Dash's canvas.
