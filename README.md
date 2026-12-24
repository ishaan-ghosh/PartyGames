# PartyGames

Party games for one shared screen and everyone's phones. Host on a laptop hooked to the TV, and friends join by scanning a QR code. No screen? Everyone plays from their phones.

**Games:**
- **Doodle Dash:** draw and guess.
- **Fill Me In:** fill the blank, and bet on which answer the judge picks. It ships with no cards: add decks at `/decks` first (see below).
- **Lofty:** buy floating islands, trade them, and mind the storm.
- **Puff Up:** name something in the category and pass the puffer on before it pops.

Specs live in `docs/superpowers/specs/`.

## Develop

```bash
pnpm install
pnpm dev            # web on :5173 (also on your LAN IP), rooms on :8787
```
Open http://localhost:5173 on the laptop and click **Host on this screen**. Phones on the same Wi-Fi scan the QR code.

```bash
pnpm typecheck && pnpm test   # unit + room + worker tests
pnpm exec playwright install chromium   # once, before the first pnpm e2e
pnpm e2e                      # Playwright: real Worker, real Durable Objects
```
`pnpm e2e` builds the app and starts its own server on :8787, so stop `pnpm dev` first. Set `E2E_PORT` to use another port. That server runs with a fixed test edit key (`e2e/test-key.ts`, which wins over `party/.dev.vars`). The deck tests make uniquely named placeholder decks and delete them afterwards.

## Decks (Fill Me In)

Fill Me In's cards come from a shared deck library. Anyone can see the deck list. Adding, replacing, downloading and deleting decks needs the **edit key**.

1. Make a key: `openssl rand -base64 32`. It must be at least 24 characters; without one, the library is read-only.
2. **Local dev:** put it in `party/.dev.vars` (git-ignored), then restart `pnpm dev`:
   ```
   DECKS_EDIT_KEY=<your key>
   ```
3. **Production:** set it once as a secret:
   ```bash
   pnpm --filter @party/server exec wrangler secret put DECKS_EDIT_KEY
   ```
4. Open `/decks`, type the key once (the browser remembers it; **Forget key** clears it), and add decks by pasting text, picking a `.txt` file, or picking a PDF of printable cards. The preview shows problems before you save. To edit a deck, download it, change the file, and replace it.

A deck file is plain UTF-8 text, at most 512 KB:

```
name: Placeholder Deck
spice: mild
credit: Placeholder Author, CC BY 4.0

[prompts]
Prompt 1 ___.
___ + ___ = Prompt 2.

[answers]
Answer 1.
Answer 2.
```

- `name:` is 1–40 characters; `spice:` is `mild`, `spicy` or `wild`.
- `credit:` is optional, up to 200 characters. It shows at `/decks` and in the lobby, so use it to name the author and licence of cards you didn't write.
- A run of 3 or more underscores is a blank; a prompt has 0–3 blanks.
- Cards are 1–200 characters, at most 2,000 per deck. Blank lines and lines starting with `#` are ignored, and duplicates are merged.
- **PDFs** are read in your browser and never uploaded. The page guesses which pages are prompts (the ones with blanks); correct the page list and tap **Sort again** if it's wrong. Scanned pictures of cards have no text to read.
- **Add several PDFs** reads many at once, one deck each, and leaves out cards the library already has.
- Only add cards you have the right to use. Anyone who can open the site can play with them.
- The library holds at most 100 decks, 30,000 cards and 6 MB of card text.

## Deploy (Cloudflare free plan)

```bash
pnpm --filter @party/server exec wrangler login   # once
pnpm cf:deploy
```

## Layout

| Path | What |
|---|---|
| `shared/` | protocol, game-module interface, deck parser and formatter, utilities, design tokens |
| `ui/` | React UI kit shared by the app and games |
| `party/` | Cloudflare Worker, the `Room` Durable Object (`RoomCore` holds the logic) and the `DeckLibrary` Durable Object |
| `games/doodle-dash/` | rules (`src/rules`) and screen/phone views (`src/client`) |
| `games/fill-me-in/` | rules (`src/rules`) and screen/phone views (`src/client`) |
| `games/lofty/` | rules (`src/rules`) and screen/phone views (`src/client`) |
| `games/puff-up/` | rules (`src/rules`) and screen/phone views (`src/client`) |
| `apps/web/` | the website: home, join, lobbies, game stage, `/decks` |
