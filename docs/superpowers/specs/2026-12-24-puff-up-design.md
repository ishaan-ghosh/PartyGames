# Puff Up — Design

- **Date:** 2026-12-24
- **Status:** Approved for build under the owner's "do whatever you want, make it fun" brief
- **Builds on:** [Party Platform](2026-11-03-party-platform-design.md) §8 and the later note in the
  [Fill Me In spec](2026-11-04-fill-me-in-design.md) §10 (no elimination, group vote).

## 1. Purpose

An original hot-potato word game. A pufferfish stares at one player and swells. Name something in the
category to send it to the next player. Whoever it's looking at when it pops gets spiked.

Changes from the first sketch, to keep it free and instant: **the table is the judge**. There is no AI
or outside service. An answer counts unless the others vote it down.

### Success criteria

1. 2+ players finish a default game in both screen + phones and phones-only mode.
2. No client can work out when the puffer will pop.
3. An answer reaches every screen fast enough that play feels like passing something.

### Non-goals

Dictionaries, AI judging, elimination, teams, the ghost and aiming ideas from the first sketch.

## 2. Rules

- **Players:** 2–12. The order is a seeded shuffle of the seats, redrawn each round.
- **Settings:** pops 5, 8 or 12 (default 8); speed `chill`, `normal` or `frantic` (default normal); packs
  (`everyday`, `silly`, `brainy`; default all); up to 40 custom categories, 60 characters each, shown only to the host.

### A round

1. **Ready** (4 s): the category shows, and the puffer picks who starts. After a pop, the spiked player starts.
2. **Puffing:** the player it faces types an answer.
   - Cleaned with the shared `cleanText`; 1–40 characters.
   - Refused, with a reason on their phone only, if it was already said this round. The comparison ignores case, punctuation,
     a leading "a", "an" or "the", a plural ending, and one typo in words of 5+ letters.
   - Otherwise it counts, scores **+1**, and the puffer turns to the next connected player at once.
3. **Pop:** the player it faces is spiked: **−2**, never below 0. Everyone who gave at least two standing
   answers this round gets **+1**. The pop shows for 5 s with every answer given, then the next round starts.

### Votes

Each answer can be voted on by everyone but its author until 5 s after it lands, or until the pop.

- **Nope:** when more than half of the other connected players say nope, the answer is struck out, its point is
  taken back, and the puffer swings back to its author. An answer struck out can't be given again this
  round. A player can be sent back at most twice a round, so a group can't pin someone down.
- **Nice!:** when at least half of them (and at least 2) say nice, it's a **deep cut**: +1 more, and the
  puffer breathes out, adding 4 s to its fuse. Once per answer. Only a round's first three deep cuts add
  time, so a table that likes everything still gets its pop.

With 2 players, one nope is enough and there is no deep cut.

### The fuse

Drawn at the start of each round from the seed: chill 45–80 s, normal 30–60 s, frantic 18–38 s. Every answer
shortens what's left by 3%, and never below 1.5 s, so a player always has a moment to react.

**The fuse is secret.** Views carry only a puff stage, 0–4. The stage rises at fixed shares of the fuse, each moved by up to
±8% of it at random, and the last stage begins somewhere between 70% and 90%. No deadline, fuse length, seed or timer appears in any view.

### End

After the last pop, a 10 s podium. Highest score wins; equal scores share a place.

### Dropping out

- If the player it faces goes offline, the puffer moves on after 3 s. Nobody is spiked while offline: a pop in that window hits nobody.
- Kicked players leave the order. Late joiners watch.
- If the room itself restarts, the player it faces has 10 s to come back, answers whose votes were still open stand, and a pop that came due meanwhile hits nobody.
- Fewer than 2 seated players connected at the start of a round: the game pauses until 2 are back.
- Host Skip: during Ready or Puffing, throws the category out without a pop (it doesn't count toward the total); during Pop or the podium, moves on.
- `onAction` catches up on due timers first, so an answer sent after the pop can't count.

## 3. Categories

At least 40 original categories per pack, each a short "Name…" line that has dozens of possible answers and
suits a mixed group. No category repeats in a game until its pool runs out.

## 4. Views

- **Everyone:** phase, round and total, category, the order, who it faces, puff stage, this round's answers with author, vote counts and
  whether each was struck out or a deep cut, scores, and who was spiked.
- **A player also gets:** their own votes, and why their last answer was refused.
- `publicSettings` shows custom categories only to a host phone outside play, and a count to everyone else, as Doodle Dash does.

## 5. Look

- Name **Puff Up**, emoji 🐡, tagline "Say something. Pass it on.", accent `#f5b83d`.
- **TV:** our own pufferfish, drawn in SVG: round, worried eyes, stubby fins. It grows and gets spikier with each stage, wobbles
  faster, and turns to face the player in a ring of avatars. Answers fly out as bubbles. The pop is a burst of spikes and a screen shake
  (a plain fade with reduced motion).
- **Phone, your turn:** the whole screen takes the accent color, the category sits on top, and the input is focused with **Send** beside it. Vibrates
  briefly where supported.
- **Phone, not your turn:** who has it, the newest answer with big **Nope** and **Nice!** buttons, and how many turns until yours.
- **Phones-only:** the puffer sits above those controls.
- **Sound:** `card` on an answer, `correct` on a deep cut, `turnEnd` on a nope, `pop` on the pop, `fanfare` on the podium. No ticking, which would give the fuse away.

## 6. Testing

Vitest covers: matching (case, articles, plurals, typos, short words); turn passing; every vote threshold for 2, 3, 4 and 12
players; the send-back limit; scoring and the floor at 0; fuse ranges, shortening, the 1.5 s minimum and deep cuts; offline and kicked
holders; pausing, Skip and the end; category repeats; custom categories staying private. A redaction test plays seeded games and checks that no view
contains the fuse, a deadline or the seed. An e2e test plays one screen plus three phones through answers, a nope and a pop.
