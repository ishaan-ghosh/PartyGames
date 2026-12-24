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
second or more behind. So **everything a player must act on in time is on their own phone**, countdowns
included; the TV is for the shared laugh.

### Content policy

Fill Me In ships with **no cards**. All card content lives in the deck library (§3) and is added by the
site owner. Specs, docs, tests and fixtures use placeholder text only (`Prompt 1 ___`, `Answer 7`), never
playable cards. (Decided 2026-11-04. The owner asked that no cards be written for the game, and
bundling another game's published cards was ruled out to keep the game original.)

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
change, replace), moderation or filtering of write-ins beyond control characters, per-player deck
permissions, teams, saving game history.

## 2. Rules

### Players and setup

- 3–12 players (`minPlayers: 3`, `maxPlayers: 12`).
- Each player is dealt **7 answer cards** and gets **write-ins** for the whole game (setting, default 2).
- **Judge order** is the seated order (join order). The game lasts `seated players × judgeTurns`
  rounds, so everyone judges the same number of times.
- **Late joiners** watch as spectators until the next game (platform rule). `onPresence` ignores ids
  that aren't seated, and spectators get the same view as the TV.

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
   - Every seated player except the judge may play. A play has exactly `max(1, blanks)` entries, one per
     blank, in order. Each entry is a hand card or a write-in. Hand cards in one play must be distinct;
     each write-in used costs one from the budget. Write-in rules: see §6.
   - A played answer is locked.
   - The phase ends at the deadline, or early once **at least one player has played and every connected
     non-judge seated player has**. Players who haven't played by then sit the round out (they can
     still bet).
2. **Reveal** (judge-paced).
   - The played answers are shuffled and anonymous. Each gets an id equal to its position in the reveal
     order (see §6).
   - The first answer appears at once. Each next one appears when the judge taps **Next** on their
     phone, or by itself 8 s after the previous one. On the TV each answer drops into the blank.
   - **Betting opens as each answer appears**: every seated player except the judge may bet on any
     revealed answer except their own, and may change their bet until the pick. Players who sat out may
     bet on any answer.
3. **Pick** (45 s, starting when the last answer is revealed).
   - The judge picks the winning answer on their phone. Bets close at the pick.
   - **Crowd pick:** if the judge runs out of time, the answer with the most bets wins (ties broken by the
     game's seeded random). If nobody bet, the round ends with no winner.
4. **Score** (6 s).
   - The winning answer's author gets **+3**. Each correct bet gets **+1** (crowd picks included).
   - The TV and phones show the winner, who wrote every answer, and who bet on what.
   - The round's played hand cards go to the **discard pile**, then hands refill to 7, then the judge
     role passes on.

### Small rounds

- **No answers played:** the "No answers" notice shows (§2 Notices), there's no winner, and the round
  counts toward the game length.
- **One answer:** it is revealed and wins automatically (+3), whether or not the judge is online. No
  betting.
- **Two answers:** the judge picks as usual, but betting is off.
- Betting needs **at least 3 answers**, so **3-player games never have betting**: the judge plus two
  players can produce at most two answers.

### Pausing

If fewer than **3 seated players** are connected when a round would start, the game **pauses**: no
game timers run except the end check below, and every device shows "Waiting for players…". It resumes with the next round as soon as 3
are connected. The host can still End the game while paused (Skip does nothing then). The check runs
only between rounds; a drop mid-round never freezes it.

If the game would pause but every remaining round's judge was kicked or has been offline for 10 s or
more, nothing playable is left, so the **game ends** instead of pausing. While paused, this end check
runs again on every presence change and when an offline remaining judge reaches 10 s offline; that is
the only timer a paused game keeps.

### Notices

A skipped round, or a round with no answers, shows a 3 s **notice** phase: "Round skipped" or "No
answers". It gives no points and reveals nothing beyond the notice. Host Skip ends a notice early. The
pause check runs after it, before the next round.

### Judge offline

- **Before their round:** if the judge was kicked, or has been offline for 10 s or more, when their round
  would start, their turn is **skipped**: the "Round skipped" notice shows (§2 Notices), the round counts
  toward the game length, and then the next round starts (the pause check runs again first). A judge
  who wasn't kicked and has been offline for less than 10 s at that moment falls under the next rule
  instead.
- **During their round:** play continues as normal, and answers auto-reveal every 8 s. If the judge is
  offline after the last reveal, the crowd pick happens at the **later** of (last reveal + 8 s) and
  (judge's drop + 10 s), and never after the pick deadline. So the last answer always gets at least 8 s
  of betting. While the judge is offline, the view's Pick deadline is that crowd-pick time, so phones
  count down to it. A judge who comes back in time picks as usual, and the deadline returns to the
  normal one.

### Players offline or kicked

- An answer played before dropping still counts, and so does a bet.
- A **kicked** player is offline for good: their played answer and bet stand, their judge turns are
  skipped (rule above), and they stay on the scoreboard. The room tells the game a departure was a kick
  through `onPresence`'s new `reason` argument (§4 Kick reason).

### Host Skip

The platform `skip` command:
- **During Play, Reveal or Pick:** the round is skipped. No points, bets are void, played hand cards go
  back to their owners' hands, and spent write-ins are refunded. It counts toward the game length. The
  "Round skipped" notice shows and nothing more is revealed: no authors, no bets, no unrevealed answers.
- **During Score or a notice:** it ends early, and Score's points stand.

### End

After the last round the game is over. Highest score wins. The game's own podium shows equal scores as a
shared place; the platform's results list (`lastResults`) is unchanged.

### Timers

`onAction` first catches up on any timers that are due (as Doodle Dash does), so a play, bet or pick
that arrives after its deadline but before the alarm fires is refused or handled as the timeout would
handle it. Example: a pick 1 ms after the pick deadline becomes a crowd pick.

### Cards

- Decks are merged and **duplicate text is dropped**: comparison ignores case and collapses whitespace.
- **Keeping only what the game can use.** At setup the game shuffles the merged prompts and keeps the
  first `rounds`. Then it shuffles the merged answers and keeps
  `7 × players + Σ over kept prompts of max(1, blanks) × (players − 1)`, so in a normal game nobody ever
  runs dry. Worst case (12 players, 3 judge turns, all 3-blank prompts) is 1,272 answers.
- If the decks hold fewer answers than that, the game keeps them all. **Whenever the draw pile is empty
  at refill time, the discard pile is shuffled into it.** With at least `7 × players` answers in the game
  this can never leave a hand short: played cards are discarded before hands refill.
- **Write-ins are never cards:** they don't enter the draw or discard piles.
- **Start is refused** if the chosen decks have fewer prompts than rounds, or fewer than `8 × players`
  answers. The host sees what's missing, e.g. "The chosen decks have 6 prompts; this game needs 8. Pick
  more decks or fewer judge turns."
- No prompt repeats within a game. Answers repeat only through the reshuffle.

### Display of answers

- An answer fills a blank inline. One trailing `.` is dropped when the blank isn't at the very end of the
  prompt.
- A prompt with no blank takes one answer, shown after the prompt.

## 3. Decks

### Deck file

Plain UTF-8 text, pasted in or picked as a `.txt` file:

```
name: Placeholder Deck
spice: mild

[prompts]
Prompt 1 ___.
___ + ___ = Prompt 2.

[answers]
Answer 1.
```

- **Header:** `name:` (1–40 characters) and `spice:` (`mild`, `spicy` or `wild`), each exactly once, before
  the first section. Keys and spice values are case-insensitive. Any other line before the first section
  is a line error.
- **Sections:** `[prompts]` and `[answers]`, each at most once, in either order. Each non-empty line in a
  section is one card.
- **Blanks:** a run of 3 or more underscores is one blank. A prompt has 0–3 blanks; more is a line error.
- **Ignored:** blank lines, lines starting with `#`, and surrounding whitespace. A UTF-8 BOM is ignored.
  Line endings may be `\n` or `\r\n`.
- **Cleaning:** names and cards are cleaned with the same control/format-character filter as write-ins
  (§6) and have whitespace runs collapsed.
- **Duplicates** within a deck are merged silently (same comparison as §2 Cards).
- **Limits:** cards 1–200 characters (code points); files at most 512 KB. More than 2,000 cards
  (prompts + answers, after merging duplicates) makes the whole deck invalid; nothing is cut.
- **Valid deck:** has a name, a spice level, at least one card, and no more than 2,000 cards. A deck may
  hold only prompts or only answers; Start checks the merged totals.
- **Line errors** carry a line number and a short reason ("line 14: prompt has 4 blanks, max 3"). The
  bad line is skipped. They don't block saving as long as the deck stays valid; the preview lists them
  first, and the server returns them as `warnings`.
- **Deck errors** (no name, no spice, no cards, over 2,000 cards) block saving.
- The parser and its formatter (deck → text, used for download) live in `shared/`, so the browser
  preview and the server agree exactly. Formatting then parsing returns the same deck.

### Deck library

- **Storage:** one new SQLite-backed Durable Object class, `DeckLibrary`, with a single instance named
  `main`. Each deck is stored under its own key (`deck:<id>` → `{id, name, spice, prompts, answers,
  updatedAt}`), plus a small index of metadata. A full deck is at most ~800 KB as UTF-16, under the 2 MB
  value limit.
- **Library caps:** at most 100 decks, at most **30,000 cards** and at most **6 MB of card text** in the
  whole library, counted as UTF-8 bytes of the cleaned card text (the same unit as the 512 KB file
  limit); deck names unique ignoring case. A create or replace that would break a cap is refused
  with `409`. The caps keep a Start with every deck chosen well inside the Workers RPC limit (32 MiB) and
  memory limit (128 MB).
- **Ids:** random, made by the server on create.
- **Free plan:** the library uses the same Durable Object allowance as rooms (5 GB stored, 100,000
  requests a day, checked 2026-11-04).

### HTTP API (on the existing Worker)

| Method and path | Key | Result |
|---|---|---|
| `GET /api/decks` | no | `{decks: [{id, name, spice, promptCount, answerCount, updatedAt}]}` (no card text) |
| `GET /api/decks/:id` | yes | the deck as text (the formatter's output), for download |
| `POST /api/decks` | yes | body = deck text → `201 {id, warnings}` |
| `PUT /api/decks/:id` | yes | body = deck text, replaces the deck → `200 {id, warnings}` |
| `DELETE /api/decks/:id` | yes | `204` |

- **Routing:** the Worker matches exactly `/api/decks` and `/api/decks/<id>` and forwards them with
  `stub.fetch` to the library object, so `CF-Connecting-IP` arrives intact. Parsing runs in the library
  object, not in the Worker. Nothing else under `/api/` changes.
- **Key check** (in the library object, in this order):
  1. If the secret `DECKS_EDIT_KEY` is missing or shorter than 24 characters, every keyed request gets
     `503 {"error":"Deck editing isn't set up."}`: editing fails closed.
  2. If this IP has had 5 wrong keys within the last minute, `429` (even for a correct key).
  3. The key comes from `Authorization: Bearer <key>`. Its SHA-256 digest is compared with the secret's
     using `crypto.subtle.timingSafeEqual`. Missing or wrong: `401`, and the failure counts toward the
     IP's limit. The counts live in the object's memory and reset if it is evicted, which is acceptable
     for a friend site.
- **Generating the key:** `openssl rand -base64 32`.
- **Other errors:** `400` with the deck errors and line errors when the text isn't a valid deck; `404`
  unknown deck; `409` duplicate name or a broken library cap; `413` body over 512 KB.
- The room reads decks by calling the library object directly (Durable Object RPC), not over HTTP.

### Deck manager page (`/decks`)

- A new route in `apps/web`, usable on phones and laptops.
- Lists every deck: name, spice badge, prompt and answer counts, last updated.
- **Edit key:** typed once per device, remembered in that browser (`localStorage`, wrapped in
  try/catch), with a "Forget key" button. Without a key the page is read-only.
- **Add / Replace:** paste text or pick a `.txt` file. A live preview, from the shared parser, shows the
  name, spice, counts, the first 5 prompts and answers, and every deck and line error, before **Save**.
  Replace keeps the deck's id, so lobbies that picked it keep it.
- **Download:** a keyed fetch saved as `<name>.txt`.
- **Delete:** asks to confirm.
- Server errors show inline in plain words.

### Picking decks in the lobby

- The Fill Me In settings form fetches `GET /api/decks` and lists every deck with its spice badge and
  counts. Tapping toggles a deck. **All** sets `decks: "all"`; **None** clears the list. Toggling any
  deck while on All switches to an explicit list of every other deck.
- An empty library shows "No decks yet." with a **Manage decks** link. The link opens `/decks` in a new
  tab, so a TV host doesn't leave the lobby.
- Players' waiting screens show the chosen deck names, looked up from the same public list (see the
  `LobbySummary` platform change in §4).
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

`RoomCore` stays free of Cloudflare APIs. `CoreDeps` gains `loadContent(req: ContentRequest):
Promise<GameContent>` and `now(): number`. The adapter (`room.ts`) implements them as the `DeckLibrary`
RPC raced against a 5 s timeout, and `Date.now`; tests pass fakes. `pending` reads `now()` after the
wait and uses that time for the re-check, `setup` and the broadcast, so deadlines and client clocks
aren't skewed by the wait.

1. The host sends `start`. The core checks what it checks today (lobby phase, host, enough players). If
   a start is already in flight, the new one is ignored.
2. For a game with `content`, the core records what it started from (phase, gameId, hostId, the settings
   as JSON) and returns `{persist: false, pending}`, where `pending` is a promise of the final `Handled`.
   The adapter awaits `pending`, then runs its usual `after(h.persist)` (save, alarm, and so on).
3. Inside `pending`, the core calls `loadContent(game.content.request(settings))`. The library returns the
   decks that still exist.
4. **Re-check after the wait.** Other messages run while the room waits (storage input gates don't hold
   them back during an outgoing RPC). The start is dropped if:
   - the phase isn't lobby, the gameId changed, the settings JSON changed, or the hostId changed. The
     host gets "Settings changed while starting. Press Start again."
   - fewer than `minPlayers` players are connected. The host gets the usual `NOT_ENOUGH_PLAYERS` text.
5. The core re-reads the connected players in join order and passes that list to both
   `game.content.check(...)` and `setup(...)`. A non-null reason from `check` goes to the host as an
   error, and the room stays in the lobby.
6. Otherwise `setup(players, settings, seed, now, content)` runs, and the room enters play and
   broadcasts exactly as the synchronous start does today.

- **Errors** go to the host's current connection, if there is one. A library failure (timeout, error, or
  the free plan's daily limit) sends "Couldn't load decks. Try again." and leaves the room in the lobby.
- **New error code** `CANT_START` carries these messages. `NOT_ENOUGH_PLAYERS` stays as it is.
- **The in-flight flag** lives in memory. The room can't hibernate mid-wait, because the 5 s timeout
  timer keeps it awake.

### Kick reason

`onPresence(state, playerId, connected, now)` gains an optional fifth argument, `reason?: "kicked"`.
room-core's kick case passes it; disconnects don't. Doodle Dash ignores it. Fill Me In uses it to skip a
kicked judge's rounds at once (§2 Judge offline).

A second reason, `"restored"`, means the room itself restarted and dropped everyone. Play then waits for
those players until they return, are kicked, or time runs out. If anyone's socket survived, the room only
hibernated, and the drop is an ordinary disconnect without a reason.

### Saving the game's cards

The kept cards (§2 Cards) go in the game state, but `splitSave` moves them into parts of at most 500
cards each, with a rev derived from the game's seed. They're written once at start and skipped by every
later save, like Doodle Dash's stroke chunks. The room record holds only indices (hands, piles, answers
played) and the write-in texts. If a card part is missing on restore, the game can't continue: it ends
with the scores as they stand.

### Platform UI changes

- **`ClientGame.LobbySummary`** (optional component, props `{ settings: unknown }` as the player
  receives them): rendered on the non-host waiting card under the game's name, so Fill Me In can list
  the chosen decks. Doodle Dash doesn't provide one.
- **Host Start state:** `HostPanel` shows "Starting…" after Start is pressed, until the phase changes, an
  error arrives, or 8 s pass. A `CANT_START` or `NOT_ENOUGH_PLAYERS` error stays visible to the host until
  their next Start press or a phase change, instead of being cleared by the next room message.
- **Text filter:** the control/format-character filters in `party/src/room-core.ts`
  (`CONTROL_OR_FORMAT`, `CONTROL_OR_FORMAT_EXCEPT_EMOJI`) move to `shared/src/text.ts`, so the room, the
  game rules and the deck parser share them.

### Config and packaging changes (need the owner's approval before the plan runs)

- `party/wrangler.jsonc` and `party/wrangler.local.jsonc`: add the `DeckLibrary` Durable Object binding
  and a `v2` migration with `new_sqlite_classes: ["DeckLibrary"]`.
- `party/src/env.ts`: the `DeckLibrary` namespace and `DECKS_EDIT_KEY?: string`.
- `playwright.config.ts`: the e2e server gets a fixed test key (`wrangler dev --var
  DECKS_EDIT_KEY:<test key>`), so e2e can create decks through the API. CI needs no secret.
- **Chromium sandbox:** `use.launchOptions: { chromiumSandbox: true }` (owner-approved 2026-11-04,
  commit ea5932e on `feat/v1`, not yet on main) must be on the implementation branch's base, and stays.
  Playwright only ever targets localhost. If Ubuntu CI runners block the sandbox ("No usable
  sandbox!"), CI needs a step such as `sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0`
  before e2e: a `ci.yml` change to approve then. One CI run settles it.
- `party/vitest.workers.config.ts`: the workers pool binds the test key through `miniflare.bindings`.
  The fail-closed cases (no secret, short secret) are tested in plain Vitest against an
  `authorize(env, req, now, failures)` helper, where `failures` is the per-IP counter store passed in.
- New workspace package `games/fill-me-in` with its own `package.json` and `tsconfig.json`, plus
  `@party/fill-me-in` dependencies in `apps/web` and `party` and the matching lockfile update.
- **Local dev:** `pnpm dev` needs a git-ignored `party/.dev.vars` containing `DECKS_EDIT_KEY` before
  `/decks` can save. (`.dev.vars` is already git-ignored.)
- **Production secret:** the owner sets `DECKS_EDIT_KEY` once with `wrangler secret put`. Until then the
  library is read-only (fails closed).
- **Not changed:** CI stays Chromium-only. WebKit runs locally with a throwaway Playwright config, as
  for v1.

## 5. Screens and phones

- **Look:** our own style, not black-and-white cards. Accent `#e53170` (the `--pink` token), emoji ✍️,
  tagline "Fill the blank. Read the room." Prompt cards use the accent; answer cards are light raised
  tiles with large type; the platform's dark theme and springy motion carry through.
- **TV:** a big prompt card; a player strip with a ✓ for each player who has played and a crown on the
  judge; a timer ring. On reveal each answer drops into the blank; a counter shows how many have bet
  (never on what). At the pick the winner bursts out, then authors and bettors' avatars appear on each
  answer. A scoreboard shows between rounds, "Waiting for players…" while paused, and a podium at the end.
- **Every phone** shows the current phase's countdown during Play and Pick, from the view's deadline and
  `serverNow()`, so remote players never depend on the delayed stream.
- **Player phone:** the prompt is always at the top. The hand is a 2-column grid of tappable cards (each
  ≥ 48 px tall), then "✏️ Write-in (2 left)". On a multi-blank prompt picks are numbered 1, 2, 3 and
  **Play** enables once every blank is filled. After playing: "Waiting for others" with your answer
  shown. During reveal and pick: the revealed answers as a list; tap one to bet; your own is greyed out
  as "yours". Score: the points you gained.
- **Judge phone:** "4 of 6 played" during play; then the current answer large with **Next** and the
  auto-reveal countdown; then every answer listed with **Pick this one**. The judge sees only how many
  have bet, never on what.
- **Phones-only:** phones already show the prompt and answers, so they add a compact scoreboard and the
  reveal.
- **Sound:** card played, reveal pop, winner fanfare, timer tick, made the same way as Doodle Dash's
  effects. They play on the TV, or on phones when there's no TV; the platform mute applies.
- One-thumb use, no page scroll during play except inside the hand grid on small phones.

## 6. Actions and views

### Actions (validated with zod in `parseAction`)

- `play {answers: ({card: string} | {writeIn: string})[]}`: exactly `max(1, blanks)` entries, in blank
  order. `card` is a hand card id; card ids in one play must be distinct and in the player's hand.
- `reveal {}`: judge only, reveal the next answer.
- `bet {answerId: string}`: any seated non-judge player, during reveal and pick, a revealed answer that
  isn't their own.
- `pick {answerId: string}`: judge only, after every answer is revealed.

Anything out of turn or invalid is refused with a short `rejected` reason and logged (platform rule).

**Write-in text:** whitespace runs (newlines and tabs included) collapse to one space first, then
control and format characters are removed with `CONTROL_OR_FORMAT_EXCEPT_EMOJI` (which keeps emoji
joiners), and the text is trimmed. The result must be 1–80 code points, or the whole play is refused.
React escapes it on render. Deck names and cards are cleaned the same way, in the same order, with their
own length limits (§3).

### Answer ids

At the start of Reveal each answer gets an id equal to its position in the shuffled reveal order
(`"0"`, `"1"`, …). Ids never come from the author, the seat, the submission order or card ids, so they
reveal nothing about who wrote what. Every viewer sees the same id for the same answer.

### Views (`view()` is the only path to clients)

- **Everyone** (TV, spectators, players): phase and its deadline, paused flag, round number and total,
  judge id, prompt text and blank count, who has played (yes/no per player), revealed answers in reveal
  order as `{id, text}`, bet count, scores. After the pick: winner id, each answer's author, every bet,
  and the points each player gained.
- **A player** additionally sees their own hand (`{id, text}` ×7), write-ins left, which revealed answer
  is theirs (`mine: true` on that one only), their own bet, and whether they're judging.
- **Hidden until the pick:** authors (except your own), bets (except your own, and the count), the
  unrevealed answers. The judge's view carries only the bet count. A skipped round never reveals any of
  these.
- No view carries the card piles or other players' hands.

Everything a reconnecting phone needs is in its view, so the game needs no `sync` event.

## 7. Error handling

- Library unreachable, over its free daily limit or timing out at Start: "Couldn't load decks. Try
  again." The room stays in the lobby.
- Too few cards: Start is refused with a reason (§2 Cards).
- Bad deck text: deck and line errors in the preview, and `400` with the same errors from the server.
- Wrong key: `401`, then `429` after repeated failures. Missing or short secret: `503`, writes refused.
- Out-of-turn or invalid actions: refused and logged; no error to the player (platform rule).
- Too few players online between rounds: the game pauses (§2 Pausing).

## 8. Testing

- **Rules (Vitest):**
  - deal, discard-then-refill, and reshuffle when the draw pile empties;
  - judge rotation and the N-turn game length;
  - multi-blank plays: entry count, order, distinct cards, mixing cards with write-ins, the write-in
    budget and cleaning;
  - Play ending early (and not ending on zero plays), the timeout and sit-outs;
  - the judge-paced reveal and the 8 s auto-reveal;
  - betting: not your own, change until the pick, opens per revealed answer, needs 3+ answers, never in
    3-player games;
  - crowd pick, including ties and no bets;
  - scoring and the small-round cases;
  - pausing below 3 connected and resuming, and ending instead of pausing when nothing playable is left,
    including when the last offline judge passes 10 s while the game is already paused;
  - judge offline before and during the round: a judge long gone still leaves the last answer 8 s of
    betting, and the view's Pick deadline follows the crowd-pick time;
  - kicked players, through the kick reason;
  - notices: 3 s, host Skip ends them early, and the pause check runs after them;
  - host Skip in each phase (refunds, nothing revealed, points kept during Score);
  - timer catch-up in `onAction` (a pick at deadline + 1 ms becomes a crowd pick);
  - answer ids (same for every viewer, not in seat or submission order);
  - redaction in `view()` for TV, spectator, player and judge;
  - dedupe; keeping only usable cards, including no-blank prompts at exactly the formula count;
  - refused starts for too few cards;
  - answer display (trailing-period rule, no-blank prompts).
- **Deck parser and formatter (Vitest):** header and section rules, case-insensitive keys and values,
  stray header lines, limits (cards over 200 characters, over 2,000 cards, files over 512 KB), BOM and
  CRLF, cleaning, line errors versus deck errors, and format-then-parse round-trips.
- **Key check (Vitest):** `authorize` with no secret, a short secret, missing, wrong and correct keys,
  and the 429 lockout ordering (a correct key during lockout still gets 429).
- **Room start flow (Vitest, `room-core.test.ts`):** a fake `loadContent` whose promise the test
  resolves, and a fake `now()`. Cover settings, game, host or player changes while waiting; a double
  Start; a `check` refusal; a load failure; that `check` and `setup` get the re-read player list; that
  `setup` and the broadcast use the post-wait time; and that a kick passes `reason: "kicked"` to
  `onPresence` while a disconnect doesn't.
- **Library and room (Vitest + workers pool):** create, replace, download and delete with the key; every
  error status; the library caps; a library at the caps loads within the 5 s timeout; the room's start
  happy path, a deck deleted after it was picked, and a library failure; saving and restoring card parts
  across hibernation.
- **End to end (Playwright; Chromium in CI, WebKit locally):**
  - create a placeholder deck through the API with the test key, using a unique name per run, and
    delete it at the end (local `.wrangler` state persists between runs);
  - one screen plus **four** phones play a full 1-turn game through to the podium, including a write-in
    and bets, and the scores update. This test sets a longer timeout with `test.setTimeout` in the
    spec file (no config change);
  - a phone reloaded mid-reveal keeps its hand, write-ins left, "yours" marker and bet;
  - a phones-only round;
  - the `/decks` page adds, replaces, downloads and deletes a deck.
- **Manual:** real iPhones (Safari) on the deployed site, with one remote player watching a shared
  screen over a call.

## 9. Delivery

One spec, planned in three milestones that each end green:

1. **Decks:** the shared parser and formatter, the text-filter move, `DeckLibrary`, the HTTP API, and
   the `/decks` page.
2. **Platform:** the content hook, the async Start flow (with `loadContent` and `now` in `CoreDeps`),
   `CANT_START`, the kick reason, `LobbySummary` and the host Start state.
3. **Game:** the Fill Me In rules, views and settings form, registered in the web app and the Worker.

## 10. Future work

- Puff Up, reworked (own spec, next): hot-potato categories with a 3D timer, no elimination, and answer
  checks through Workers AI's free tier with a group vote as fallback. Its category packs may reuse the
  deck library as a second kind of deck.
- Remembering the host's last deck choice per device.
- Small extras from the brainstorm: *Who Wrote That?* and a drawing telephone game that reuses Doodle
  Dash's canvas.
