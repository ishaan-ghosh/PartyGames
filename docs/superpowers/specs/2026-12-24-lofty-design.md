# Lofty — Design

- **Date:** 2026-12-24
- **Status:** Approved for build under the owner's "do whatever you want, make it fun" brief
- **Builds on:** [Party Platform](2026-11-03-party-platform-design.md). Platform rules apply unchanged.

## 1. Purpose

An original property-trading party game set on floating islands. Everyone flies an airship around a ring
of six archipelagos, buys islands, builds lanterns on them, and charges docking fees.

Its own name, theme, board, prices, events and rules. It is not a copy of any published board game: no
borrowed names, spaces, cards, tokens, layout or artwork.

What makes it a party game rather than a long evening:

- **Nobody is ever knocked out**, and the game has a fixed number of rounds.
- **You choose your move** from three options, so a turn is a decision and not only luck.
- **Everybody acts on other people's turns:** sealed-bid auctions and deals happen on every phone.

### Success criteria

1. 2+ players finish a default game in both screen + phones and phones-only mode.
2. A phone that reloads mid-auction gets its coins, islands, bid and offers back.
3. The TV shows a 3D board, and a flat board where WebGL is missing or reduced motion is on.

### Non-goals

House rules, saved games, computer players, mortgages, player elimination.

## 2. Board

24 spaces in a ring. Space `i` is a **special** when `i % 4 === 0`; the three spaces after each special
form one **archipelago**.

| Space | Special | Effect when you stop there |
|---|---|---|
| 0 | Home Harbor | Collect 50 (on top of the 100 for passing or reaching it) |
| 4, 16 | Gust | Draw an event |
| 8 | Skyport | Your next move may be to any space instead of a roll option |
| 12 | Lantern Market | Your upgrade this turn costs half |
| 20 | Storm Eye | Move the storm |

| Archipelago | Color | Islands (price) |
|---|---|---|
| Mosswick | `#4fb06d` | Fernrest (60), Dewdrop Ledge (70), Old Mossback (80) |
| Copperkettle | `#e08a3c` | Rivet Row (90), Steamhouse (100), The Boiler (110) |
| Pillowreef | `#f08bb4` | Featherbed (120), Snoozer's Shoal (130), Duvet Point (150) |
| Glasswater | `#3fb8c4` | Mirrormere (160), Icicle Steps (180), The Prism (200) |
| Emberlight | `#e4573d` | Lantern Hill (220), Cinder Walk (240), Firefly Roost (260) |
| Starfall | `#8b6cf0` | Comet's Tail (280), Moonmilk Dairy (310), The Observatory (350) |

**Docking fee** = `price × 0.25 × lanterns × set`, rounded to the nearest 5.
Lantern factor for 0–3 lanterns: 1, 2, 3.5, 5. Set factor for owning 1, 2 or 3 of the archipelago: 1, 1.5, 2.
One lantern costs half the island's price, rounded to the nearest 5.

## 3. Rules

- **Players:** 2–12. Everyone starts at Home Harbor with **500** coins. Turn order is join order.
- **Settings:** rounds 6, 10 or 14 (default 10); pace `relaxed` or `quick` (quick halves every decision timer; default relaxed).

### A turn

1. **Roll** (15 s, then automatic). Two six-sided dice.
2. **Move** (20 s). Fly the first die, the second die, or their sum. The phone names each destination,
   its owner and its fee. After Skyport, any space is also allowed. Timeout picks the sum.
   **Doubles** also let you move the storm, before you land.
3. **Land.**
   - *Unowned island:* **Offer** (15 s): buy it at its price, or send it to auction. Timeout, or not enough coins, sends it to auction.
   - *Someone else's island:* pay the fee, unless the storm is there.
   - *Your own island or a special:* the effect above.
4. **Auction** (15 s, or once every connected player has bid). Sealed: every player, the lander
   included, bids 0 or 10 to their coins. Highest pays their bid; ties go to whoever is next in turn
   order counting from the lander. If nobody bids, the island stays unowned. All bids are then shown.
5. **Build** (15 s). The player on turn may add one lantern to one island they own, then ends the turn.
   Skipped when they can't afford or don't own anything to build on.

### The storm

Starts on space 12. The island under it earns no fees. After each full round it drifts 1–3 spaces
forward. Doubles and the Storm Eye let a player place it on any space (15 s; timeout leaves it).

### Deals

Outside auctions, any player can offer another a deal: islands and coins each way. One open offer per
player, lasting 45 s. The other accepts or declines on their phone; the offer is checked again at that
moment and is void if either side can no longer honour it. A deal must move at least one thing.
Lanterns travel with their island.

### Running out of coins

A payment you can't cover sells your lanterns (half cost), then islands (half price), cheapest first,
until it's covered. Anything still owed is forgiven. The first time you end at under 50 coins this way
you get a one-time **lifeline** of 150.

### Events

A shuffled deck, reshuffled when empty, of at least 14 original events, each one short line with an
immediate effect. For example: a tailwind that moves you ahead 3; everyone pays you 15; the richest
player pays every other player 10; a free lantern on your cheapest island; swap places with the player in
last; the storm jumps to the most valuable island; no fees until your next turn.

### End

After the last round, a 12 s podium. **Score = coins + island prices + lantern costs** (net worth). Equal scores share a place.

### Dropping out

- An offline player's decisions use a 4 s timer and the timeout choice; they bid 0. Someone who has only
  just dropped gets 10 s from the drop, because a phone needs 3 to 4 s to reconnect.
- A kicked player's turns are skipped, their offers void, and their islands go back to unowned.
- Fewer than 2 seated players connected at the start of a turn: the game pauses until 2 are back.
- Host Skip applies the current step's timeout choice at once.
- `onAction` catches up on due timers first, so a late bid can't count.

## 4. Views

- **Everyone:** phase, deadline, round, whose turn, dice and options, every player's coins, islands,
  position and net worth, island owners and lanterns, the storm, the last event, a log of the last 12
  happenings, who has bid (never how much), and all bids once the auction closes.
- **A player also gets:** their own bid, and offers they made or received.
- Other players' open bids and offers never leave the server. Views never contain the event deck, its order or the seed.

## 5. Look

- Name **Lofty**, emoji 🏝️, tagline "Buy the sky. Mind the storm.", accent `#3fb8c4`.
- **TV:** a 3D ring of floating islands (react-three-fiber, primitives only, no downloaded models). Low-poly
  islands tinted by archipelago, glowing lanterns, a banner in the owner's color, bobbing airships in
  player colors that fly along the ring, a dark swirling storm, soft clouds, and a camera that eases toward the action.
  A side panel shows net worth; a ticker shows the log. Lazy-loaded; a flat SVG board replaces it without WebGL or with reduced motion.
- **Phone:** the current decision first and large. Below it, tabs: **Mine** (coins, islands by archipelago), **Deals**, **Board** (a compact list of spaces).
  Bids use a stepper with quick +10 / +50 / All in. No page scroll except inside a tab.
- **Phones-only:** phones add the flat board above the tabs.
- **Sound:** existing effects: `tick` in the last 5 s, `card` on a purchase, `pop` on a fee, `turnEnd` when the storm moves, `fanfare` on the podium.

## 6. Testing

Rules are deterministic (`now` and a seed passed in) and covered by Vitest: fees for every lantern and set
count; each landing case; sealed bids, ties and no bids; bids above coins refused; build limits and the half-price market;
storm drift, placement and fee blocking; deals, including ones that became impossible; forced sales, forgiveness and the lifeline; every event;
timeouts, offline and kicked players, pausing, Skip, and the end; and redaction in `view()` for the TV,
a spectator, a player and an opponent. A property test plays 200 seeded games with random legal actions
and checks that coins never go negative, each island has at most one owner, and every game ends.
An e2e test plays one screen plus three phones through a purchase, an auction and a deal.
