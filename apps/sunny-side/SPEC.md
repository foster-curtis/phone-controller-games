# Sunny Side Slam — SPEC

> Living spec. Only **decided** items go in the body. Open questions live in §9 until we settle them.
> Repo-wide rules (architecture, phone requirements, hosting, layout): [`PLATFORM.md`](../../PLATFORM.md). Relay protocol: [`apps/relay/SPEC.md`](../relay/SPEC.md).
> Sections that moved out are kept as stubs so `SPEC §…` citations in the code stay valid.
> Last updated: 2026-10-26

## 1. Overview

Same-room party game. A shared screen (TV/laptop browser) runs the game; 2–8 phones act as controllers via a web page (room code or QR, no install). Top-down free-for-all: players are fried eggs on a skillet whose edge is heating up, shoving each other off the pan. (Working title was "Bumper Royale".)

First game in the series (`PLATFORM.md` §1).

## 2. Architecture (settled)

Moved to `PLATFORM.md` §2 (same-room, host-authoritative, input-state-only phones, game-agnostic relay, WebSockets).

## 3. Phone controller requirements (settled)

Moved to `PLATFORM.md` §3.

## 4. Hosting & repo (settled)

Repo-wide hosting and layout: `PLATFORM.md` §4. Relay hosting: relay SPEC §2. Sunny Side specifics:

- **Game domain:** `sunny-side.fostercurtis.dev` (Vercel). Game ID (relay namespace): `sunny-side`.
- **App layout:** `apps/sunny-side/`: `index.html` host (TV): Phaser + Matter; `play.html` controller (phone): no Phaser; `src/host/`, `src/controller/`, `src/shared/`.
- `controller-kit` and `game-kit` live as folders inside this app until a second game shows what's shared (`PLATFORM.md` §4).

## 5. Engine & physics

- **Phaser 4** (current 4.x line) for rendering, scenes, input, tweens, audio, asset loading.
- **Matter.js** as standalone `matter-js` in plain TS (`src/host/sim`, no Phaser imports) for physics: impulse-based collisions with mass, restitution, air friction. Phaser only renders the sim's snapshots.
- Mitigate tunneling/jitter on fast bodies (dash/slam) with physics substeps if needed.
- **Boundary rule:** game state (scores, rounds, player↔input mapping, match flow) lives in plain TS modules outside Phaser scenes. Physics stays swappable (e.g. Rapier) as a contained change.
- Note: most community examples target Phaser 3; expect to translate.

## 6. Game design (v1)

### 6.0 Theme

- **Players:** fried eggs with wobbly yolks (circle-with-a-face art; jiggle on hit).
- **Arena:** a skillet. **Shrink** = the pan's edge overheating and sizzling inward.
- **Ring-out:** sliding off the pan.
- **Slam:** a yolk-first belly flop.
- **Ghosts:** steam wisps; the pulse is a puff of steam.

### 6.1 Scope

- **Players:** 2–8. No bots (2 players = a duel). The title and this range live in `game.meta.ts` (the game's catalog entry, `PLATFORM.md` decision #9): code reads them from there, so change them there.
- **Arena:** one layout, circular, shrinking. **Starting radius scales with player count** for the round.
- **Scoring:** points per round. Last one standing +3; each knockout you cause +1.
  - **Knockout credit = last touch:** whoever last hit the eliminated player within ~3 s gets the point. No recent hitter → no one scores.
- **Match end:** first to a target score that scales with player count (aim: ~8–10 rounds). Exact targets TBD in tuning.
- **No power-ups or variants** in v1.
- **Ghost hazards are in v1:** eliminated players come back as ghosts who can affect the live round. Design: §6.2.

### 6.2 Ghosts

- **Body:** Matter **sensor** (detects overlaps, no collision response). Passes through living players.
- **Spawn:** **4 s** after elimination (was 5 s; changed 2026-10-26).
- **Movement:** free-roaming over the arena via joystick.
- **Ability (press either button):** radial pulse/shove.
  - Weak: ~⅓ of a dash hit. Can tip someone off an edge, can't launch them.
  - Telegraphed: ~0.4 s visible wind-up ring before it fires.
  - Cooldown: ~3 s (was ~4 s; changed 2026-10-26).
- **No charge as a ghost:** holding does nothing extra; each press is one pulse attempt.
- **Scoring:** ghosts never score. Ghost pulses never count as last touch and **don't reset** the last-touch timer, so the living attacker keeps KO credit.
- **Final 1v1:** ghosts **remain active**.
- All numbers are starting values for tuning.

### 6.3 Match flow

- **Lobby:** players join and first see a quick **name** step (~10 chars, prefilled from last time via `localStorage`), then the lobby: pick a color and tap **Ready** (tap again to un-ready; name and color are locked while ready; a pencil button opens a rename popup). The leader picks a **difficulty** (Easy / Medium / Hard: the starting pan size, bigger = easier; Hard = the original 180·√n size, Medium ×1.15, Easy ×1.3; default Medium) and taps Start once every other connected player is ready. Names show on the TV leaderboard/standings.
- **Mid-match joiners** spectate until the next round starts.
- **Eliminated players'** phones switch to ghost controls (§6.2) and show live standings.
- **Disconnected players (mid-round):**
  - Egg **immediately loses all momentum** (velocity zeroed once at disconnect).
  - Their input is reset to neutral, so a stale held joystick can't keep steering.
  - Egg stays in the physics world and **can still be hit** (and knocked out) while the player tries to reconnect.
  - On reconnect within the window, control resumes on the same egg.
  - If the window expires, the egg **stays on the pan as a hittable obstacle** until knocked off (counts as a normal knockout with last-touch credit).
- **Late rejoin (after the window expires):** the relay treats it as a new join. The host matches the returning player by **player key** (§7.1) and **restores their score, name, and color** automatically; they spectate until the next round.

### 6.4 Core mechanics

_All numbers are starting values for tuning._

- **Steering: force-based.** Joystick applies a continuous force; the engine integrates velocity, so steering and knockback combine naturally. Never set velocity directly.
  - Main feel knob: Matter `frictionAir` (per-tick velocity damping), set fairly high for control while keeping hit weight.
- **Facing:** last non-zero stick direction. Used for neutral-stick dashes and visuals.
- **Dash (DASH button, fires on press):** instant impulse in stick direction (facing if neutral). Cooldown ~1.5 s.
- **Slam (SLAM button, hold-and-release):**
  - Hold to charge, up to ~1 s. While charging: reduced movement, vulnerable.
  - Release: large impulse scaled by charge time + brief mass boost (~0.3 s) so the slammer wins the collision.
  - The sim snapshot carries `slamCharge` (0..1) and `slamMax` (still holding at full charge → the max-charge flash).
- **Ring-out:** eliminated when the body's **center** crosses the arena edge.
  - **Ghost knockout:** the sim's `eliminated` event carries `byGhost`: true when no egg gets the credit and a ghost pulse pushed the egg within the same ~3 s credit window (TV text "Knocked out by ghost" instead of "Fell off"). Egg credit always wins. Scoring and last-touch rules are unchanged.
- **Removal:** `Sim.removeEgg(id)` takes a player's egg (and ghost) out of the world at once when they Leave or are removed: no `eliminated` event, no credit, no ghost (a pending ghost spawn is cancelled).
- **Round start:** no input state carries over between rounds; the first input sample of a round only sets the press-counter baseline, so presses made during the countdown never fire.
- **Shrink:** full size for ~10 s → edge pulses as a warning → linear shrink over ~45 s to a minimum radius, then holds until the round ends.

### 6.5 Session leader

- The **first player to join** is the leader. Assigned by the host from join order (a game concept; the relay is unaware).
- Leader's phone shows **Start** in the lobby (enabled at ≥2 players once every other connected player is Ready) and **Next round** on the round-results screen.
- The same controls are always available on the host (TV/laptop).
- Other phones show "Waiting for {leader name}…".
- **Match end:** on the winner screen the leader gets **Rematch** (same players, scores reset) and **Back to lobby** (join/leave, change name/color).
- **Handoff:** if the leader disconnects or leaves, leadership passes to the **next-earliest joined connected player**. It does **not** snap back if the original leader returns.
- **Remove a player** (C3): the leader's phone and the host (TV/laptop) can remove any other player, connected or away (disconnected), in any phase, so their spot and color free up for someone else. The effect is the same as that player tapping **Leave game** (§6.7), plus a relay kick that frees the slot and invalidates their token. The leader can't remove themselves (they can Leave); removal from non-leader phones is ignored. Every list of players a phone or the TV shows carries `playerId` and `connected` so remove controls and the away state can be drawn.

### 6.6 TV presentation

**In-round HUD:**

- Scoreboard (names + points) and round number
- Names over eggs
- Shrink warning (edge pulse)
- **Slam charge:** ring around the charging egg that fills with charge, in the same color as the phone's fill. Egg squashes flatter and the yolk glows hotter as charge builds (anticipation). Brief flash at max charge. The ring is a deliberate tell for opponents.
- **Spectator emoji:** pop in on the side of the screen, float to the top, fade out.
  - Set: 🔥 😂 😱 👏 🍳 (swappable).
  - **0.5 s cooldown** per spectator (was 1 s; changed at C3); cap of ~12 on screen at once (oldest drops first).
  - Glyphs draw with the system emoji stack `theme.emojiFont` (OS-provided; not a brand.css token).

**Screens:** lobby (QR + room code + joined players), round results, match winner.
**Feedback (#33):** the match winner screen has a QR to the feedback form pre-filled for this game (PLATFORM decision #11), in a panel right of the breakdown; every phone's match-end screen has **Give feedback**, which opens the form in a new tab.
Round results and the match winner screen show a **per-round points breakdown** of the round just played (`MatchView.breakdown`, §7.3): for each player who had an egg, the points earned and why (+1 per knockout, naming the victim; +3 survivor) plus who knocked them out (or "fell off", or "Knocked out by ghost" with no name when a ghost pulse pushed them out and no living player got the credit: `out.by` null + `out.ghost` true). Not available right after a host refresh. A player who leaves or is removed drops out of the breakdown shown.

### 6.7 Phone UI states

- **Joining:** room code (prefilled from QR), connecting.
- **Lobby:** name step, then color + Ready (non-leaders; the button reads "Waiting for {leader}…" once ready); leader sees difficulty, **How to play** and Start.
- **Rules** (§6.9): "Watch the TV" and the card count; the leader also has **Next** and **Skip** (the last card's Next reads "Let's play!").
- **Playing:** floating joystick, DASH, SLAM, **pause button** in the top-right corner above DASH/SLAM.
  - **DASH is hidden** (#31): the button is still built but not shown, so SLAM's zone covers the whole right half. The host still handles the dash bit (ghost PULSE uses it). v2 replaces DASH with an action button (§11).
- **Charging:** while SLAM is held, a tapered arc grows clockwise outside the SLAM button (9:00 to 2:00 over the 1 s gauge time), thickening toward its leading end, in `heat` darkening along its length; it flashes once in `yolk-shine` at full charge and is hidden when SLAM is not held.
- **Eliminated:** "Respawn as a ghost in" with a very large countdown 5 → 1 beneath it; the number pulses slightly on each change.
- **Ghost:** same joystick; the DASH/SLAM pair is replaced by a single grey **PULSE** button (not the player color, not dampened). It sends the dash bit/counter, which the host treats as a ghost pulse.
- **Spectating** (mid-match joiners, late rejoiners): no controller. Scores + round number + an **emoji hotbar of 5** reactions (shown on the TV per §6.6).
- **Round results / match end:** standings; leader sees Next round. Both screens also carry the per-round points breakdown of the round just played (§7.3; the final round on match end).
- **Self-paused:** overlay covering the controller with **Resume** and **Leave game**.
- **Game paused** (host tab hidden, §8): overlay with a note to make sure the host screen is open and connected, plus **Leave game**.
- **Reconnecting:** overlay while the socket recovers.

**Self-pause rules:**

- A player can pause at any time from the pause button.
- **Hold-to-pause** (~0.6 s, with a small ring that fills while holding) to prevent accidental pauses mid-fight.
- Mid-round, a self-paused egg follows the **disconnect rules** (§6.3): stops dead, input zeroed, stays hittable.

**Leave game** (full removal, C3; supersedes the original "egg stays, name greyed" rule):

- Tapping **Leave game** removes the player from the room in any phase: their slot frees up, and their score, color and spot are **not** kept (dropped from the roster, standings, the shown breakdown and the host-refresh save). Their color is free for others at once.
- Their egg (or ghost) is taken off the pan with **no points to anyone**; if that leaves ≤1 egg, the round ends under the usual rules (§6.1, +3 to a sole survivor).
- A later join with the same player key is a **brand-new player** (score 0, auto color; spectates if a match is on).
- Only an explicit Leave (or a removal by the leader/host, §6.5) does this. Closing the tab or losing the connection keeps the player's spot, score and color (disconnect and late-rejoin rules, §6.3).

### 6.8 Branding & audio

- Branding is **in v1**, from the brand kit (`apps/sunny-side/src/styles/brand.css`, `public/`, `brand/`). Every visual token (colors incl. the 8 player colors, type scale, spacing, radii, sticker stroke/shadow/tilt) lives in `brand.css` as CSS custom properties, used directly by the controller DOM; `src/shared/theme.ts` mirrors them for Phaser, and `theme.test.ts` fails on drift.
- Brand fonts (Lilita One, Geist, JetBrains Mono) load from Google Fonts per `brand/head.html`, with fallback stacks. Eggs are code-drawn in the mark's style.
- Rebrand = replace the kit files and update `theme.ts` until the parity test passes.
- Audio: see §6.10.

### 6.9 How to play

A rules overview on the TV, built on the shared kit (PLATFORM decision #12): `@pcg/game-kit` runs the card sequence and the DOM card shell, `@pcg/controller-kit` the phone screen; this game owns the copy, the illustrations and the styling. The flow copies Say Cheese (its SPEC §6.2.1).

- **When:** after the leader taps **Start** on the room's **first match**, before the first countdown. **Rematch** skips it. The leader can reopen it from the lobby with **How to play** (TV lobby button and the leader's lobby screen); it then returns to the lobby.
- **Controls:** the leader's phone has **Next** and **Skip** (on the last card only **Let's play!**); the host has Enter / → / Space (Next), Esc (Skip) and gamepad A (Next) / B (Skip). Nobody else can advance it. Every other phone shows "Watch the TV" with the card count.
- **During it:** a leader handoff moves the buttons to the new leader. A player who joins is seated for the match, as in the lobby; a player who leaves is gone, as in the lobby. After the last card or a Skip: the first match starts (from Start) if enough players are still connected, else back to the lobby; from the lobby, back to the lobby. A host refresh during it lands in the lobby, and the room still counts as having seen it.
- **Cards** (`src/host/howToPlay/cards.ts`; DASH is never mentioned or shown, #31):
  1. **Last egg on the pan.** Shove the other eggs off the pan. The last egg left wins the round.
  2. **Steer with your thumb.** Drag anywhere on the left side of your phone to slide your egg. Keep your eyes on the TV.
  3. **Hold SLAM, then let go.** Hold SLAM to charge, release to belly-flop. The longer you charge, the harder you hit, but you're slow while charging.
  4. **The pan is heating up.** About 10 seconds in, the edge starts sizzling inward. The pan only gets smaller.
  5. **Scoring.** Knock an egg off: +1. Last egg standing: +3. First to {target} wins. Small print: "Fall off on your own and nobody scores." {target} is the live target for the current player count.
  6. **Come back as a ghost.** Knocked off? In 4 seconds you're back as steam. Tap PULSE to puff eggs toward the edge. Ghosts can't score, but revenge is free.
- **Illustrations:** each card is a looping, timeline-scripted scene (about 3–5 s, a short pause, then again) drawn with the real renderers (`render/egg`, `ghost`, `slamRing`, `arena`, theme tokens), with no physics and no `src/host/sim` imports. The phone outline, thumb, joystick and SLAM button on cards 2 and 3 are drawn in the controller's brand style. Under reduced motion each card shows one still frame. Scripts are pure functions of loop time (`howToPlay/types.ts`), so the loop and the still are testable without Phaser.
- **Placement:** one illustration scene on the existing host canvas, whose camera viewport follows the shell slot's on-screen rect (re-measured on resize); the shell's DOM sits over the canvas. One WebGL context and the already-loaded fonts and textures, so the cards look exactly like the game; a second Phaser instance in the slot was the fallback.
- **Debug:** `?debug=1&howto=<1–6>[&players=<n>][&t=<ms>]` opens the overview on that card without a room, over an opaque backdrop; `t` freezes the illustration at that loop time (screenshots in `e2e/howToPlayScreens.spec.ts`).

### 6.10 Audio

From the approved audio brief (v1.1; approved 2026-12-01, countdown rework 2026-12-12). All SFX are ZzFX arrays, all music is Tone.js code: no audio files. **TV only.** Sunny Side is the pilot for the shared audio platform (`packages/audio-kit` + `apps/sound-lab`, PLATFORM decision #14). Foster tunes everything in the sound lab, whose Save writes `src/audio/sounds.ts` (the bank and its cue tuning; the starter arrays are the brief's appendix).

#### 6.10.1 Sonic identity

**"A Saturday-morning cartoon kitchen."** Three words: **squishy, sizzly, bouncy.**

- **Do:** rounded tones (sine and triangle), wet plops and boings, real kitchen sounds made cartoony (the stove igniter, the burner lighting, sizzle), bright little chimes for points.
- **Don't:** harsh square-wave chiptune, realistic pain sounds, anything shrill or long. Eight people are laughing over it, so sounds must be short and sit under voices.
- **Reference vibes (for feel only; copy nothing):** Overcooked's kitchen bustle, Fall Guys' bouncy slapstick, a game-show "wah-wah" for losing.
- **Key:** C major pentatonic (C D E G A) for rewards, the countdown beep and music, so stings never clash with the loop. The **ring-out is deliberately off-scale** (a descending half-step slide), so losing sounds sour.

#### 6.10.2 Sound families

Each family has one recognizable timbre, so players can tell what happened by ear alone.

| Family | Timbre | Cues |
|---|---|---|
| **Egg body** | Sine with pitch drop + a touch of noise, low-passed ("wet rubber") | bump, slam release |
| **Stove and heat** | Igniter: a sharp high-passed noise snap layered over a tiny low thump. Flame: a breathy "f" (filtered noise, rising) into a deep low sine "whoomp". Heat: tremolo sizzle/crackle | countdown igniter, burner lights (go), shrink warning, shrink start, hot ring-out sizzle |
| **Losing** | Soft, low-passed saw notes stepping down by half steps, with a wobble on the last | ring-out |
| **Steam / ghost** | Noise only, airy, always filtered: **any airy hiss = a ghost did it** | ghost spawn, wind-up, pulse |
| **Rewards** | Triangle chimes, pitch jumps up, in key | KO point, survivor bonus, slam max, stings |
| **UI** | Tiny soft triangle ticks and beeps | countdown beep, join, ready, emoji pop |

The sizzle crosses two families on purpose: once the pan is hot, falling off sounds like dropping into it. The flame is deliberately **low and breathy, not sizzly**, so "go" never sounds like heat or ghosts.

#### 6.10.3 Cue list

**P1** = must ship; **P2** = nice to have. Caps are "at most N plays per window" and may be tuned. The mapping from signals to cues is `src/host/audio/cues.ts` (`CUE_MAP`), played by the host audio director (`src/host/audio/`); audio stays out of `src/host/{sim,match}` (they stay pure; the director reads their outputs).

| Cue | Trigger | Feel | Pri | Vol | Cap |
|---|---|---|---|---|---|
| `countdown` (sequence) | match `phase: countdown` (`COUNTDOWN_MS`, 3 s) | **a gas stove lighting:** a soft beep on each of 3, 2 and 1; from 2 onward, steady igniter clicks **4 per second** under the beeps; then `burner_ignite` lands exactly when play starts. Step times scale with `COUNTDOWN_MS` (the bank's `nominalMs`), so the boom stays on "go" | P1 | 0.7 | 1 / 3 s |
| `burner_ignite` (layered) | the countdown's last step (`phase: playing`) | the "FWHOOMP" of the flame catching: a short breathy "f" leading into a deep, low whoomp that swells and fades; low-end, not hiss | P1 | 0.8 | 1 / 2 s |
| `egg_bump` | sim `collision` | rubbery boop; **volume and pitch scale with `speed`** (soft taps quieter and higher, big hits louder and lower); silent below a small speed threshold | P1 | 0.3–0.9 | 4 / 150 ms |
| `slam_tick` | snapshot `slamCharge` crossing 0.33 / 0.66 | rising ratchet click (pitch steps up per tick); an **ear tell** that matches the ring | P2 (kept) | 0.4 | 3 / 100 ms |
| `slam_max` | snapshot `slamMax` turns true | short "ding!" sparkle, matching the max-charge flash | P1 | 0.6 | 2 / 300 ms |
| `slam_release` | sim `slam` | belly-flop "SPLAT-boing"; **lower and louder with `charge`** | P1 | 0.6–1.0 | 3 / 150 ms |
| `ring_out` (sequence) | sim `eliminated`, **pan still cool** (before `shrinkStart` this round) | **negative:** a quick "wah-wah-wah-wahhh," 4 notes stepping down by half steps (G → F♯ → F → E), 90 ms apart, the last one held and wobbling | P1 | 0.9 | 2 / 400 ms |
| `ring_out_hot` (sequence) | sim `eliminated`, **pan heating** (after `shrinkStart` this round) | the same descending notes **plus a sizzle/hiss** under them: dropped into the hot pan | P1 | 0.9 | 2 / 400 ms |
| `ghost_spawn` | sim `ghostSpawned` | airy upward whoosh, a puff of steam rising | P1 | 0.5 | 2 / 400 ms |
| `ghost_windup` | snapshot ghost `windup` rising from 0 (the 0.4 s telegraph; no new sim event, #35) | rising hiss timed to the wind-up ring: an ear tell to dodge | P1 | 0.4 | 3 / 300 ms |
| `ghost_pulse` | sim `pulse` | "pfff!" steam burst, low-passed | P1 | 0.6 | 3 / 200 ms |
| `shrink_warn` | the director's round clock, 1.5 s before `SIM_CONFIG.arena.holdMs` (the sim has no pre-shrink signal; no new sim event, #35) | sizzle crackle | P1 | 0.5 | 1 / 2 s |
| `shrink_start` | sim `shrinkStart` | low "fwoomp" of the burner turning up, then the music steps up (§6.10.6) | P1 | 0.6 | 1 / 5 s |
| `score_ko` | match `score`, reason `knockout` | quick two-note chime up, **played ~0.5 s after the ring-out starts** so the scorer's reward follows the loser's "wah" instead of covering it | P1 | 0.5 | 3 / 150 ms |
| `score_survivor` | match `score`, reason `survivor` | three-note mini-fanfare | P1 | 0.7 | 1 / 1 s |
| `emoji_pop` | match `emoji` | tiny bubble blip, **very quiet**; it must never compete with the game | P2 | 0.25 | 2 / 300 ms |
| `player_join` | match `joined` (lobby only; new event, #35) | friendly two-note hello | P2 | 0.4 | 2 / 300 ms |
| `ready` | match `ready` turning true (lobby only; new event, #35) | single soft tick | P2 | 0.4 | 3 / 200 ms |

**No cues:** dash (hidden, #31), pause/resume, leader handoff, remove/leave.

**Pitch variation:** every cue gets ZzFX `randomness` (±5–10%) by default, except stings, the ring-out notes and the countdown beeps, which stay exact. The igniter clicks keep their small built-in randomness so eight in a row don't sound machine-identical.

**Sequences and layers:** `countdown`, `ring_out` and `ring_out_hot` are timed lists of steps (`[{ at: ms, sound }]`) played as one cue with one cap, scheduled on the AudioContext clock. `stove_click` and `burner_ignite` are **layered** sounds (two ZzFX arrays played together, or a few ms apart) used as steps inside the countdown.

#### 6.10.4 Readability rules

1. **One family per meaning:** eggs sound wet and rubbery, the stove clicks and sizzles, losing slides down, ghosts hiss, points chime. With eyes closed you should still know what happened.
2. **Tells are audible:** slam charge (ticks + max ding) and ghost wind-up have sounds, so a player whose eyes are elsewhere still gets warned. This matches the visual tells in §6.6.
3. **Losing sounds like losing; scoring sounds like scoring:** the ring-out is sour and descending, and the KO chime for whoever caused it follows half a second later.
4. **The countdown is part of the theme:** "beep… beep-tick-tick-tick-tick… beep-tick-tick-tick-tick… FWHOOMP" tells everyone the pan just got lit, and the round starts on the whoomp. The beeps carry the count; the clicks build tension.
5. **Hot cues stay small:** bumps happen constantly, so they're short (≤0.12 s) and capped. Twenty eggs touching should sound like a busy pan, not a wall of noise.

#### 6.10.5 Mix and settings

- **Loudness order:** ring-out > slam release > burner ignite / survivor > shrink > bump > ghost > UI / emoji.
- **Ducking:** `ring_out` / `ring_out_hot` and `score_survivor` duck the music by about 6 dB for 0.6 s.
- **Busses:** master, sfx and music, each with volume and mute, persisted per game in `localStorage`.
- **Settings menu (#35):** the TV gets a settings menu (`src/host/settings/`), with **Sound** (master / music / effects volume and mute) as its first section. It opens from a settings button beside the full-screen button on the menu screens (lobby, results, match end) and with the `O` key, and is driven by keyboard or gamepad (no hover). `M` mutes / unmutes everything at any time. The menu is extraction-ready (no game imports, sections passed in), to move to a shared package once a second game uses it (PLATFORM decision #4).
- **Unlock:** audio starts on the host's first real gesture (any click or key; Start counts). Before that the game is silent and never errors.
- **Host pause** (tab hidden): music pauses with the round, and pending SFX (including unfinished sequences) are dropped rather than queued.

#### 6.10.6 Music: "Skillet Shuffle" (Tone.js)

One adaptive loop plus a results sting (v1 scope, settled). Code in `src/audio/music/skilletShuffle.ts`.

- **Feel:** bouncy, swung kitchen groove at about 116 BPM, C major pentatonic, 8-bar loop.
- **Instruments:** plucky bass (MonoSynth, short release), marimba-like lead (FMSynth, low modulation index), brushy hi-hat (filtered NoiseSynth), a light clap on 2 and 4 in layer 2.
- **Intensity layers**, changes applied **on the next bar** so nothing jumps mid-beat:

| Layer | When | Adds |
|---|---|---|
| 0: simmer | lobby and rules (quiet, about −12 dB), countdown, first ~10 s of a round | bass + hat, filter mostly closed |
| 1: frying | `shrinkStart` | + marimba melody |
| 2: boiling over | ≤ 2 eggs left **or** the pan reaches minimum radius (`arena.shrinking` turns false after the shrink) | + claps, busier hat, filter fully open |

- **Lobby and rules screens:** layer 0 plays quietly, starting once audio unlocks.
- **Countdown:** the music drops under the beeps and stove clicks so the "fwhoomp" lands cleanly, then comes back at layer 0 for play.
- **Round results:** loop fades out over about 1 bar, then a ~2 s rising pentatonic arpeggio sting plus a soft noise swell.
- **Match winner:** a longer (~4 s) version of the sting with an extra chord at the end.
- **Loading:** Tone.js is lazy-loaded after the audio unlock (the first click or key) and shares the kit's AudioContext, so nothing makes an AudioContext before a gesture; the music starts once it has loaded.

#### 6.10.7 Phones

No phone audio in v1 (`play.html` never bundles the audio kit, ZzFX or Tone.js; `check:bundle` and lint enforce it). Possible later: a tiny `slam_max` ding on the charging player's phone, as a bonus only, never required (iOS silent switch).

#### 6.10.8 Platform dependencies

- `packages/audio-kit` (PLATFORM decision #14): engine (one AudioContext, unlock on first gesture, master/sfx/music busses, per-cue volume / cap / variation / priority, `play(id, { volume, pitch, amount, delayMs, timeScale })`, ducking, pause), the bank format (ZzFX array, layered, sequence, later `{ file }`), bank lint, music host (`play(song)`, `setIntensity`, `setLevel`, `stop`, `sting`).
- `apps/sound-lab`: local only (`pnpm dev:sound-lab`): game picker, Play / Play ×5 / Burst ×20 per cue, sliders for every ZzFX parameter (per layer and per step), scaled-play preview, mix preview, countdown preview, music tab; Save writes `src/audio/sounds.ts`.
- Signals (#35): no new sim events (the ghost wind-up comes from the snapshot's `windup`, the shrink warning from the director's round clock); two new match events, `joined` and `ready`, for the lobby sounds.

#### 6.10.9 Decisions (settled 2026-12-01, countdown revised 2026-12-12, build 2026-12-13)

1. **Lobby music:** layer 0 of the loop, quiet.
2. **Countdown:** a gas stove lighting: a beep on each number; igniter clicks 4 per second from "2" alongside the beeps; a low, breathy "fwhoomp" (not a sizzle) on "go". (Foster)
3. **KO chime:** plays for the scorer, ~0.5 s after the ring-out starts.
4. **Slam ticks:** kept.
5. **Ring-out:** negative, not comic: a descending "wah-wah" slide, with a sizzle/hiss once the pan is heating. (Foster)
6. **Build (Foster, 2026-12-13):** ghost wind-up from the snapshot edge, shrink warning from the round clock (no sim changes); Phaser's sound manager off (`audio.noAudio`), so the kit owns the one AudioContext; a real host settings menu, audio first; new match events `joined` / `ready`; ZzFX's `buildSamples` vendored into the kit; current Tone.js, lazy.

## 7. Protocols

### 7.1 Relay protocol

Moved to [`apps/relay/SPEC.md`](../relay/SPEC.md) §3. How Sunny Side uses it:

- Game ID `sunny-side`; rooms are created with `maxPlayers` 8 (spectators count toward it).
- The room never locks: mid-match joiners spectate (§6.3).
- `peer` events drive the disconnect and late-rejoin rules (§6.3); a late rejoin is matched by **player key**.
- Leave and removal end with a relay `kick` (§6.5, §6.7).

### 7.2 Controller input format

**Buttons:** two, **DASH** and **SLAM**. Dash fires on press (no tap/hold ambiguity). Ghosts pulse with either button; on the ghost screen the pair is replaced by one grey PULSE button that sends the dash input. On the ghost screen the pair is replaced by one grey PULSE button that sends the dash input.

**Message** (phone → host, inside relay `send.data`):

```ts
[x, y, buttons, dashCount, slamCount];
// x, y: ints −100..100, deadzone applied on the phone
// buttons: bitmask (1 = dash down, 2 = slam down)
// dashCount, slamCount: monotonic press counters
```

- **Press counters** guarantee the host never misses a quick tap that starts and ends between samples: a counter increment = a press event.
- **Send rate:** stick on change, capped at 30 Hz; button changes bypass the cap and send immediately; ~5 Hz keepalive when idle.
- **Slam charge** is timed on the host (button-down → button-up as observed). Jitter (~±30 ms) is acceptable.
- No sequence numbers: WebSockets are ordered. Add them if moving to unordered WebRTC channels.

**Phone layout:**

- Locked to landscape.
- Top banner: filled with the player's color (name in its `-on` color, green connectivity dot to the left of the name); neutral before a color is assigned. The hold-to-pause button sits at its right end.
- Left half: **floating joystick**, always drawn at a resting spot near the bottom-left when idle; a touch anywhere in the left half becomes the stick's center while held, and it returns to the resting spot on release.
- Right half: two full-size touch zones (DASH left column, SLAM right column, no dead area) with round sticker buttons staggered inside them: DASH up and to the left (cream), SLAM down and to the right (yolk). The pads deliberately do **not** use the player color.
- Pause: hold ~0.6 s (ring fills) to pause; the button lives in the banner.

### 7.3 Other game messages

Phone → host (JSON objects; inputs are arrays, so `Array.isArray` distinguishes them):

```ts
{ t: "profile", name, color }          // lobby
{ t: "pause" } | { t: "resume" }
{ t: "emoji", i }                      // index into the 5-emoji set
{ t: "leader", action: "start" | "next" | "rematch" | "lobby" }
{ t: "leader", action: "howToPlay" }    // lobby only: open How to play (§6.9)
{ t: "leader", action: "skip" }         // How to play only; "next" also steps it
{ t: "leader", action: "difficulty", difficulty: "easy" | "medium" | "hard" }   // lobby, leader only
{ t: "ready", ready: boolean }         // lobby
{ t: "leader", action: "remove", playerId } // leader only: remove another player (§6.5)
{ t: "leave" }                         // full removal (§6.7)
```

The host's own controls (`Match.hostAction`) take the same leader actions plus `{ kind: "remove", playerId }` (TV-side removal, `GameRuntime.removePlayer(id)`).

The `rules` screen (`{ kind: "rules", card, cards }`, 0-based card) is shown on every phone while the overview is open; the TV's `MatchView.rules` carries `{ source, card, cards, playerCount }` (null otherwise) and the match phase is `rules`. `rulesSeen` (persisted; absent = false) records that the room saw it after a first Start.

Host → phone: the host drives each phone's UI state (§6.7), e.g. `{ t: "screen", screen, ...data }`, sent per phone or broadcast.
Every screen also carries `leaderName` (the session leader's name, or null) so non-leader phones can show "Waiting for {leader}…" (§6.5); it is re-sent when leadership changes.
The `results` and `matchEnd` screens (and the TV's `MatchView`) carry `breakdown?: RoundBreakdown | null` for the round just played: `{ round, players: [{ playerId, name, color, points, total, left, items, out }] }`, players who had an egg only, in standings order; `items` = `{ kind: "ko", victimId, victimName, points }` per knockout credit and `{ kind: "survivor", points }`; `out` = `{ by, byName, ghost }` (`by`/`byName` both null = fell off / no credit; `ghost` true = a ghost pulse pushed them out, so `by` null + `ghost` true reads "Knocked out by ghost"; `ghost` is optional in the type, absent = false) or null if never knocked out. Standings entries (and `MatchView.players`) carry `playerId` and `connected` (false = away). It is null/absent after a host-refresh restore. Exact types: `src/shared/messages.ts`.
_Shape is indicative; exact fields finalized at implementation._

## 8. Game loop

**Model:** fixed 60 Hz simulation + render interpolation.

- The standalone Matter engine never auto-steps; the sim advances it by `1000/60` from our own accumulator in the frame callback.
- **Accumulator:** each frame adds elapsed time, runs as many fixed steps as are owed, carries the remainder.
- **Catch-up cap:** max ~5 steps per frame; drop excess time (prevents the spiral of death after a hitch).
- **Interpolation:** store each moving body's previous position/angle (eggs, ghosts, arena radius). Render at `lerp(prev, curr, alpha)` where `alpha = accumulator / step`. Costs ~1 step (~16 ms) of visual delay.

**Input sampling:**

- Network handler only overwrites a per-player "latest input" record on message arrival.
- Simulation reads those records at the start of each step; it never touches the network.
- Press counters (§7.2) are diffed per step to produce dash/slam events.

**Step order:**

1. Apply inputs (steering forces, dash/slam from counter diffs)
2. Update timers (cooldowns, slam charge, ghost wind-ups, mass boosts)
3. Physics step
4. Post-step checks (last-touch from collision events, ring-outs, arena shrink)
5. Round and score logic

**Host visibility & power:**

- On `visibilitychange` → hidden: pause the round; phones show "Paused". Resume on visible.
- Request a Wake Lock on the host as well as the phones.

## 9. Open questions (in order)

_None. Spec complete and ready for implementation._

## 10. Decision log

| #   | Date       | Decision            | Choice                                                                                                                                           | Why                                                                                                                                                                                                                                              |
| --- | ---------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | 2026-10-22 | Engine + physics    | Phaser 4 + Matter.js                                                                                                                             | Knockback feel is the core; Matter gives mass-correct impulses day one, Phaser covers non-physics boilerplate. Rejected: Arcade (sticky, non-momentum collisions), PixiJS + Rapier (too much plumbing before fun), hand-rolled physics (detour). |
| 2   | 2026-10-22 | v1 scope            | 2–8 players, one scaled circular arena, points w/ last-touch KO credit, scaled target score, no power-ups, ghosts in v1                          | First-to-5 round wins runs 15–20+ rounds at 8 players and rewards passivity; KO points reward bumping. Ghosts keep eliminated players engaged.                                                                                                   |
| 3   | 2026-10-22 | Match flow          | Lobby w/ color pick + host Start; mid-match joiners spectate to next round                                                                       | Simple, no edge cases mid-round.                                                                                                                                                                                                                 |
| 4   | 2026-10-22 | Ghost design        | Free-roaming sensor ghost, telegraphed weak pulse on cooldown, no scoring/credit, 5 s spawn delay                                                | Reuses controller layout; telegraph + no credit limit gang-ups and kingmaking. 5 s delay (Foster) makes eliminations land. Rejected: perimeter ghosts (shoves help players), hazard-droppers (less satisfying, extra system).                    |
| 5   | 2026-10-22 | Ghosts in final 1v1 | Remain active                                                                                                                                    | Chaos is part of the genre; revisit after playtesting if it feels unfair.                                                                                                                                                                        |
| 6   | 2026-10-22 | Core mechanics      | Force-based steering w/ `frictionAir` damping; dash impulse; charged slam w/ mass boost; center-crossing ring-out; hold-then-linear shrink       | Setting velocity directly would erase knockback every tick. Package keeps hits weighty and readable.                                                                                                                                             |
| 7   | 2026-10-22 | Repo layout (now `PLATFORM.md` #1) | `apps/relay`, `apps/<game>` (multi-page host + controller), `packages/net-client`; kits deferred; relay at `relay.fostercurtis.dev`              | Relay contract is the one settled shared boundary; everything else waits for a second consumer. Separate controller entry keeps phone joins fast.                                                                                                |
| 8   | 2026-10-22 | Name + theme        | **Sunny Side Slam**: fried eggs on an overheating skillet; `sunny-side.fostercurtis.dev`, game ID `sunny-side`                                  | Fresher than sumo/bumper cars; circle-with-a-face art is cheap for a solo dev; every mechanic maps cleanly.                                                                                                                                      |
| 9   | 2026-10-22 | Disconnect behavior | Egg stops dead, input zeroed, stays hittable during reconnect window                                                                             | Foster's call: fair to others (no runaway egg), and the disconnected player is still at risk.                                                                                                                                                    |
| 10  | 2026-10-22 | Expired reconnect   | Egg stays as a hittable obstacle until knocked off                                                                                               | Knocking off stranded eggs is funny; normal KO rules apply.                                                                                                                                                                                      |
| 11  | 2026-10-22 | Relay protocol (now relay SPEC #1) | Hub-and-spoke, JSON, 4-letter codes, token reconnect, heartbeat, auto-admit + `lock`/`kick`                                                      | Instant joins and no pending-join state; lock/kick are room mechanics, so the relay stays game-agnostic. Rejected: host-approved joins (pending state, stalls when host is away).                                                                |
| 12  | 2026-10-22 | Late rejoin         | Host restores score by matching player key                                                                                                       | One bad Wi-Fi moment shouldn't wipe a match.                                                                                                                                                                                                     |
| 13  | 2026-10-22 | Controller input    | Two buttons (DASH/SLAM), `[x, y, buttons, dashCount, slamCount]`, press counters, floating joystick, landscape                                   | Single-button tap/hold either delays dash or adds an unwanted dash to slams. Counters make taps unmissable.                                                                                                                                      |
| 14  | 2026-10-22 | Game loop           | Fixed 60 Hz + accumulator + render interpolation; 5-step catch-up cap; inputs via latest-state records; pause on hidden host tab; host Wake Lock | Consistent physics across 60/120 Hz displays; interpolation is cheap with few moving entities. Rejected: Matter default variable step, fixed-step without interpolation (judder on 120 Hz).                                                      |
| 15  | 2026-10-22 | Player identity     | `localStorage` player key (room-scoped) for late-rejoin matching; player names in lobby, shown on leaderboard                                    | `sessionStorage` tokens die when iOS kills a tab; names make TV standings readable.                                                                                                                                                              |
| 16  | 2026-10-22 | Branding & audio    | Deferred post-MVP; single shared theme module                                                                                                    | Keeps a later rebrand to one file.                                                                                                                                                                                                               |
| 17  | 2026-10-22 | TV presentation     | HUD (scores, round, names, shrink warning), slam ring + egg anticipation + max flash, spectator emoji, lobby/results/winner screens              | TV is where players look; the slam ring doubles as an opponent tell.                                                                                                                                                                             |
| 18  | 2026-10-22 | Phone UI states     | Countdown to ghost, dampened ghost controller, spectator emoji screen, SLAM liquid fill, pause overlays (self + game)                            | Foster's design; every state has a clear, glanceable screen.                                                                                                                                                                                     |
| 19  | 2026-10-22 | Self-pause          | Any time; mid-round treated as a disconnect                                                                                                      | No pause exploit: pausing leaves you a sitting duck.                                                                                                                                                                                             |
| 20  | 2026-10-22 | Session leader      | First joiner controls Start / Next round from phone; same controls on host                                                                       | Nobody has to get up and touch the laptop.                                                                                                                                                                                                       |
| 21  | 2026-10-22 | Pause UX            | Hold-to-pause (~0.6 s); self-pause overlay = Resume + Leave; host-connection note only on game-wide pause                                        | Pause sits atop the DASH zone; a stray tap would freeze you mid-fight.                                                                                                                                                                           |
| 22  | 2026-10-22 | Emoji reactions     | 🔥 😂 😱 👏 🍳, 1 s cooldown (Foster), ~12 on screen max                                                                                         | Keeps reactions lively without flooding the TV.                                                                                                                                                                                                  |
| 23  | 2026-10-22 | Leader handoff      | Next-earliest joined connected player; no snap-back                                                                                              | Avoids confusing control flip-flops; host controls are the fallback.                                                                                                                                                                             |
| 24  | 2026-10-22 | Match end           | Leader: Rematch or Back to lobby                                                                                                                 | Covers "again!" and roster changes without touching the TV.                                                                                                                                                                                      |
| 25  | 2026-10-22 | Leave game          | Egg stays as obstacle, slot freed, name greyed; player key restores score on return                                                              | Consistent with disconnect rules.                                                                                                                                                                                                                |
| 26  | 2026-10-22 | Physics integration | Standalone `matter-js` in `src/host/sim` (no Phaser imports); Phaser renders only                                                                | Headless Vitest coverage of the sim and a parallel sim/render build. Refines #1 (was Phaser's built-in Matter).                                                                                                                          |
| 27  | 2026-10-22 | Relay host status (now relay SPEC #2) | Relay → phones `{ t: "host", status: "away" \| "back" }`; error codes `room-closed`, `bad-request`; `GET /healthz`                                 | Phones need to show the host-away overlay and learn when the room dies; additive to §7.1.                                                                                                                                                       |
| 28  | 2026-10-22 | Branding in v1      | Brand kit (`brand.css` tokens mirrored by `theme.ts`, brand fonts, code-drawn eggs in the mark's style); audio stays post-MVP                     | The kit arrived before the build, so the controller and TV are built on-brand instead of restyled later. Supersedes #16.                                                                                                                        |
| 29  | 2026-10-24 | Leave / removal (C3) | Leave game = full removal (egg off the pan, no points; score/color/spot dropped; same key later = new player); leader phone + host can remove any other player (connected or away); emoji cooldown 0.5 s | Foster at C3: away players held spots and colors with no way to clear them; Leave should mean gone. Disconnects still keep the spot. Supersedes #25 and the 1 s in #22. |
| 30  | 2026-10-26 | Rename              | **Sunny Side Slam** replaces Sunny Side Shove (amends #8). Domain `sunny-side.fostercurtis.dev` and game ID `sunny-side` are unchanged | Owner's choice (Foster); "Slam" matches the charged slam ability. |
| 31  | 2026-11-10 | Hide DASH           | The phone's DASH button is hidden (kept in code, `DASH_HIDDEN` in `screens/controller.ts`); SLAM is the only live-egg button. v2 adds power-ups and replaces DASH with an action button (§11) | Owner's choice (Foster). |
| 32  | 2026-11-10 | Catalog entry       | `game.meta.ts` holds the title, player range (2–8), catalog descriptions and card and link-share art (`catalog/card.jpg`, `catalog/share.webp`); `MIN_PLAYERS`, `MAX_PLAYERS` and the TV/phone title read it | One source for the gallery and the game (`PLATFORM.md` #9). No behavior change. |
| 33  | 2026-11-11 | Feedback link       | Match winner only: a QR (`render/feedback.ts`, error level L, 9 px modules) in a 480 px panel right of the breakdown, drawn once per visit; **Give feedback** on every phone's match end, a new-tab link | PLATFORM decision #11. The final screen, so it never interrupts a match; outside the refresh, so it never holds up Rematch. |
| 34  | 2026-11-16 | How to play         | Rules overview after the first Start and from the lobby (§6.9), on the shared rules kit (PLATFORM #12); six cards with timeline-scripted illustrations on the host canvas (a camera viewport under the shell's slot) | New players learned by playing a round; Say Cheese already had the flow, so both games share it. |
| 35  | 2026-12-12 | Audio (replaces #16/#28 "post-MVP") | Cartoon-kitchen identity; ZzFX SFX in six families (egg, stove/heat, losing, steam/ghost, rewards, UI); stove-lighting countdown (beep per number, 4/s igniter clicks from "2", low breathy fwhoomp on "go"); negative descending ring-out with a sizzle variant once the pan heats; KO chime 0.5 s after; adaptive Tone.js loop "Skillet Shuffle" with 3 intensity layers (layer 0 quietly in the lobby) + results/match stings; TV only; tuned in the shared sound lab (§6.10). Build (2026-12-13, Foster): no new sim events (ghost wind-up from the snapshot's `windup`, shrink warning from the round clock), new match events `joined` / `ready`, a host settings menu with audio first, Phaser audio off | Pilot for the platform audio approach; families keep events readable by ear; audible tells back up the visual ones; the countdown and the hot ring-out sell the skillet theme (Foster) |

## 11. Later (v2)

- **Power-ups** on the pan (reverses "no power-ups" in §6.1 / #2 for v2).
- **Action button** replaces the hidden DASH button (#31) on the phone.
