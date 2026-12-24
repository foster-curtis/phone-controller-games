# Catch That Monkey! — SPEC

> Living spec. Only **decided** items go in the body. Open questions live in §10 until we settle them.
> Repo-wide rules (architecture, phone requirements, hosting, layout): [`PLATFORM.md`](../../PLATFORM.md). Relay protocol: [`apps/relay/SPEC.md`](../relay/SPEC.md).
> Working title was "Zoo Breakout" (then "Chase hide-and-seek"); either name refers to this game. Design history: project doc `claude/zoo-breakout.md` (retired once this spec lands; this file is now the source of truth).
> Last updated: 2026-12-17 (CTM10 wiring: §12.2, §12.3, §12.10, §12.11, decision #46; the spike page is deleted). 2026-12-16 (§12 refreshed for the rev 7 code at CTMR8). 2026-12-15 (rev 7: **map overhaul**: octagon zoo with four biomes, dedicated paths, ring-scaled sizes, raised rings, ramps and slides; gates, vines and climbing removed; rounds start on the central plaza, decisions #67–#80. rev 6: technical design §12.2–§12.12 written at CTM0; §6.9 step numbering fixed. rev 5: smaller monkey, bigger catch net. rev 4: art review: leaping dive, get-up after a miss, catcher gloat, man and woman keepers. rev 3: brand kit "Toy playset", player colors, tagline. rev 2: spike result, 3D with art built in code; fixed gate positions; vine trunks block; enclosure dead end allowed; new distance meter. rev 1: reviewed by Foster; maps are fixed. rev 0: first draft)

**Status:** v1 game design is complete. The 3D spike is done: the game is **3D (three.js) with art built in code** (§5, §12.1). Technical design (engine details, protocol shapes, prediction and reconciliation, file layout) is in §12, recorded by the build as it settles each decision, as Fort Frenzy did in its §15. **The map overhaul (rev 7) is designed but not built:** §12.2–§12.12 still describe the code as built before it, and the note at the top of §12 lists what it replaces. Every number in this spec is a **starting value** for playtesting; all of them live in the balance sheet (§7).

---

## 1. Overview

Same-room game of chase for **3–5 players**, inspired by Nintendo Land's Mario Chase. A monkey has swiped the keys and escaped at the zoo, and a team of zookeepers has **90 seconds** to net it.

- **The zookeepers (2–4)** play on the TV in **split screen**, one follow camera each, with a grayed-out overview map in the middle that shows the zoo and every keeper, **never the monkey**. Each keeper also has a distance meter to the monkey.
- **The monkey (1)** plays on its own phone: a **live third-person view** of the monkey running through the zoo, with a small corner map that shows every keeper.

**Core principle: the monkey and the zookeepers run at the same speed.** One keeper chasing the monkey in the open can never close the gap. Catches come only from **talking, coordinating and surrounding** the monkey, then finishing with a net dive. Every mechanic is checked against this rule.

The fun in one line: the keepers shout across the couch ("It's by the gift shop! Cut it off on the left!") while the monkey player grins at their phone.

Fifth game in the series (`PLATFORM.md` §1). First game with split screen, first with a live scene rendered on a phone, and first with client-side prediction.

## 2. Architecture (settled)

`PLATFORM.md` §2, plus these game-specific notes:

- **Host-authoritative, input-state phones.** All phones (monkey included) send joystick + button bits at the usual rate. The host runs the only simulation and decides every catch.
- **The monkey's phone is a private viewer** under the platform viewer rule (project backlog, decided 2026-11-21: "the host is the only simulation; clients may render host-granted views"). The host streams compact state snapshots (~15–20 Hz, latest-only) to the monkey player only, and the phone renders the zoo from them.
  - **Deliberate exception to the viewer guidance:** that guidance prefers a simple schematic. The monkey gets a **full live scene** because it steers a fast character from its phone and must see where it's going (decision #33).
  - **Client-side prediction for the monkey from the start** (decision #34). The monkey's phone moves the monkey at once when the stick moves, running the **same movement and collision code** as the host, and reconciles with the host's snapshots. Without it, every move is a round trip plus the viewer's smoothing delay (~150–250 ms). Keepers and other characters on the monkey's phone are interpolated from snapshots as usual.
  - **The host still decides catches.** The net's catch window is a little generous (§6.9) so outcomes look fair on the TV even when the phone's predicted position differs slightly.
- **Keeper phones are plain controllers** (joystick + dive button). They never load scene code.
- **Nothing on the TV shows where the monkey is** except the keepers' own camera views when it's in sight. The overview map never shows it (§6.7).

## 3. Phone controller requirements (settled)

`PLATFORM.md` §3, plus:

- **Orientation: landscape for everyone** (joystick left, the keepers' DIVE button right), like Sunny Side and Fort Frenzy.
- **The monkey's phone is the monkey's screen,** not just a controller. It must stay smooth on mid-range phones: simple models, flat materials, modest draw distance. The spike (§5) checks frame rate, load size and heat.
- **The monkey's scene code is lazy-loaded only for the monkey player,** so keeper phones stay light and `play.html`'s initial JS stays within its `check:bundle` limit. The phone starts loading it as soon as the monkey is picked (§6.3), during the escape intro.
- **The monkey's phone is private.** It shows every keeper's position, so the monkey player should keep it to themselves; nothing else about it needs hiding.

## 4. Hosting & repo (settled)

Repo-wide hosting and layout: `PLATFORM.md` §4. Catch That Monkey! specifics:

- **Game domain:** `catch-that-monkey.fostercurtis.dev` (Vercel). **Game ID** (relay namespace): `catch-that-monkey`.
- **App:** `apps/catch-that-monkey/`, package `@pcg/catch-that-monkey`. Same layout as the other games: `index.html` host (TV), `play.html` controller (phone), `src/host/`, `src/controller/`, `src/shared/`.
- **Catalog entry:** `apps/catch-that-monkey/game.meta.ts` (PLATFORM decision #9): title "Catch That Monkey!", 3–5 players, status `hidden` until it ships. Game code reads the player range from there.
- **Shared kits:** `@pcg/net-client`, `@pcg/controller-kit`, `@pcg/game-kit` (including the How to play sequencer, §6.15).
- **Viewer code:** the snapshot stream, interpolation and prediction live in `src/shared/viewer/` with no game imports, alongside Thieves' Forum's simpler viewer, ready to move into `net-client` once a second game uses live snapshots.
- **Shared sim code:** movement and collision used by both the host and the monkey's prediction live in one plain-TS module (no DOM, renderer or net imports), imported by both. The two must never drift.

## 5. Engine

**3D with three.js, art built in code** (decisions #5, #37, #53, #54). The spike (§12.1) settled it:

- **One `WebGLRenderer` on the TV** with up to four viewports (viewport/scissor), and the same scene with one follow camera on the monkey's phone.
- **Art is built in code** (§6.17): the zoo kit, terrain, the net and both characters are made from simple primitives, merged per object into vertex-colored meshes that share one flat-shaded material, and animated from sim state. This keeps the chunky low-poly toy look (§6.0), tiny downloads and few draw calls. **glTF/GLB props are allowed** where a piece needs more detail than primitives give (the loader path is proven); keep them in the same palette.
- **Shader warm-up:** compile every material during the escape intro (§6.2), before the round clock starts, so the first sight of a material doesn't hitch.
- The three-quarter SVG fallback is dropped.

Rules:

- **Rendering only reads sim snapshots.** Match and sim state live in plain TS modules with no DOM, renderer or net imports, unit-testable headlessly (AGENTS.md architecture rules).
- **No physics engine:** kinematic movement, circle bodies against static map geometry, like Fort Frenzy and Thieves' Forum. Bodies are solid (§6.4). **Height is looked up, not simulated:** every ground point has one height from the map (a height field), movement stays 2D, and there are no bridges, tunnels, jumping or falling (decision #80). Catches never compare heights: they check for a ledge between the net and the monkey (the ledge rule, §6.9, decision #82).
- **Seeded RNG** (`game-kit/rng`) for monkey picks and any other random choice, so rounds can be replayed in tests. **Maps have no random parts** (§6.6).
- **The overview map is a 2D overlay** (canvas or SVG), one renderer shared by the TV and the monkey's phone (§6.7).
- The controller-never-loads-Phaser rule applies to three.js: keeper phones never load it. The monkey's lazy scene chunk is the one allowed exception, loaded only by the monkey's phone.

---

## 6. Game design (v1)

### 6.0 Theme and brand

- **Theme:** zoo breakout. Zookeepers chase one escaped monkey around a zoo. **Friendly fun chase, not a deadly one.** The monkey is mischievous, never scared or hurt.
- **Name:** **Catch That Monkey!** (with the exclamation mark). **"Closing time" is not used anywhere** in the theme: not the title, round flavor, timer, bell or end screen (decision #39).
- **Art direction: chunky low-poly toy style** (Mario Chase playset look): simple faceted shapes, flat bright colors, toy-like proportions, warm zoo palette (decision #38). Big simple shapes stay readable in a quarter of the TV and on a phone.
- **Brand kit: "Toy playset"** (2026-12-10, decision #59), stored as kit files (`src/styles/brand.css`, `brand/`, `public/`) like the other games; `brand/README.md` has the full rules.
  - **Display font:** Titan One (OFL), uppercase for titles, banners and buttons. Body Geist, numbers and codes JetBrains Mono (family core).
  - **Signature treatment: the toy-block bevel:** a lighter top lip and a darker bottom edge on raised surfaces, and a hard dark drop under display text.
  - **Mark:** the cheeky monkey face with a dark toy outline, holding the stolen key ring; the favicon and small sizes drop the keys. Wordmark: the mark on an amber block with "CATCH THAT / MONKEY!" stacked.
  - **Colors:** amber = the main action and the keepers' side; **leaf green = the monkey's side only** (the monkey toggle, the monkey's results panel, "THE MONKEY ESCAPES!"); red = danger and the distance meter's glow. Zoo, monkey and keeper scene colors are brand tokens too, so the 3D art and the UI share one palette. This rule is about the UI: the biomes (§6.5) use green, red, yellow and blue in the zoo itself.
- **Player colors** (decision #60): **cobalt, crimson, berry, sky and rose** from the family palette, one per player (5 max). They appear on each keeper's **hat**, the keeper's TV name tag, the keeper's dot on the overview map and the phone banner. Jade, forest and bone are left out because they vanish on grass, sand or the khaki uniform. **No colored quadrant borders.** The monkey has no player color; it is always the monkey.
- **Tagline:** "Net him if you can!" (decision #61)

### 6.1 Scope

- **Players:** 3–5 (1 monkey + 2–4 zookeepers). **Hard cap at 5** (decision #41); a 6th person sees "Room full" (§6.14). No bots.
- **Mode:** one mode. **One-off 90-second rounds**, played again as often as the room likes. **No scores, standings or match structure in v1** (scored matches are v2, §9).
- **Content:** 1 zoo layout in 3 sizes (one per player count, §6.5), 1 animal (monkey), 1 keeper uniform in two looks (man and woman, §6.13) with color swaps.

### 6.2 Round flow

1. **Lobby** (§6.14): join, name, player color, the **"Let me be the monkey!"** toggle, Ready. The leader can open How to play and Start. Start needs 3+ players.
2. **Monkey pick** (§6.3): the TV announces who's the monkey; that phone starts loading the monkey's scene.
3. **Map pick:** the zoo size for the current player count (§6.5).
4. **Escape intro (~3 s, scripted):** everyone stands on the central plaza. The monkey swipes the keys from a keeper's pocket, **shoves every keeper's hat down over their eyes** and darts off (key jingle, a pop per hat). Only the monkey and the hats animate; keepers do a quick "huh?" pose.
5. **Head start (10 s, live):** the monkey's player is in control and runs anywhere. **The keepers can't see or move:** their sticks do nothing and DIVE is disabled (decision #84); they stand on the plaza tugging at their hats, their quadrants are fully covered by a big countdown, and their distance meters are off, so nobody learns which way the monkey went. The monkey may take a plaza slide (decision #84). No cage, no door. The round clock has not started.
6. **"GO!" (~1 s):** the hats pop back up, the views open, **"GO!"**, and the keepers can move. The **90-second round clock** starts.
7. **Chase** until a catch (§6.9) or time up (§6.10).
8. **Ending moment:** catch cam (§6.9) or time-up dance (§6.10).
9. **Results screen** (§6.11), then back to the lobby with the same players, ready for the next round.

### 6.3 Picking the monkey

- **Every phone in the lobby has a "Let me be the monkey!" toggle,** changeable any time between rounds.
- **The monkey is picked at random from eligible volunteers.**
- **Fair rotation (the cycle):** the room remembers who has been the monkey since the room opened. A volunteer who has already been the monkey this cycle is **not eligible** while any volunteer who hasn't is toggled on.
- **The cycle resets the moment no eligible volunteer is left,** i.e. whenever every player with the toggle on has already been the monkey this cycle. The reset clears the whole room's history. This is checked continuously as toggles change, not only at pick time.
- **Nobody toggled on:** pick at random from all players under the same rotation rule.
- **Joining and leaving:** a joiner counts as "not yet been the monkey"; a player who leaves is dropped from the history.
- **Worked example (players 1–4 all toggled on):** round 1 picks from {1, 2, 3, 4} → 2; round 2 from {1, 3, 4} → 1; round 3 from {3, 4} even if 2 toggles back on. Variant: after 2 then 1, players 3 and 4 toggle off, leaving only 2 on: no eligible volunteer is left, so the cycle resets; when 3 and 4 toggle back on, the next pick is from {2, 3, 4}.
- **Lobby display:** each player row shows the toggle state and a small monkey-face "been the monkey" mark for the current cycle, so the rotation is visible and feels fair.

### 6.4 Movement and bodies

- **Equal top speed** for the monkey and every keeper (structural, decision #3). The joystick maps to speed from a walk to the full run; everyone at full tilt moves at exactly the same speed.
- **Solid bodies** (decision #42): keepers and the monkey are circle bodies that **block each other**, so keepers can physically wall the monkey in. Keepers also block each other. **Touching the monkey does nothing:** only the net dive catches (§6.9).
- **Gentle push-off:** bodies slide around each other on contact (soft separation) instead of sticking, so the monkey can squeeze along a keeper's side if there's a gap, but can't pass through.
- **No sprint, stamina or speed boosts in v1** for either side. Slides (§6.5) are faster than running, but equally for everyone.

### 6.5 The zoo map

**One zoo layout in three sizes** (decisions #67–#80). It replaces the three hand-built zoos of rev 6.

**Shape**

- **A symmetrical octagon** with a raised **central plaza** (a fountain in the middle, solid, 2.4 m radius, water around it) and **four biomes**, one per corner:

| Biome | Corner | Theme color | Examples |
|---|---|---|---|
| **Jungle** | North-west | Green | Gorillas, parrots; trees, bamboo, big roots |
| **Arctic / aquatic** | North-east | Blue | Penguins, seals, polar bears; ice, snow rocks, pools |
| **Desert and reptiles** | South-west | Red | Lizards, tortoises, snakes; red rocks, cacti |
| **Savannah** | South-east | Yellow | Giraffes, zebras, lions; acacias, boulders, waterholes |

- **Every biome has the same layout:** the same paths, block kinds, ramps, slides and heights in the same places (a quarter turn apart). Only the look differs.

**Paths and blocks**

- **Players run on dedicated paths** around landmarks, not across open ground. Anything that isn't a path, the plaza, a ramp, a slide or an open block is solid.
- **Path rings** run around the plaza; **cross paths** connect one ring to the next. Cross paths are staggered from row to row so nobody sees straight down a whole biome. Four **avenues** run from the plaza's ramps to the outer wall, along the borders between biomes.
- A **block** is one landmark area with paths all around it. A **row** is the band of blocks between two path rings. There are **exactly two kinds of block**, with no special cases:
  - **Solid:** an **animal enclosure** or a **natural landmark** (rocks, ice, a jungle clump). You run around it.
  - **Open:** a **shop court**, a small paved area with a few kiosks you can weave between.
- **Fixed skeleton, free skin:** the connections (rings, cross paths, ramps, slides) are identical in every biome and at every size. On top of that, **paths curve and block outlines are organic**, never straight-edged grid cells.
- **Every path needs a junction about every 2–3 seconds of running**, so two keepers can't easily seal the monkey into a long stretch.

**Sizes: rings are added from the outside**

| Map | Played by | Path rings | Rows of blocks | Across | Blocks per biome | Run across |
|---|---|---|---|---|---|---|
| `zoo-r2` | nobody in v1 (kept, viewable) | 2 | 1 | ~60 m | 3 | ~11 s |
| `zoo-r3` | 2 keepers | 3 | 2 | ~84 m | 7 | ~15 s |
| `zoo-r4` | 3 or 4 keepers | 4 | 3 | ~108 m | 12 | ~20 s |

- **Which map each keeper count plays** (user, C3 2026-12-17): `zoo-r2` felt too small, so 2 keepers play `zoo-r3` and 3 or 4 keepers play `zoo-r4`. `zoo-r2` is still generated and can be viewed or played by id (`/mapview?map=zoo-r2`, `?map=zoo-r2`), but no keeper count picks it in v1.

- **Across** is measured flat-to-flat across the octagon wall. The rings follow the octagon with rounded corners, at centerline radii of about 16, 28, 40 and 52 m (a 4 m path plus an 8 m row per ring) (decision #83).
- The center never changes. A bigger map is the smaller one plus another row and ring. **The outer wall always sits just outside a path ring**, so removing a ring never leaves a dead end.
- **Ring count is a map setting, separate from the keeper count,** so any pairing can be tested.

**Rows, per biome** (clockwise; the same in all four)

| Row | Blocks |
|---|---|
| 1 (all sizes) | Enclosure, **shop court**, enclosure |
| 2 (3 and 4 keepers) | Enclosure, natural landmark, enclosure, natural landmark |
| 3 (4 keepers) | Enclosure, **shop court**, natural landmark, enclosure, natural landmark |

- **Shop courts are only in rows 1 and 3,** in different spots so they don't line up. Row 2 never has one, even on the 3-keeper map where it is the outer row.
- The 2-keeper map has no natural landmarks; there isn't room.

**Heights** (one step is about 1 m)

| Where | Height |
|---|---|
| Path rings 1 and 2, and row 1 | Ground level |
| Central plaza | One step up |
| Path ring 3, and the floor of row 2 | One step up (level with the plaza) |
| Path ring 4, and the floor of row 3 | Two steps up |

- Height belongs to the rings, never to a single block. The 2-keeper map is flat apart from the plaza.
- **A block's floor matches the higher path it touches.** From the lower path you see a ledge about a step tall; from the upper path the block is level with you.
- **Cross paths and avenues between rings of different height are the ramps.** Four more ramps lead from the plaza down to ring 1, one per avenue.
- **Ledges block everyone, both ways.** You change height only on ramps and slides.

**Slides** (one-way, for everyone, always downhill)

- **Plaza slides:** four, one into the middle of each biome, down to ring 1. Every size has them.
- **Court slides:** each shop court in row 3 has one out the back, down to ring 3 (four in total, 4-keeper map only). The court's whole upper side is open to the path, so you can loop around the kiosks and walk back out, or take the slide. Nobody can climb in from below.
- Row 1 courts sit between two level paths, so they're open all round and need no slide.
- There are no other slides.
- **Walking into the top starts it; no button.** Only a body's own running starts a slide: a diving or downed keeper stops at the top. Once started you go all the way: no steering, stopping, diving or turning back. Keepers and the monkey slide at the same speed, so a chase gap stays the same. Slide lanes are about 2 m wide (decision #83).
- **The monkey can't be caught at all while on a slide** (decision #81). A keeper waiting at the bottom is still a real play: the net can take it the moment it is off the slide.
- **Sliding bodies aren't solid until they land;** at the bottom, bodies that overlap separate softly. **There is no cooldown:** anyone may take a slide again at once. The monkey's phone draws keepers on a slide moving along the lane (decision #85).

**Landmarks and dressing**

- **Animal enclosures hold visible, animated animals** from that biome. Players never enter. They block the view as well as the way: a low wall, animals on raised ground behind it, and a tall core of rock or trees in the middle.
- **Kiosks and shops** are small solid obstacles. Awnings, roofs and signs use the biome's color.
- **Each block's landmark has its own silhouette and name** so players can call it out ("by the penguins!"). With matching layouts, biome color and landmarks are how players know where they are.
- **The ground stays pale** in each biome's color; strong color goes on roofs, awnings, signs and plants, so keeper hats and map dots stand out.

**Rules that still hold**

- **No true dead ends** (decision #27): every walkable spot has more than one way out on foot. **A slide never counts as a way out** in this check.
- **The outer wall** can't be left by anyone.
- **The core chase pattern** is the loop around a single block: one keeper chasing never catches; a second one coming the other way does.
- **Balance direction:** paths that can be sealed from both ends favor the keepers; a bigger map, more junctions and slides favor the monkey.
- Maps are **data files** built from one layout definition. The same data produces the sim's geometry, the 3D scene and the overview map.

### 6.6 No per-round randomness

**The zoo is identical every round** (decision #79). There are no gates, vines, bushes or other random placements; variety comes from the players and the size in play. Because nothing is rolled, the map rules above (no dead ends, everything reachable, junction spacing, matching biomes) are checked once per map by tests, not every round.

### 6.7 The overview map

**One overview map, shown in two places** (decisions #29, #30): the **center of the TV** for the keepers, and a **corner of the monkey's phone**.

- **Both show, every round:**
  - walkable space as open area;
  - everything you can't walk through as **plain shapes** (blocks, kiosks, water), over a **pale tint of each biome's color**;
  - **ramps, ledges and slides**, with an arrow on each slide showing its direction;
  - the outer boundary;
  - **every keeper as a dot in their player color.**
- **Neither shows:** any other icons. Keeper dots keep a white outline so they stand out on every tint.
- **Only the monkey's version shows the monkey,** as a monkey-face icon about the size of a keeper dot. **The TV's version never shows the monkey.**
- **TV:** semi-transparent, with clearly defined colors (biome accents on blocks, dark edges on paths, ledges, slides and the wall), about **27% of TV height** (1.5× the first 18%, decision #90), sitting where the views meet: between the halves with 2 keepers, at the center of the four quadrants with 3 or 4 keepers.
- **Phone:** about a quarter of the phone's short side, in a top corner; must never cover the joystick.
- **One shared map renderer with a "show monkey" flag.** The TV draws it from local game state; the phone from the snapshot stream.

### 6.8 The monkey

**Abilities (v1):** move. **Nothing else, and no action button** (decision #68). Its edge comes from the map: junctions, loops around blocks, shop courts and slides. Slides (§6.5) start by themselves.

If playtesting shows the monkey needs help, the first fallback is the **banana peel** (§9).

### 6.9 The zookeepers and the catch

**Abilities (v1):** move, **DIVE** with the net, a **distance meter** to the monkey, and the shared overview map of teammates (decision #9). Keepers use paths, ramps and slides exactly like the monkey.

**The dive** (decisions #6, #7, #8, #40):

- Each keeper carries a **short-handled net**, always in hand. Pressing **DIVE** makes the keeper **leap forward with the net thrust out ahead**, stretch out flat in the air for a moment, then **fall onto their belly** with the net slapping the ground ahead (decision #62).
- **Short:** roughly 1–1.5 character lengths plus the net's reach. It's a finisher once the monkey is boxed in, never a way to close a gap in the open.
- **Catch window:** the middle part of the swing, a little generous for latency. If the monkey's body is inside the net's reach during the window, it's a **catch**, unless **a ledge lies between the net's center and the monkey** (the ledge rule, decision #82, replacing #80's ~0.5 m height rule). Height itself is not compared, so a catch on or across a ramp always counts. The host decides.
- **Miss:** the keeper **gets up at once** (belly, hands and knees, one knee up, standing), which takes **about 1 s**, then can run again. No lying still on the ground (decision #63). The dive direction is the stick direction at the press (facing direction if the stick is idle).
- **Only the dive catches.** Running into the monkey does nothing (§6.4).

**The catch moment** (decisions #40, #44):

1. **THWOMP:** the net comes down over the monkey; the round ends at once and all controls freeze. **The net covers the whole monkey**, which squashes down inside it.
2. **Catch cam (~3 s, full screen everywhere):** the TV **drops the split screen** and shows one full-screen shot, and **the monkey's phone shows the same shot full screen**. The caught monkey **pushes and wriggles against the net**. **The net is see-through** (open mesh) so the monkey is clearly visible inside it.
3. **The catcher gloats** (decision #64): they let go of the net (its handle drops to the ground), get up (~0.8 s), step over, **plant one foot on the net's handle**, put their hands on their hips and **look down at the monkey, shaking their head**.
4. **"Caught!"** appears, in the catching keeper's player color.
5. On to the results screen (§6.11).

**Catch cam angle:** the shot frames **both the monkey and the catcher's gloat spot**, side-on and at a similar distance so the keeper doesn't look small next to the monkey, aimed a little high so the title clears both heads. Test a handful of preset angles around them, cast rays to both, and use the first one not blocked by a wall or structure. Fall back to a top-down shot if all are blocked. (The time-up dance uses the same picker on the monkey alone.)

**Distance meter** (decision #58, replacing #49): at the **bottom of each keeper's quadrant**, the straight-line distance to the monkey as a number in meters ("12 m"). It updates live and is shown for every keeper from "GO!" to the end of the round (off during the head start). It stays a flat 2D distance; heights and ledges don't change it (decision #82).

- **15 m or more:** one plain, calm color.
- **Under 15 m:** the numbers **glow red**.
- **Under 7 m:** the glow gets **brighter and the numbers shake**.

### 6.10 Time up

When the round clock reaches 0 without a catch (decision #45):

1. **Alarm-bell sound and a simple "Time's up!"** on the TV and every phone. Controls freeze.
2. **Monkey victory dance (~3 s):** the TV drops the split screen for one full-screen shot (same angle picker as the catch cam) of the monkey dancing and **waving the stolen keys** while nearby keepers slump. The monkey's phone shows the same shot.
3. On to the results screen (§6.11).

No closing bell, no gates swinging shut, no "closing time" wording.

### 6.11 Results screen

After either ending, a short screen with **all the zookeepers on one side and the monkey on the other** (decision #43), a headline **"KEEPERS WIN!"** or **"THE MONKEY ESCAPES!"**, and these round stats:

| Stat | Shown on |
|---|---|
| **Monkey survival time** (from "GO!" to the catch, or the full 90 s) | Monkey side |
| **Distance run** (meters) | Every player |
| **Who made the catch** (name and color; only after a catch) | Keepers side, highlighted |
| **Closest for longest:** the keeper who was the nearest keeper to the monkey for the most time | Keepers side, badge |
| **Dives** and **misses** per keeper | Keepers side |
| **Closest near-miss:** the missed dive whose net came nearest to the monkey (keeper name and distance, e.g. "Sam missed by 0.4 m") | Keepers side, if any misses |

- Stats are **per round only**. No running totals in v1.
- Stays up until the leader continues, or **~10 s**, then the lobby.
- **Feedback:** a small QR to the feedback form on the results screen, and **Give feedback** on every phone's results screen (PLATFORM decision #11). v1 has no match end, so the results screen is the "final end screen".
- **v1 prep for scored matches (v2):** the round's result (monkey player, survival time, who caught it) is recorded in round state.

### 6.12 TV presentation and HUD

**Split screen by keeper count** (decision #4), one follow camera per keeper:

| Keepers | Layout | Overview map | Round timer |
|---|---|---|---|
| 2 | Two halves (side by side) | Center, where the halves meet | Top center |
| 3 | Three quadrants + a **panel quadrant** (bottom right) | Center, where the quadrants meet | **Large, in the panel quadrant** |
| 4 | Four quadrants | Center, where the quadrants meet | Top center, just above the map |

- **The panel quadrant** (3 keepers, decision #47): a large round clock, the game logo and the room code. It's a calm, mostly static panel so it doesn't pull attention.
- **Each quadrant:** that keeper's follow camera, always straight behind the keeper at a fixed distance and height (§12.8), their name in a small tag (their player color), and the **distance meter** at the bottom. **No colored borders.**
- **During the head start:** each quadrant is **fully covered** by a big countdown ("Hats off in… 7"), with no camera view and no distance meter. The overview map may stay up: it never shows the monkey.
- **Room code** small in a corner (in the panel quadrant with 3 keepers).
- **The TV never shows the monkey's position** except where it's actually in a keeper's camera view.
- **Title screen:** the zoo entrance and the game logo, the tagline, room code card and QR. Lobby, How to play and results as described in §6.14, §6.15, §6.11.
- Host UI is couch-friendly (drivable from the leader's phone, keyboard or gamepad; no hover dependence), per the launch-readiness habits.

### 6.13 Phone screens

Top banner on keeper and lobby screens: player color, name, connection dot (as in the other games).

- **Lobby:** name step, then player color, **keeper look** (man or woman, shown as the keeper in your color; **random by default**, decision #65), the **"Let me be the monkey!" toggle** (large, monkey-face icon), Ready. The leader also sees **How to play** and **Start**.
- **Role reveal:** "YOU'RE THE MONKEY!" (monkey face) or "YOU'RE A ZOOKEEPER" (keeper in your color), shown during the escape intro. The monkey's phone shows a short loading bar if its scene is still loading.
- **Zookeeper controller:** floating **joystick** on the left, big **DIVE** button on the right. Nothing else; keepers watch the TV. During the head start the DIVE button is disabled and shows the countdown.
- **Monkey screen** (decision #33): the **whole screen is the live third-person view** of the monkey running through the zoo, the camera always straight behind it at a fixed distance and height, turning exactly as it turns (§12.8; landmarks, animals, and keepers who come into view). Overlaid:
  - **joystick** on the left;
  - **no buttons**: the monkey only steers (§6.8);
  - **round timer** along the top (head-start countdown before "GO!");
  - **overview map** small in a top corner (§6.7), never covering the controls.
- **Catch cam / victory dance:** the monkey's phone shows the same full-screen shot as the TV; keeper phones show "Caught!" or "Time's up!".
- **Results:** a compact version of the player's own stats, plus **Give feedback**; the leader gets **Continue**.
- **Waiting (late join, §6.14):** "You're in next round! Watch the TV."

### 6.14 Lobby, join and disconnects

Follows the Sunny Side / Fort Frenzy patterns unless noted:

- **Lobby:** QR + room code + joined players on the TV, each row with color, name, keeper look, Ready, monkey toggle and the "been the monkey" mark (§6.3). Start needs 3+ players.
- **Hard cap of 5 players** (decision #41). A 6th phone sees **"Room full: 5 players max"** and can't join. (A rotating bench is v2, §9.)
- **Late joins wait for the next round** (decision #50). A player who joins during a round, the catch cam, time-up or results gets the waiting screen and joins the lobby and rotation when the round ends. The next round's map follows the new player count.
- **Player count changes between rounds** simply pick the matching map. If the room drops below 3, Start is disabled until someone joins.
- **A keeper disconnects mid-round:** their character stands still where they were (it still blocks, §6.4) and their quadrant shows "Reconnecting…". On reconnect within the round they take back control. If they haven't returned by the round's end they're removed from the next round's player count.
- **The monkey disconnects mid-round** (decision #46; a relay drop **or** no monkey input for 1.5 s, §12.12 #8): the whole round **pauses** (sim frozen, "Waiting for the monkey…" on the TV and keeper phones) for up to **15 s**. If the monkey reconnects, a 3-second countdown resumes play. If not, the **round is called off** (no results screen) and everyone returns to the lobby; the dropped player doesn't count as having been the monkey this cycle.
- **Leave game:** full removal (Sunny Side's rule). A keeper who leaves mid-round is handled as a disconnect that never returns; the monkey leaving mid-round calls off the round as above.
- **Host-tab-hidden pause** works as in the other games. **No player-initiated pause in v1.**

### 6.15 How to play

Rules cards on the TV using the shared kit (`game-kit` sequencer + `controller-kit` phone screen, PLATFORM decision #12), the same flow as Sunny Side §6.9 and Say Cheese §6.2.1. This game owns the copy, illustrations and styling. Card outline (copy to be drafted in the build, for Foster's review):

1. **A monkey got out!** One player is the monkey and plays on their phone. Everyone else is a zookeeper on the TV.
2. **Same speed.** The monkey runs exactly as fast as you. Chasing alone never works.
3. **Talk and surround.** The map in the middle shows your team, never the monkey. Call out where it is and cut it off.
4. **Dive with your net.** Press DIVE to swing. Miss, and you're down for a second.
5. **Ramps and slides.** Ramps go both ways. Slides only go down, and once you're on one you can't stop. Wait at the bottom!
6. **Monkey: survive 90 seconds.** Your phone shows every keeper. Don't get cornered.

### 6.16 Audio

v1 ships **music plus a small sound-effects set** (decision #48), following the platform audio plan: **ZzFX** for SFX and **Tone.js** for music, tuned in the shared sound lab before production. TV plays everything; the monkey's phone plays a few of its own cues quietly (slide, catch, time up), keeper phones stay silent.

- **Music:** one upbeat, playful chase loop (Tone.js) that **speeds up at 60 s and 30 s left**, a short sting on "GO!", a "caught" sting and a "time's up" sting. A lighter lobby/title loop.
- **SFX (ZzFX):** key swipe and jingle, a hat-shove pop per keeper (intro); hats popping back up ("GO!"); footstep patter (optional); **slide whoosh and landing**; net whoosh (every dive); **THWOMP** (catch); thud (missed dive landing); **alarm bell** (time up); results pops; UI clicks.
- **Ducking:** music dips briefly under the THWOMP, the alarm bell and the stings.
- If a cue can't be made well in ZzFX (e.g. the alarm bell), source a sample from commercially licensed sources with a license entry per file: Sonniss GDC bundles first, Kenney.nl CC0, Freesound CC0 only.
- Detailed cue list and sound design go through the game's audio brief later (`pcg-game-audio`).

### 6.17 Art

**Built in code** (decision #54), starting from the spike's procedural models and animations (§12.1) and refined in an art pass in this project (`pcg-game-art`). Direction (§6.0): chunky low-poly toy style, flat bright colors, palette from the brand kit. Status: **art pass built in and integrated (CTM17); user review at C9 open.**

- **Sources:** primitives in code for everything by default: meshes merged per object, vertex colors, one shared flat-shaded material, hierarchical rigs posed from sim state. **Optional glTF/GLB props** from free CC0 low-poly kits (Kenney, Quaternius) or AI 3D generators (static props only) where a piece needs more detail, in the same palette. **Commercially licensed or CC0 assets only** (launch-readiness rule), with a license entry per file.
- **Budget:** each character about 5k triangles or fewer; the zoo in a few dozen draw calls after merging.
- **Characters:**
  - **Monkey:** the star and the most expressive character, about **60% of a keeper's height** (~1.2 m with the tuft) so it fits under one net when caught (big eyes, cheeky grin within the low-poly style). The hardest asset (non-humanoid). Animations: idle, run, slide, caught (struggle in the net), victory dance waving the keys, key swipe and hat shove (intro).
  - **Zookeeper:** one uniform (khaki shirt, navy trousers, boots) in **two looks, man and woman**, on the same rig with the same animations (the woman: nipped-in waist, slightly narrower shoulders, fuller hips, lashes, ponytail; the man: short hair, sideburns). Rounded body with elbows and knees. The **hat** is tinted to the player color by a material swap (§6.0). Animations: idle, run, dive (crouch, leap with the net out ahead, fall onto the belly), get up (straight after a miss), gloat (foot on the handle, head shake), slide, hat shoved down and tugging at it (intro and head start), hat pops up ("GO!"), "huh?" react (intro), slump (time up), cheer (net slung on the back).
  - **Net:** short handle (~0.85 m), a hoop about 0.7 m across and a short bag, always in the keeper's hand (on the back for the cheer); **see-through open mesh**. The net that lands over the caught monkey is drawn bigger (hoop about 1 m, deep rounded bag) so the whole monkey fits under it (decision #66).
- **Zoo kit:** terrain with ledges and ramps, winding paths, the central plaza with fountain and water, slides, the outer wall, and per biome: animal enclosures (low wall, raised ground, tall core), natural landmarks, kiosks with colored awnings, trees and plants. **Every biome uses the same block footprints** with different dressing, so the art scales.
- **Animals:** a few simple low-poly species per biome with a small idle loop (look around, waddle, graze). **Decoration only, never simulated.** Fewer or stiller ones on the monkey's phone if it needs the headroom.
- **Budget for the bigger zoo:** the 4-keeper map has 48 blocks and the TV draws it up to four times a frame, so draw only what is near each camera. Re-check frame rate on the TV and the monkey's phone with the block-out map, before the art is made.
- **2D:** overview map style, monkey-face map icon, game logo, title screen, results screen layout, How to play illustrations.
- Anything missing at build time falls back to dev-only shapes, as in Fort Frenzy.

---

## 7. Balance sheet (starting values)

All in one config file (`src/content/balance.ts` or equivalent). Tune in playtesting.

| Value | Start | Notes |
|---|---|---|
| Players | 3–5 | From `game.meta.ts` |
| Escape intro | ~3 s | Scripted |
| Head start | 10 s | Keepers stand still with covered views and no meter; before the round clock |
| "GO!" beat | ~1 s | Hats pop up, views open |
| Round length | **90 s** | Foster's value |
| Music speed-ups | at 60 s and 30 s left | |
| Run speed | equal for both roles | Structural (decision #3) |
| Dive distance | ~1.25 character lengths + net reach | Short by design |
| Dive duration | ~0.5 s | Crouch, leap, fall |
| Net catch window | middle ~60% of the swing | A bit generous; no catch across a ledge (decision #82) |
| Missed-dive recovery | ~1 s | Foster's value; the get-up plays over all of it |
| Map size (2 / 3 / 4 rings) | ~60 / 84 / 108 m across | Flat-to-flat across the wall, ring centerlines ~16 / 28 / 40 / 52 m (decision #83) |
| Map per keeper count (`ringsByKeepers`) | 2 keepers → 3 rings, 3 or 4 keepers → 4 rings | `zoo-r2` kept but unused in v1 (user, C3 2026-12-17; §6.5) |
| Path width | ~4 m | Main balance number with ring spacing |
| Block depth (row) | ~8 m | So each ring adds ~12 m all round |
| Distance between junctions | ~2–3 s of running | Map test |
| Plaza | ~18 m across, water out to ~28 m | Same on every size |
| Height step | ~1 m | Ledges, plaza, rings 3 and 4 |
| Slide speed | ~1.5× run speed | Same for everyone; lanes ~2 m wide |
| Catchable on a slide | never | No catch until the monkey is off the slide; no re-use cooldown (decisions #81, #85) |
| Overview map size (TV) | ~27% of TV height (1.5× the first 18%) | Semi-transparent, clearly defined colors (#90) |
| Overview map size (phone) | ~¼ of the phone's short side | Never over controls |
| Distance meter: red glow | under 15 m | Plain color at 15 m and over |
| Distance meter: bright glow + shake | under 7 m | |
| Catch cam | ~3 s | Includes the catcher getting up (~0.8 s) and gloating |
| Victory dance | ~3 s | |
| Results screen | until Continue or ~10 s | |
| Monkey reconnect window | 15 s | Then the round is called off |
| Resume countdown | 3 s | After the monkey reconnects |
| Viewer snapshot rate | ~15–20 Hz | Latest-only |

## 8. v1 scope

- 3–5 players, one monkey, one-off 90-second rounds, no scoring.
- Fair-rotation monkey picking with the volunteer toggle.
- One octagon zoo layout in three sizes (2, 3 or 4 path rings by player count): four biomes, dedicated paths, solid and open blocks, raised rings with ramps, and slides. No per-round randomness.
- Split screen with follow cameras, overview map (TV and phone), distance meters.
- Monkey's live phone view with client-side prediction; steering only, no action button.
- Keeper net dive; catch cam; time-up dance; results screen with stats.
- Escape intro (keys and hats), covered head start, "GO!" beat.
- How to play, lobby, reconnect and monkey-disconnect pause, catalog entry, feedback QR.
- Music (Tone.js) and SFX (ZzFX).
- 3D with three.js and art built in code (§5, §12.1).
- Everything in §9 is out of scope.

## 9. Later (v2+)

Build v1 so these can be added without rewrites.

| Item | Notes | v1 prep |
|---|---|---|
| **Scored matches** | Everyone takes one turn as the monkey. Score = survival time; surviving to time-up earns a bonus. Longest survival wins. Tie-breaker idea (not final): bonus for the keeper who made a catch | Round results (monkey, survival time, catcher) recorded in round state (§6.11) |
| **Bench for 6+ people** | Extras wait on a bench and rotate in between rounds (Foster wants this in v2) | Keep the player list separate from the round's active players; the 5-player cap is one config value |
| Penguin character | Alternate or extra escaped animal; might swim (slides are already for everyone, §6.5) | Animal art and abilities data-driven; room for per-animal abilities |
| Walkie-talkie ping (keepers) | On a cooldown, the monkey's rough area flashes on all screens for a second. v2, or sooner for balance | Keeper abilities data-driven; room for a second button; the overview map can flash a ping |
| Banana peel (monkey) | **First fallback if the monkey needs help** (§6.8). Drop one on a cooldown; a keeper who steps on it slips. Must stay a one-off escape | Reuse the missed-dive "on the ground" state; room for one overlaid button on the monkey's phone |
| 2-player support | Computer-controlled helper keepers, or a tiny 2-player map | Keeper control behind an input-source interface; maps keyed by player count |
| 6+ active players | A second monkey, or paired keepers sharing a quadrant | Don't hard-code "one monkey" or "one keeper per quadrant"; the viewer stream is already per-player |
| More maps per player count | Several zoos to choose from or rotate | Maps as data files built from a layout definition |
| Richer escape intro | Keepers fumbling, a hat stuck on one keeper, monkey taunting | Intro is its own timeline |

## 10. Open questions

1. **Phone performance:** recorded in §12.1, "Phone results (C1, 2026-12-14)" (one high-end phone; older phones untested, so CTM16 keeps the lower-quality knobs).
2. **Final name check** before any public release (USPTO, Steam, itch.io). Light web check (2026-12-05) found no exact match.
3. **Art details:** the art pass on the monkey and keeper designs and the landmark, animal and shop list per biome (`pcg-game-art`). The palette and the hat as the player-color garment are settled (§6.0).
4. **Map check (new C3):** size, path width, junction spacing, the look of matching biomes, and whether the 2-keeper map needs a natural landmark, judged on block-out maps before art.
5. **Balance numbers** (§7): all starting values, especially dive reach, catch window, map size per player count, path width and slide speed. The rev 6 bot report (96–98% catch rate) was for the old maps and no longer applies. Test each keeper count on the neighboring ring counts too.
6. **Phone and TV load of the bigger zoo:** the C1 and spike numbers (§12.1) were measured on a much smaller zoo.

## 11. Decision log

Design decisions made in the project before this spec (full history: `claude/zoo-breakout.md`). Numbered for reference in later changes.

1. 2026-12-05: Zoo breakout theme, zookeepers chase an escaped monkey; friendly fun-chase tone; monkey over penguin (fits the mischief).
2. 2026-12-05: The monkey is a runner, not a hider.
3. 2026-12-05: **Monkey and keepers run at the same speed;** catches come only from teamwork and surrounding. Core principle.
4. 2026-12-05: Split screen with one follow camera per keeper; no shared camera, no flashlight vision.
5. 2026-12-05: Try 3D first with a three.js spike; fall back to three-quarter top-down SVG rigs.
6. 2026-12-05: The catch is a short tackle dive swinging a long-handled net.
7. 2026-12-05: Only the net dive catches; running into the monkey does nothing.
8. 2026-12-05: A missed dive leaves the keeper down ~1 s.
9. 2026-12-05: v1 abilities: keepers get the distance meter and dive; the monkey gets climb (map shortcuts). Ping and banana peel to v2 or balancing. *(The climb is gone, see #68.)*
10. 2026-12-05: v1 supports 3–5 players; 2-player and 6+ to v2.
11. 2026-12-05: One-off rounds with no match structure; scored matches to v2.
12. 2026-12-05: Monkey picked at random from volunteers with a fair rotation that resets when every current volunteer has had a turn.
13. 2026-12-05: Round time limit 90 s.
14. 2026-12-05: No-volunteer fallback, join/leave rotation rules, ~10 s head start before the 90 s clock.
15. 2026-12-05: One purpose-built map per player count (three in v1). *(Revised by #71.)*
16. 2026-12-05: Each map is its own complete zoo built from a shared kit. *(Superseded by #71.)*
17. 2026-12-05: Every round starts at the monkey enclosure with a short escape animation, then the head start. *(Superseded by #78.)*
18. 2026-12-05: Maps are open areas dotted with structures, many interconnected paths and small loops. *(Superseded by #69.)*
19. 2026-12-05: Climbing is committed, a bit slow, with a re-climb cooldown. *(Superseded by #68.)*
20. 2026-12-05: Balance direction: open space favors keepers; obstacles and shortcuts favor the monkey. *(Revised by #67 and #69.)*
21. 2026-12-05: Escape story: the monkey swipes the keys and locks the keepers in; the head start is them stuck until spare keys turn up. *(Revised by #78: keys stay, the lock-in goes.)*
22. 2026-12-05: The monkey can be netted at the start and landing of a climb, not the middle. *(Superseded by #68; the same catch rule now applies to slides, #77.)*
23. 2026-12-05: Hidden shortcuts are discovered, not shown on the map; an icon is the balance fallback. *(Superseded by #67.)*
24. 2026-12-05: Keeper phones are joystick + dive; keeper color on the character, not quadrant borders; distance meter at the bottom of each quadrant.
25. 2026-12-05: The monkey's map marker is a monkey-face icon, same size as keeper dots.
26. 2026-12-05: Gates and vines re-randomize every round; buildings stay. *(Superseded by #79.)*
27. 2026-12-05: Map generation never creates a true dead end; shortcuts are travel aids, not escape hatches.
28. 2026-12-05: A grayed-out overview map in the TV's center shows the layout and keepers, never the monkey.
29. 2026-12-05: The TV map and the monkey's corner map are the same map; only the monkey's version shows the monkey.
30. 2026-12-05: The overview map shows blocked space as gray shapes, gates distinct from walls (open/closed), the boundary and keeper dots; never vines. *(Revised by #67: no gates or vines; adds ramps, ledges, slides and biome tints.)*
31. 2026-12-05: Gates random open/closed per round; closed gates block keepers and are climbable by the monkey; **fences never climbable**. *(Superseded by #67.)*
32. 2026-12-05: Vines stay in v1 as hidden, random swing shortcuts with the same committed-move rules as gate climbs. *(Superseded by #67.)*
33. 2026-12-05: The monkey's phone is a full live third-person view with corner map and overlaid controls (deliberate exception to schematic-only viewer guidance).
34. 2026-12-05: Client-side prediction for the monkey from the start.
35. 2026-12-05: "Monkey Mischief" rejected (an Activision Wii party game uses it).
36. 2026-12-05: Art direction started soft and cartoony (superseded by #38).
37. 2026-12-05: The spike must also prove the monkey's phone can render the scene.
38. 2026-12-07: **Chunky low-poly toy art style** (Mario Chase playset look); reads best at quadrant and phone size, matches CC0 kits.
39. 2026-12-07: Name **Catch That Monkey!**; "closing time" not used anywhere in the theme.
40. 2026-12-07: Dive = jump forward, overhead net swing, land; a catch drops the see-through net over the monkey; catch cam from the clearest angle, then "Caught!".
41. 2026-12-07 (spec questions): **hard cap at 5 players** in v1; a rotating bench is v2.
42. 2026-12-07 (spec questions): **solid bodies:** keepers and the monkey block each other, so keepers can physically wall the monkey in; touching still doesn't catch.
43. 2026-12-07 (spec questions): results stats: survival time, closest for longest, gates climbed, vines swung, who made the catch, dives and misses, closest near-miss, distance run. *(Revised by #67: no gates-climbed or vines-swung stats.)*
44. 2026-12-07: On a catch, the TV switches from split screen to one full-screen catch cam; the monkey's phone shows the same shot.
45. 2026-12-07: Time up: alarm bell and "Time's up!", then the monkey's victory dance; no closing bell or gates shutting.
46. 2026-12-07 (spec questions): **monkey disconnect pauses the round up to 15 s,** then the round is called off and everyone returns to the lobby.
47. 2026-12-07 (spec questions): with 3 keepers the fourth quadrant is a **panel** (large timer, logo, room code); the overview map stays in the center.
48. 2026-12-07 (spec questions): **music in v1** (Tone.js chase loop with speed-ups at 60 s and 30 s) plus ZzFX SFX.
49. 2026-12-07 (spec questions): distance meter shows **meters with a blue-to-red color shift.**
50. 2026-12-07 (spec questions): **late joiners wait for the next round.**
51. 2026-12-07 (spec questions): domain `catch-that-monkey.fostercurtis.dev`, game ID `catch-that-monkey`.
52. 2026-12-09 (spec review): **maps are fixed and hand-built;** the seeded RNG only sets each round's gate states and vine placement, never buildings, walls or fences. *(Still fixed; nothing is random any more, see #79.)*
53. 2026-12-10 (spike result): **3D with three.js** for the TV and the monkey's phone; the SVG fallback is dropped (§12.1).
54. 2026-12-10: **art is built in code** (primitives, merged vertex-colored meshes, one flat-shaded material, rigs posed from sim state), starting from the spike's models; glTF props allowed where needed. Mixamo and a hand-rigged monkey are no longer planned.
55. 2026-12-10: **gate positions are fixed per map;** only each gate's open/closed state is random per round. Vines stay random from candidate slots. (Refines #26 and #31.) *(Superseded by #67.)*
56. 2026-12-10: **vine trunks block movement** for everyone. *(Superseded by #67.)*
57. 2026-12-10: **the monkey enclosure may be a dead end** (one door); it's exempt from the no-dead-ends rule (#27). *(Superseded by #78.)*
58. 2026-12-10: **distance meter:** plain color at 15 m and over; red glow under 15 m; brighter glow and shake under 7 m. Replaces #49's blue-to-red blend.
59. 2026-12-10: **brand direction "Toy playset":** Titan One display font, toy-block bevel signature, monkey-with-keys mark, amber for the keepers' side and main action, leaf green for the monkey's side only.
60. 2026-12-10: **player colors** cobalt, crimson, berry, sky, rose; the keeper's **hat** carries the player color.
61. 2026-12-10: **tagline "Net him if you can!"** (replaces the placeholder).
62. 2026-12-10 (art review): **the dive is a forward leap with the net thrust out ahead**, then a fall onto the belly; replaces #40's overhead swing.
63. 2026-12-10 (art review): **no lying still after a miss;** the get-up starts at once and fills the ~1 s recovery.
64. 2026-12-10 (art review): **catch ending:** the catcher gets up, plants a foot on the net's handle and shakes their head at the monkey; the catch cam frames both at a similar scale and runs ~3 s. Refines #40 and #44.
65. 2026-12-10 (art review): **keepers come in two looks, man and woman,** chosen in the lobby, random by default (v1).
66. 2026-12-10 (art review): **the monkey is about 60% of a keeper's height;** the net over a caught monkey is drawn bigger than the carried net (hoop ~1 m vs. ~0.7 m) so the monkey fits under it.
67. 2026-12-15 (map review): **no gates and no vines.** The zoo gets much bigger instead.
68. 2026-12-15 (map review): **the monkey has no action button;** with nothing to climb it only runs. The banana peel (§9) is the first fallback if it needs help.
69. 2026-12-15 (map review): **players run on dedicated paths** around landmarks, not across open ground.
70. 2026-12-15 (map review): **octagon zoo, raised central plaza, four color-coded biomes** (jungle, arctic, desert, savannah) with the same layout in each.
71. 2026-12-15 (map review): **one layout in three sizes;** smaller player counts drop the outer path ring (2, 3 or 4 rings).
72. 2026-12-15 (map review): **two kinds of block only:** solid (enclosure or natural landmark) and open (shop court). Keeps the rule clear.
73. 2026-12-15 (map review): **fixed skeleton, free skin:** identical connections everywhere, but winding paths and organic outlines so it doesn't look like a grid.
74. 2026-12-15 (map review): **shop courts only in rows 1 and 3,** one per biome per row, not lined up with each other.
75. 2026-12-15 (map review): **height belongs to the rings:** rings 1 and 2 low, ring 3 and the plaza one step up, ring 4 two steps up, the same in every biome. A step is about 1 m.
76. 2026-12-15 (map review): **cross paths between heights are the ramps,** and a block's floor matches the higher path it touches, leaving a ledge on its low side.
77. 2026-12-15 (map review): **slides are one-way and for everyone:** four from the plaza, plus one out the back of each raised shop court. No others.
78. 2026-12-15 (map review): **rounds start on the plaza, without a cage:** the monkey swipes the keys and shoves the keepers' hats over their eyes; their views stay covered for the head start.
79. 2026-12-15 (map review): **no per-round randomness.** Run-through bushes were considered and dropped.
80. 2026-12-15 (map review): **simple heights:** one height per ground point, no bridges or jumping; ledges block both ways; a net only catches at about the same height.
81. 2026-12-15 (rev 7 answers, Q1): **the monkey can't be caught at all while on a slide;** slides keep §6.5's shape with no minimum length. Revises #77 and §6.5's "catchable only in the first and last ~0.3 s" (and that §7 row).
82. 2026-12-15 (rev 7 answers, Q5): **the ledge rule:** a catch counts when the net reaches the monkey and no ledge lies between the net's center and the monkey; height is not compared, so catches on and across ramps always complete. The near-miss stat ignores dives blocked by a ledge; the distance meter stays 2D. Replaces #80's ~0.5 m height rule (§5, §6.9, §7).
83. 2026-12-15 (rev 7 answers, Q2): **map dimensions:** "across" is flat-to-flat of the octagon wall; rings follow the octagon with rounded corners at centerline radii ~16 / 28 / 40 / 52 m (4 m path plus 8 m row); slide lanes ~2 m wide. Refines #71 and §6.5, §7.
84. 2026-12-15 (rev 7 answers, Q7): **in the head start the keeper's stick is inert and DIVE is disabled;** the monkey may take plaza slides. Refines #78 and §6.2 step 5.
85. 2026-12-15 (rev 7 answers, Q6): **slide edge cases:** only a body's own run movement enters a slide (a dive or a downed keeper stops at the top); sliding bodies aren't solid until they land; landing separates softly; no catching until the monkey is off the slide; **no cooldown** on taking a slide again; the monkey's phone draws interpolated keepers along the lane. Refines #77 and §6.5.
86. 2026-12-15 (rev 7 answers, Q3/Q4): **the layout is built from the user's 4-keeper reference maps** in `reference/maps/` (`rev7-geometric-4-keepers.png` for block shapes and placement, `rev7-organic-4-keepers.webp` for organic outlines and how ramps, ledges and slides sit); the organic map's extra slides beside the ramps are ignored. Junctions come from the layout and are guarded by map checks. Refines #73 and §6.5.
87. 2026-12-15 (rev 7 answers): **not adopted from the reference images:** run-through bushes and "Shuffle bushes" (no per-round randomness, #79).
88. 2026-12-15 (rev 7 answers, Q8): **biome colors** come from biome tokens a brand agent adds to the kit; until then the overview and block-out map biomes onto existing tokens in one place. Refines §6.5 "Theme color" and §6.7.
89. 2026-12-15 (rev 7 answers, Q9): **§9's penguin no longer "might slide":** slides are for everyone in v1.
90. 2026-12-17 (C3): **the TV overview map is about 50% larger (~27% of TV height) and its colors more defined** (user's C3 note: "The map should be about 50% larger and have it's colors more defined."). Refines #29, #30 and §6.7.

## 12. Technical design

Recorded by the implementer as the build settles each decision (as Fort Frenzy's §15).

Brought up to date with the rev 7 code at CTMR8 (2026-12-16): §12.2–§12.12 describe the code on the three block-out zoos (`zoo-r2`, `zoo-r3`, `zoo-r4`). Decisions of the rework are rows #22–#44 of §12.12; the contracts were re-frozen at CTMR0 (the one-time exception, BUILD_PLAN §8).

### 12.1 Spike result (2026-12-10)

Spike branch `spike/catch-that-monkey-3d` (never merged); code and full notes in `spikes/catch-that-monkey-3d/` (`RESULTS.md`, `README.md`).

- **Built:** a plain-TS sim (fixed 60 Hz step, equal-speed circle bodies, solid bodies, committed climbs and swings, the dive and catch windows, bots), one fixed test zoo with the layout validator, `tv.html` (2/3/4-keeper split screen, panel quadrant, overview map, distance meters, catch cam) and `phone.html` (lazy scene chunk, joystick, CLIMB, corner map), all art as procedural primitives, two CC0 glTF props to prove the loader, and a `?bench=1` 30 s scripted chase.
- **TV result (Foster's laptop, Intel Arc 140V, 4 views, 1216×490 css at DPR 1.5, AA and shadows on):** 117.6 FPS average, frame time 8.3 ms median, 8.5 ms p95, 8.8 ms p99; 4 of 3,528 frames over 33 ms (worst 225 ms, likely first-use shader compiles; see the warm-up rule in §5); 99 draw calls and 39.8k triangles per frame.
- **Phone result:** see "Phone results (C1, 2026-12-14)" below.
- **Sizes (gzip):** `tv.html` JS ~180 KB; monkey phone initial JS ~2 KB, lazy scene chunk ~179 KB (three.js is ~150 KB of it). Keeper phones never load it.
- **Decision:** 3D with three.js, art built in code (decisions #53, #54).
- **C3 re-measure (2026-12-17, `zoo-r4`, `/spike`):**
  - **Device:** Android 10, Adreno 650 (ANGLE, OpenGL ES 3.2), Edge 158 (Chromium 158)
  - **Network:** RTT 58 ms; snapshots 0.0 Hz · 143 B; prediction error 0.00 m · p95 0.00 m
  - **Render:** FPS 60 · frame p95 16.8 ms; predict on · resyncs 0 · unacked 600
  - **Quality:** dpr 1.50 (cap 1.5) · shadows blob · far 60 m · fps display
  - **Scene:** 52 draw calls · 23.5k tris · blocks 48/48
  - **User verdict:** approved (C3).
  - The snapshot rate 0.0 Hz and unacked 600 point to the spike page receiving no host snapshots during the copy (prediction ran alone, so the 0.00 m error is not a real measurement); re-check prediction error at C4 with the wired round.
- **Worth carrying into the app:** the sim (`src/sim/`, with its tests), the map data and layout validator (updated for fixed gate positions, #55), the split-screen renderer, follow cameras, catch-cam angle picker, overview map, the bench and HUD as debug tools, and the procedural art as the starting point for the art pass.
- **Known issues to fix in the build:** follow cameras can be blocked by trees or buildings for a moment (no fade-out or pull-in yet); camera-relative steering drifts when the camera turns behind the character (compare with `?cam=fixed`); keeper bots bunch up; the escape intro and door rattle aren't built.

**Phone results (C1, 2026-12-14).** The CTM2 prediction spike (`/spike?code=…&debug=1`) through the deployed relay, on one phone:

- **Device:** Galaxy Note 20 Ultra-class (reported as "Galaxy Note 20 XL"), GPU ANGLE (Qualcomm, Adreno (TM) 650, OpenGL ES 3.2), Android 10, Microsoft Edge 158 (`Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36 EdgA/158.0.0.0`).
- **Numbers (debug overlay):** RTT 65 ms; snapshots 20.0 Hz, 144 B; prediction error 0.01 m, p95 0.09 m; FPS 60, frame p95 16.8 ms; predict on, resyncs 0, unacked 11; dpr 1.50 (cap 1.5), shadows blob, far 60 m, fps display; 31 draw calls, 20.8k triangles.
- **Verdict:** the monkey feels instant ("moves just fine"); no snap or rubber-band reported; everything worked; the phone was not warm after a few minutes (~3); the scene came back after unlock.
- **Quality defaults:** the tested settings stay the phone defaults (`phonePixelRatio` 1.5, `phoneShadows` false = blob shadows, `phoneDrawDistanceM` 60, `phoneFpsCap` 0 = display rate; #19).
- **Coverage:** only one phone was tested, a high-end one. There is no older-phone data, so the conservative fallbacks stay as knobs (`?dpr=1`, `?shadows`, `?far=45`, `?fps=30`) for CTM16's tiers and auto step-down.
- **Lock observed:** with the phone locked, the monkey stopped (no input) but the TV kept simulating: the keepers ran on and netted it, and the spike's automatic restart a few seconds after a catch meant the round had already restarted on unlock. Expected for the spike (no round machine, no pause). It confirms the need for the monkey stall pause (#8: relay `peer left` or no monkey input for `monkeyStallMs`, CTM11); nothing is added to the spike.

### 12.2 Module map and file layout

Written at CTM0 (BUILD_PLAN §3); contracts re-frozen at CTMR0 for rev 7 (the one-time exception, BUILD_PLAN §8). Paths are under `apps/catch-that-monkey/`. **Frozen** marks a contract (additive changes only, logged in BUILD_PLAN §8 and here); **append-only** marks a registry (add entries, never reorder or remove).

| Path | What | Who imports it |
|---|---|---|
| `src/shared/messages.ts` | **Frozen.** Wire messages, `CTM_PROTOCOL`, input tuple, button bits, phone screens, guards (§12.4) | host, controller, monkey chunk |
| `src/shared/viewer/types.ts` | **Frozen.** `Snapshot`, `RoundSetup`, codec signatures, `SNAPSHOT_BUDGET_BYTES`, `InterpBuffer`, `Predictor` (§12.5). No game imports | viewer, host stream, monkey chunk |
| `src/shared/viewer/` | Snapshot codec, stream, interpolation, prediction (CTM2). No game imports: the sim comes in as a parameter | host, monkey chunk |
| `src/shared/sim/types.ts` | **Frozen.** `SimState` (self-contained), `StickInput`, `Inputs`, `InputSource`, `SimEvent` (append-only), `Sim`, `RestoreSim` (§12.3) | everything that runs or reads the sim |
| `src/shared/sim/geom.ts` | **Frozen.** `Vec2`, `Shape` (rect, circle, polygon) with `distToShape` / `pushOut`, and `heightAt(map, x, z)` (§12.3, §12.7) | sim, render, mapview |
| `src/shared/sim/` | The plain-TS sim: geometry, compiled map (`ZooMap`, `toZooMap`), nav grid, movement, bots. No per-round roll (#79). Lint: no DOM, net, `Math.random` or wall clock | host, monkey chunk (prediction), harness |
| `src/content/maps/types.ts` | **Frozen.** Map data format `MapDef` v2 (§12.7) | sim, render, round machine |
| `src/content/maps/index.ts` | **Append-only** map registry, keyed by keeper count, a list per count (§12.7) | round machine, `/mapview`, harness |
| `src/content/balance.ts` | **Frozen key names**, free values: every §7 value plus build keys | everything |
| `src/content/roles.ts` | Roles and abilities as data: the monkey moves and has no button, a keeper dives and has the meter; button slots (§9 prep) | sim (CTM1), controller |
| `src/shared/bots/` | Bot brains: the keeper team and monkey brain, skill levels, nav use, the harness core and report writer (CTMR6); the spike's `legacy` brain for comparison. Plain TS, no DOM | host (`?bots=`), harness, camlab |
| `src/host/round/types.ts` | **Frozen.** Room phases, `Player`, `Room` (listed vs. active players), `RoundRecord`, `RoundEvent`, `Effect`, `TvView` (§12.3) | round machine, host wiring, TV UI |
| `src/host/round/` | The round machine: a reducer `(room, event) → (room, effects)` (CTM4) | host wiring |
| `src/host/` | TV wiring (client, room, fixed-step loop, snapshot stream, effects), TV DOM UI, split-screen renderer, debug hooks | `index.html` only |
| `src/host/debugHooks/` | `window.__pcg` groups, one file per group (**append-only**), and the debug URL params (§12.11) | host wiring |
| `src/shared/render/boundary.ts` | **Frozen art boundary**: model factories, clip names, `ZooModel` (per-block meshes, `update(t)`), `CatchNetModel`, `OverviewStyle` (§12.8) | TV renderer, monkey chunk, dev pages |
| `src/shared/render/blockout/` | The block-out zoo (CTMR4): terrain from the height field, per-block meshes, slides, water, fountain, wall, per-camera culling (§12.8). Art files: CTM17 replaces the looks, not the footprints | `boundary.ts` only |
| `src/shared/render/` | The code-built art behind the boundary (rigs, nets) and render helpers (cameras, overview map, perf) | through `boundary.ts` (art files: CTM0 adapters and CTM17 only) |
| `src/assets/2d/index.ts` | **Frozen, append-only** 2D asset manifest (title, How to play, keeper looks, monkey face, results) | TV, keeper phones |
| `src/shared/sfx.ts` | **Frozen.** `CueName` (append-only), `Sfx`, `noopSfx` (§12.9) | host, monkey chunk |
| `src/shared/audio/` | The audio engine (CTM14), extraction-ready, no game imports | host, monkey chunk |
| `src/controller/` | Phone shell, screens, keeper controller (CTM5); the monkey's lazy chunk (CTM2). Never imports `host/` or three.js outside the lazy chunk | `play.html` only |
| `camlab.html`, `mapview.html` | Checkpoint pages, build inputs (§12.11); `spike.html` was deleted at CTM10 | previews |
| `src/mapview/` | The map viewer v2 (CTMR7, §12.7): top-down, `?3d=1`, walk mode, checks panel | `mapview.html` only |
| `scripts/harness.ts` | Headless bot rounds and the balance report (CTMR6), run with `tsx` (§12.11); reports in `reports/` | dev only |

**The split.** The *sim* (`src/shared/sim/`) moves bodies and decides catches, tick by tick, from inputs; it knows nothing of rooms, phones or time outside its ticks. The *round machine* (`src/host/round/`) owns everything around the sim: the room, the monkey pick, phases and their timers, the pause, the round record. *Render* (`src/shared/render/`, `src/host/` views, the monkey chunk) only reads sim snapshots and `TvView`s. The *viewer* (`src/shared/viewer/`) carries sim state to the monkey's phone and predicts the monkey there. The host wiring connects the four and the relay client.

### 12.3 Sim and round machine

**The sim** (`src/shared/sim/`, types in `types.ts`) runs at a fixed 60 Hz step (`BALANCE.tickHz`) with no wall clock. `SimState` is **self-contained**: positions, velocities, committed moves (slides), each body's previous button state (press edges), the sim phase, the round clock (`chaseStartTick`, `roundTicks`) and the ending all live in it, and nothing lives in closures. `restoreSim(map, state)` therefore resumes any sim exactly (same map and state → the same next ticks); the monkey's prediction uses it on every snapshot (§12.5).

- **Sim phases** (`simPhase`): `headStart` (the keepers stand frozen on their plaza spawns with their sticks inert and DIVE disabled; the monkey runs; the round clock is stopped, #84) → `chase` (the clock runs `roundTicks` from `chaseStartTick`) → `frozen` (an ending happened; `outcome` is `caught` or `timeUp`; every input is ignored). The round machine says "GO!" (`startChase` effect) by calling `Sim.startChase()`, which flips `headStart → chase`, sets `chaseStartTick` (−1 until then) and returns the `go` event. No round stat runs in the head start. The legacy `phase` field (`chase | caught | timeup`) is the scaffold renderer's view of the same thing and stays in step.
- **Spawns:** everyone starts on the plaza (`MapDef.keeperSpawns`, `monkeySpawn`); the escape intro shows the dash as presentation, never as scripted sim movement.
- **Keeper modes** (`KeeperMode`): `run`, `dive`, `down` and `slide` (keepers slide too, §6.5); a keeper on a slide carries its committed move in `KeeperState.slide`.
- **Slides** (`slides.ts`, CTMR2): a slide starts when a running body is on the uphill side of the top line, within the lane's width, its own run velocity points downhill and this tick's run would reach the top line (`slideEntered`). The sim adds its own thin barrier (`SLIDE_BARRIER_DEPTH` 0.3 m) across each top, so a dive, a downed keeper or a body walking up the lane stops there. The slider follows entry point → the lane's points → `bottom` at exactly `SLIDE_STEP` (`slideSpeedMult` × run speed) per tick; the `Move` has `from` = entry point, `to` = bottom, `start` the tick before entry and `end` the landing tick, and `slidePosAt(map, move, tick)` gives the position at any (fractional) tick for the viewer and renderers. A body lands with zero velocity, and its slide counts toward its distance. Slides are never catchable (§6.5): no dive reaches a body on one, and `knockDown` ignores a keeper on one. Landing uses soft separation (`separate()` splits an overlap evenly; a body already overlapped is not shoved out, #85).
- **The ledge rule** (`ledges.ts`, #82): a ledge line crossing the segment from the net's centre to the monkey's centre (`ledgeBetween`, `map.def.ledges` only; walls and blocks are not ledges) blocks the catch. Catch-window ticks with a ledge between, or with the monkey on a slide, do not feed the near-miss gap; a miss whose every window tick was blocked carries `blocked: true` and never sets `stats.nearMiss` (it still counts in `dives` and `misses`, §6.11).
- **Inputs** are world-space sticks clamped to length 1 plus one button per body (`StickInput`; the button is DIVE, the monkey's is unused), one per body per tick (`Inputs`: the monkey, then keepers in sim index order). Who produces a body's input is an `InputSource` (`human`, `bot`, or `idle` for a disconnected keeper, who stands still and still blocks, §6.14).
- **Events** (`SimEvent`, append-only): `diveStart`, `catch`, `miss` (with the closest net-to-monkey gap of that swing, for the near-miss stat), `go`, `slideStart` and `slideEnd` (`{ body, id }`), `timeUp`. `miss` also carries the optional `blocked` flag (additive, CTMR2). `step()` returns each tick's events (`startChase()` returns `go`); sound, stats and presentation read them, never the sim's internals.
- **Stats** (§6.11) live in the state: per-body `distance` (all live movement, head start included), each keeper's `dives` and `misses`, and `stats`: `nearestTicks` (chase ticks each keeper was the nearest keeper to the monkey; lower index on a tie) and `nearMiss` (the miss with the smallest `netDistance`: the closest gap between the net's catch circle and the monkey's body during the catch window). `stats.ts` derives the round clock (`roundClockTicks`: 0 through the head start), survival time and "closest for longest".
- **`down`** is a generic keeper state (`Sim.knockDown(keeper, seconds)`: no movement and no dive until it ends): the missed dive's get-up uses it, and a v2 banana peel can (§9).
- **Abilities** come from `src/content/roles.ts`: a keeper dives only if its role has `dive`; the monkey has no button (#68).
- **"Slides taken"** is harness-only (it counts `slideStart` events); the sim keeps no state for it.
- **Heights** are looked up with `heightAt(map, x, z)` (`geom.ts`): the height field's base, then its flat regions in painter's order (the last one holding the point wins), with ramps blending linearly between their ends (§5, #80).
- The sim never knows about pauses, intros or results: the round machine just stops stepping it.

**The round machine** (`src/host/round/`, types in `types.ts`) is a reducer `(room, event) → (room, effects)` like Say Cheese's match: plain TS, timers and sends as effects, testable without a browser. Room phases: `lobby | howToPlay | pick | intro | headStart | go | chase | caught | timeUp | results | paused | resume | calledOff`. It owns the roster (listed players, the cap from `MAX_PLAYERS`, leader, colors, looks, ready, the monkey toggle and the rotation of §6.3), the round's *active* players (separate from the listed ones, §9 "bench"), the map pick (the registry's list for the keeper count, seeded), phase timers from `BALANCE`, late joins, disconnects and the monkey pause (§6.14), and the `RoundRecord` (§6.11; kept in room state for v2 scored matches). Events in: phone messages, relay peer changes, timers, host controls, sim events, `monkeyStall`, tab hidden. Effects out: per-phone `screen`s, the `TvView`, timers, `startRound` (build the sim, send `round` to the monkey), `startChase`, `simRunning`, `endRound`, sound cues and music, `kick`.

- **Built at CTM4** (`createRoom({ rng, now, sim })` → `dispatch(event): Effect[]`, `tvView()`, `screenFor(id)`): the sim side comes in as `RoomSim` (`totals()`, read once at the ending for distance and nearest-keeper time); dives, misses, near-misses, the `go` tick and the ending come from `SimEvent`s, and only a sim `catch` or `timeUp` ends a round. The first Start runs How to play once per room (game-kit sequencer, `firstStart`); the pick is instant and the TV announces the monkey over the intro. The sim is built on `startRound` and stepped from the head start (`simRunning`) until `endRound` at results. A round's monkey counts as "been the monkey" when the round ends, so a called-off round doesn't count (§6.14). Disconnected and waiting players are outside the round pool (Start, Ready, rotation). Debug options `timeScale`, `mapId`, `bots`. The meter stays off through the head start and appears with the "GO!" banner; the TV covers each keeper quadrant ("Hats off in… N") while the sim is in `headStart` (`.tv-cover`, #78). Additive contract fields (BUILD_PLAN §8): `Player.bot`, `ActiveRound.sources` (input source kind per body, kept current), `TvView` `intro.monkeyName`.
- **Lifecycle at CTM11** (§6.14): a joiner mid-round waits (`waiting`) and joins at the lobby; at the cap a seat held by a disconnected player outside the round frees up, otherwise the joiner gets `roomFull` (the relay's `room-full` shows the same screen on the phone). A dropped keeper's body is `idle`; the same phone back under a new relay id (same player key) is re-keyed (`rekey` effect) and drives again. The monkey's relay drop, or a `monkeyStall` (the wiring: no monkey input for `BALANCE.monkeyStallMs` real ms after its first input of the round or the last sim restart), in `intro`–`chase` holds the phase (`Room.pause`: reason, held phase, its timer's time left), stops the sim (a slide in progress finishes first with idle inputs; a catch then still ends the round) and starts the `pause` window; the monkey back (`rejoined`, a rekey or a `monkeyInput`) → `resume` (3 s) → the held phase with its timer's time left; the window out → `calledOff` (no record, the monkey not marked) → lobby. The monkey's own phone keeps its held-phase screen through a monkey pause. A hidden host tab (`hidden`, `watchVisibility` in game.ts) holds `intro`–`timeUp` with `paused` `reason: 'tv'` to every phone, the monkey's window held meanwhile; shown again → `resume`. Leave game kicks the phone: outside a round full removal, in one a disconnect that never returns (the monkey's calls it off). Players disconnected or gone when the room returns to the lobby are removed (and dropped from the rotation history). Additive contract fields (BUILD_PLAN §8): `Player.gone`, `Room.pause`, `RoundEvent` `monkeyInput`, `Effect` `rekey`, `paused.reason` on the TV view and phone screen.
- **Wired at CTM10** (`src/host/game.ts`, `net.ts`, `loop.ts`, `timers.ts`): guarded phone messages go to the room, except `in`, which the wiring keeps per body (the monkey's newest `seq` wins and is acked; a keeper's stick is turned by that keeper's camera yaw, a DIVE tap is latched until the next tick, and an input older than 250 ms counts as idle). Effects run in order; the `round` setup goes to the monkey only, and snapshots are encoded after the sim step and sent to the monkey only. `forceCatch` ends a round as a sim `catch` would.

### 12.4 Wire protocol

Game messages ride in the relay's `send.data` (relay SPEC §3), JSON, defined in `src/shared/messages.ts` (frozen at CTM0). Every message has a `t`. Runtime guards `isPhoneMsg` and `isHostMsg` check shape; the host still checks *who* may send what (only the leader starts, only the monkey's `seq` is used). The player range comes from `game.meta.ts` (`MAX_PLAYERS`, `MIN_PLAYERS`).

**Protocol version.** `CTM_PROTOCOL` (2 since CTMR0, rev 7) rides in `join` as `v` (net-client has no game version field). The host answers a mismatch, or a `join` without `v`, with the `outdated` screen ("reload"; `joinOutdated(msg)`) and gives it no seat. Any breaking wire change bumps it.

**Phone → host:**

| `t` | Fields | When |
|---|---|---|
| `join` | `name`, `v` | Join, and again after every reconnect |
| `in` | `s: [x, y, buttons, seq]` | Input state, at the controller-kit sender's rate (§12.6) |
| `color` | `color` (player color id) | Lobby |
| `look` | `look`: `man`, `woman` or `random` (back to the default) | Lobby |
| `monkeyToggle` | `on` | Lobby, any time between rounds |
| `ready` | `ready` | Lobby |
| `start`, `howToPlay`, `rulesNext`, `rulesSkip`, `continue` | — | Leader only |
| `leave` | — | Leave game (full removal, §6.14) |

**Host → phone** (all with the relay's `to`, one phone each):

| `t` | Fields | To |
|---|---|---|
| `joined` | `name` | The joiner |
| `screen` | `screen: PhoneScreen` | Every phone, on change: `lobby` (rows, taken colors, can start), `rules`, `role` (reveal), `headStart` (`endsInMs`), `keeper` (controller: color, name, `canDive`), `monkey` (the live view), `frozen`, `caught` (catcher name and color), `timeUp`, `results` (own stats, leader), `waiting`, `roomFull`, `paused` / `resume` (`endsInMs`; `paused` may carry `reason: 'tv'`, the host tab hidden, CTM11), `calledOff`, `outdated` |
| `round` | `setup: RoundSetup` | **The monkey only**, once per round, before its first snapshot |
| `snap` | `s` (encoded `Snapshot`) | **The monkey only**, at `BALANCE.snapshotHz` (20 Hz), latest-only |

Countdowns travel as `endsInMs` (time left when sent), never as wall-clock times, so phone and TV clocks need not agree. Keeper phones get no `round` or `snap`, so they never need scene code.

### 12.5 Viewer: snapshots, interpolation, prediction

Types in `src/shared/viewer/types.ts` (frozen at CTM0, no game imports; a test keeps `MonkeySnap` assignable both ways with the sim's `MonkeyState`).

- **`RoundSetup`**, sent once per round to the monkey: `roundId`, `mapId`, the keepers' names, colors and looks in sim index order, the seed, `roundTicks`. The phone builds its zoo from the registry map alone: nothing is rolled per round (#79).
- **`Snapshot`**: `roundId`, `tick`, sim `phase`, `clockMs` (round clock left; head-start time left before "GO!"), `ack` (the last monkey input `seq` the host applied), the monkey's **full** sim state (`MonkeySnap`: everything `restoreSim` needs), each keeper's `pos`, `facing`, `mode`, `modeStart`, `connected` and `slide` (its slide move or null), and the ending (`outcome`, `endTick`, `caughtBy`, `netPos`) so the phone can show the same catch cam or dance (§6.9, §6.10).
- **Encoding:** `encodeSnapshot` turns it into a compact JSON array with positions rounded to the centimeter (`SnapshotWire`), `decodeSnapshot` checks and rebuilds it (null for anything malformed). Budget: `SNAPSHOT_BUDGET_BYTES` = 2048 bytes of JSON with 4 keepers (the relay's limit is 16 KB). CTM2 implements the codec.
- **Rate:** `BALANCE.snapshotHz` (20 Hz), **latest-only**: the host sends the newest state at each send time and never queues; the phone drops snapshots older than its newest and any from another `roundId`.
- **Interpolation** (`InterpBuffer`): keepers and every other character on the phone are drawn `BALANCE.interpDelayMs` (100 ms, two snapshots) in the past, between the two snapshots around that time. `push(snapshot)` stamps arrival with the buffer's own clock; `sample(now)` returns the pair and the blend.
- **Prediction** (`Predictor`, decision #34): only the monkey is predicted. Each local input gets a `seq` and is applied at once by the same sim code the host runs, against static geometry plus the keepers at their **latest** snapshot positions (not the interpolated ones). On each snapshot, `reconcile` takes the host's monkey state, drops every input up to `ack`, replays the rest on top of it, and compares the result with what it showed: an error under `BALANCE.predictSnapM` (1.5 m) is eased out at `BALANCE.predictCorrectRate` (10/s, exponential), a larger one snaps. `error()` reports the correction left (the spike's debug overlay). Slides are committed (§6.5), so the phone predicts the monkey's slide too; if the host disagrees, the next snapshot corrects it.
- **The host decides every catch** (§2). The phone never judges a catch; it shows the host's.
- **As built (CTM2; wire v2 at CTMR0):** the codec is a 12-slot array (13 before CTMR0 dropped the door; keepers 7 entries each with the slide) with positions and velocities in integer centimeters and angles in integer milliradians (~130 bytes with 3 keepers); the host applies the newest monkey input it has each tick and acks its `seq`; predicted keepers stand still and never dive; a gap over 500 ms between snapshots or frames snaps instead of easing (a phone back from the background); the interpolation clock follows the host's tick timeline through a smoothed arrival offset. Simulated (60 ± 30 ms each way, 5% loss) the prediction error stays near 0.17 m p95. Quality knobs on the monkey's phone: `?dpr=&shadows=&far=&fps=` (checkpoint C1 picks the defaults).
- **Viewer v2 (CTMR3):** the codec needed no change (wire v2 came with CTMR0); a `zoo-r4` snapshot with all four keepers mid-slide is 359 bytes (budget 2048). The predictor **snaps** (no easing) whenever the shown monkey and the new prediction disagree on the committed move (slide id or none), at any distance: a slider is drawn on its lane, so easing would drag it off the lane or through a ledge; a slide that starts on the phone but not on the host snaps back to the top at the next snapshot. Interpolated keepers on slides follow the lane: a slide covering the drawn tick puts the keeper at `slidePosAt` there (running to the entry point on the way in, from `to` on the way out; `interpKeepers` and `displayState` take the `ZooMap`, straight from → to without it). The monkey phone's follow camera has the terrain clamp, occlusion `both` and per-block culling as in `/camlab` (§12.8). Measured over 30 s at 60 ± 30 ms and 5% loss on `zoo-r4`: 7 slides, p95 error 0.20 m, max per-frame jump 0.28 m, all within ±3 frames of a slide start; elsewhere ≤ 0.1 m.

### 12.6 Input frames

- **The tuple** is `[x, y, buttons, seq]` (`InputTuple`): x and y integers in ±`STICK_SCALE` (100, the controller-kit joystick's output scale), y growing downward like the screen; `buttons` bit `BTN_DIVE` (1) (bit 2 was `BTN_CLIMB` until CTMR0 and is unused); `seq` the monkey's input counter (keepers send 0). Sent by controller-kit's `createInputSender` at its default rates; the button is an edge and goes out at once. A keeper phone keeps the raw stick but sends zero while its `headStart` screen shows, then sends it at once on `keeper` (the sim ignores sticks in the head start, #84, and the host's 250 ms staleness rule needs a steady stream).
- **Keeper sticks steer the keeper.** Up runs straight ahead, which is always away from that keeper's camera, and left and right turn. The host turns each keeper's stick into world space from that keeper's own facing in the sim (one `Steering` per keeper from `src/shared/input/steering.ts`), once per tick.
- **The monkey's stick is converted on its phone** to world space (x east, y south = the sim's +z) with the same code, from the predicted monkey's facing, once per tick, before it is sent, because its turn must not wait for the relay; the host applies it as is.
- **Steering (`chase`, user 2026-12-23, #47; replaces C2's `live`):** `steering.ts` is pure TS (no DOM, three.js or game imports), so the host and the monkey's phone run the same code: a screen stick plus a yaw → a world direction. Modes:
  - **`chase`** (the game's mode, `DEFAULT_STEER_MODE`): made for a camera locked behind the character, where reading the stick against the camera would feed back and spin it on the spot. The stick turns the character on from its own facing:
    - up (within 6°) runs straight ahead;
    - left and right turn at a steady rate that grows linearly with the stick's angle: 160°/s fully sideways (a ~2 m radius at 5.5 m/s, half a path's width), capped at 220°/s;
    - pulled back past 150°, it turns round once (180° at 220°/s, always the same way round, so it never dithers) and then runs straight on until the stick comes back inside 120°.
    - It reads the character's facing every step, so a slide, a dive and its get-up, the head start, a new round or a reconnect are picked up at once and nothing builds up while it can't turn. It steps with the 60 Hz tick, so the turn rate depends on neither the frame rate nor the relay. A dive goes straight ahead. Every number is in `CHASE_TURN`.
  - **`live`** (debug, C2's choice): the stick is read against the camera's yaw every frame.
  - **`frozen`** (debug): the basis holds while the stick is held, eases to the camera yaw on release, and re-bases at a capped rate after a swing over 150° while held.
  - **`fixed`** (debug): one world yaw (map north up), with a camera that doesn't turn.
  - The debug modes are `/camlab?steer=` params and bring back the lagging camera they were made for (§12.8). Steering only rotates the stick: its length is never changed, and a zero (or NaN) stick is a zero vector (decision #3).
- **Equal top speed is the sim's job:** the sim clamps every stick to length 1 (`clampStick`), so no client can run faster by sending a longer vector (decision #3).
- Stale input: a keeper whose input stops is treated as idle after the platform's 250 ms rule; the monkey's silence is the stall rule (`BALANCE.monkeyStallMs`, §12.3, BUILD_PLAN §8).

### 12.7 Maps: format and checks

Format in `src/content/maps/types.ts` (`MapDef` v2, frozen at CTMR0; additive since). A `MapDef` is fixed data with no random part (#79). Coordinates are meters, x east and z south, the map inside `[0, across]²` with the plaza at `center`. Every closed outline (blocks, kiosks, ramps, water, biomes, height regions, wall, slide lanes) is wound clockwise on the north-up map, which `clockwise(pts)` (`sim/map.ts`) enforces in the generator.

- `id`, `rings` (`{ index, radius, height }`, centerline radius and ground height), `across` (flat-to-flat of the octagon wall, #83), `center`;
- `biomes` (`{ id, corner, region }`, one per corner; ids `jungle`, `arctic`, `desert`, `savannah`) and `blocks` (`{ id, biome, row, kind: solid | court, outline, floorHeight, name, kiosks, landmark?, silhouette? }`): every block is a named landmark players call out; a court's `kiosks` are its solid obstacles; `landmark` (`LandmarkKind`: `enclosure | natural | court`) and `silhouette` (a draft kind for the art pass) were added by CTMR1 (additive), and the generated zoos always set them;
- `paths` (`{ id, kind: ring | cross | avenue, centerline, closed, width }`), `plaza` (`{ center, radius, height, fountainRadius }`), `water` (outlines);
- `ramps` (`{ id, region, from, to }`, each end `{ at, h }`), `ledges` (`{ id, line, lowH, highH }`), `slides` (`{ id, top, lane, bottom, fromH, toH, kind: plaza | court, width }`);
- `wall` (`{ outline, thickness }`, the octagon nobody leaves), `keeperSpawns` and `monkeySpawn` on the plaza, `heightField` (`{ base, regions }`, flat regions in painter's order), optional `waypoints` for bots.

**The three zoos** are generated, not hand-drawn. The layout (rows, cross-path angles, the biome per quarter, slide, kiosk and spawn placement) is in `definition.ts`, the generator is `generateZoo(rings, dims = balanceDims())` (`generate.ts`), and the heights table is `src/shared/sim/heights.ts`. Everything sits on "octagon polar" coordinates: a rounded octagon (flats facing N/E/S/W, corner radius 25%) scaled to each radius, so rings, row edges, the plaza (18 m) and the water (28 m) are concentric. Ring radii come from `BALANCE`; `across` = 2 × (outer ring + half a path + wall thickness 0.5 m) = 61 / 85 / 109 m for `zoo-r2` / `zoo-r3` / `zoo-r4`, checked within ±5% of `mapAcrossM`. The wall is a sharp octagon; the ≤ 1 m shoulders between the outer ring and the wall are walkable. Cross paths sit at 30/60° (row 1), 22.5/45/67.5° (row 2) and 16/35/55/74° (row 3) of each quarter and bow 1.5 m sideways; courts are row 1 slot 2 and row 3 slot 2; avenues are straight (the biome borders). A block is a squarish blob (superellipse, exponent 4, a wavy 0.3–1.2 m inset) clipped to its cell; on a raised row its low side lies on the lower ring's edge (that stretch is its ledge) and each ramp fills the gap between the blocks either side of its path. A row ramp's sides follow the blocks, step over the block's top and run up the middle of the cell; its top closes along the upper ring's edge and its foot tucks 0.25 m into the lower ring. Ledges are the raised blocks' low sides plus a raised court's two sides along the ramps; they run unbroken under slide lanes (only a sliding body crosses them). Plaza spawns: keepers 5.5 m out at 22.5° + 90°·i, the monkey 3.5 m south of the centre; plaza slides start 1 m inside the plaza edge on the diagonals and land on ring 1; court slides start 1.5 m inside the court and land on ring 3; kiosks are 1.6 m squares, three per court.

**Block names** (`src/content/maps/names.ts`, a draft for the art pass, §10.3; a block keeps its name at every size, a zoo with R rings has rows 1..R−1 (`zoo-r4` all 48 blocks); slots are clockwise, `court` marked c, `natural` n, the rest enclosures):

| Biome | Row 1 | Row 2 | Row 3 |
|---|---|---|---|
| Jungle | Gorilla Grove, Banana Stand (c), Parrot Perch | Tiger Temple, Kapok Roots (n), Orangutan Towers, Bamboo Thicket (n) | Hippo Wallow, Jungle Café (c), Vine Falls (n), Tapir Trail, Strangler Fig (n) |
| Arctic | Penguin Point, Ice Cream Corner (c), Seal Rock | Polar Bear Peak, Snowball Stack (n), Walrus Beach, Icicle Gate (n) | Arctic Fox Den, Igloo Café (c), Frostbite Ridge (n), Puffin Cliffs, Ice Spikes (n) |
| Desert | Tortoise Garden, Cactus Cantina (c), Snake House | Lizard Lounge, Red Mesa (n), Komodo Keep, Cactus Patch (n) | Gila Gulch, Oasis Bazaar (c), Rock Arch (n), Camel Corral, Hoodoo Spires (n) |
| Savannah | Giraffe Heights, Safari Snacks (c), Zebra Plains | Lion Rock, Balancing Rocks (n), Elephant Waterhole, Termite Mounds (n) | Rhino Range, Lookout Café (c), Baobab Tree (n), Meerkat Mound, Acacia Grove (n) |

48 names, 12 per biome.

Runtime modules read the compiled `ZooMap` (`toZooMap(def)`): solid blocks, kiosks, the fountain, water, ledges and the wall as static colliders (polygons and a circle), the height source, the slides and, additively, `slideLanes` (each lane as a polygon, `laneStrip(slide)`). `heightAt(map, x, z)` (`geom.ts`) reads either form.

**Registry** (`src/content/maps/index.ts`, append-only): `MAPS` keyed by keeper count with a list per count (§9 "more maps"), each count mapped to `zoo-r{BALANCE.ringsByKeepers[n]}` (2 → `zoo-r3`, 3 and 4 → `zoo-r4` since C3, #45); `mapsFor(n)`, `mapById(id)`, `allMaps()` (the three zoos in ring order, so `zoo-r2` stays findable by id though no keeper count picks it, then any further maps), and `DEBUG_MAPS` (the v2 `fixture`, a 54 m test map) reachable only by id. The zoos are built once at module load (~20 ms for `zoo-r4` in node). `?map=zoo-rN` plays any ring count with any keeper count (#71).

**Map checks** (`checks.ts`, plain functions shared by `zoos.test.ts` and the `/mapview` checks panel; run once per map, §6.6): `pathGraph` (junctions where centerlines cross or a path ends on another; the plaza is one node), `unreachable`, `bridges` (2-edge-connected without slides: no dead ends), `longestJunctionGap` (an upper bound only: ≤ `junctionSpacingS[1]` × run speed × 1.2 = 19.8 m between junctions of degree ≥ 3, because the row tables put about six junctions per quarter on ring 2), `pathWalk` (every centerline clear of every collider by more than a keeper, no height jump over 15 cm per 0.5 m), `ledgeFindings`, `slideFindings`, `courtFrontage` (an open stretch of outline ≥ 6 m level with the ground outside), `quarterTurnMisfits` (the four biome quarters are quarter-turn copies) and `polygonFindings` / `simpleFinding` (every outline simple, no crossing, touching or folding, wound clockwise).

**Map viewer** (`/mapview`, `src/mapview/`, rebuilt at CTMR7): `?map=zoo-r2|zoo-r3|zoo-r4|fixture` (default `zoo-r3`; unknown ids fall back to it), a top-down canvas (height shading from `heightAt` at 2 samples per meter, biome tints, paths, blocks with names, colliders, ramps with chevrons toward the high end, ledges with teeth toward the low side, slides with arrows, plaza, spawns; colors from `OVERVIEW_STYLE` and brand tokens), a block table, a checks panel, a walk mode (`?walk=1`; WASD, or drag on a touch screen) that runs the **real sim** (`createSim(map, 1, { roundS: 3600 })`, `startChase()` at once, the monkey plus one idle keeper, one `stepWalk` per fixed tick in `walk.ts`) so ramps, ledges and slides behave as in a round, and `?3d=1` for the block-out from the art boundary (every frame, a name sprite over each block; with `&walk=1` a `FollowCam(TV_RIG)` with the terrain clamp, no occlusion). No seed stepper. `window.__pcg` exposes `mapId`, `frames`, `threeFrames`, `walking()` (with `y` and `sliding`), `slides()`, `place(x, z)`, `autoStick(stick | null)` and `checks()` for e2e.

### 12.8 Rendering

- **TV:** one `WebGLRenderer`, split screen by viewport and scissor (§6.12): two halves, three quadrants plus the panel quadrant, or four quadrants; one follow camera per keeper; the overview map as a 2D overlay where the views meet; DOM overlays for name tags, meters, timer and banners. The catch cam and the dance drop to one full-screen view.
- **Monkey's phone:** the same scene code in a lazy chunk, one follow camera, blob shadows, `BALANCE.phonePixelRatio` and `phoneDrawDistanceM`.
- **Follow cameras (user 2026-12-23, #47; replaces C2's lagging camera; `src/shared/render/cameras.ts`):** a follow camera is always straight behind its character, at the distance and height of `TV_RIG` (7.2 m back, 6.2 m up) or `PHONE_RIG` (4.2 m, 3.2 m): no lag in yaw, position or aim, and no pull-in. It follows the drawn facing and position (interpolated between ticks; the phone draws its predicted monkey between ticks too), so it doesn't shake. A facing that jumps faster than steering can turn (a slide's start, a prediction snap) is eased out at up to 270°/s instead of whipping the view round. Only the terrain clamp below may lift it. `FollowCam.mode = 'lag'` (`LAG_FOLLOW`) is the C2 camera, for `/camlab`'s old steering modes and `/mapview`'s walk camera.
- **Occlusion:** each frame each follow camera casts rays from its character (three heights) back to the camera, against the zoo's blockers through a static 2 m ground-grid index (`BlockerIndex`), so testing stays cheap. Modes:
  - **`fade`** (the game's mode, `DEFAULT_OCCLUSION_MODE`): the blocking block is dithered away everywhere in front of the character, across the whole view (`FADE_VIEW_RADIUS_M`); the ground and everything behind stay. In fast, out slow. A disc on the character alone wasn't enough: with its back to a tall block the phone's camera is inside the block, and the path ahead was hidden.
  - **`both`** (debug, C2's choice): pull the camera in front of the first hit, never closer than the rig's `minDist` (TV 2.6 m, phone 1.7 m); where that isn't enough, fade a disc around the character.
  - **`pull`**, **`off`** (debug): pull-in only, none; `/camlab?occlusion=` params.
  - Fading dithers the blocker on its own material instance (cloned, not the mesh), so it adds no draw calls. Each block is one mesh with all its dressing, so a whole landmark fades as one. The animals are one batched mesh for the whole zoo, so their material reads each instance's fade from a small texture filled, for each camera, from the fade of the block it stands on: an animal never floats over a faded block. Camera rays test only a block's pieces of 0.45 m and up (`BLOCKER_INDICES`), not rails, leaves or goods.
  - **Slopes and ledges (CTMR4):** `FollowCam.ground` (`clearance` 0.8 m, `CAMERA_CLEARANCE_M`, additive) lifts a follow camera to the clearance over the highest ground sampled at 25/50/75/100% of the way from its character to it, after occlusion; the lift rises at once and lets go at 3/s, so the camera is never below the ground and never drops with a jolt. `BlockerIndex(blockers, ground)` leaves out triangles within 0.12 m of the ground under them, and the see-through fade only touches fragments above the faded character's own ground + 0.12 m (a uniform), because a raised floor is "ground" for that spot only.
  - Measured draw calls: see "The block-out" below.
- **The art boundary** (`src/shared/render/boundary.ts`, frozen at CTM0, re-frozen at CTMR0): game code builds and poses art only through `createMonkeyModel()`, `createKeeperModel(color, look)` (→ `CharacterModel { root, pose(clip, params, t) → lift, hands(out), dispose() }`), `createZooModel(map)` (→ `ZooModel { root, blockers, blocks, update(t), ready, dispose() }`; no layout parameter, nothing is rolled per round), `createCatchNetModel()` and `OVERVIEW_STYLE` (`OverviewStyle`: colors, line widths, `biomeTint`, the water, ramp, ledge, slide and arrow colors, and an optional `plaza` color, all from the brand's biome and `--zoo-*` tokens). `ZooModel.blocks` holds exactly one `THREE.Mesh` per block (named `block-<id>`); `blockers` are the blocks, the fountain and the wall (terrain, water and slides never block a camera). Clips: monkey `idle | run | caught | dance | keySwipe | slide | hatShove`; keeper `idle | run | dive | getUp | gloat | cheer | slump | huh | slide | hatDown | hatPop`. Every clip has its own pose since CTM17. The art agent keeps every name and signature.
- **The director (CTM12):** `World` plays the scripted moments through the boundary only, from pure schedules in `src/shared/render/timeline/` (durations from `balance.ts`): the intro (~`escapeIntroS`: `keySwipe`, a `hatShove` per keeper with a pop each, keepers `huh` then `hatDown`, the monkey's dash as presentation), the head start (keepers loop `hatDown`), the GO beat (`goBeatS`: `hatPop`), the catch (slam, get-up, gloat at `gloatSpotOnLevel`: handle side, the net's level, never across a ledge) and time up (`dance`, nearby keepers `slump`). `WorldOptions.scripted` turns the beats on. The full-screen shots come from one deterministic picker (`World.ending`: sim state plus the static zoo blockers; top-down when all are blocked), so the TV (`view3d/shots.ts`: intro plaza shot, catch cam, dance) and the monkey phone (`controller/monkey/shots.ts`, "Caught!" in the catcher's color) show the same angle without sending it.
- **The block-out** (`src/shared/render/blockout/`, CTMR4; `createZooModel` is a thin adapter over `buildBlockout(map)`) carries the zoo's footprints and heights; the art pass (CTM17, `render/models/`) dresses it, replacing the looks, not the footprints. The terrain is built from the height field without a polygon-boolean library: each ramp and flat region is cut into convex pieces along the edges of every shape that wins over it in `heightAt`'s order and drawn where it wins; ramp pieces are cut where `heightAt`'s ramp blend clamps; ledge faces fill every height step between neighbouring pieces, plus a 0.35 m coping strip along each `ledges` line on its high side. The unit tests check the terrain surface equals `heightAt` on every registry map. Sizes are named constants (`BLOCK_SIZES`, `FEATURE_SIZES`): a solid block is a low wall to floor + 0.9 m (sides `--zoo-ledge`, top the biome accent) with a core to floor + 4.2 m on the outline shrunk 50% toward its centroid; a court is a paved floor (`--zoo-plaza`) with kiosks to floor + 1.4 m; the fountain rim 0.8 m (top `--zoo-pool`); the wall 2.2 m over the ground beside it; slide lanes 6 cm over the lane line with 0.25 m rails and white chevrons every 1.6 m. `blockout/colors.ts` is the one file mapping `--zoo-<biome>-ground` (terrain), `--zoo-<biome>-accent` (tops, cores, kiosk roofs) and `--zoo-ramp|ledge|slide|pool|plaza`. Building `zoo-r4`'s block-out takes ~0.5 s in node, once per page.
- **Characters on the terrain:** `World` stands characters on `heightAt` + the pose's lift, carries a sliding body along its slide's lane by the move's tick progress at the lane height (`slidePosAt`, `laneHeight`), lifts the catch net to the ground under it, and exposes `map` and `ground(x, z)`.
- **Culling** is per camera with three.js layers, not `visible`: view v draws layer 1 + v (`BlockCuller.setupCamera`, up to `MAX_VIEWS` 8), block meshes leave layer 0 and sit on the layers of the views within `far` of them (camera far: TV 70 m, phone 60 m); the sun's shadow camera and the catch-cam raycaster see all layers, and the TV's full-screen shot culls as its own view, because the TV draws one scene up to four times a frame and renders the shadow map once for all views. The TV renderer covers the keeper views while the sim phase is `headStart` (`setCovered(true | false | null)`, `covered`; no 3D drawn there, no shadow-map update, cameras keep following so they are settled at "GO!"; the overview stays up). `TvRendererStats` has `views`, `blocks`, `blocksDrawn`; `renderer.info.autoReset` is off (reset once per frame), so `stats.calls` counts the whole frame.
- **Measured draw calls** (CTMR4, SwiftShader, all views plus the one shadow pass; TV shadows on, phone blob shadows): `/camlab?map=zoo-r4` TV quadrant 197 calls / 65.0k triangles, phone view 63 calls / 25.7k; TV split screen 150 (`zoo-r2`, 2 keepers), 289 (`zoo-r3`, 3), 445 (`zoo-r4`, 4) per frame; a covered head start 0. The block-out is 4 shared draws (terrain, water + slides, wall, fountain) plus one per block in view; the rest is characters. At the far planes culling keeps all 48 `zoo-r4` blocks from most spots, so a shorter block cull distance is a CTM16 quality knob if C3 finds the frame rate short.
- **Art cost** (CTM17, `zoo-r4`, deterministic placements, before → after the art): 4-keeper TV frame 280 → 297 draw calls median (max 358 → 381) and 123k → 215k triangles (max 140k → 267k); phone view 88 → 93 calls (max 100 → 106), 29k → 48k triangles (max 33k → 70k). Block geometry 19k → 66k triangles, all geometry 3.7 → 5.3 MB, textures 3 → 6. Building the world takes under 1 s in headless Chromium. No frame budget is set yet; CTM16 tunes on real devices.
- **2D assets** (`src/assets/2d/index.ts`, frozen names): `title`, `howto1`–`howto6`, `keeperMan`, `keeperWoman`, `monkeyFace`, `resultsBg`, as URLs: stills of the game's own models (WebP; the monkey face is an SVG). The TV shows `title` behind its title screen, `howto1`–`howto6` on the cards and `resultsBg`, dimmed, behind the results; phones never download those. `keeperManHat` / `keeperWomanHat` are CSS masks, so only the hat takes the player color (`src/shared/keeperLook.ts`). Keeper look previews on keeper phones are these 2D images (keeper phones never load three.js).
- **Shader warm-up** (§5): compile every material during the escape intro (`renderer.compile` on the round's scene) on the TV and the monkey's phone, before the round clock starts.
- **`webglcontextlost`:** prevent the default, stop the loop, show a "Reloading the zoo…" overlay; on `webglcontextrestored` rebuild the renderer's GPU resources and resume. The sim never stops for it (the TV keeps simulating; the phone keeps predicting).
- **Quality knobs** (defaults in `balance.ts`, tiers and auto step-down in CTM16): pixel-ratio caps (`tvPixelRatio`, `phonePixelRatio`), real shadows on the TV and blob shadows on the phone (`tvShadows`, `phoneShadows`), the phone's draw distance. Headless frame rates mean nothing; frame rate and heat are checked on real devices at the checkpoints.

### 12.9 Audio

- **Interface:** `src/shared/sfx.ts` (frozen at CTM0): `CueName` lists every §6.16 cue (append-only), `Sfx { unlock(), cue(name, opts?), music(state), unlocked }`, `MusicState = off | lobby | chase | chaseFast | chaseFaster`, and `noopSfx` for keeper phones, tests and everything before CTM14.
- **TV:** ZzFX for SFX and **Tone.js for music, on the TV only**, loaded lazily after the first user gesture (`unlock`). The chase loop speeds up at `BALANCE.musicSpeedUpsS` (60 s and 30 s left); music ducks under the THWOMP, the alarm bell and the stings.
- **Monkey's phone:** ZzFX only, a few quiet cues of its own (climb, swing, catch, time up), inside the monkey's lazy chunk. **Keeper phones stay silent** and load neither library.
- **Cue file:** `src/content/cues.ts` (CTM14) holds each cue's ZzFX parameters or sample path; CTM18 swaps in the delivered sounds under `audio/` with a license entry per file.

### 12.10 Bundles and lazy loading

- **Keeper phones never load three.js, Tone.js or ZzFX.** `play.html`'s initial JS stays under its 40 KB gzipped limit (`scripts/check-bundle.mjs`, which also fails if three.js reaches the initial chunk). The controller imports no `src/host/**` (lint).
- **The monkey's chunk:** the monkey's scene (three.js, the render code behind the boundary, the sim for prediction, the viewer, ZzFX) is one dynamic `import()` from the controller, started the moment the `role` screen says `monkey` (§3), during the escape intro. Spike size: ~179 KB gzipped (§12.1).
- **The TV** loads three.js eagerly (`index.html`) and Tone.js lazily after the first gesture.
- **Checkpoint pages** (`camlab.html`, `mapview.html`; the spike went at CTM10) are separate build inputs and share no entry chunk with `play.html`.
- e2e checks the split by watching network requests (CTM2, CTM10, CTM14); CTM5 greps the controller bundle.

### 12.11 Debug and test hooks

- **`window.__pcg`** on the TV, in dev or with `?debug=1` (game-kit `debugEnabled`, `installDebug`), built from hook groups in `src/host/debugHooks/`: one file per group exporting `group: DebugGroup`, found with `import.meta.glob` (append-only; a hook name used twice throws). Groups needing host state augment `DebugContext` in their own file. CTM0's group `params` returns the parsed debug params.
- **Debug URL params** (`readDebugParams`), honored **only** when debug is on, so never in a normal room (§6.1 "No bots"):

| Param | What |
|---|---|
| `?debug=1` | Debug on in a production build (hooks, overlays) |
| `?timeScale=` | Sim and timer speed factor, 0.1–20 (default 1), so e2e runs rounds fast |
| `?seed=` | Integer round seed (monkey pick, map pick, layout) for deterministic runs |
| `?map=` | A map id (registry or debug) instead of the keeper count's pick: `zoo-r2`, `zoo-r3`, `zoo-r4` or `fixture`; any ring count plays with any keeper count (#71) |
| `?bots=` | 0–4 bot players added to the room (bots exist only here and in the harness) |

- **Page params:** `/camlab?view=tv|phone&map=<id>&steer=&occlusion=&keepers=&seed=&bots=` (map default `zoo-r4`, unknown ids fall back; the HUD lists every registry and debug map); `/mapview?map=&3d=1&walk=1` (§12.7); the TV gallery `/?gallery=1&view3d=1&map=<id>&keepers=<n>&headStart=1` (a registry map, else the keeper count's first; `headStart=1` plays the covered head start, then GO).
- **Phones:** `/play?dev=1` (controller-kit dev harness, no relay; the monkey sample shows a placeholder, the scene chunk never loads) and `?debug=1` (diagnostics overlay; the monkey's adds `?predict=0`).
- **Built at CTM10** (host wiring): `__pcg` group `game` (`code`, `scene`, `tv`, `phase`, `players`, `room`, `sim`, `map`, `forceCatch`, `setTimeScale`, `place(body, x, z, facing)`, `stats`). `?timeScale=` divides the round machine's timers and the round length; the sim always steps at 60 Hz, so the monkey's prediction stays valid. `?e2e=1` (with debug) draws the TV at 640×360 for SwiftShader.
- **Pages:** `/camlab` (CTM3, cameras and steering, C2), `/mapview` (CTM8, rebuilt at CTMR7: the three zoos and landmarks, C3) are build inputs so they reach Vercel previews (CTM2's `/spike`, C1, was deleted at CTM10: the wired round replaced it); CTM16 moves the other two to dev-only. `dev/review.html` and `dev/card.html` stay dev-only.
- **Harness** (CTMR6): `pnpm --filter @pcg/catch-that-monkey harness -- [options]` runs `scripts/harness.ts` with `tsx`: seeded headless bot rounds on the sim and the balance report, written to `reports/balance-<name>.md` and `.json` (`reports/balance-c3.md` is the C3 report; hand-written commentary in `reports/notes-<name>.md` goes under its opening note). Options: `--map <ids|all>` (default `all`: every zoo at its own keeper count and the neighbouring ones in `--keepers`: `zoo-r2` at 2–3, `zoo-r3` at 2–4, `zoo-r4` at 3–4, §10.5), `--keepers 2,3,4`, `--rounds` (200), `--seed` (1), `--skills 0.5,0.8` (both sides at each level) or `--skill k,m`, `--brain team|legacy`, `--name` (`c3`), `--jobs` (up to 4 child processes; rows seed the same wherever they run), `--out`, `--help`. It writes bot numbers for comparing sizes, never `balance.ts` values (C6 decides); the report's flags (catch ≥ 90% or ≤ 20%, median survival < 15 s, nearest-keeper spread > 0.9, > 4 dives per catch) come from the report code.

### 12.12 Technical decision log

| # | Date | Decision | Choice | Why |
|---|---|---|---|---|
| 1 | 2026-12-10 | Engine | three.js, art built in code (§12.1) | The spike's result (#53, #54) |
| 2 | 2026-12-11 | Viewer and audio engine | Built in-app, extraction-ready (`src/shared/viewer/`, `src/shared/audio/`, no game imports) | No second consumer yet; move to `@pcg/net-client` / `@pcg/game-kit` when one exists |
| 3 | 2026-12-11 | Round setup | Sent explicitly to the monkey (map id, gate states, vine slots), never re-rolled on the phone. **Superseded by #22** (no gates or vines; still sent explicitly) | A validator change can't make the phone's zoo differ |
| 4 | 2026-12-11 | Input frames | Keeper sticks screen-relative, turned by the keeper's camera yaw on the host; the monkey's stick world-space from its phone; the sim clamps to length 1 | Each player steers in the frame they watch; equal speed stays the sim's job (#3) |
| 5 | 2026-12-11 | Prediction | The monkey alone, against static geometry plus keepers at their latest snapshot positions; inputs carry `seq`, snapshots ack it; ease small errors, snap big ones; the host decides every catch | #34 and §2: responsive monkey, one authority |
| 6 | 2026-12-11 | Head start | The monkey starts just outside the enclosure door; the intro's dash is presentation only. **Superseded by #25** (plaza start, frozen keepers); the dash stays presentation | The sim never scripts movement |
| 7 | 2026-12-11 | Protocol version | Game-level `CTM_PROTOCOL` in `join`; mismatch → "outdated, reload" | net-client has no version field |
| 8 | 2026-12-11 | Monkey pause trigger | Relay `peer left` **or** no monkey input for `monkeyStallMs` (1500 ms); the 15 s window counts from the trigger | The relay can take 10–15 s to notice a sleeping phone; a frozen monkey would be netted meanwhile (flagged for the user at C0) |
| 9 | 2026-12-11 | Bots | Only behind `?bots=` (debug) and in the harness | §6.1 "No bots" in real rooms stays true |
| 10 | 2026-12-11 | Keeper look previews | 2D images from the asset manifest on keeper phones | Keeper phones never load three.js |
| 11 | 2026-12-11 | Sound loading | Tone.js on the TV only, lazy after the first gesture; ZzFX only in the monkey's chunk; keeper phones load neither | Keeper phones stay light (§3) |
| 12 | 2026-12-11 | Checkpoint pages | `/spike`, `/camlab`, `/mapview` are build inputs until CTM10 / CTM16 | They deploy to previews for C1–C3 |
| 13 | 2026-12-11 | Self-contained sim state | Button edges, door (gone since #22), phase and round clock live in `SimState`; `restoreSim` resumes it exactly | Prediction restores the sim from every snapshot |
| 14 | 2026-12-11 | Sim phase field | New `simPhase` (`headStart \| chase \| frozen`) plus `outcome`; the old `phase` (`chase \| caught \| timeup`) stays in step for the scaffold renderer | Adds the phases without breaking the spike's renderer |
| 15 | 2026-12-11 | Map data vs. runtime map | `MapDef` is the frozen data format; runtime modules read the compiled `ZooMap` (`toZooMap`) | The sim and renderer keep one simple shape; map files stay readable |
| 16 | 2026-12-11 | Test zoo gates | All ten spike slots become fixed gates; the scaffold roll still places 5–7 per round until CTM1. **Superseded by #22** (gates removed) | Keeps every spike test and behavior unchanged (BUILD_PLAN CTM0) |
| 17 | 2026-12-11 | Join without `v` | Accepted by the guard and treated as protocol 0 (→ `outdated` once CTM10 enforces it) | The scaffold controller sends none until CTM5 |
| 18 | 2026-12-11 | Harness runner | `tsx` (already pinned in the repo) | No Vite features needed; one runner for the repo |
| 19 | 2026-12-14 | Monkey phone quality defaults | Keep what C1 tested: DPR cap 1.5, blob shadows, far 60 m, display-rate fps (new key `phoneFpsCap` 0); all four in `balance.ts` | 60 FPS, frame p95 16.8 ms, not warm, feels instant on the one phone tested (§12.1); no older-phone data, so the lower settings stay as knobs for CTM16 |
| 20 | 2026-12-14 | Steering and occlusion modes (C2) | Steering `live` (`DEFAULT_STEER_MODE`) and occlusion `both` (`DEFAULT_OCCLUSION_MODE`) on the TV and the monkey's phone; `frozen`, `fixed`, `pull`, `fade`, `off` stay as `/camlab` debug params (§12.6, §12.8) | The user's C2 notes: works best on both screens, the camera never hides the character, no motion sickness or fast swings |
| 21 | 2026-12-14 | Map checks (CTM8) | New balance key `maxRunToLoopM` (12 m); a loop around a structure is a ring of walkable cells within 4 m of its edge, found on the keeper walk grid with every gate open. **Superseded by #31** (rev 7 checks on the path graph) | Makes "many small loops, no dead ends" (§6.5) a unit test; the 12 m start is tuned at C3 |
| 22 | 2026-12-16 | Rev 7 contracts (CTMR0) | One-time freeze exception: door, climbs, gates, vines and the per-round roll removed; `CTM_PROTOCOL` 2; `MapDef` v2; `joinOutdated(msg)` answers any `v !== CTM_PROTOCOL` with the `outdated` screen and no seat; `World(map, keeperCount, opts)` and `OverviewMap(map, opts)` lose the layout parameter (seeds move to `WorldOptions.seed` / `BotOptions.seed`) | The map overhaul (#67–#80) changes frozen contracts; nothing is released |
| 23 | 2026-12-16 | Map coordinates and heights | Meters in `[0, across]²` with the plaza at `MapDef.center`; `heightAt` (`geom.ts`) reads a `HeightSource` (base, flat regions in painter's order with the last one winning, ramps blending linearly from → to) | Sim, nav grid and overview assume a non-negative rectangle; nested ring outlines need no polygon booleans |
| 24 | 2026-12-16 | `MapDef` v2 extras | `Block.kiosks`, `Slide.width` (~2 m, #83), later `Block.landmark` / `silhouette` (`LandmarkKind`) and the compiled `ZooMap.slideLanes` (additive) | Colliders, the overview and the art pass need them |
| 25 | 2026-12-16 | Frozen head start | Keepers' velocity and command are zeroed, sticks inert and DIVE off through `headStart`; `Sim.startChase()` flips to `chase`, sets `chaseStartTick`, returns `go`; survival counts from GO; the TV covers each keeper quadrant ("Hats off in… N", `.tv-cover`, #78) and the meter appears with the "GO!" banner; the keeper phone sends zero until `keeper` shows | #84 makes the head start the monkey's alone; the host's 250 ms staleness rule needs a steady stream |
| 26 | 2026-12-16 | Keepers slide too | `KeeperState.slide` and `KeeperSnap.slide` (`Move \| null`); wire v2 is 12 top-level slots, keepers 7 entries each | Phones draw keepers along the lane (#85) |
| 27 | 2026-12-16 | Slide entry and barrier | A body enters walking into the top heading downhill (`slideEntered`); the sim adds its own 0.3 m barrier across each top; the slider moves at exactly `SLIDE_STEP`, lands with zero velocity, and the slide counts toward distance; `knockDown` ignores a slider; landing separation is soft (`separate()`) | Works where a ledge already stops bodies short of the top; dives and downed bodies must not slip in; #85 |
| 28 | 2026-12-16 | Ledge rule and the near-miss stat | `ledgeBetween` tests `map.def.ledges` against the net-centre → monkey segment; blocked and on-slide window ticks don't feed the near-miss gap; an all-blocked miss carries `blocked: true` (additive), still counts in dives and misses, and never sets `stats.nearMiss` (CTMR5-fix-1 made the round record skip it too) | #82 names ledges only (walls and blocks are not ledges); rev 7 answers Q5; §6.11 lists dives and misses unqualified |
| 29 | 2026-12-16 | Slides taken | Harness-only: counts `slideStart` events; no sim state | §6.11 doesn't list it |
| 30 | 2026-12-16 | Generated maps (CTMR1) | Layout in `definition.ts`, generator `generateZoo`, heights in `heights.ts`, all on octagon-polar coordinates; across 61 / 85 / 109 m; registry maps 2 / 3 / 4 keepers to `zoo-r2` / `zoo-r3` / `zoo-r4`, built once at load; `fixture` is debug-only (supersedes #16's zoo) | One definition read by the sim, scene and overview; nothing rolled per round (#79) |
| 31 | 2026-12-16 | Map checks (rev 7) | Plain functions in `checks.ts` on the path-centerline graph (no dead ends without slides, everything reachable, junction gap upper bound ≤ 19.8 m, centerline walk, ledge, slide, court frontage, quarter-turn and polygon findings); no lower bound on junction spacing | Six junctions per quarter on ring 2 (~7.7 m apart) make a 2 s lower bound impossible with §6.5's block counts; the centerline graph is the strict case |
| 32 | 2026-12-16 | Outlines are simple and clockwise | Every closed outline is a simple polygon wound clockwise (north-up, x east, z south); blocks are clipped to their cell (Sutherland–Hodgman), ramp sides follow the blocks, tops close along the upper ring's edge, feet tuck 0.25 m into the lower ring | Clamping folded 8 / 16 corner blocks on `zoo-r3` / `zoo-r4`; a checked winding lets later code trust the inside side |
| 33 | 2026-12-16 | Block names | Draft list in `src/content/maps/names.ts` (48 names and silhouette kinds, 12 per biome; §12.7); the art pass settles it (§10.3) | The art pass needs callouts to dress |
| 34 | 2026-12-16 | Block-out renderer (CTMR4) | `src/shared/render/blockout/`, behind `createZooModel(map)`; terrain from the height field with convex pieces, one mesh per block, sizes in `BLOCK_SIZES` / `FEATURE_SIZES`, colors from the brand's biome tokens in `colors.ts` | The spec gives shapes but no sizes; the art replaces looks, not footprints |
| 35 | 2026-12-16 | Per-camera culling | three.js layers (view v draws layer 1 + v), not `visible`; the shadow pass and catch-cam raycaster see all layers | One scene drawn up to four times a frame, one shadow map |
| 36 | 2026-12-16 | Terrain clamp | `FollowCam.ground` lifts the camera to 0.8 m clearance, rises at once, falls at 3/s; the blocker index skips triangles within 0.12 m of the ground and the fade ignores fragments below the character's ground + 0.12 m | A camera must never sink into a slope or ledge and a raised floor must not hide the character |
| 37 | 2026-12-16 | Draw calls (CTMR4, measured) | TV split screen 150 / 289 / 445 per frame on `zoo-r2` / `r3` / `r4` (2 / 3 / 4 keepers); `/camlab` TV quadrant 197 and phone 63 on `zoo-r4`; covered head start 0 (§12.8). `renderer.info.autoReset` is off so calls count the whole frame | CTM9's numbers were one view's; a shorter block cull distance stays a CTM16 knob |
| 38 | 2026-12-16 | Predictor and slides (CTMR3) | The predictor snaps on any disagreement about the committed move; interpolated keepers follow `slidePosAt`; the monkey phone gets the terrain clamp, occlusion `both` and culling; the codec is unchanged (359 bytes for four sliding keepers on `zoo-r4`) | A slider is drawn on its lane and ignores the offset, so easing would drag it through a ledge (rev 7 answers Q6) |
| 39 | 2026-12-16 | `/spike` defaults | `zoo-r4` with 4 bot keepers (`?map=` any id, `?keepers=` 1–4); the bots are whatever `createBots` ships | C3 re-measures the phone on the real map (§12.1) |
| 40 | 2026-12-16 | Bot nav (CTMR6) | The walk grid over the colliders plus the sim's slide barriers; each slide a one-way link from the free cells up to 1.2 m uphill of its top to its landing cell, costed at lane length ÷ `slideSpeedMult`; one bot world (nav, structures, field cache) per map, shared by every round on it | Slides are one-way and only walking in starts one (§6.5); fields never change |
| 41 | 2026-12-16 | Keeper team and monkey brain | Chaser, slide-bottom guard, block cutters and **cut-offs** (where the monkey will be 1.5–8.5 s on, sent to the keeper that gets there 0.4 s sooner); the monkey scores flee spots by margin, path distance and wall penalty, takes slide escapes, and runs a seeded far waypoint in the head start; keeper spread floor 10 m (3 keepers, `zoo-r3`, measured 13.8 m) | On rings the cutter never got ahead and the monkey survived every `zoo-r3` round before it |
| 42 | 2026-12-16 | Harness and the C3 report | `harness` options and `reports/balance-c3.md` / `.json` (§12.11); rows over up to 4 processes; bot numbers, not tuning | 14 rows × 200 rounds is ~40 CPU-minutes |
| 43 | 2026-12-16 | Map viewer v2 (CTMR7) | Default map `zoo-r3`; walk mode runs the real sim; checks panel uses the CTMR1 functions with the `zoos.test.ts` thresholds; height shading from a 2 samples-per-meter `heightAt` raster; `?3d=1` renders every frame; additive `__pcg` hooks (§12.7) | Ramps, ledges and slides must behave as in a round; e2e counts frames |
| 44 | 2026-12-16 | Camlab and gallery take registry maps | `/camlab?map=<id>` (default `zoo-r4`) and `/?gallery=1&view3d=1&map=<id>&headStart=1` read the registry (§12.11) | C3 reviews every size |
| 45 | 2026-12-17 | Map per keeper count (user, C3) | `ringsByKeepers` {2: 3, 3: 4, 4: 4}: 2 keepers play `zoo-r3`, 3 and 4 keepers `zoo-r4`; `zoo-r2` stays generated, in `allMaps()` and reachable by id, picked by no keeper count (revises #30's pairing; §6.5, §7) | The user found `zoo-r2` too small at C3 |
| 46 | 2026-12-17 | Spike deleted; `?timeScale=` speeds rounds up | `/spike` is gone (the wired round's monkey phone has the same overlay); `?timeScale=` divides timers and the round length, the sim stays at 60 Hz | The spike's job ended at C3; prediction needs the host's tick rate |
| 47 | 2026-12-23 | Locked chase camera (user; reverses #20) | The user reversed the C2 choice: every follow camera sits straight behind its character at a fixed distance and height, for the keepers and the monkey. Steering `chase` replaces `live` (160°/s sideways, 220°/s cap, one half turn when pulled back) and occlusion `fade` over the whole view replaces `both` (§12.6, §12.8). The C2 modes stay as `/camlab` debug params | "Always directly behind … in a fixed position"; a stick read against a locked camera would spin the character, and a pull-in would move the camera |
| 48 | 2026-12-24 | Bigger fountain (user) | The plaza fountain's radius is 2.4 m (was 1.5 m), in the map data, so the collider, nav grid, predictor and drawing all follow | The animal fountain needs the room |
| 49 | 2026-12-24 | Dressed blocks fade as one, animals included | A block's dressing is in its mesh; the batched animals take their block's fade per camera (§12.8) | A faded pen must not leave its animals floating or in the way |
| 50 | 2026-12-24 | Camera rays skip small pieces | The blocker index holds only pieces of 0.45 m and up | The art tripled block triangles; thin pieces don't hide a character, and the index build went from 650 ms to 90 ms |
| 51 | 2026-12-24 | 2D art placement; hat-only tint | Title, How to play and results pictures on the TV only; keeper previews tint only the hat through a mask (§12.8) | Art delivery notes 1 and 2 |
