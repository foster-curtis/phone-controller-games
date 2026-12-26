# Thieves' Forum — SPEC

> Living spec. Only **decided** items go in the body. Open questions live in §10 until we settle them.
> Repo-wide rules (architecture, phone requirements, hosting, layout): [`PLATFORM.md`](../../PLATFORM.md). Relay protocol: [`apps/relay/SPEC.md`](../relay/SPEC.md).
> Working title was "Marketplace thief". Design history: project doc `claude/marketplace-thief.md` (retired once this spec lands; this file is now the source of truth).
> Last updated: 2026-12-25 (rev 7: audio is code and v1 has music: §6.20, §8, §9, §11 #50, §12; rev 6: C5 notes, easier stealing: §6.5 grab base 1400 ms, §6.6–§6.8 longer wind-ups, rarer glances, no start while seen, §6.17 watched state on the phone, §6.19, §7, §10.7, §11 #49, §12; rev 5: C4 third pass, §6.5 grab base +500 ms, §6.6/§6.7 Ask about turn-back 0.5–3 s, §7, §11 #48; rev 4: C4 review redesign, §6.6–§6.10, §6.13, §6.17, §6.19, §6.21, §7, §11 #39–#45; rev 3: §12 Technical design, open-stall rule settled, pawnbroker sheet wording, §11 #24–#30; rev 2: ambient market audio, fixed-volume bed; rev 1: 20 d purse, weighted money ranges, mid-round walk-on joins, NPC churn; pending Foster's review)

**Status:** v1 game design is complete. Technical design (engine details, protocol shapes, file layout) is in §12 Technical design, as Fort Frenzy did in its §15. Every number in this spec is a **starting value** for playtesting; all of them live in the balance sheet (§7).

---

## 1. Overview

Same-room social-stealth party game for **2–8 players**, set in an ancient Roman forum market. Everyone is an ordinary shopper in a busy crowd of NPCs. Players buy, sell, pickpocket and steal from stalls to end the match with the most denarii, while watching the TV for the tell-tale moves of the other thieves and catching them in the act.

The core tension: **every action that earns money also risks revealing which character is you.** Players and NPCs wear the same outfits and move the same way, so the disguise holds until you do something only a player would do: bolt from a guard, grab someone, stand frozen at a counter while the merchant's back is turned.

Fourth game in the series (`PLATFORM.md` §1). Reuses Fort Frenzy's fixed single-screen camera, three-quarter projection and rig approach.

## 2. Architecture (settled)

`PLATFORM.md` §2, plus these game-specific notes:

- **Host-authoritative, input-state phones.** Phones send joystick + button bits at the usual rate. Discrete UI choices (merchant dialog picks, Buy, Sell, tip-off target) are discrete events, like Fort Frenzy's shop.
- **Private views use the platform's viewer rule** (project backlog, decided 2026-11-21: "the host is the only simulation; clients may render host-granted views"). Thieves' Forum needs two, both cheap:
  - **Stall view:** the host sends the stall's current counter and back-shelf contents (items, prices, which are grabbable) to the browsing player when they open it and whenever that stall's contents change. This is state, not a rendered view.
  - **Tip-off snapshot:** a **one-time still frame** of the market (host canvas → JPEG) plus a tappable overlay of character hit areas, sent to the tipping player only. No live view.
- **Nothing on the TV reveals a player during a round** (§6.11). Any feedback that would (grab success, tip payout, pickpocket loot) is phone-only.

## 3. Phone controller requirements (settled)

`PLATFORM.md` §3, plus:

- **Orientation:** landscape (joystick left, actions right), like Sunny Side and Fort Frenzy.
- **Hold actions must survive latency.** GRAB and PICKPOCKET are holds measured on the host from the button bit, not on the phone. The phone's progress bar is a local estimate, corrected by host events (complete / cancelled / caught).
- **The phone is private.** Players are expected to hide their screen. Nothing on the phone should be loud or bright enough to give someone away across the room (no full-screen flashes on success; toasts only).

## 4. Hosting & repo (settled)

Repo-wide hosting and layout: `PLATFORM.md` §4. Thieves' Forum specifics:

- **Game domain:** `thieves-forum.fostercurtis.dev` (Vercel). **Game ID** (relay namespace): `thieves-forum`.
- **App:** `apps/thieves-forum/`, package `@pcg/thieves-forum`. Same layout as the other games: `index.html` host (TV), `play.html` controller (phone), `src/host/`, `src/controller/`, `src/shared/`.
- **Catalog entry:** `apps/thieves-forum/game.meta.ts` (PLATFORM decision #9): title "Thieves' Forum", 2–8 players, status `hidden` until it ships. Game code reads the player range from there.
- **Shared kits:** `@pcg/net-client`, `@pcg/controller-kit`, `@pcg/game-kit` (including the How to play sequencer, §6.19).
- **Viewer code** (stall view, tip-off snapshot) lives in `src/shared/viewer/` with no game imports, ready to move into `net-client` once Invisible Pranksters or Disguise Hide-and-Seek needs it.

## 5. Engine

- Same stack as Fort Frenzy (its SPEC §15.2): **Phaser renders only**, the sim is plain TS with no physics engine (kinematic movement, circle bodies, spatial hash, soft separation). Canvas 1920 × 1080 logical, `Scale.FIT`, brand TV-safe margin.
- **Boundary rule:** match and sim state live in plain TS modules with no DOM or Phaser imports, unit-testable headlessly. NPC behavior (§6.10) is its own module, because players being indistinguishable from NPCs depends on it.
- **Seeded RNG** (`game-kit/rng`) for NPC personalities, wish lists, outfits and stock, so a match can be replayed in tests.

---

## 6. Game design (v1)

**Design principle: risk pays (C4, §11 #45).** Higher-risk plays yield higher rewards, and no way of earning beyond legal buying and reselling is guaranteed or near-guaranteed. Every steal can be seen: whoever is facing you when you do it catches you. Distractions (coins, Ask about, commotion, restock trips) open windows, never certainties.

### 6.0 Theme and brand

- **Theme:** an ancient Roman forum market. Currency is the **denarius** (shown as `d`, e.g. "20 d"). The guard is a Roman legionary.
- **Brand kit: "Gilded denarius"** (decided 2026-11-23), stored as the kit files (`src/styles/brand.css`, `brand/`, `public/`) like the other games:
  - **Display:** Cinzel 900, uppercase, slight tracking. Body Geist; room codes JetBrains Mono (family standard).
  - **Palette:** family ink `#14161a`, amber `#e8a33d` (gold denarii, primary action, money), bronze `#a8703a`, travertine `#e9dfc9` (light text and panels), danger red `#e05252` (danger only). Family surface, border and muted values unchanged.
  - **Signature treatment:** a stamped coin edge (dashed/beaded border) on badges, pills and primary buttons.
  - **Mark:** amber coin with black stamped lines: ink rim, beaded inner ring, laureate draped bust facing right, olive-leaf laurel as a straight band, white glint between ring and rim. Three detail levels: detailed (≥128 px, adds "THIEVES · FORVM" legend), simple (64–32 px), tiny (16 px). Favicon and app icons use the ink rounded tile behind the coin; title screen and wordmark use the bare coin.
  - **Tagline (placeholder):** "Blend in. Swipe gold. Don't get caught."
- **Player colors** exist only on phones (banner, outfit card) and in the end-of-round reveal (§6.14). They never appear on characters during a round.
- **Outfit fabrics** (shared by players and NPCs): linen `#d9cfb8`, umber `#7a5a43`, terracotta `#a85f45`, madder `#9c5a63`, olive `#7d7f4f`, sage `#8a9a7e`, woad `#5b7186`, mulberry `#6e5a72`. Gold coins and loot are the brightest things on screen.

### 6.1 Scope

- **Players:** 2–8. No bots.
- **Mode:** free-for-all only. Pairs team mode is v2 (§9).
- **Match:** 3 rounds; highest match total wins (§6.4). Ties share the win.
- **Round:** about **3:30** (tunable 3–5 min; was 4:30, §11 #44).
- **Content:** 10 stalls (9 shops + pawnbroker), the 34-item starter set (§6.5), 1 map, 1 guard type, coin toss as the only player distraction.

### 6.2 Match and round flow

1. **Lobby** (§6.18): join, name, player color, Ready; the leader can open How to play and Start.
2. **Round start:** everyone (players and NPCs) gets a fresh random outfit. Phones show **"THIS IS YOU"** with the new outfit and a countdown. The TV shows **only the players** standing in the market for **4 s**, then the gates open and NPCs stream in from the edges and the end passages over a few seconds.
3. **Play** (round timer running). Guards start per §6.12.
4. **Time up → "Hands up!"** (§6.14): controls freeze, the reveal runs, then the round transition.
5. After round 3: **podium** (§6.15), then back to the lobby with the same players.

### 6.3 Market layout

Single fixed camera showing the whole market (no scrolling), Fort Frenzy's oblique three-quarter projection (top faces above front faces, ground at 0.6). Characters are about **1/10 of screen height**; heads about a third of body height.

**Top to bottom:**

1. **Top row of 5 stalls** flush to the top edge: pawnbroker, bakery, pottery, clothing, wine. A **gated aisle beside the center stall** leads off the top of the screen. During play the gate is **closed** to players, NPCs and the patrolling guard; it opens only for reinforcement guards (§6.12) and the end-of-round guard rush (§6.14).
2. **Upper walking lane.**
3. **Middle row of 5 stalls:** smithy, perfume, spices, rugs, jewelry. **Two one-person-wide alleys** (between stalls 2–3 and 3–4) and **open passages at both ends**.
4. **Lower walking lane.** The **stocks** sit in the lower-left corner.

- **Stalls block line of sight** for guards' view cones (§6.12). Ducking into an alley breaks it.
- **Alleys slow guards** (they squeeze through at reduced speed), giving a fleeing thief a head start. Players and NPCs pass at normal speed.
- **Open stalls = players + 4, min 6, max 10. The pawnbroker is always open.** Which shop stalls open is chosen per match so the open set spans the value range (always at least one cheap shop and the jewelry stall from 5 open stalls up). **Selection rule (settled, §11 #24):** once per match from the seed, open the pawnbroker, jewelry and one of bakery/pottery, then draw the rest at random from the remaining shops until players + 4 (clamped 6–10; raised from players + 2 by the user at C1, §11 #31). The set is fixed for the whole match, so mid-match joins never open more stalls. **Closed stalls** keep the full canopy, valance, shelf and counter but have **no items and no merchant**, with the area under the canopy darkened (~40% black). Not boarded up.
- **One canopy color per shop:** pawnbroker charcoal `#3a404b`, bakery linen `#d9cfb8`, pottery terracotta `#a85f45`, clothing woad `#5b7186`, wine madder `#9c5a63`, smithy umber `#7a5a43`, perfume sage `#8a9a7e`, spices bronze `#a8703a`, rugs olive `#7d7f4f`, jewelry mulberry `#6e5a72`.

### 6.4 Economy and scoring

- Each player has a **money bag** (denarii) and an **item pack** with a **weight capacity of 15**.
- **Fresh purse each round:** every round starts with the same **starting purse (20 d)** and an empty pack.
- **Round haul = end bag + full value of items in the pack − starting purse.** A haul can be negative (a costly catch or bad buys).
- **Match total = sum of the three round hauls.** This is the score.
- Money sources and sinks:

| Action | Effect |
|---|---|
| Buy at a stall | Pay the item's value; item goes in the pack |
| Sell at the pawnbroker | Receive **45–70%** of value (low-weighted roll, rounded down) |
| Sell to an NPC shopper | Receive **110–150%** of value (low-weighted roll, rounded down); only items on that shopper's wish list |
| Steal from a stall | Item goes in the pack for free |
| Pickpocket an NPC or player | Take **4–10 d** (low-weighted roll, §7), or whatever the victim has, if less |
| Toss a coin | Lose the coin (§6.9) |
| Tip off the guard | Pay the tip fee; earn ¼ of the pot if it lands (§6.13) |
| Wrong in-person catch | Pay the wrong-grab penalty |
| Get caught (player or guard) | Lose the pot: 25% of your bag (§6.13) |

- **Items count at full value** in the haul, so honest selling is about turning cheap buys into profit (NPCs) or freeing pack weight, not about cashing out.
- **The pot is taken from the bag only.** Items are never confiscated; only the item being stolen at the moment of a catch goes back to the counter.
- Money and pack contents are visible **only on that player's phone** during a round.

**Luck: low-weighted money rolls.** Pickpocket takes, pawnbroker rates and NPC sale rates are rolled from a range **weighted toward the low end**, so the top of each range is rare and exciting:

- **Roll rule:** `value = min + (max − min) × r²`, where `r` is uniform in [0, 1) from the seeded RNG. Squaring `r` bunches results near `min`: the median lands at ¼ of the way up the range and the top quarter of the range comes up only ~13% of the time. One exponent (2) in the balance sheet controls the skew.
- **When each roll happens** (so players can't re-roll by walking away and back):
  - **Pickpocket:** rolled once per successful pickpocket.
  - **NPC shoppers:** each NPC rolls its own **sale rate when it spawns** and keeps it. A rare generous shopper (shown on the sell sheet as its offer price) is a find worth chasing.
  - **Pawnbroker:** the pawnbroker has a **"rate of the moment"** that re-rolls every **45 s** for everyone. The sell sheet shows today's offer per item; a good rate is a reason to hurry over.
- **Big rolls get a little flourish on the phone:** a pickpocket in the top quarter of its range, or a sale at a top-quarter rate, shows a gold-edged toast ("Lucky! +18 d"). Phone only, as always.

### 6.5 Shops and items

Values roughly track real-world worth. **Rarity:** rare = about one per stall per round, never replaced once taken; common and uncommon items come in limited numbers per stall (§7 "Stock per item").

**Stock (§11 #37):** each stall has a limited count of each item. At round start the front counter and the back shelf are completely full; the rest waits as back stock. A counter (or shelf) spot emptied by a grab or a purchase stays empty until the merchant, the next time he isn't busy, walks to the back shelf, takes the same item (or another that belongs in that row) and carries it to the empty spot (§6.6). When the back stock runs out, spots stay empty. Nothing restocks by itself on a timer.

**Placement rule:** common items on the front counter; uncommon and rare items always on the back shelf. Stall-by-stall fallback: no counter or back shelf is ever empty. If a stall has no common items, its cheapest items go on the counter; if it has only common items, its most expensive go on the back shelf.

**Grab time** comes from one rule: **grab ms = 1400 + 100 × weight + 2 × value**, rounded to the nearest 50 ms (the base was 500 until the C4 third pass, §11 #48, and 1000 until C5, §11 #49). Back-shelf items add their reach penalty on top (§6.7).

| Shop | Item | Value | Weight | Grab (ms) | Rarity |
|---|---|---|---|---|---|
| Pawnbroker | (buys only, sells nothing) | | | | |
| Bakery | Loaf of bread | 2 | 1 | 1500 | common |
| Bakery | Honey jar | 8 | 2 | 1600 | common |
| Bakery | Cheese wheel | 6 | 3 | 1700 | common |
| Bakery | Honey cake | 20 | 1 | 1550 | uncommon |
| Pottery | Clay cup | 3 | 1 | 1500 | common |
| Pottery | Oil lamp | 6 | 1 | 1500 | common |
| Pottery | Amphora | 15 | 6 | 2050 | common |
| Pottery | Painted vase | 35 | 3 | 1750 | uncommon |
| Clothing | Sandals | 8 | 1 | 1500 | common |
| Clothing | Tunic | 12 | 2 | 1600 | common |
| Clothing | Wool cloak | 30 | 3 | 1750 | uncommon |
| Clothing | Fine toga | 50 | 4 | 1900 | uncommon |
| Wine merchant | Jug of cheap wine | 10 | 3 | 1700 | common |
| Wine merchant | Wine amphora | 25 | 6 | 2050 | uncommon |
| Wine merchant | Fine vintage | 55 | 4 | 1900 | uncommon |
| Smithy and tools | Knife | 10 | 1 | 1500 | common |
| Smithy and tools | Hammer | 15 | 3 | 1750 | common |
| Smithy and tools | Gladius | 50 | 4 | 1900 | uncommon |
| Smithy and tools | Bronze helmet | 65 | 5 | 2050 | uncommon |
| Perfume and oils | Olive oil flask | 10 | 2 | 1600 | common |
| Perfume and oils | Scented oil | 25 | 1 | 1550 | uncommon |
| Perfume and oils | Perfume vial | 70 | 1 | 1650 | uncommon |
| Spices | Sack of salt | 5 | 3 | 1700 | common |
| Spices | Pepper pouch | 25 | 1 | 1550 | uncommon |
| Spices | Cinnamon bundle | 40 | 1 | 1600 | uncommon |
| Spices | Saffron pouch | 90 | 1 | 1700 | uncommon |
| Rugs | Reed mat | 15 | 4 | 1850 | common |
| Rugs | Wool rug | 75 | 8 | 2350 | uncommon |
| Rugs | Grand carpet | 150 | 12 | 2900 | rare |
| Jewelry | Glass-bead necklace | 6 | 1 | 1500 | common |
| Jewelry | Bronze ring | 20 | 1 | 1550 | uncommon |
| Jewelry | Silver bracelet | 100 | 1 | 1700 | rare |
| Jewelry | Gold necklace | 280 | 1 | 2050 | rare |
| Jewelry | Gem ring | 600 | 1 | 2700 | rare |

- Items are **data** (`src/content/items.ts` or equivalent): adding the full ~100-item set later is content, not code.
- **Pack full:** an item that would exceed the weight cap shows "Too heavy" on its tile and can't be grabbed or bought.

### 6.6 Stalls and merchants

- Each stall has a **long front counter** (cheaper items spread along it) and a **back shelf** (a cabinet behind the merchant) with the expensive items. One merchant per open stall (the pawnbroker included).
- **Merchant attention is shown by position:** the merchant walks along the counter to stand in front of whoever he's helping (NPC or player).
- **Caught by sight (reworked at C4, §11 #39): "If someone watches you steal, you get caught, always."** A merchant at his counter **instantly catches any grab at his stall by a character in his front arc** (he is facing them, §7 "Merchant front arc"), whether or not he is serving them: no glance, no wind-up, no chance to let go. The same holds wherever he stands (out front, coming back): the front arc is relative to where he faces. Since the C5 follow-up (§11 #51) he gives a warning before **he** turns to someone he didn't see ("Warning before he turns", below), so this catches whoever is still holding when the warning ends.
- **Exception: serving another customer (§11 #39).** While he is serving **another** customer (an NPC or another player: walking to them, helping, showing an item, the nod), a player at his counter may grab **both counter and back-shelf items** (back shelf with the §6.7 reach penalty); the instant catch is off, the glance below still applies, and **twice as often (C4 second report, §11 #47):** while he serves someone else his glance toward the other characters at his counter comes every 3–5 s (§7 "Merchant serving glance interval") instead of the base 5–10 s (2–4 s and 4–8 s until C5, §11 #49). When he finishes with that customer the normal rule applies again, after the warning below (§11 #51; it was at once).
- **Glance with a wind-up (§11 #37; now only for characters he isn't facing, §11 #39):** whatever he is doing, a suspicious merchant gives a quick glance over his shoulder **toward one specific character at his counter**: his head starts to turn toward them (half-turn with white swoosh lines = the warning beat, 1200 ms, §7 "Merchant glance wind-up"; was 700 ms until C5, §11 #49), then he looks (900 ms). The beat is the thief's fair warning to let go; a release during it is safe, and a look landing on a grab at his stall is a catch (below). He glances **only when someone is at his counter that he isn't facing**: busy facing away or sideways (serving another customer along the counter, at the back shelf, refilling, calling out). With nobody at his counter he never glances. **If any player is at his counter, the target is a player** (the one holding a grab at his stall, else the nearest) and NPCs are never targeted; only with no player at his counter does he glance at NPC customers, at the same rate. Never at empty space. Glance interval varies per merchant and rises with **suspicion** (below).
- **Warning before he turns (C5 follow-up, §11 #51):** whenever **his own** move (turning, walking off, coming back, or ending a service) would let him see a customer at his counter whom he didn't see before, he first gives the glance's own wind-up: same look (head over the shoulder, swoosh), same sound, same 1200 ms (§7 "Merchant glance wind-up"), so players learn one tell. His body keeps its old facing until it ends, then he turns.
  - **During the warning** that turn catches nobody, and a GRAB may start, as in any wind-up. Customers he already saw stay seen. **When it ends** he turns, and any grab still running in his sight is caught as above. Holding on through a warning is safe only if the bar fills first.
  - **Same for shoppers and players:** it depends only on who stands at his counter, never on whether they are a player or are stealing, and it points at the **middle of his counter**, never at a character. So it tells the room nothing about anyone (§6.11).
  - **It fits inside what he is doing when the end is known** (back-shelf check, refill, the nod, an Ask about fetch): the warning is the **last** 1200 ms, so the window is no longer than before. Something shorter than that (the nod, taking a refill) stretches until the warning is done. When the end isn't known (a customer walks off, a dialog closes), he waits out the warning first.
  - **No warning when there is nobody to warn:** nobody at the counter, only customers he already sees, or a customer who arrives at the very moment he turns to them (they can't have started a grab).
  - **Every turn it covers:**

    | He turns… | Warning |
    |---|---|
    | from serving someone else: the nod ends, the customer leaves, the dialog closes, showing an item ends | Yes. The serving exemption lasts until the warning ends |
    | to serve a customer he didn't see (one he passed over, or mid-grab) | Yes, before he sets off toward them |
    | from the back shelf: check, refill, bringing an item, putting one back | Yes, the last 1200 ms at the shelf |
    | back from an Ask about fetch | Yes, the last 1200 ms before the turn-back (§7); a rolled time under 1200 ms becomes 1200 ms |
    | home from a commotion or a call-away | Yes, once per trip, before he starts back. Until then he sees only customers he saw as he left |
    | home from a restock trip | Yes, at the counter end, where the TV shows him, before he turns to the counter |
    | at the end of a glance | No second one: the wind-up warned, and his look has already ended every grab and blocked new ones. A turn that falls due during a glance waits for the look to end |
    | to shout at a thief | The shout is the warning: for its first 1200 ms he sees nobody else at his counter |
    | while idle at the counter (waiting, calling out) | None needed: he already faces it |
- **No grab starts while he sees you (C5, §11 #49):** a GRAB **can't start** while the merchant already sees the thief: the thief is in his front arc, or is the customer he is attending, under exactly the rule and the exemptions of the catch by sight above (serving **another** customer still exempts; his back turned on an Ask about fetch still doesn't see), or his **look** (not the wind-up) is on. A look covers everyone at his counter, as its catch does, whoever it is aimed at; it has no exemption. A refused start does **nothing**: no hold, no catch, no shout, no suspicion, no alert, nothing on the TV; the press is spent, so it takes a new press once he stops looking. Starting during a **wind-up** stays allowed: it is the warning, shown on the TV. A grab already running isn't affected: he turns to you mid-hold and you're caught, as above. The host decides, so a tap that races the phone's state is refused the same way. The phone shows it (§6.17).
- **Browsing (§11 #37):** walking up to a stall **opens its private stall view automatically** (§6.17; no BROWSE button) and makes you an interested customer in the merchant's serving queue. The browse zone is in front of the counter along its length plus a small margin; you can walk along the counter without the view closing. It closes about one character width past either end of the counter, or a short step further from the counter than the zone's front edge (walking "down", away). On the TV, browsing and stealing look identical.
- **Merchant dialog:** when the merchant comes over to a browsing player, the phone shows the dialog (there is no Leave: walking away ends it):
  - **Just browsing:** he answers on that player's phone only with a friendly line picked at random from a bank of about ten ("Sounds good, holler if you need anything!"), gives a short nod, and walks away to the next customer, or goes idle. His **suspicion** of that player rises: he glances back at them more often for a while (decays over time).
  - **Buy…:** list of all items with prices; buying is instant.
  - **Ask about… (reworked at C4, §11 #43):** pick a back-shelf item; he **turns and goes to the back shelf for 0.9–3.4 s, a random time rolled per ask** (§7 "Ask about turn-back"; was a fixed 3 s until the C4 third pass, §11 #48, and 0.5–3 s until C5, §11 #49), then comes back to the counter (with the item to show, as before). **No safe grab (C4 second report, §11 #47; replaces #43's one safe counter pickup):** while he fetches with his back to the counter (0.9–3.4 s from the ask, no glance meanwhile) **anyone at his counter may grab** counter items (the back shelf stays closed: he is at it, §6.7). **The moment he turns back to face the counter, wherever he is standing** (he need not be back at the counter), any grab still in progress at his stall within his sight (his front arc) is **caught**, a merchant catch as in the front-arc rule above. The last 1200 ms before he turns are the warning above (§11 #51). So the window to steal is at most 3.4 s and nobody knows how long: any grab started on his turn is a gamble, a slow one more so.
  - (No **Leave** option since §11 #37: the player just walks away.)
- **Serving and the nod:** he walks along the counter to the customer he's helping (attention by position) and ends each service, NPC or player, with a short nod before moving on.
- **Commotion (C4, §11 #43):** a "THIEF!" shout or a catch near his stall (§7 "Commotion step-out": a chance per event, within a radius) makes him step out from behind the counter for a few seconds to look toward it, **walking around the counter end (never through it)**, then back around. While he is out the back shelf and the counter are reachable (§6.7), and the front-arc rule still applies relative to where he faces.
- **Restock trips (C4, §11 #43):** now and then (§7 "Restock trip", only when he isn't serving anyone) he walks out around the counter and behind his stall, out of its view, for a trip of at most 4 s, then returns. The back shelf and counter are reachable meanwhile. **He doesn't set off while anyone, player or shopper, is browsing at his counter** (C5 follow-up, §11 #52): a trip that falls due waits, and he goes the first moment the counter is clear.
- **Called away by an NPC:** the existing occasional NPC call-away (about 20% of NPC visits) stays (§11 #43).
- **Glancing back while out (C4 second report, §11 #47):** whenever he is out from behind his counter (called away, a commotion, a restock trip), he **glances back at his stall** now and then (§7 "Merchant away glance-back interval", the first one interval after he leaves): the same glance with its 1200 ms wind-up (head turning toward his stall, swoosh) and 900 ms look, aimed at his stall rather than at a character. A live grab at his stall (counter or back shelf) when the look lands is a merchant catch, as at the counter; a release during the wind-up is safe. Suspicion doesn't change this interval. The front-arc rule still applies whenever he faces his stall.
- **No coins:** merchants no longer react to tossed coins at all (§6.9, §11 #40).
- **Idle cycle (§11 #37):** with no customers, or only "just browsing" players and NPCs he has already helped, he cycles at random between: (1) **standing and waiting**; (2) **calling out** to the crowd (shout and wave, no text on the TV), which raises the chance that nearby NPCs turn and visit the stall even if its items aren't on their list; (3) **checking the back shelf** (turns, walks to it, stays a few seconds, moves one item to another place on the shelf); (4) **refilling** an empty spot from back stock (§6.5), which comes first whenever a spot is empty and stock is left. Any new customer interrupts these.
- **Bringing items forward:** sometimes a merchant takes a back-shelf item to the counter to show a customer (NPC or player, including via Ask about…). If a distraction happens or another customer arrives, he **may leave it on the counter** while he deals with it; it can then be grabbed from the counter row at its normal grab time. He returns it to the shelf when he comes back, if it's still there.
- **Merchant catches:** if a grab at his stall is in his front arc (above), or his glance lands while a player is mid-grab at his stall, he **shouts and points, and calls the guard** (an alert, §6.12). The item goes straight back on the counter. **The thief loses no money unless a guard catches them.**
- **Merchants only catch stall theft at their own stall.** They don't react to pickpocketing in the lane.

### 6.7 Stealing from a stall

- **Hold GRAB on an item tile** in the stall view. The item comes free after its grab time; release early and nothing happens.
- **Not while he sees you (C5, §11 #49):** the hold can't start while the merchant sees you (§6.6 "No grab starts while he sees you"); GRAB is greyed on the phone meanwhile (§6.17). Once it runs, only the catch rules below apply.
- **Caught (C4, §11 #39):** a grab in the merchant's front arc is caught at once (no glance) unless he is serving another customer; otherwise, if he completes a glance toward the thief (or, while he is out, back at his stall) before release, it's a merchant catch (§6.6). Releasing on a wind-up no longer saves you when he is already facing you. **He warns before he turns to you (C5 follow-up, §11 #51):** the same wind-up comes before every turn that would let him see you (§6.6), so let go on it, or finish first.
- **Stand still:** a stall grab still needs you to stand still (moving cancels it); only pickpocketing walks (§6.8).
- **Back shelf (reworked at C4, §11 #43):** reachable while the merchant is **out from behind his counter** (stepping out for a commotion, a restock trip, called away by an NPC, or answering a guard call) and while he is **serving another customer** (§6.6); never while he is at the back shelf himself (checking it, fetching a refill or an Ask about item, §6.6). Back-shelf item values are unchanged (§11 #43). While it's reachable, the back-shelf row on the phone becomes grabbable, with **+500 ms reach penalty** on top of the item's grab time. When he steps back behind the counter (or finishes serving the other customer), any back-shelf hold in progress is **cancelled** (not caught), and the row dims again, unless he is facing you, which is a catch by sight. If he's back and looking while you're mid-reach, it's a merchant catch as usual.
- **Ask about window (§11 #47, #48):** no safe grab; anyone at his counter may grab while his back is turned (0.9–3.4 s, random per ask), and he catches any grab still in progress when he turns back to face the counter (§6.6).
- **No TV effect for a successful grab.** The item simply disappears from the counter; feedback is phone-only (bar fills, item pops into the bag, "+value" toast).
- **Only one player can hold a given item at a time;** a second player's tile shows it as taken.

### 6.8 Pickpocketing

- **Get behind someone** (NPC or player) within reach and **hold PICKPOCKET for 2500 ms** (was 2000 ms until C5, §11 #49) to take **4–10 d** (low-weighted roll, §6.4, §7; was 8–20 d, §11 #47), or all they have, if less. The main button shows PICKPOCKET automatically when you're behind someone (§6.17).
- **Not while they see you (C5, §11 #49):** a pickpocket can't start on a victim who already sees the thief: the thief is in the victim's front arc (§7 "Citizen front arc"), which includes an over-the-shoulder look that has landed on the thief (the look turns the whole body); a wind-up doesn't block. A refused start does nothing at all, as at a stall (§6.6). **Bystanders don't block a start**; their risk (below) stays. A hold already running isn't affected.
- **The watched state never tells a player from a shopper (C5, §11 #49, §6.11):** the phone's greyed PICKPOCKET (§6.17) depends only on positions and facing (within reach, victim's front arc) and its delay, with the same condition, copy and timing for NPC and player victims. It never reads an NPC's glance, mood or errand, or who controls the character.
- **Walk with your victim (C4, §11 #42):** during the hold the **stick moves the thief normally**, so you can walk along with a moving victim. The hold **breaks** (nothing taken, no penalty) only if you leave reach or the victim's behind arc, or the victim turns to face you (a catch, below). Stall grabs still need you to stand still (§6.7).
- **Player victims get no warning** on their phone. Spotting it is purely about watching the TV. Afterwards, the victim's phone shows a small "Your purse feels lighter… −N" toast (so they know to look for a thief), but nothing on the TV.
- **Facing you is a catch (C4, §11 #42):** an NPC victim that **turns to face the thief** mid-hold (the thief enters its front arc, §7 "Citizen front arc") catches them at once: point-and-shout "THIEF!" as below, no wind-up. **Changed by the C5 follow-up (§11 #51):** it now warns first (next point).
- **Shoppers warn before they turn (C5 follow-up, §11 #51):** when an NPC victim is about to turn so that the thief holding on it would be in its front arc, it gives the **NPC glance** instead of turning at once: it stops, 1200 ms wind-up toward the thief with its body still facing away, then the 800 ms look. A hold still running at the look is caught; let go in time and it carries on with the turn it meant to make. This covers every turn: looking round while standing, turning back or changing its mind, stopping at or leaving a stall, setting off again. A turn that only takes the thief out of its behind arc still just breaks the hold, with no penalty and no warning.
  - **Bystanders the same way:** a bystander whose notice roll passes gives the same wind-up toward the thief, then looks; it shouts only if the hold is still running then. At most one bystander per hold.
  - **Only in answer to a live PICKPOCKET hold.** Shoppers turn all day with no tell, exactly like players, so a turn without one gives nobody away (§6.11). Player victims and player bystanders never show one, as with today's glance, and nothing delays a player's movement.
- **Bystanders (C4, §11 #42):** each NPC within about **2 tiles** that faces the thief (front arc) has a small chance per pickpocket hold (§7 "Bystander notice", 15%) to notice and, after the warning above (§11 #51), shout "THIEF!" (an alert, §6.12), same consequence as the victim's catch.
- **No glance while picking up a coin:** an NPC picking up a coin (§6.10) never glances back; the front-arc catch still applies (its back is safe, its front is not).
- **NPC victims can catch you:** partway through the hold an NPC victim may give a **head-turn wind-up** (1200 ms, §7 "NPC glance wind-up"; was 700 ms until C5, §11 #49), then **look over its shoulder**. If it catches you mid-hold:
  - you get **nothing**, no penalty yet;
  - the NPC switches to the **point-and-shout pose** aimed at you with a shaking **"THIEF!"** bubble (an alert, §6.12);
  - you have a chance to escape (§6.12, Chase and escape).
- **NPC money:** NPCs carry enough for their shopping (they spend it at stalls). An NPC who has been pickpocketed recently is more alert (higher glance chance) for a while.
- **Guards can spot pickpockets** inside their view cone (§6.12).

### 6.9 Distractions

- **NPC shoppers** naturally pull merchants away by buying and browsing.
- **Ask about… a back-shelf item** (§6.6).
- **Toss coin** (v1's only player distraction; reworked at C4, §11 #40): the player's character does a short throw animation (wind-back, forward swing) and a coin arcs a short distance ahead, flipping end over end, bounces once, lies flat and glints (under 1 s). Costs **1 coin from the bag** (the coin is lost unless someone picks it up). **Cooldown 8 s.** Aimed with the joystick direction at the moment of the tap (or facing direction if the stick is idle).
- **Coins attract shoppers, not merchants (§11 #40).** No merchant (and no guard) reacts to a coin. When it lands, each **NPC within about 5 tiles** (§7 "Coin claim range") rolls once against its personality's distractibility; the **nearest one that passes claims it**. Normally one NPC per coin. If none passes, the coin lies there, and an NPC passing within range later rolls (once) the same way. Now and then (§7, second claimant, ~25%) a passing NPC that sees an already-claimed coin goes for it too (at most two NPCs), so NPCs race each other as well as players (§11 #46). The claimant walks to it and picks it up as in §6.10, a stationary ~2.5 s with its back safe to approach: a pickpocketing chance.
- **A race, not a standoff (§11 #46, replacing the 2-tile abandon of #40):** nobody scares a claim off. Whoever **starts the pick-up first** (reaches the side spot and begins the look-down), NPC or player, gets the coin; once someone has started, nobody else can. A claimant that arrives to find the coin taken or being taken simply carries on with what it was doing, with no reaction of its own, so being beaten to a coin tells the room nothing.
- **Players can pick up any coin (§11 #41),** their own included: near a coin the main button reads **Pick up** (§6.17). Pressing it first **walks** the character (normal walk, never a teleport) to a spot beside the coin, by the same side-approach rule as NPCs (§6.10), facing it side on; then it plays the **same look-down and bend** as an NPC (the disguise holds), and the coin goes into the bag. Moving the stick during that walk cancels the pick-up; once the look-down starts the stick is ignored until it ends, as an NPC never stops mid-bend. A player picking up a coin can still press **Catch!** on anyone pickpocketing them.
- Tossing a coin is **visible on the TV** (the throw animation). It's a tell, by design.

### 6.10 NPCs

- **Planned count = round(32/3 + 8/3 × players)** (2 players → 16, 5 → 24, 8 players → 32; raised from 8 + 2 × players by the user at C1, §11 #31).
- **Constant churn:** NPCs walk on and off the screen **throughout the whole round** (finished shoppers leave, new ones arrive), keeping the live count **within ±8% of the planned count** (rounded, at least ±1). Arrivals and departures use the **four entries: the left and right ends of the upper and lower lanes** (the top gate stays closed). Someone walking on or off is always normal, which is what lets mid-round joiners (§6.18) and leaving players blend in.
- At round start, NPCs stream in through the same entries after the players-only opening (§6.2).
- **They must move like people.** If players can't tell NPCs from players by movement, the disguise holds. All five techniques are required:
  1. **Shopping list + state machine.** Each NPC gets a short wish list (e.g., "spices, then bread") and moves through states: wandering → browsing → approaching → buying → leaving. Always a reason to go somewhere, never in a rush.
  2. **Steering behaviors** instead of straight lines: velocity nudged each frame by blended *seek* (goal), *wander* (gentle random drift) and *separation* (keep away from neighbours). Curvy, natural paths.
  3. **Detours and distractions:** passing a stall it doesn't need, an NPC may slow, glance or stop to browse; occasionally it forgets its goal and wanders off.
  4. **Personality sliders** rolled per NPC: walking speed, distractibility, browse duration (same trick as Fort Frenzy's scrap mites).
  5. **Little human moments:** brief pauses before choosing a direction, occasional doubling back, waiting in line, picking up a coin (§6.9: tossed or dropped).
- **Picking up a coin (C4, §11 #40–#41):** the claiming NPC walks to a spot **beside** the coin so it is always seen **side on** (side view only), stops, **looks down at it** for about 1.0 s (head angled down, body leaning as if bending), then **bends over and picks it up** over about 1.5 s, then resumes what it was doing: about 2.5 s standing still (§7 "Coin look-down / pick-up"). It never glances back while doing so (§6.8). A player's Pick up looks exactly the same (§6.9).
- **Dropped coins (C4, §11 #40):** now and then an NPC drops a coin by itself (§7 "NPC coin drop", a low rate), which other NPCs claim as in §6.9, so a coin on the ground is not a player tell.
- **NPCs buy and sell for real:** they spend at stalls (which can empty uncommon stock) and are the buyers for player sales (§6.4). Each NPC's wish list says what it will buy from a player.
- **Not too sure of themselves (§11 #32):** NPCs sometimes stop and look around, change their mind and turn back, slow down and drift toward stalls they pass, and meander rather than walk straight, each by its own personality, so a player's natural hesitation looks like everyone else's.
- **Alleys one way at a time (§11 #32):** an NPC about to enter an alley with someone coming the other way (player or NPC, counted alike) mostly goes round by the other alley or an end passage, otherwise waits beside the mouth until it clears.
- **Gaits:** NPCs mostly walk; a hurried NPC personality occasionally walks briskly. Nobody but a fleeing player (or a guard) runs.
- **Player movement:** the joystick maps to speed from a slow shuffle up to a **jog** at full tilt. Full tilt is noticeably faster than any NPC, so running is a visible tell (players learn to keep the stick at walking pace when blending in).

### 6.11 Disguise

- Players and NPCs draw from the **same pool of outfit pieces** (tunic, short shoulder mantle, hair, skin tone, all from §6.0's fabric palette) on one shared rig.
- **New outfits every round** for everyone, because the reveal exposes everyone.
- Each phone shows the player's own outfit (§6.17) so they can find themselves on the TV.
- **Nothing on the TV distinguishes a player during a round:** no colors, names, rings or effects on grab, pickpocket success or tip payout. The things that *do* expose you are actions only players take: running from a guard, an in-person catch (yours or a wrong one), a coin toss, standing in the stocks.
- **Turn warnings don't detect players (C5 follow-up, §11 #51).** Merchants are never players, and theirs depends only on who stands at the counter (§6.6). A shopper's appears only on an NPC reacting to a live pickpocket hold (§6.8), in place of a shout that would have marked the same shopper as an NPC, so the room learns no more than before. Shoppers must **never** show a tell on an ordinary turn: players have none, so every turn without one would expose a player.
- **Stocks exposure is permanent for the round:** a released thief keeps their outfit.

### 6.12 Guards

- **The guard** is a Roman legionary (bronze galea with red crest, segmented cuirass, red scutum, sheathed gladius). Patrols the walking lanes with a **visible translucent view cone** on the TV; stalls block the cone. Natural loop: upper lane → down an alley → lower lane → up an end passage.
- **Starting guards per round:** 1 / 2 / 3 at **5+ players**; 1 / 1 / 2 at **2–4 players**.
- **Escalation:** the round counts **guard activations** (NPC alerts, merchant calls, tip-offs, and guard spots, across all guards). **Every 5 activations, another guard walks in through the top gate** and starts patrolling. **Cap: 4 guards.**
- **Spotting:** a player who is **mid-steal** (stall grab or pickpocket hold) inside a guard's cone with clear line of sight is **spotted**: the cone turns red, a red "!" pops over the guard, he **jogs** at them. Counts as an activation and starts a chase.
- **Alerts:** when an NPC or merchant shouts "THIEF!", **every guard in that lane** (or the nearest guard, if none is in the lane) jogs toward the thief. Counts as an activation and starts a chase.
- **Chase and escape:** a chasing guard heads for the thief's live position while he can see them, and for their **last seen position** when he can't. If the thief stays **out of every chasing guard's line of sight for 3 s**, the guards give up and resume patrolling: **escape, nothing lost**. If a guard reaches the thief, it's a **guard catch** (§6.13). Players who escape usually reveal themselves to the room by running; that's the price.
- **Tip-offs** (§6.13) send the guard to collect, not to chase.
- **Guards never grab NPCs** and never react to a player who is merely browsing.

### 6.13 Catching thieves and penalties

**Hot hands:** a character is **hot for 5 s** after starting any steal (stall grab or pickpocket hold), whether it succeeded, was cancelled or was caught. Hot status is invisible; it's how tip-offs are judged.

**Catch in person (Catch! button):**

- Grabs the character you're touching (nearest in front of you within reach).
- **Counts only if the target is mid-steal** (with a **300 ms grace** after their hold ends, for latency).
- **Right:** the catcher gets the **whole pot** (25% of the thief's bag). The thief is **not** sent to the stocks.
- **Wrong** (target not mid-steal, or an NPC): the grabber pays the **wrong-grab penalty**.
- Either way the grabber has revealed themselves as a player: the TV shows the grab.

**Tip off the guard (Tip guard button):**

- Opens the tip-off snapshot (§6.17): a still frame of the market at the moment you tapped. Tap a character, pay the **tip fee**, SEND GUARD.
- **Judged immediately:** the tip **lands** if the tapped character was **hot at the snapshot moment or at send time**. Otherwise it **misses**: the fee is lost, and the guard does nothing visible.
- **A landed tip is a locked-in catch:** the nearest free guard **jogs** to the thief's current position and makes the catch on arrival (no escape). Counts as an activation.
- **Tipper's cut** (¼ of the pot) is paid **on the tipper's phone only** ("+N" toast). The guard doesn't walk over, so tipping keeps your cover.
- Tipping an NPC always misses.

**What "caught" means is unchanged by C4 (§11 #39):** a merchant or NPC catch is the shout "THIEF!" + a guard alert + a chase you can escape (§6.12). What changed is how you get caught: being watched by someone already facing you can no longer be dodged by letting go on a wind-up (§6.6–§6.8).

**Payout table:**

| Caught by | Pot (25% of thief's bag) | Stocks |
|---|---|---|
| Player grab | Catcher gets the whole pot | None |
| Guard (tip-off) | Tipper gets ¼; the guard keeps the rest | 20 s |
| Guard (spot or alert chase) | The guard keeps all of it | 20 s |
| Merchant (by sight or glance) | No pot; guard called (alert) | Only if the guard then catches you |
| NPC (victim's glance or facing you, or a bystander) | No pot; guard called (alert) | Only if the guard then catches you |

- **The item being stolen always goes back on the counter,** whoever makes the catch. Catchers earn coins, never loot.
- **Caught (any catch):** red starburst "!" over the thief; the pot flies to the catcher as coins (to the guard for a guard catch), the same shower for any pot, an empty one included. Phone: red **CAUGHT!** banner with the pot lost.
- **Stocks:** the guard marches the thief to the stocks in the lower-left (whoever is nearer them walks in front, and they go round by the end passages, not the alleys); they stand there for **20 s** with a countdown above them, controls disabled. Phone: "IN THE STOCKS" with a countdown ring. On release they keep their outfit (§6.11).
- **A thief can't be caught again** while in the stocks or for **3 s** after release.

### 6.14 End of round

- **"Hands up!":** when the timer ends, every controller freezes and shows **HANDS UP!** with that player's own Bag and Items tiles plus a Total (this round's haul).
- **TV reveal:** NPCs dim (~55% black) while every player raises their hands; each player gets a **ring under the feet and a name tag in their player color** (the first time player colors appear on the TV).
- **Lowest haul to highest,** a card pops above each player: bag, item icons with values, and an amber coin-edge strip with **this round's haul only**. It then shrinks to a small "+haul" tag before the next card opens. **No match totals anywhere until the podium.** No fun stats.
- **Top earner:** confetti and a **gold laurel crown** hovering above their head, bobbing and spinning (name and haul tags sit above it). Ties: all tied top earners get crowns.
- **Round transition:** the main guard spots the top earner (red "!") and charges, while **three more guards burst in from the top gate** and chase the other players. Each player runs away from the nearest guard in their lane (never toward a guard), off the map. Fade to black. Next round starts (§6.2).

### 6.15 End of match (after round 3)

- **Podium screen:** dark forum backdrop (title-screen columns); travertine podium blocks in the three-quarter view marked II, I, III in Cinzel.
- **4th place and below** stand in a row along the bottom with name tags and match totals, shown all at once.
- **3rd, then 2nd** are revealed one at a time (empty blocks show a dim "?"), then **1st** rises onto the top block with a gold laurel crown, a gold coin-edge total, amber and white fireworks, and a Cinzel banner **"[NAME] WINS!"**. Ties share the block and the banner.
- Match totals appear here for the first time.
- **Characters on the podium (C2):** each placed player (1st, 2nd, 3rd) is shown as their in-game citizen character, wearing the outfit they had at the end of the last round, standing on their podium block (1st with the crown), and appears as their block is revealed. Ties: every tied player stands on the shared block. The 4th+ row shows small characters in their last outfits beside the name tags and totals.
- **Feedback:** QR to the feedback form beside the podium (PLATFORM decision #11); every phone gets **Give feedback** on its match-end screen.
- Phones show their final place and total, plus the private **Your match** stats panel (§6.17); the leader gets **Play again** (back to lobby).

### 6.16 TV presentation and HUD

- **During a round:** small round timer (bronze ring) + round pill ("ROUND 2 / 3") at top center; room code bottom right. **No scores, names or player colors on the TV.**
- **Visible events:** merchant glance wind-up; NPC/merchant point-and-shout with "THIEF!"; guard cone turning red with "!"; guards jogging; coin toss arc and glint; catches (starburst, coin shower); thieves in the stocks with countdown; reinforcement guard entering through the gate.
- **Title screen:** forum columns and pediment in dark surface tones, coin mark above "THIEVES' FORUM", the tagline, room code card and QR.
- **Lobby, How to play, reveal and podium** screens as described in §6.14, §6.15, §6.18, §6.19.
- Host UI is couch-friendly (drivable from the leader's phone, keyboard or gamepad; no hover dependence), per the launch-readiness habits.

### 6.17 Phone screens

Top banner on every in-round screen: the player's color, name (Cinzel), connection dot, and a **coin pill** (bag total, mono digits, dashed amber border).

- **Round start:** "THIS IS YOU" card with the new outfit on a travertine circle and a short countdown.
- **Controller:** floating joystick on the left; outfit card ("You") small in a corner. On the right:
  - **Context-sensitive main button** (amber, stamped coin edge): **PICK UP** near a coin on the ground (a tap: walks to the coin's side and picks it up, §6.9; C4, §11 #41), **PICKPOCKET** behind someone (hold; a progress bar above the button shows time left; the stick still walks, §6.8), **SELL** beside an NPC shopper (opens the sell sheet). Blank and disabled when none applies. **They're watching you (C5, §11 #49):** within pickpocket reach of a character who faces you, the button shows PICKPOCKET greyed with a small "They're watching you" banner, only when nothing of higher priority (PICK UP, SELL) and no live PICKPOCKET applies, and only once that has held for about 300 ms (§7 "Watched notice delay"), so a walk through the crowd doesn't flash; it clears at once. Same for NPCs and players (§6.8). Priority when several apply: PICK UP > SELL > PICKPOCKET. There is no BROWSE (§11 #37): walking up to a stall opens its view.
  - **Secondary buttons** (bronze outline): **Toss coin** (shows cooldown), **Tip guard**, **Catch!** (red outline).
- **Stall view (private):** header in the stall's canopy color; **joystick stays on the left**, items on the right. "Counter · hold to grab" row of large item tiles (hold bar on the tile; tiles use rarity borders: common gray, uncommon bronze, rare gold border + warm tile). "Back shelf · out of reach" row dimmed, which becomes grabbable while the merchant is away (§6.7). Items the merchant brings forward move to the counter row. **Walking away closes the view** (no Leave button). **The merchant is watching (C5, §11 #49):** while he sees you (§6.6 "No grab starts while he sees you"), GRAB shows unavailable in the existing unavailable style (unchanged) and a small banner reads "The merchant is watching". Browsing, Buy…, Ask about… and the dialog stay usable. **A running hold is never greyed or replaced by this** (running = the host has started it); a press the host hasn't started falls back to the greyed state. That is the only merchant status on the phone: his wind-ups show on the TV only (whether the phone should show them too is open, §10.7).
- **Merchant dialog:** bottom sheet over the stall view with the merchant's face, "WHAT'LL IT BE?" and **Just browsing** / **Buy…** (all items with prices) / **Ask about…** (back-shelf items). No Leave: walking away ends it (§11 #37).
- **Merchant's reply:** after "Just browsing", the same dialog box shows his line (§6.6) on that phone only; it closes by itself after about 4 s, or on **Close**.
- **Tip-off:** the still snapshot of the market; tap a suspect (selected character outlined), fee shown (e.g., "3 d"), **SEND GUARD**, Cancel. The joystick is disabled while it's open (your character stands still, like a shopper idling).
- **Pawnbroker:** list of pack items with today's offer per item (the §6.4 rate of the moment) and Sell buttons, plus a pack weight bar (e.g., "5 / 15"). Opens from the main button at the pawnbroker.
- **Sell to an NPC:** only beside a shopper; shows what that shopper wants, highlights matching pack items with the over-value price, greys out the rest.
- **Pack:** tapping the coin pill opens a read-only sheet of the pack (items, values, weight bar).
- **Stocks:** red **CAUGHT!** banner with the pot lost, a countdown ring, "IN THE STOCKS"; controls return when the timer ends.
- **Final screen, "Your match" stats (C2, private):** below the final place and total, each phone shows a panel of that player's own stats for the **whole match** (all 3 rounds, kept across rounds; a disconnected player's stats keep counting). It appears only on that player's phone after the match (podium time): **never on the TV, never mid-round**, so it can't break the disguise (§6.11). It **scrolls** if it doesn't fit landscape. Definitions, all counted from the rules above:
  - **Thefts succeeded:** stall grabs that completed and put the item in the pack (§6.7).
  - **Thefts failed:** stall grabs ended by a merchant catch mid-grab (§6.6). Releasing early, back-shelf cancels and pack-full blocks are not failures.
  - **Pickpockets:** pickpocket holds that completed and took coins (§6.8). NPC-glance catches and cancels don't count.
  - **Average pickpocket value:** coins taken by those pickpockets divided by their number, rounded to the nearest coin; "—" when there were none.
  - **Times caught:** each catch of you: merchant catch (§6.6), NPC glance catch (§6.8), guard catch (spot, alert or tip-off), and in-person Catch! (§6.13). A merchant or NPC catch followed by a guard catch counts as two.
  - **Close calls:** you released a grab or pickpocket hold during a merchant or NPC glance wind-up, or escaped a guard chase by staying out of sight for 3 s (§6.12), and weren't caught.
  - **Catch!es made:** right in-person catches you made on other players (§6.13). Wrong grabs aren't counted.
  - **Tip-offs paid:** tip-offs you sent, landed or missed, that cost the fee (§6.13).
  - **Biggest haul item:** your most valuable single item stolen from a stall and kept in your pack at the time (name and value; "—" when none).
- **Hands up!:** Cinzel "HANDS UP!" in amber; Bag, Items and an amber Total tile with the coin edge; controls frozen until the reveal ends.
- **Toasts** (phone only, small): "+N" on a coin pick-up (§6.9), "+value" on a grab, "+N" on a pickpocket, "+N" tip payout, "Tip missed −N", "Your purse feels lighter… −N", "Wrong grab −N".

### 6.18 Lobby, join and disconnects

Follows the Sunny Side / Fort Frenzy patterns unless noted:

- **Lobby:** QR + room code + joined players on the TV. Phones: name step, then player color + Ready; the leader sees **How to play** and **Start**. Start needs 2+ players.
- **Mid-round joins walk on like an NPC.** A player who joins during a round gets a random outfit and the starting purse. Their phone shows the outfit card and where they'll appear, e.g. **"You're walking in at the top left"** (one of the four lane entries, §6.10, chosen at random among the ones with no guard nearby). Their character enters from that edge **driven by NPC behavior**, and the player **takes control once it's a few paces on screen** (~1.5 s), with a short "Your turn!" on the phone. With constant NPC churn, the walk-on looks like any other shopper arriving; the join counts against the NPC budget so the crowd size stays the same.
- **Joins during the reveal, transition or podium** wait for the next round start. A mid-match joiner's match total counts only the rounds (or part-round) they played.
- **Disconnect:** the player keeps their spot, bag and pack. **Their character is taken over by the NPC behavior** (§6.10) until they reconnect, so a dropped phone doesn't freeze a character and expose it. If they're mid-hold, the hold cancels.
- **Leave game:** full removal (Sunny Side's rule); their character walks off the map like a leaving NPC.
- **No self-pause in v1:** a frozen character would stand out. A host-tab-hidden pause works as in the other games.

### 6.19 How to play

**C4 redesign (§11 #45):** cards 3–5 change with §6.6–§6.9 and are redrafted by TF15's fix (the user re-reviews C3): Swipe (being faced means caught; release on the wind-up only when he isn't facing you), Pickpocket (walk with your victim; don't let them or a bystander face you), Distract (coins attract shoppers, not merchants; Ask about gives you one safe counter grab; pick up coins). The outline below is updated; the scenes follow.

**C4 second report (§11 #47):** Ask about no longer gives a safe grab, so card 5's Distract copy and its Ask about scene change (TF15-fix-4 implements, then C3 again): he turns his back for about 3 s and anyone may swipe, but the moment he turns round he sees any grab still going. The outline's card 5 below has the new draft.

**C5 (§11 #49):** cards 3 and 4 change with the no-start rule (TF15-fix-5 writes the copy and scenes; the outline's cards 3 and 4 below have the new draft): GRAB and PICKPOCKET are greyed while the merchant or victim is watching, and the wind-up is still the moment to let go.

**C5 follow-up (§11 #51):** the scenes of cards 4 and 5 show a shopper and a merchant turning round with no warning, which is no longer true, and card 4's copy should name the tell (TF15-fix-6; the outline's card 4 below has the new draft). Card 3's "let go when he starts to turn" is now true of every turn.

Rules cards on the TV using the shared kit (`game-kit` sequencer + `controller-kit` phone screen), the same flow as Sunny Side §6.9 and Say Cheese §6.2.1. This game owns the copy, illustrations and styling. Card outline (copy to be drafted in the build, for Foster's review):

1. **Blend in.** You're one of the shoppers. Your phone shows your outfit. Nobody else knows which one is you.
2. **Most denarii wins.** Buy cheap, sell to shoppers, or… help yourself. Everything in your pack counts at full value.
3. **Swipe from the counter.** Browse a stall, hold GRAB on an item when the merchant isn't watching (it's greyed while he is). If he looks at you mid-grab, you're caught; let go when he starts to turn!
4. **Pickpocket.** Get behind someone and hold, walking with them (it's greyed while they're watching you). If they, or anyone nearby, start to turn, let go!
5. **Distract.** Toss a coin: a shopper stops to pick it up. Ask about a back-shelf item: while he fetches it, swipe fast; once he turns round, he sees you. Pick up coins you find.
6. **Guards.** Don't get seen in the act. If someone shouts THIEF, break line of sight and blend back in.
7. **Catch other thieves.** Grab them mid-steal for their purse, or tip the guard from anywhere to stay hidden.

**Illustrations are scripted scenes (C3).** Each card's picture is a short, looping Phaser scene that acts out its rule with the real renderer (citizens in outfits, merchants at stalls, the guard's cone, items and coins, and the effects: glance swoosh, "THIEF!" bubble, "!" and "?", catch starburst), in the style of Sunny Side's How to play (§6.9 there). Scenes are scripts: pure functions of loop time with no live sim and no randomness, about 8–10 s long including a hold at the end, looping seamlessly (shoppers fade or leave the box at the loop's ends). The scene uses the market's own glance choreography, so a merchant's wind-up, look and settle look exactly as in a round. Choreography:

1. **Blend in:** a crowd of shoppers walks by; one, ringed and tagged YOU, wears the outfit shown on a "phone" card at the side; the ring and tag fade and "WHICH ONE IS YOU?" asks. No controls.
2. **Most denarii wins:** buy a pot cheap (coin to the merchant, pot to the pack), sell it to a shopper for more (coin back), then take another with no coin at all; a purse pill counts 12 → 8 → 20 d. No controls.
3. **Swipe:** the thief holds GRAB on an item (the stall view's tile, its bar filling); the merchant's wind-up starts (head over the shoulder, swoosh) and LET GO! shows as the thief releases in time; the merchant looks, settles, and the second grab fills the bar and takes the item.
4. **Pickpocket:** the thief walks up behind a shopper and holds PICKPOCKET (the round button, its bar above); the shopper's wind-up looks back and the thief lets go; the shopper finds nothing, walks on, and the second hold completes (coin to the thief).
5. **Distract:** Toss coin: the coin arcs, the merchant shows "?" and walks out to it, then back; then the merchant dialog's Ask about… and he turns his back at the back shelf.
6. **Guards:** a thief grabs at a stall; the merchant glances and points ("THIEF!") as the guard's cone swings onto him and turns red ("!"); the joystick pushes him through the alley behind the stall, out of the cone; the cone relaxes and he blends in with passing shoppers.
7. **Catch other thieves:** Catch! pressed on a thief mid-steal (starburst, purse coin to the catcher); then Tip guard, and the guard jogs over and catches the suspect while the tipper stays hidden.

**Controls panel.** A card whose rule is performed on the phone (3 to 7) draws a landscape phone in the lower right, in the controller's real layout (§6.17): joystick left, the round main button with its hold bar above, the Toss / Tip / Catch! row, the stall view's GRAB tile (card 3) and the merchant dialog's Ask about… (card 5). The control the card is about pulses in the accent color, and a held control looks pressed with a fingertip dot and its hold bar filling and draining in step with the scene. Cards 1 and 2 have no action to perform and show the scene only. Colors and fonts come from the brand tokens (`shared/theme.ts`).

**Behavior.** One scene runs at a time: it starts when its card is shown and is destroyed on Next, Skip or the end (no timers or listeners survive). `prefers-reduced-motion` draws one still key frame, mid-action with the control lit, and no loop. Debug: `?rulesT=<ms>` freezes every scene at a loop time; in dev or with `?debug=1`, `window.__pcgRules.seek(ms)`. The copy above is unchanged, still DRAFT, and the scene captions (LET GO!, BUY CHEAP, …) ride along with it for C3 review.

### 6.20 Audio

v1 ships **ambient market sound, a small sound-effects set and three pieces of music**. TV only: phones stay silent, because they're private.

**Sound identity:** a sun-baked market with bronze and wood in it: warm, busy, sly. Sounds are short, rounded and hand-made, with no electronic beeps, orchestral drama or anything shrill. Pitched sounds sit in **D minor pentatonic** (D F G A C), so the bell, coins and horns agree (the podium tune turns to D major pentatonic).

**Ambience (two layers):**

- **Bed:** a continuous crowd murmur with no audible seam, synthesized live, playing quietly under everything at a **fixed volume** (it does not change with the NPC count). It plays faint in the lobby and How to play and full during a round.
- **One-shots:** short market sounds played at random intervals during a round, with random stereo pan, small pitch and volume variation, and no immediate repeats: vendor calls, pottery clinks, coins counted on a counter, a cart wheel, a donkey, a distant dog, a fountain trickle. This stops the bed from sounding like a loop.
- **Period rule:** no intelligible modern speech, and no music in the crowd or the one-shots. The crowd is wordless "walla" (unintelligible murmur, no melody or beat), and vendor calls are wordless.
- **Ducking:** the ambience and any music dip briefly under gameplay sounds that matter (THIEF!, guard whistle, catches) and under the podium fanfare, so those always cut through. The ambience drops out under the reveal and podium.

**Music** (all original; "like Minecraft" means its mood, sparse, slow and calm, never its melodies or arrangements):

- **Lobby:** sly and inviting, thieves sizing up a market: a plucked-lyre tune over a light frame drum, with a flute answering every other pass. About 92 BPM with a light swing. It plays quieter under How to play, for reading.
- **Round:** mild, calm and half-noticed: short phrases at about 60 BPM with no drums, then 10–25 s of nothing but market. It sits **lowest in the mix** and must never mask the merchant's swoosh, the warning players listen for.
- **Podium:** warm, proud and a little cheeky, about 108 BPM: drum and low drone while 4th to 2nd are revealed, then the full tune once first place is shown.
- **Silent:** the reveal and the round transition have no music, so the pops and the money get the room.
- **Round music never reacts to the game:** no intensity change, sting or note is tied to a theft, a chase, a score or where players are, because it could give a thief away (§6.11). Only the ducking above touches it.

**Sound effects:** coin clink (toss, catch payout), merchant swoosh (glance wind-up), "THIEF!" shout, guard whistle (spot or alert), gate creak (reinforcement), stocks clank, round bell, reveal pops, fanfare and fireworks. **No sound for successful grabs or pickpockets** (it would reveal the thief).

**Sources: all audio is code, with no audio files.** Effects and one-shots are ZzFX parameter arrays; the crowd bed and music are Tone.js code. All of it is original to this game. Both run on the shared TV audio package `@pcg/audio-kit` (PLATFORM decision #14), and the sounds are tuned by ear in the sound lab (`pnpm dev:sound-lab`).

### 6.21 Art

Art is produced in this project as concept passes, then delivered to the repo as `art/` sources (format per Fort Frenzy's pipeline; the implementer decides). Status at spec time:

- **Approved:** projection and proportions (§6.3); stall concept v3 (merchant waist-up at the counter, rising on screen as he moves back to the cabinet, counter hiding his lower legs; back-shelf cabinet with depth); closed-stall look; full market layout v1; 34 item icons (rugs v3 as rolled cylinders; grand carpet 36 × 32); effects v2 (coin toss v3, glance wind-up, guard spot, point-and-shout, catch starburst); brand kit and mark v4.
- **Characters:** front, side and back views, drawn as tinted cut-out parts (tunic, mantle, hair, skin) so one rig serves the whole outfit pool; every part appears in the same color in all three views. Rigs: **citizen** (short shoulder mantle, belt), **merchant** (bleached-linen apron `#efe6d2`, full beard, wrapped cap with knot over citizen hair), **legionary guard** (§6.12 details; shield back-most in back view).
- **Poses/animations needed:** walk, idle, browse, reach/grab (shared with browse, so it's not a tell), pickpocket reach, **throw** (coin toss), **point-and-shout**, hands-up, run, stocks, **coin look-down** and **bend to pick up** (C4, §11 #41: side view only, on the citizen rig shared by NPCs and players); merchant glance (three stages), fetch, carry item forward; guard patrol, jog, catch, march.
- Anything missing at build time falls back to dev-only shapes, as in Fort Frenzy.

---

## 7. Balance sheet (starting values)

All in one config file (`src/content/balance.ts` or equivalent). Tune in playtesting.

| Value | Start | Notes |
|---|---|---|
| Rounds per match | 3 | |
| Round length | 210 s | Range 180–300 (was 270 s; §11 #44) |
| Players-only opening | 4 s | |
| Starting purse | 20 d | Per round |
| Pack capacity | 15 weight | |
| Pawnbroker rate | 45–70% of value | Low-weighted; re-rolls every 45 s |
| NPC sale rate | 110–150% of value | Low-weighted; rolled per NPC at spawn |
| Luck skew exponent | 2 | `min + (max − min) × r^k` |
| NPC count tolerance | ±8% of planned | Churn all round |
| Join hand-off delay | ~1.5 s on screen | §6.18 |
| Ambience one-shot interval | 2–6 s (random) | §6.20 |
| Ambience duck | −8 dB for ~1 s | Under THIEF!, whistle, catches |
| Grab time | 1400 + 100 × weight + 2 × value ms | Nearest 50 ms (base was 500, then 1000 at the C4 third pass, §11 #48; 1400 at C5, §11 #49, judge at the next playtest) |
| Back-shelf reach penalty | +500 ms | §6.7 |
| Pickpocket hold | 2500 ms | Was 2000 ms (§11 #49, judge at the next playtest) |
| Pickpocket amount | 4–10 d | Low-weighted roll (was 8–20 d; §11 #47) |
| Tip-off fee | 3 d | Set by the user (§11 #53; was 10 d, then 5 d, §11 #47, #48) |
| Wrong-grab penalty | 6 d | A bit above the tip fee (was 12 d; §11 #47) |
| Pot | 25% of bag | Rounded down |
| Tipper's share | ¼ of pot | |
| Hot-hands window | 5 s | §6.13 |
| Catch grace | 300 ms | §6.13 |
| Stocks time | 20 s | |
| Post-stocks immunity | 3 s | |
| Escape (out of sight) | 3 s | §6.12 |
| Coin toss cost / cooldown | 1 d / 8 s | |
| NPCs | round(32/3 + 8/3 × players) | 2p → 16, 5p → 24, 8p → 32 (was 8 + 2 × players; §11 #31) |
| Open stalls | players + 4, 6–10 | Pawnbroker always (was players + 2, 5–10; §11 #31) |
| Starting guards | 1/2/3 (5+ players), 1/1/2 (2–4) | |
| Activations per extra guard | 5 | |
| Guard cap | 4 | |
| Guard alley speed | 60% | |
| Guard escort speed | 2.4 tiles/s (1.5 × patrol walk) | March to the stocks, guard and thief (§6.13; was the 1.6 walk, §11 #34) |
| "Just browsing" suspicion | glance rate × 2, decays over ~20 s | |
| Merchant base glance interval | 5–10 s (random) | Per merchant (was 4–8 s; §11 #49, judge at the next playtest) |
| Merchant glance wind-up | 1200 ms | The warning before every merchant look (§6.6; was 700 ms); the look stays 900 ms (§11 #49, judge at the next playtest). Also the warning before he turns (§6.6, §11 #51): one value, one tell |
| Merchant serving glance interval | 3–5 s (random) | While he serves another customer: his glance at the others at his counter, about twice as often (§6.6, §11 #47; was 2–4 s; §11 #49, judge at the next playtest) |
| Merchant away glance-back interval | 3–5 s (random) | While he is out (called away, commotion, restock): a glance back at his stall (§6.6, §11 #47; was 2–4 s; §11 #49, judge at the next playtest) |
| NPC pickpocket glance chance | ~20% per attempt | 40% if recently robbed (were 25% and 50%; §11 #49, judge at the next playtest) |
| NPC glance wind-up | 1200 ms | The warning before an NPC victim's look (§6.8; was 700 ms); the look stays 800 ms (§11 #49, judge at the next playtest). Also the warning before a victim or bystander turns to a thief (§6.8, §11 #51) |
| Watched notice delay | 300 ms | How long a character in pickpocket reach must face you before the greyed PICKPOCKET shows; clears at once (§6.17, §11 #49, judge at the next playtest) |
| Rare stock | ~1 per stall per round | No restock |
| Stock per item | common 6, uncommon 3, rare 1 | Rows start full; the merchant refills from the rest (§6.5; was timed restock, §11 #37) |
| Merchant front arc | ±60° of his facing | A grab at his stall inside it is caught at once, no glance, unless he serves another customer (§6.6, §11 #39) |
| Ask about turn-back | 0.9–3.4 s (random per ask) | Ask to turn-back, rolled from the round's seeded RNG: his back to the counter, no safe grab; a grab in his sight when he turns back is caught (§6.6, §11 #43, #47; was a fixed 3 s, then 0.5–3 s, §11 #48; shifted by the grab's extra 400 ms at C5, §11 #49, judge at the next playtest) |
| Commotion step-out | 70% per THIEF!/catch within 6 tiles, out 3–5 s | Tuning for the C4 rerun (§6.6, §11 #43) |
| Restock trip | every 45–75 s (random), ≤ 4 s | Only when not serving and nobody is browsing at his counter (§11 #52); tuning for the C4 rerun (§6.6, §11 #43) |
| Citizen front arc | ±60° of its facing | Pickpocket victim facing the thief catches; bystanders use it too (§6.8, §11 #42) |
| Bystander notice | 15% per pickpocket hold, within 2 tiles | Facing the thief (§6.8, §11 #42) |
| Coin claim range | 5 tiles | Each NPC rolls its distractibility once per coin (§6.9, §11 #40) |
| Coin look-down / pick-up | 1.0 s / 1.5 s | NPCs and players alike, side view (§6.10, §11 #41) |
| Coin claim abandon | 2 tiles | Unused since §11 #46 (a race instead, §6.9); the key stays in the config |
| NPC coin drop | 0.03 per NPC per minute, 1 d | §6.10, §11 #40 |

Second claimant (§6.9, §11 #46): a passing NPC that sees an already-claimed coin also goes for it 25% of the time (at most two NPCs); a build value in `sim/distractions/tuning.ts` (`COIN_TUNING.secondClaimChance`) until it moves into `balance.coins`.

The fee-setting rule (decided): once playtests show how many coins a thief earns per minute, set the **tip fee ≈ 15–20 s of earnings**, the **wrong-grab penalty a bit higher**, and the **pickpocket amount in the same range**.

## 8. v1 scope

- Free-for-all, 2–8 players, 3 rounds.
- 10 stalls (players + 4 open), 34 starter items, 1 map.
- Merchants (glance, dialog, bring-forward, catches), NPCs (§6.10), guards with escalation (§6.12).
- Stall theft, pickpocketing, coin toss, buying, pawnbroker and NPC selling, in-person catches, tip-offs, stocks.
- Round reveal, round transition, podium.
- How to play, lobby, reconnect, catalog entry, feedback QR.
- Ambient market audio (bed + one-shots), a small SFX set and lobby, round and podium music (§6.20).
- Everything in §9 is out of scope.

## 9. Later (v2+)

Build v1 so these can be added without rewrites.

| Item | Notes | v1 prep |
|---|---|---|
| **Pairs team mode** | Secret random pairs; Mafia-style night phase once at match start (phones say close your eyes; one pair at a time opens eyes for 2–3 s, presses "I saw my partner"; TV beep when done). Each round the phone also shows the partner's outfit. Partners coordinate silently (one distracts, one steals). Phone screens: partner card on round start, night phase. | Score and payouts go through one module keyed by "side" (player now, team later); round-start screen built to show one or two outfit cards |
| Noisy distraction | Knock over crates: pulls all nearby merchants, long cooldown | Distractions are a list of handlers, coin toss is the first |
| Outfit-change stall | Pay to swap outfit and shake off pursuers | Outfit assignment is one function callable mid-round |
| Full item set | Grow to ~100 items | Items are data (§6.5) |
| More maps / themes | | Layout (stall slots, lanes, alleys, gate, stocks) is config |
| Wealthy NPCs | From the C2 playtest (2026-12-04): occasionally a wealthy NPC in a fancy toga walks into the market. Pickpocketing one pays more than a regular NPC, but they bring a personal guard, so getting caught means immediate consequences. | NPC outfits, pickpocket payout and guard spawning are data/config |
| Pickpocketing guards | From the C2 playtest (2026-12-04): players can pickpocket any guard for a medium reward, between regular NPCs and wealthy NPCs. | Pickpocket victim and payout selection is per target type |

## 10. Open questions

1. **Tagline:** "Blend in. Swipe gold. Don't get caught." is a placeholder.
2. **Final name check** before any public release (Steam, itch.io, USPTO), as for Fort Frenzy.
3. **Balance numbers** (§7): all starting values, to be set from playtesting, especially the escape window, tip fee, pickpocket amount, merchant glance timing and how often merchants bring items forward or leave them out.
4. ~~**Open-stall selection rule** (§6.3)~~ **Settled 2026-11-25** (§6.3, §11 #24): pawnbroker + jewelry + bakery or pottery, then random to players + 2. Review in playtesting. **Reopened by the user at C1 (2026-11-27, §11 #31):** same rule, now random to players + 4 (clamped 6–10).
5. **Art still to draw:** final character rigs in all poses (§6.21), title screen, podium, reveal cards.
6. ~~**C4 disguise edges (§11 #40), for the user**~~ **Settled 2026-12-09 (§11 #46):** (a) the abandon rule (an NPC leaving its claim when a player came within 2 tiles) was a TV tell; the user replaced it with a race: first to start the pick-up gets the coin, the loser carries on without reacting, and NPCs now and then race each other too, so losing a race marks nobody. (b) Only NPCs drop coins (a drop rules that character out as a player): the user is fine with it as is; the drop has no visible moment (the coin appears at the heel of a walking NPC).
7. **Glance wind-ups on the phone (C5, §11 #49), for the user:** should the phone also show when a merchant (or NPC) starts to glance, for example a small merchant face that is looking at you, glancing or looking away? The user asked for a recommendation; **not decided**. Until then the phone shows only the watched state (§6.17) and the wind-up is on the TV alone.

## 11. Decision log

Design decisions made in the project before this spec (full history: `claude/marketplace-thief.md`). Numbered for reference in later changes.

1. 2026-11-23: Ancient Rome theme; name **Thieves' Forum**; "Gilded denarius" brand; coin mark v4.
2. 2026-11-23: Fixed single-screen camera; 10 stalls in two rows of five; alleys and end passages in the middle row.
3. 2026-11-23: Players disguised among NPCs from a shared outfit pool; human-like NPC movement (five techniques).
4. 2026-11-23: Stall theft = hold to grab, grab time from weight and value; merchant glance with wind-up.
5. 2026-11-23: Pickpocketing Jailbreak-style, 2000 ms hold, no warning to player victims; NPC victims can glance and call the guard.
6. 2026-11-23: Catches: in-person grab (mid-steal only, full pot, reveals you) or tip-off (fee, ¼ of pot, stocks 20 s). Pot = 25% of bag. Stolen item always returns to the counter.
7. 2026-11-24: Merchant catches call the guard instead of taking the pot; no loss unless the guard catches you.
8. 2026-11-24: Uncommon and rare items always on the back shelf; merchants sometimes bring items forward and may leave them on the counter.
9. 2026-11-24: Guard escalation (+1 guard per 5 activations); new outfits every round; reveal shows round haul only; podium "[NAME] WINS!".
10. 2026-11-24: Tip payout is phone-only (the guard no longer walks to the tipper).
11. 2026-11-24: Pairs mode deferred to v2.
12. 2026-11-24 (spec questions): **fresh purse each round**, match total = sum of round hauls.
13. 2026-11-24 (spec questions): tip-offs judged by a **hot-hands window** at snapshot/send time; a landed tip is a locked-in catch.
14. 2026-11-24 (spec questions): **back shelf reachable only while the merchant is out from behind the counter**, with a reach penalty.
15. 2026-11-24 (spec questions): **2–8 players; open stalls = players + 2** (5–10), pawnbroker always open.
16. 2026-11-24 (spec questions): **guard cap 4**; starting guards 1/2/3 at 5+ players, 1/1/2 at 2–4.
17. 2026-11-24 (spec questions): v1 phone screens adopted as proposed.
18. 2026-11-24 (spec questions): released thieves **keep their outfit**.
19. 2026-11-24 (spec questions): domain `thieves-forum.fostercurtis.dev`, game ID `thieves-forum`.
20. 2026-11-24 (review): starting purse **20 d**.
21. 2026-11-24 (review): **low-weighted luck rolls** for pickpocket (8–20 d), pawnbroker (45–70%) and NPC shoppers (110–150%).
22. 2026-11-24 (review): **mid-round joins walk on as an NPC** from a named entry and take control a few paces in; NPCs churn on and off all round within **±8%** of the planned count.
23. 2026-11-24 (review): **ambient market audio in v1** (crowd bed + randomized one-shots, no modern speech or music), sourced from Sonniss GDC bundles first.
24. 2026-11-25 (build plan, user approved): **open-stall rule**: pawnbroker + jewelry + one of bakery/pottery, then random from the rest until players + 2 (5–10), once per match (§6.3).
25. 2026-11-25 (build plan): the **pawnbroker sheet shows today's offer per item** at the §6.4 rate of the moment (§6.17 said "half-value", which predated the 45–70% rule).
26. 2026-11-25 (build plan): **GRAB targets an item**: the phone names the item (stall, slot) when the hold starts and the held button times it on the host; PICKPOCKET uses the same held button with the host picking the victim (§3, §6.7, §6.8).
27. 2026-11-25 (build plan): the **stocks hold several thieves at once** (standing slots), since two catches within 20 s are likely with 8 players (§6.13).
28. 2026-11-25 (build plan): the **tip-off snapshot excludes the tipper's own character**, and an open snapshot **expires** after a short time (start 20 s in `balance.ts`, §12.4) so a forgotten sheet can't land a late tip (§6.13, §6.17).
29. 2026-11-25 (build plan): **in-person catches use mid-steal + 300 ms grace; only tip-offs use the 5 s hot-hands window** (§6.13 as written, confirmed).
30. 2026-11-25 (build plan): a **disconnected player's character under NPC takeover can still be pickpocketed and caught** as normal, and the hands-up reveal includes disconnected players (§6.14, §6.18).
31. 2026-11-27 (user at C1): **more NPCs and more open stalls**: planned NPCs = round(32/3 + 8/3 × players) (≈ 4–8 more per round: 2p 16, 5p 24, 8p 32; tolerance unchanged), open stalls = players + 4 clamped 6–10 (same pick rule as #24). Values in `balance.ts`.
32. 2026-11-27 (user at C1): **NPCs less sure of themselves** (they sometimes stop and look around, change their mind and turn back, slow down near stalls, and drift instead of walking straight), so players' natural hesitation blends in; and **alleys go one way at a time**: an NPC meeting oncoming traffic (players and NPCs alike) mostly goes round by the other alley or an end passage, otherwise waits beside the mouth (§6.10).
33. 2026-12-04 (user at C2): **running stays a tell, kept as a feature for now.** At C2 players could not tell who was who, but humans often gave themselves away by running by accident (§6.10 player movement). Careful players avoid it. If playtests find it too frustrating, revisit how running reads on the TV rather than the movement rules.
34. 2026-12-04 (user at C2): **the march to the stocks is 50% faster**: guard and thief walk at the escort speed, 2.4 tiles/s (was the 1.6 tiles/s patrol walk), so a catch across the map doesn't keep the thief out of play for long before the 20 s even start (§6.13, §7). Value in `balance.ts` (`guards.escortSpeed`).
35. 2026-12-04 (user at C2): **the podium shows each placed player's character in their last-round outfit standing on their block** (small ones in the 4th+ row), appearing as the block is revealed; ties share the block (§6.15).
36. 2026-12-04 (user at C2): **each phone's final screen shows a private "Your match" stats panel** (thefts succeeded/failed, pickpockets and their average value, times caught, close calls, Catch!es made, tip-offs paid, biggest haul item), for the whole match, on that player's phone only after the match; never on the TV or mid-round (§6.15, §6.17). Built in TF16 from sim events.
37. 2026-12-04 (user at C2): **merchant behavior rework** (§6.5–§6.7, §7). (a) **Targeted glance:** a merchant glances only at one specific character at his counter that he isn't facing (busy serving someone else along the counter, at the back shelf, refilling, calling out); nobody at his counter → no glance, never at empty space; the wind-up beat is 700 ms (was 600), the look 900 ms. (b) **Players first:** if any player is at his counter the target is a player (the one grabbing at his stall, else the nearest) and NPCs are never targeted; only with no player there does he glance at NPC customers. (c) **"Just browsing"** gets a friendly reply on that player's phone only (one of ~10 lines, at random), a nod, and he walks off to the next customer or goes idle; suspicion still rises. The dialog has **no Leave** (walking away ends it). (d) **Idle cycle:** wait, call out (shout + wave, pulls nearby NPCs to the stall), check the back shelf (moves an item), refill empty spots; any new customer interrupts. (e) **Finite stock:** rows full at round start, the merchant refills emptied spots from back stock when he's free, empty once it runs out; no timed restock. (f) **Auto-browse:** walking up to a stall opens its view and makes you a customer, no BROWSE button; it stays open along the counter and closes a character width past either end or a short step "down" away from it.
38. 2026-12-08 (user at C3): **How to play is acted out, not illustrated.** The three still pictures per card "don't really make sense"; each card's picture is now a short scripted, looping Phaser scene (like Sunny Side Slam's), and every card that performs an action on the phone shows the phone's real controls with the one in use highlighted and animated in sync (§6.19). Copy unchanged (DRAFT).
39. 2026-12-09 (user, C4 review): **"If someone watches you steal, you get caught, always."** A merchant instantly catches any grab at his stall by a character in his front arc (he is facing them), serving them or not, with no glance; the glance (wind-up, then look) stays only for characters he isn't facing. Exception: while he serves **another** customer (NPC or player) a player may grab counter and back-shelf items; when he finishes, the front-arc rule applies at once. "Caught" keeps its consequence (THIEF! + guard alert + chase, escape possible); releasing on a wind-up no longer helps when the watcher already faces you (§6.6, §6.7, §6.13, §7 "Merchant front arc").
40. 2026-12-09 (user, C4 review): **coins attract shoppers, not merchants.** No merchant or guard reacts to a coin. NPCs within ~5 tiles each roll once against their distractibility; the nearest that passes claims it (one per coin); if none passes the coin lies there and a passing NPC may claim it later the same way. Toss cost 1 d and cooldown 8 s unchanged. A player other than the thrower within 2 tiles before the pick-up makes the claimant leave it. NPCs occasionally drop coins themselves, so a coin on the ground isn't a player tell (§6.9, §6.10, §7; disguise edges in §10.6).
41. 2026-12-09 (user, C4 review): **picking up a coin is a stationary ~2.5 s, side on.** The claimant walks to a spot beside the coin (side view only), looks down ~1.0 s (head down, body leaning), bends and picks it up ~1.5 s, then resumes; it never glances back meanwhile, so its back is safe and its front is not. Players can pick up any coin (their own too) with the main button **Pick up**: the character first walks (normal walk, never a teleport) to the same side spot, faces the coin side on, then plays the same look-down and bend (stick input during the walk cancels; from the look-down on the stick is ignored), and the coin goes to their purse; Catch! still works meanwhile. The look-down and bend exist only in the side view of the citizen rig shared by NPCs and players (§6.9, §6.10, §6.17, §6.21).
42. 2026-12-09 (user, C4 review): **pickpocketing is watched too.** A victim NPC turning to face the thief mid-hold catches them (shout); bystander NPCs within ~2 tiles facing the thief have a 15% chance per hold to notice and shout. During the hold the stick walks the thief with the victim; the hold breaks only on leaving reach or the behind arc, or the victim facing them. Stall grabs still need standing still (§6.8, §7 "Citizen front arc", "Bystander notice").
43. 2026-12-09 (user, C4 review): **back-shelf access reworked.** (a) Ask about: he goes to the back shelf ~3 s and back; the asker gets exactly one safe counter pickup in that window, others swipe under the normal rules (the safe pickup is replaced by #47). (b) Commotion: a THIEF! or a catch near his stall (a chance per event) makes him step out round the counter (never through it) to look for a few seconds, then back; shelf and counter reachable meanwhile, front-arc rule relative to his facing. (c) Restock trips: now and then he walks out and behind his stall, out of its view, ≤ 4 s; shelf and counter reachable. (d) The ~20% NPC call-away stays. Back-shelf item values unchanged (§6.6, §6.7, §7).
44. 2026-12-09 (user, C4 review): **round length 210 s** (was 270 s; within 180–300) (§6.1, §7).
45. 2026-12-09 (user, C4 review): **design principle: higher-risk plays yield higher rewards; no earning method beyond legal buy/resell may be guaranteed or near-guaranteed** (§6 intro). Follow-ups: the economy harness's bots walk with their pickpocket victims and use the new mechanics, the report is rerun, §7 proposals updated and any method with success above ~70% flagged; fee changes wait for the user (TF17 fix, then C4 again). How to play cards 3–5 are redrafted (coins attract shoppers, Ask about's safe grab, walking with the victim, picking up coins) and the user re-reviews C3 (TF15 fix; §6.19).
46. 2026-12-09 (user): **D10 revised to a race.** The 2-tile abandon (#40) was a TV tell and is removed. Players compete with the NPCs for a coin instead: whoever starts the pick-up first (reaches the side spot and begins the look-down) gets it, and once someone has started nobody else can; a claimant that arrives to find it taken or being taken just resumes what it was doing, with no reaction. So that losing a race is no player tell, now and then (§7, second claimant, ~25%) a second passing NPC also goes for an already-claimed coin. NPC-only drops (D11) stay as they are (§6.9, §7, §10.6).
47. 2026-12-09 (user, C4 second report): "C3 is approved. For C4, apply the updated values and all of your recommendations for flagged methods except the ask about safe grab should catch the player, the merchant should catch the player as soon as they turn back around to face the counter. They don't have to be at the counter to catch the player. So that would give only about a 3-second window for players to steal." Applied: **tip-off fee 5 d** (was 10), **wrong-grab penalty 6 d** (was 12), **pickpocket amount 4–10 d** (was 8–20) (§7). Flagged methods (economy report): (a) **serving another customer:** his glance at the others at his counter comes twice as often, every 2–4 s (§7 "Merchant serving glance interval"); (b) **called away / commotion / restock:** he glances back at his stall while he is out, the normal wind-up and look, a live grab at his stall during the look is a merchant catch (§7 "Merchant away glance-back interval", 2–4 s); (c) **coin pick-up:** unchanged; (d) **Ask about: no safe grab** (replaces #43a's one safe pickup): while he fetches (~3 s, his back to the counter) anyone at his counter may grab; the moment he turns back to face the counter, wherever he stands, any grab still in progress at his stall within his sight is caught (a merchant catch, as #39). How to play card 5 (Distract) copy and scene change with (d) (§6.6, §6.7, §6.19, §7). Follow-ups: TF8-fix-4, TF15-fix-4, then TF17-fix-2 reruns the report (no method above 70%) and C4 again.
48. 2026-12-09 (user, C4 third pass): "Apply fix 1, except make it 0.5 seconds for the counter grabs. Yes to fix 2. And keep the fees where they're at." Applied: (1) **every grab takes 0.5 s longer**: the §6.5 base is 1000 ms (was 500), so counter grabs run 1.1–1.65 s (was 0.6–1.15 s; the report proposed +700 ms) and back-shelf grabs keep their +500 ms reach penalty on top (§6.5 table, §7 "Grab time"); (2) **Ask about turn-back is random**: he turns back 0.5–3 s after the ask, rolled per ask from the round's seeded RNG (was a fixed 3 s), so nobody can count on the window (§6.6, §6.7, §7 "Ask about turn-back"); (3) **fees kept**: tip-off fee 5 d, wrong-grab penalty 6 d, pickpocket amount 4–10 d stay as §11 #47 set them, whatever the rule proposes; judged at C5. Follow-ups: TF8-fix-5 (the random turn-back), then TF17-fix-3 reruns the report.
49. 2026-12-25 (user at C5): "the game is too difficult. Everything is good except the stealing is far too difficult. I would increase both the amount of time between a glance and a look from the merchants/npcs and the amount of time players hold on something to steal. That way a glance is longer but so is the hold. Also slightly decrease the frequency of glances. Finally, I would also add a rule that a thief can't *start* a grab/pickpocket if the merchant/npc is already looking at them. If the merchant is looking, the buttons should be greyed out (just like they already are when something is unavailable. Don't change this) and a small banner should indicate that the merchant is watching. Recommend to me whether or not you think the glances should also be indicated somehow on the phone instead of just on the TV." Applied: (E1) **timing** (values picked in the build to meet the note, **judge at the next playtest**): merchant and NPC glance wind-up 1200 ms (was 700; looks unchanged at 900 and 800 ms), grab base 1400 ms (was 1000), pickpocket hold 2500 ms (was 2000), merchant glance interval base 5–10 s (was 4–8), serving and away 3–5 s (were 2–4), NPC glance chance 20% (was 25%) and 40% if recently robbed (was 50%), Ask about turn-back 0.9–3.4 s (was 0.5–3; shifted by the same 400 ms so longer grabs don't make that window harder). (E2) **no start while seen** (the user's rule): a GRAB or PICKPOCKET can't start while the stall's merchant, or the pickpocket's victim, already sees the thief (his front arc under the catch by sight's own rule and exemptions, or a look, not the wind-up); a refused start has no effect at all; starting during a wind-up stays allowed; a running hold is unaffected; bystanders don't block a start (§6.6–§6.8). (E3) **phone** (the user's rule): GRAB greyed in the existing unavailable style plus a small "The merchant is watching" banner; the rest of the stall view stays usable; a running hold is never greyed; PICKPOCKET greyed with "They're watching you" within reach of a character who faces you, lowest priority, after about 300 ms, clearing at once (§6.17). (E4) **disguise:** the pickpocket watched state is identical for NPC and player victims, and nothing new shows on the TV (§6.8, §6.11). (E5) **the phone doesn't show glance wind-ups**; whether it should is an open recommendation to the user, not a decision (§10.7). Follow-ups: TF8-fix-6, TF14-fix-4, TF5-fix-4, then TF15-fix-5 and TF17-fix-4 (BUILD_PLAN "C5 fix wave").
50. 2026-12-23 and 2026-12-24 (user): **audio is code, and music is in v1.** (2026-12-23) No audio files: ZzFX for every effect and ambience one-shot and Tone.js for the crowd bed, both on `@pcg/audio-kit`, tuned by the user in the sound lab; this replaces the sourcing half of #23. (2026-12-24) Music moves from §9 into v1: a lobby song, a podium song and mild ambient music during the round, replacing #23's "no music". Round music never reacts to the game, so it can't give a thief away (§6.11). (§6.20, §8, §12.8)
51. 2026-12-25 (user, C5 follow-up): **"Merchants and shoppers should give a warning before they turn."** Asked because about 9 in 10 catches in the bot report came from someone simply turning round, or a bystander, with no warning. Applied in the build as: **one tell**, the glance's own wind-up (look, sound, 1200 ms), before every turn that would let a merchant see a customer he didn't see (table in §6.6), and before an NPC pickpocket victim turns to its thief or a bystander notices one (§6.8). During it the turn catches nobody and a start is allowed; whoever holds on past it is caught. **Disguise:** a merchant's warning depends only on who is at his counter and points at the counter; a shopper's appears only in answer to a live pickpocket hold, never on ordinary turns, because players have no tell and a turn without one would expose them (§6.11). Rejected: a tell on every shopper turn (a player detector) and a matching tell on player turns (it would need about 1.2 s of delay on the stick, and would warn player victims). Hold times and glance values unchanged. Follow-ups: TF8-fix-7, TF14-fix-7, TF15-fix-6, TF17-fix-5 (BUILD_PLAN "C5 follow-up").
52. 2026-12-25 (user, C5 follow-up): **merchants don't leave to restock while someone is at their counter** ("Yes"): a restock trip that is due waits while any player or shopper is browsing there and starts once it is clear (§6.6, §7). The fix tested in the TF17-fix-4 report.
53. 2026-12-25 (user, C5 follow-up, on C4's fees): **"Change tip-off to 3d, leave the rest."** Tip-off fee 3 d (was 5 d); wrong grab 6 d and pickpocket 4–10 d unchanged (§6.17, §7).

---

## 12. Technical design

Decisions and contracts for building §1–§9. Fort Frenzy's SPEC §15 is the model, and where this section
says "as in Fort Frenzy" the pattern is there (`apps/fort-frenzy/SPEC.md` §15). Type sketches are
indicative: the contract files named in §12.11 hold the exact shapes, frozen at TF0 (additive changes
only). Repo-wide rules are in `PLATFORM.md`; the relay protocol is in `apps/relay/SPEC.md`. Nothing here
changes the game design in §1–§9; a conflict found while building goes to `BUILD_PLAN.md` §7, not here.

### 12.1 Module layout and lint boundaries

- **App:** `apps/thieves-forum`, package `@pcg/thieves-forum`, game ID `thieves-forum` (§4). `index.html`
  (TV, `data-entry="host"`) and `play.html` (phone, `data-entry="controller"`) are separate Vite entries.
- **Shared code is used as is:** `@pcg/net-client`, `@pcg/controller-kit`, `@pcg/game-kit` and, on the TV
  only, `@pcg/audio-kit`. The one package change is stereo pan in `@pcg/audio-kit` (additive, TF19a). Code taken from other games is **copied** into extraction-ready folders with a header naming
  its source (user decision, `BUILD_PLAN.md` §8): Fort Frenzy's atlas script, rig renderer, clip kit
  and sim helpers; Say Cheese's blob transfer, generalized to a `blobId` and to host → phone.

```
apps/thieves-forum/
  index.html  play.html  vite.config.ts  vercel.json  playwright.config.ts  game.meta.ts
  SPEC.md  BUILD_PLAN.md
  art/forum/            SVG sources (read-only) + rigs/<id>.json, sprites.json (TF1)
  assets/LICENSES.json  one entry per asset file or pack (§12.10)
  scripts/              build-atlases.ts (TF1), crowd.ts + bench.ts (TF2), economy.ts (TF17), soak.ts (TF21)
  src/
    content/      balance.ts (every tuning number), items.ts, shops.ts, layout.ts, types.ts, index.ts
    shared/       messages.ts (protocol), hold.ts, sfx.ts, theme.ts, version.ts
      viewer/         stall view + tip snapshot formats (no game imports; → net-client later, §4)
      blob-transfer/  chunked base64 over the relay (no game imports; from Say Cheese)
    audio/        sounds.ts (the ZzFX bank), music/ (crowd bed and the three songs, Tone.js; §12.8)
    host/
      main.ts       mode routing (§12.7), lobby.ts, roster.ts (scaffold)
      sim/          one deterministic round: types, snapshot, systems, events, core (world, nav, LOS,
                    movement, spatial hash) and one folder per subsystem: npc, holds, merchants, stalls,
                    guards, catches, pickpocket, tipoff, economy, distractions, ledger, lifecycle, bots
      match/        match state machine, party/leader, open-stall rule, round results (TF10)
      net/          relay wiring; handlers/*.ts and context/*.ts registries (TF12)
      render/       Phaser scene, camera, layers, rigs, clips, effects (TF1, TF7)
      ui/           TV DOM: title, lobby, HUD, hands-up, reveal, podium; `TvView` (TF6)
      audio/        the `Sfx` implementation, cue triggers, one-shot scheduler, music director (§12.8)
      gallery/ spike/ debugHooks/   dev modes and `window.__pcg` hook groups
    controller/   phone app (DOM): shell, router, screens, hold estimator, tip viewer
```

- **Lint boundaries** (the root `eslint.config.js` rules already match these folders; no config change):
  - `src/host/{sim,match}/**`: no `phaser`, no `@pcg/net-client`, no DOM. `src/host/sim/**` also bans
    `Math.random`, `Date.now`, `performance.now` and `new Date()` (determinism, §12.3).
  - `src/controller/**`: no `phaser`, nothing under `host/` (phones load fast; `check:bundle`).
  - `src/shared/{viewer,blob-transfer}/**` import nothing from the game (by review and their file
    headers), so each can move into a package as a folder move.
- **Append-only registries** (any milestone may append, never reorder or remove): the `SimEvent` union
  (`sim/events.ts`), `SfxCue` names (`shared/sfx.ts`), `src/content/index.ts`, `host/net/handlers/*.ts`,
  `host/net/context/*.ts` and `host/debugHooks/*.ts` (one file each, found with `import.meta.glob`).

### 12.2 Engine and rendering

- **Phaser 4.2.x renders only;** it never owns game state (as in Fort Frenzy). The sim is plain TS with
  no physics engine: kinematic bodies, circle hitboxes, a uniform spatial hash, soft separation (§5).
- **Canvas:** 1920 × 1080 logical, `Scale.FIT`, inside the brand's TV-safe margin for HUD text (the
  market art itself runs edge to edge: the top row is flush to the top edge, §6.3).
- **World units and the projection (§6.3):** the sim works in **tiles** on the ground plane (48 px
  wide, as in Fort Frenzy), with y increasing down the screen. The market is 40 × 37.5 tiles. One
  `Camera` interface owns the oblique three-quarter projection with **ground factor 0.6**: a tile is
  48 px wide and 28.8 px deep on screen, and height above the ground (`z`, tiles) rises 48 px per tile.

```ts
interface Camera {
  readonly tilePx: number;        // 48
  readonly groundFactor: number;  // 0.6
  toScreen(p: Vec2, z?: number): Vec2;  // { x: x*48, y: y*48*0.6 − z*48 } (+ origin)
  toWorld(s: Vec2): Vec2;               // inverse on the ground plane (z = 0)
  depth(p: Vec2): number;               // y-sort key = the foot point's screen y
}
```

- **Layers** (back to front): `ground` (paving, stall floor strips, the guard view cones, a landed coin,
  the reveal rings) → `world` (one y-sorted list: characters, merchants, guards, stalls, the gate, the
  stocks) → `overlay` (bubbles, "!" bangs, starbursts, crowns, reveal name tags, the dev overlay) → the
  **DOM HUD** over the canvas (§12.7 for phones; TV: timer, round pill, room code, reveal cards,
  podium, title and lobby; `TvView`, §12.11). **Y-sort by foot point:** every world object sorts by
  `Camera.depth` of its foot point; ties break by entity id.
- **Stalls** are one world object each, sorted at their counter's front edge, drawn internally in the
  art's order (ART_NOTES): back + shelf → shelf items → merchant → counter → counter items → closed
  shade → frame. The merchant's screen y moves between the counter line and the shelf line (§6.21).
- **Rigs from tinted cut-out parts** (as in Fort Frenzy): `art/forum/rigs/<id>.json` for `citizen`,
  `merchant` and `guard` names each part per view (`front`, `side`, `back`), its pivot, parent and draw
  order; tintable parts (`--tunic`, `--mantle`, `--hair`, `--skin`, `--wrap`) are rasterized neutral
  and tinted from the character's `Outfit` at draw time. (TF1: each frame is split into runs of shapes sharing a tint variable, rasterized white and
  multiplied by the slot color; characters draw at 1.8 px per rig unit, 108 px tall.) **Clips are code** (`render/clips/*.ts`):
  keyframed part rotations and offsets per pose (walk, browse/reach, pickpocket, throw, point, hands-up,
  run, stocks; merchant glance in three stages, fetch, carry; guard patrol, jog, catch, march). Browse and
  reach share one clip, so stealing never looks different from browsing (§6.7, §6.21).
  (TF1-fix-1: a clip may carry `stages`, which draw the whole body or single parts with their children
  from another view or pose from a given time (`'turn'` = side from front/back, front from side), and
  `reorder`, which moves parts in the draw order. A glance is staged with them: wind-up turns the head
  alone, look turns the whole body, back returns the body and then the head; merchants and citizens
  (NPC glances, §6.8) share it. The guard's scutum is parented to his shield arm in every view. The
  occupied stocks are a `StocksInstance` drawn from `map/stocks-occupied-reference.svg` tinted with
  the occupant's outfit, not a rig pose (§6.13). Confetti bursts into single pieces from
  `effects/confetti/piece-<n>.svg`.)
  (TF1-fix-2: glances are aimed at the theft. `render/glance.ts` `planGlance(rig, facing, dir)` takes
  the glancer's body facing (`Facing4`: front, back, left, right, or the sim's facing in radians)
  and the world direction to the thief: the **wind-up** keeps the body and turns the head alone a
  quarter turn (a side head toward the thief's screen side on a front/back body, dead ahead/behind
  picks a seeded side; a front head on a side body, never the back of the head), the **look** turns
  body and head to the 4-view facing toward the thief (the same rule as `RigInstance.face`), and
  `resolveGlance(plan, outcome)` ends it: `caught` → the `point` clip of the look facing, `clear` →
  body and head turn back to the original facing, then the caller resumes. Each `GlanceStep` is a
  view, mirror, clip and duration; `playGlanceStep(rig, step)` applies one.)
  (TF1-fix-3, user C2: the wind-up is the tell, for merchants and NPCs alike: the wind-up
  (`glanceShoulder`, `glanceShoulderFlip`) freezes him for a beat, snaps the head over the shoulder
  on the target's side (a side head over a front/back body; over a side body a front head, or the
  side head turned back for a target behind him) and lifts the arm on that side; the look turns the
  whole body to face the target. Stage times are the balance values (`merchants.windupMs`/`lookMs`,
  `npcGlance.windupMs`/`lookMs`; `glanceTiming(rig)`). `GlancePlan.aim` (`GlanceAim`: target
  direction, screen angle, wind-up head view, lifted arm) aims the swoosh: `spawn('glanceSwoosh',
  head, {angle})` draws the delivered swoosh lines as an arc from the head toward the target
  (`render/swoosh.ts`). Merchant routine clips: `nod`, `callOut` (shouting and waving, front and
  side), `shelfCheck` (back view: lift an item and move it along the shelf) and `carry`; a rig's
  `holdItem(itemId)` draws an item icon at its `hand` point during the clip's `hold` windows.)
  (TF20: effect timing is in `render/timing.ts` and `render/swoosh.ts`. The directional swoosh sweeps
  once while the head snaps round, then one mark holds beside the head, pointing at the target, until
  the look. White line art (swoosh, speed lines, glint) is drawn over ink-tinted copies of itself, so
  it reads on the pale paving. `coinArc` is the pot of a catch: 8 coins, always, from thief to catcher.
  Speed lines follow guards on alert during a round, and every runner in the end-of-round rush, never
  a citizen during a round (§6.11). Under `prefers-reduced-motion` confetti, fireworks, the coin
  shower, trails and speed lines are dropped and the rest fades in place.)
- **Character scale:** about 1/10 of screen height (108 px): the 40 × 60 character viewBox (feet at
  20,55) draws at 2×.
- **The renderer reads only `WorldView`** (§12.3) and **TV events** (`ch: 'tv'`). It never sees a player
  id, a controller kind or a phone event, so it can't reveal a player during a round (§6.11). The
  reveal draws from a separate `RevealView` that exists only in the `handsUp` phase.
- **Performance target:** the full crowd (8 players + 32 NPCs, 10 merchants, 4 guards) at 60 fps on a
  2020-era laptop's integrated GPU; TF2 logs sim bench numbers, TF7 the frame rate.

### 12.3 Simulation

- **Loop:** fixed 60 Hz steps from `@pcg/game-kit` (`createFixedStep`), render interpolation with `lerp`.
  The host runs no steps while the TV tab is hidden (as in the other games). A debug-only
  `?timeScale=<n>` (TF7) runs `n` steps per frame slot for fast e2e rounds.
- **One deterministic sim per round** from `RoundStart` to the end of the round transition. The match
  (lobby, rules, round start, reveal sequencing, podium) is outside it, in `host/match/` (§12.11).

```ts
interface RoundStart {
  seed: number; round: number;               // round 1..3
  players: { id: PlayerId; side: Side }[];   // in join order; outfits come from the sim's own stream
  openStalls: StallId[];                     // the match's open set (§6.3, decided once per match)
  guards: number;                            // starting guards for this round (§6.12)
}
```

- **Entity model: ECS-lite** (Fort Frenzy §15.3): plain arrays per kind in `World` (`characters`,
  `merchants`, `guards`, `stalls`, `holds`, `coins`, `stocks`), pure system functions run in a fixed
  order. `EntityId` is an incrementing number never reused within a round; players' characters are
  created first (the opening shows only players anyway) and every later character, NPC or walk-on,
  takes the next id, so ids say nothing about who is a player.
- **A `Character`** (Fort Frenzy's `Unit` style) = body + `rig: 'citizen'` + `outfit` + `facing` +
  `gait` + `pose` + `activity` (free, browsing, holding a GRAB or PICKPOCKET, tossing, pointing,
  tipping, caught, marched, stocks, handsUp, entering, leaving) + **`control`**: `player | npc | takeover | walkOn`
  (§6.18). An NPC mind (`npc`) is present on NPCs and on every player character too, so takeover and
  walk-on drive the same character with NPC behavior. `Merchant`, `Guard`, `Stall`, `Hold` are their own
  kinds. A player's money and pack live in the **ledger** keyed by `Side`, not on the character (§9 prep).
- **Inputs and commands:** everything that changes the round enters at the start of a step as either a
  **`PlayerInput`** sample (`move`, `hold`, `catch`; §12.5) or a **`SimCommand`** (discrete phone
  events: grab, browse, dialog, buy, sell, toss, tip open/send/cancel; and lifecycle: join, disconnect,
  reconnect, leave). Commands carry the `PlayerId`; the sim maps it to a character.
- **Fixed step order** (`sim/systems.ts`, frozen; each subsystem exports `step(ctx: StepContext): void`):
  1. `input`: apply commands, sample inputs (staleness, rising/falling edges)
  2. `holds`: start, time, complete or cancel GRAB and PICKPOCKET holds (host-measured, §3)
  3. `npc`: NPC minds (wish list, state machine, steering goals, churn), takeover and walk-on minds
  4. `merchants`: attention, walk along the counter, glance wind-up and look, suspicion, dialog, fetch,
     bring forward, coin pick-up; merchant catches → alert
  5. `guards`: patrol, view cones and line of sight, spots, chase and escape, collect (tip), march to
     the stocks, reinforcements through the gate
  6. `pickpocket`: NPC victim glance wind-up and look; NPC catches → alert
  7. `distractions`: the handler list (coin toss first, §9 prep): throw, coin flight, nearest merchant
  8. `catches`: in-person Catch! (mid-steal + grace), guard catches on arrival, pots and payouts, stocks
  9. `economy`: stock and restock, pawnbroker rate of the moment, NPC buying, phone buy and sell
  10. `lifecycle`: NPC count within tolerance, walk-on hand-off, takeover, leave, phase changes
  11. `movement`: integrate velocities (gait speeds, guard alley slowdown), walkable bounds
  12. `separation`: soft separation over the spatial hash
  13. `timers`: hot hands, immunity, stocks countdowns, round timer
- **Determinism rules** (as in Fort Frenzy): timers are whole ticks (config ms → ticks at load); all
  randomness comes from seeded streams `rngStream(seed, label)` (labels: `outfits`, `stock`,
  `npc:<id>`, `churn`, `merchant:<stall>`, `pawn`, `loot`, `guards`, `glance:<id>`); no wall clock in the
  sim (lint); arrays iterate in id order and every sort breaks ties by id. A **state hash** (`fnv1a` over a
  canonical serialization of `World`) checks determinism in tests.
- **Luck rolls (§6.4):** one helper, `roll(rng, [min, max], skew) = min + (max − min) × r^skew`, rounded
  down where the result is money. Pickpocket rolls on success; each NPC rolls its sale rate at spawn;
  the pawnbroker re-rolls its rate every `pawn.rerollMs` from the round's `pawn` stream.
- **Navigation and line of sight:** `layout.ts` gives walkable polygons (the lanes, alleys and end
  passages) and blocker rectangles (stall footprints, the stocks, the closed gate). A small waypoint graph
  (lane centers, alley and passage mouths, entries, stall customer spots) plus steering gets NPCs around;
  guards follow the same graph on a patrol loop (upper lane → alley → lower lane → end passage). **Line of
  sight** is a segment test against the blocker rectangles; a view cone is range + half-angle + LOS.
  Every place a body can stand has a route, touching a stall included; `nav.findRoute` is `findPath` that
  returns null when there is none (TF2-fix-5). Two bodies passing in an alley turn aside and squeeze past
  each other in `separation` (`TUNING.alley`), players, NPCs and guards alike.
- **Holds (§3, §6.7, §6.8):** a hold is host state `{ id, kind, actor, target, startTick, endTick }`.
  GRAB starts when a `grab {stall, slot}` command arrives while the actor's `hold` bit is set; PICKPOCKET
  starts when the `hold` bit rises while the host's context for that phone is PICKPOCKET (the host picks
  the target behind the actor). Either completes at `endTick` if the bit is still set, and cancels when
  the bit clears, the actor moves or turns away, the target leaves reach, or (back shelf) the merchant
  returns. The host sends `holdStart` and `holdEnd` (§12.5); the phone's bar is an estimate.
  The machine API (`sim/holds/types.ts`, frozen at TF3) adds `armGrab` / `armPickpocket` (an arm waits
  `ARM_WAIT_MS` = 500 ms for the bit, then disarms), `caught` (the merchant, NPC and in-person catch
  hook) and `isHot`; arms and the hold-id counter live in `World.holdMachine`. An input that arrives
  exactly on a step boundary is seen the next step, so a hold completes iff the host receives the release
  at or after `endTick` (every grab and pickpocket time is a whole number of 60 Hz steps).
- **Hot hands, grace, immunity** are per-character tick stamps: `hotUntil` (start of any steal +
  `catch.hotMs`), `holdEndedAt` (for the in-person grace), `immuneUntil` (stocks release + immunity). Both
  windows are inclusive: mid-steal through 300 ms after the hold ends (false at 301 ms), hot through
  5 s after the start.
- **`SimEvent`s are tagged** `ch: 'tv'` or `ch: 'phone'` (`sim/events.ts`, append-only). The scene, the
  audio and the TV HUD consume **only `tv` events**, which carry entity ids and never a player id. `phone`
  events carry the `PlayerId` they're for and are routed privately by `host/net` (TF12). There is **no
  `tv` event for a successful grab, a successful pickpocket or a tip payout**: a grab only changes the
  stall's counter in `WorldView` (`stallChanged`, which identifies a stall, not a player; NPC purchases
  do the same).
- **Views:** `snapshot.ts` builds `WorldView` each frame for the renderer (`CharacterView` has no
  `playerId`, `isPlayer` or controller field: checked by a type test and an `Object.keys` allowlist),
  `RevealView` only in `handsUp`, and a debug-only `DebugView` (controllers, hot flags, NPC states) for
  the dev overlay behind `?debug=1`.
- **Crowd state (TF2, additive):** each mind carries its steering memory as `Npc.nav` (`NpcNav`: leg,
  waypoints, customer spot, wander angle, slow/glance, pause, still/stuck counters) and `World.crowd`
  (`CrowdState`) holds the churn bookkeeping, so the whole crowd is in `World` and hashes; both types
  live in `sim/npc/types.ts`. `npc.createMind(rng, content, open?)` limits the wish list to the open
  shops. The sim core entry is `createSim(roundStart, content?)` in `sim/world.ts`; the spatial hash and
  input edges are derived per world (`sim/derived.ts`), not stored in it. TF2 tuning the §7 sheet doesn't
  give (pauses, detour odds, queue gap, stand-still cap, player stick bands) is in `sim/tuning.ts`.
  TF2-fix-1 (additive): `NpcNav` also carries the shopper's `doubt`, its current `moment` (hesitate,
  reverse, retarget, stall slow/stop, alley wait/reroute), its heading drift, look-around state and alley
  wait/avoid state (`sim/npc/doubt.ts`, `sim/npc/alleys.ts`, rates in `TUNING.doubt` and `TUNING.alley`);
  `nav.findPath` takes an optional `avoid` rect; the planned count is `plannedNpcs(players, balance)`.
- **Merchants and stalls (TF8, additive):** `Merchant.desk?: MerchantDesk` (serving queue, served list,
  current `MerchantTask`: idle, serve with dialog, fetch get/bring/stow, show, away; the slot he left on
  the counter) and `StallSlot.stocked?` (the item a slot restocks and `putBack` restores), types in
  `sim/merchants/types.ts`; `MerchantsApi.callAway` takes an optional `AwayReason`. The merchants step
  stocks each open stall and creates its merchant on the first step (`initStalls`), restocks, and
  applies `browse`, `grab` and `dialog` commands. A shelf item left on the counter flips its slot to the
  counter row (`forward`) so the hold machine times it as a counter grab. The round's ledger reaches
  stall theft through `THEFT_HOOKS.ledger` (`sim/stalls/hooks.ts`, set by the host wiring); a Buy… from
  the dialog ends service through `endService` (TF13). TF8 tuning the §7 sheet doesn't give is in
  `sim/merchants/tuning.ts`.
- **Merchant rework (TF8-fix-1, additive; §11 #37):** `MerchantTask` gains `nod`, `wait`, `callOut`,
  `shelfCheck` (from/to shelf slot) and `refill` (phase `fetch` → `carry`, slot, item). The scene maps
  `Merchant.pose` to clips: `PoseId` gains `nod`, `callOut`, `shelfCheck` (with the existing
  `glanceWindup`/`glanceLook` → `merchant.glanceShoulder`, `fetch`, `carry`). The glance target is
  sim-internal (`Merchant.glance.at`); the scene gets only a ground position: optional `toward` on the
  `glanceWindup`/`glanceLook` tv events and `glanceToward(world, merchant)`. New tv event
  `merchantCallOut {by}` (merchant id only); new phone event `merchantReply {stall, line}` (the
  "just browsing" reply, lines in `content/merchantLines.ts`), with no tv event. Stock:
  `Stall.reserve?` (back stock per item, `stockReserve`, counts in `balance.stock.perItem`), refilled by
  the merchant (`refillFor`, `takeReserve`, `fillSlot`); `restock` is a kept no-op. Auto-browse:
  `Character.browseAt?` (the stall a phone-driven character browses by standing in its zone; zone sizes
  in `balance.merchants.browse`, rules in `sim/merchants/browse.ts`), `browsingStall(world, char)`, and
  the existing `stallView {stall | null}` phone events open and close the sheet; the `browse` command is a
  no-op. Calling out pulls NPCs through `callOutPull` (`sim/merchants/callOut.ts`), asked by the NPC
  brain's detour check. Idle-cycle weights and durations, the nod and the pull are in
  `balance.merchants`.
- **C4 redesign (TF0-fix-1, additive; §11 #39–#45):** citizen poses `coinLook` and `coinPickUp` (side view only, clips on the citizen rig); `Activity` `pickingUp {coin, stage: walk | look | bend, until, spot?}` and `NpcState` `pickingUp` (an NPC walks to the coin's side spot under `chasingCoin`, a player's Pick up under the `walk` stage, which stick input cancels); `Coin.source` (`toss` | `drop`), `Coin.spot` (the side spot) and `Coin.rolled` (NPCs that already rolled to claim it); `SimCommand` `pickUp {player}`; tv `coinDropped {coin, by, at}` (an NPC's own drop) and phone `pickedUp {coin, amount}`; a pick-up shows on the TV only as poses and the existing `coinPicked`, the same for NPCs and players. Merchants (`sim/merchants/types.ts`): `AwayReason` `commotion` and `restock`, the away task's `lookAt?`, `fetch.safeFor?` (the Ask about asker's one safe counter grab) `MerchantDesk.restockAt?` and `MerchantsApi.shelfOpenFor?(world, merchant, actor)` (the shelf for that actor: he is out, or serving someone else; the hold machine prefers it to `isAway`). Balance: `coins`, `merchants.frontArcDeg`/`askAboutMs`/`commotion`/`restock`, `npcGlance.frontArcDeg`/`bystanderChance`/`bystanderRange`; `toss.merchantRange` and `npcs.coinChaseChance` stay but are unused once the TF13 fix lands. No new step slot: claims, drops and pick-ups run in `distractions`, front-arc catches in `merchants` and `pickpocket`. TF13-fix-1 (additive): `NpcNav.coin?` (the coin an NPC is walking to claim or picking up; `chaseCoin(ctx, c, at, coin?)`, `endCoinErrand(c)`), `distractions` exports `pickableCoin`, `pickerOf`, `sideSpot`, `coinValue` and `COIN_TUNING` (`secondClaimChance`, §11 #46); `coins.abandonRange` is unused (the race, §11 #46).
- **Merchant C4 redesign (TF8-fix-2, additive; §11 #39, #43):** the merchants step catches by sight every step (a live grab at his stall in his front arc, or by the customer he attends, unless he serves another customer; never the Ask about safe hold) before his glance; rules and geometry in `sim/merchants/sight.ts` (`inFrontArc`, `attending`, `servingOther`, `shelfOpenFor`, the counter-end walk points `endOnLine`/`outFront`/`behindStall`, `behindCounter`, `crossesCounter`), which the stall view (`stalls.shelfOpen`) and the hold machine (`MerchantsApi.shelfOpenFor`) share. `MerchantTask` `fetch.until?` (the Ask about trip's end) and `MerchantDesk.safeHold?` (the asker's safe hold). `Merchant.spot` is `away` only while he is outside the space behind his counter, so every trip out (NPC call, commotion, restock) opens the shelf once he has walked round the counter end. Commotions (NPC THIEF!, merchant shout, caught thief) are read from world state (`sim/merchants/commotion.ts`); restock and commotion rolls use their own streams `restock:<stall>` and `commotion:<stall>`. Walk tuning (`endInset`, `behindShelf`) in `MERCHANT_TUNING`.
- **C4 second report (TF0-fix-2, additive; §11 #47):** balance `merchants.servingGlanceIntervalMs` (2–4 s: his glance interval toward the others at his counter while he serves another customer, in place of `glanceIntervalMs`; suspicion still multiplies the rate) and `merchants.awayGlanceIntervalMs` (2–4 s: while `spot` is `away`, a glance back at his stall with the usual `windupMs`/`lookMs`, first one interval after he leaves; a live grab at his stall when the look lands is a merchant catch). Ask about: `askAboutMs` now runs from the ask to the moment he turns back to face the counter (then he walks back); no safe grab, so `fetch.safeFor` and `MerchantDesk.safeHold` keep their names (frozen) but are unused once TF8-fix-4 lands, and the sight check covers a fetching merchant from the turn on.
- **C4 third pass (TF0-fix-3; §11 #48):** `balance.grab.baseMs` 500 → 1000 (every grab +500 ms; values, not names). `merchants.askAboutMs` is now a `Range` ([500, 3000]): the merchants system rolls each Ask about's turn-back from the round's seeded RNG when he starts the fetch (determinism kept) and stores it as the fetch's `until`; nothing else reads it except the bots, which can't know the rolled time. `grabMs(def, fromShelf, grab = balance.grab)` takes the grab rule as an optional third argument so the sim reads it from the `Content` it was given (the economy harness's overrides reach grab times).
- **C5 follow-up, turn warnings (TF0-fix-6, additive; §11 #51, #52):** no new balance key: the warnings use `merchants.windupMs` and `npcGlance.windupMs`/`lookMs`. *Merchant* (TF8-fix-7): `MerchantDesk.turn?` (`{ until, unseen }`) runs beside `Merchant.glance = { stage: 'windup', at: null }`, aimed at the middle of his counter's front, with the usual `glanceWindup` tv event; at `until` the glance clears with **no** `look` stage and he turns. While it runs he keeps his facing, and `seesThief`, the catch by sight and `StallView.watched` leave out the characters in `unseen` (one predicate in `sight.ts`, as now). `MerchantView` is unchanged: `glance` goes `windup` → `none`, and the scene then drops the glance and follows his facing instead of playing the settle back. *Shoppers* (TF14-fix-7): the existing `Npc.glance`, with `Glance.hold?` naming the hold it answers, so a bystander's look catches that hold though it isn't the victim. The turned body must never be drawn before the wind-up. Restock (#52): a due trip also needs an empty `MerchantDesk.queue`. TF8-fix-7 (additive): the away task's `saw?` (whom he saw as he left and still sees; `sight.ts` leaves out everyone else until he heads home) and `warned?` (his trip's one warning is spent); the timing rules are in `sim/merchants/turn.ts` (`due`, `startTurn`, `endTurn`), and the `closeCall` for a grab let go during a warning comes from the merchants step, because `lifecycle` matches a glance's target and a warning has none.
- **C5 easier stealing (TF0-fix-5, additive; §11 #49):** values per §7 plus `balance.pickpocket.watchedAfterMs` (300). `MerchantsApi.seesThief?(world, merchant, actor, content)`: does this merchant see `actor` now, for a start at his stall: the catch-by-sight test (`attending` or `inFrontArc`, minus the serving exemption, which ends at an Ask about turn-back) or his glance being in its `look` stage (anyone at his counter, as the look's catch). Pure and read-only, implemented by TF8-fix-6 from `sim/merchants/sight.ts` so the stall view, the catch and the hold machine share one rule. The hold machine (TF14-fix-4) asks it when it arms **and** when it begins a GRAB (`merchants.seesThief?.(…) ?? false`), and tests the victim's front arc (`pickpocket/arcs.ts` `inFrontArc`) for a PICKPOCKET; a refusal creates no hold, arm, game event, hot hands or catch grace; the thief's own phone alone gets a `holdEnd` `cancelled` with a fresh hold id and no `holdStart`, so its estimated bar drops to 0 (TF14-fix-4). The merchants step marks a stall view dirty when `seesThief` changes for a player at it. Phone side: §12.5, §12.6.
- **Disguise invariants** (tests, TF7, TF12, TF21): `WorldView` and every `tv` event are identical in
  shape for a player-controlled character and an NPC; `SfxCue` has no grab or pickpocket cue; player
  characters walk with NPC gait speeds below jog; outfits for players and NPCs come from one `assignOutfit`
  over one pool.

### 12.4 Data and config

- **TS data modules** typed with `satisfies` against `src/content/types.ts` (as in Fort Frenzy):
  - `balance.ts`: **every §7 value** plus the build's own tuning numbers (merchant glance wind-up and
    look, NPC purse range and personalities, gait speeds, guard speeds, cone range and angle, reaches,
    tip snapshot TTL, crowd steering weights, input staleness), each with a comment naming its §. Units:
    times in ms, distances in tiles, speeds in tiles/s, rates as fractions, money in denarii. Values are
    never frozen; the names are.
  - `items.ts`: the 34 starter items from `art/forum/items/items.json` (id, shop, name, value, weight,
    rarity, placement, icon path). `grabMs(item)` computes §6.5's rule from `balance.grab`; there is no
    stored grab time. A test checks every item against `items.json` and the §6.5 table.
  - `shops.ts`: the 10 shops (pawnbroker buys only), canopy color by brand token name (`theme.canopy.*`),
    stock rules (counter and shelf slots, §6.5 placement and fallback); how many of each item a stall
    has is `balance.stock.perItem` by rarity (rares never refill; no timed restock since §11 #37).
  - `layout.ts`: the one map (§6.3) as config, never constants in sim or render code: 10 stall slots in
    two rows (footprint, counter front, customer line, merchant counter and shelf lines, which lane it
    faces), two lanes, two alleys, two end passages, four lane entries (with a phone label such as "top
    left"), the top gate beside the center stall, the stocks with standing slots, walkable polygons,
    line-of-sight blockers and the guard patrol loop. Positions come from
    `art/forum/map/market-layout-reference.svg` (640 × 360, ×3 to screen pixels, then to tiles).
  - `index.ts`: the content bundle the sim and the phone-facing code import.
- **Outfits (§6.11):** an `Outfit` is `{ tunic, mantle }` (fabric token names, `theme.fabric.*`) plus
  `hair` and `skin` tone **indices**; the brand kit has no hair or skin palette, so the tone colors are a
  render table (TF1) and the sim only rolls indices (`balance.outfit`).
- **Open-stall rule (§6.3, settled):** once per match from the match seed: pawnbroker + jewelry + one of
  bakery/pottery, then the rest drawn at random from the remaining shops until `players + 4`, clamped
  6–10 (§11 #31). Fixed for the match, so mid-match joins never open stalls.

### 12.5 Network protocol

Relay envelope, rooms, tokens, reconnect and heartbeats are unchanged (relay SPEC §3). Game messages
ride in `send.data` and are defined in `src/shared/messages.ts` with runtime guards `isPhoneMsg` and
`isHostMsg`. Every message is a JSON object with a `t` tag; every frame stays far below the relay's
16 KB `maxPayloadBytes` (blob chunks are the largest, §12.6).

- **Room:** game ID `thieves-forum`, relay `maxPlayers` from `game.meta.ts` (8).
- **Handshake:** the phone sends `join { name, proto }` after every (re)connect. `proto` is
  `PROTOCOL_VERSION` (absent = the scaffold join screen, read as 1 until TF5 sends it); a mismatch
  gets `outdated { proto }` (an older phone reloads once; an older TV
  shows "Refresh the TV"). Otherwise the host answers `joined { name }` and then the phone's current
  `screen` plus its private state (`bag`, `outfit`, `context`, an open `stallView`), so a reconnect
  heals itself.
- **Input state (phone → host):** `input { x, y, bits }`: stick ints −100..100 with the dead zone
  applied on the phone, `bits` = `1 hold` (the main button is held) | `2 catch` (Catch! is down; the
  phone keeps it set for at least `CATCH_MIN_MS` so a tap spans a sample). Sent at 30 Hz while a control
  is touched, 5 Hz idle and on every bit change (`createInputSender` from `@pcg/controller-kit`). The
  host stamps each sample on receipt; older than `balance.net.inputStaleMs`, the stick reads zero, and
  the `hold` bit reads released after `balance.net.holdStaleMs`.
- **Discrete events (phone → host):** `browse` (main button tap: SELL opens the sell sheet, or the
  pawnbroker sheet; no BROWSE since §11 #37, the stall view opens by walking up), `grab { stall, slot }`
  (arms GRAB; the `hold` bit times it), `dialog { pick }` (`browsing` or `ask` with a shelf slot;
  `leave` is still accepted on the wire but ignored since TF12-fix-1), `buy { item }`, `sell { item,
  to }` (`to` is `'pawn'` or the buyer token from `sellSheet`), `toss { x, y }` (aim, or 0,0 = facing),
  `tipOpen`, `tipSend { target }`, `tipCancel`, `color { color }` and `ready { ready }` (lobby), `leader {
  action }` (`start`, `howToPlay`, `next`, `skip`, `playAgain`), `leave`, and `blobAck { blobId }`.
- **Screens (host → phone):** `screen { screen }` where the screen is tagged by `s`, one of `joining`, `lobby`, `rules`,
  `roundStart`, `play`, `handsUp`, `stocks`, `walkOn`, `matchEnd`, `waiting`, each with the data that
  screen shows. **Timers ride as `endsInMs`** and the phone sets its deadline on receipt (no clock
  handshake, as in Say Cheese).
- **Private events (host → phone, only to that player):** `stallView { view | null }`, `holdStart`,
  `holdEnd { result: complete | cancelled | caught }`, `toast`, `bag`, `outfit`, `context` (the main
  button's label, optional `watched` (TF0-fix-5: `main` is shown greyed because the victim sees you, §6.17;
  absent = usable), toss cooldown, whether Tip guard and Catch! are live), `dialog` (Buy… rows with price and
  weight, Ask about… rows), `merchantReply
  { stall, line }` (the answer to "Just browsing", TF12-fix-1), `sellSheet`, `pawnSheet`, `caught`,
  `tipSnapshot` (header + hit areas, §12.6), `tipResult`, and blob `chunk`s. The stall view opens and
  closes with `stallView` as the character enters and leaves a stall's browse zone (§6.6).
- **Hold correction (`src/shared/hold.ts`):** `holdStart { id, kind, durationMs, elapsedMs }` re-anchors
  the phone's estimate (`start = receipt − elapsedMs`); `holdEnd` ends it. `HoldEstimator` is the phone
  side: `press(now)`, `correct(event, now)`, `progress(now)` (0..1), `release(now)`.
- **Room events:** the host decides everything; a phone's private state never reaches another phone or
  the TV.
- **Host wiring (TF12):** each discrete message has one handler file in `host/net/handlers/`; each
  step's `phone` events go to that player only (`host/net/phone.ts`); a stall view goes out on open and
  again on every change of that stall, at most one resend per 100 ms per phone; a Catch! tap is latched
  until the next step samples it. Timers and hold durations on the wire are wall ms (sim ms ÷ the debug
  `timeScale`).

### 12.6 Viewer formats

`src/shared/viewer/types.ts` (no game imports; the platform's viewer rule, §2):

- **Stall view (state, not pixels):** `StallView { stall, canopy, title, counter[], shelf[] }`, each row
  of `{ slot, item, name, price, grabMs, rarity, state }` with `state` one of `free`, `takenByOther`,
  `tooHeavy`, `outOfReach` (the dimmed back shelf). Optional `StallView.watched` (TF0-fix-5, §11 #49): the
  merchant sees this player, so no GRAB can start; tile states are unchanged by it, and the phone greys
  GRAB and shows the banner except on a hold the host has started. Absent = not watched. `grabMs` already includes the reach penalty when the
  shelf is reachable. Sent when a player browses and again whenever that stall's contents or
  reachability change; `null` closes it (the player walked away).
- **Tip-off snapshot (one still frame, §6.13):** on `tipOpen` the TV renders the market once to an
  offscreen canvas at 960 × 540 and encodes a JPEG (quality from `balance.tip`, target ≤ 60 KB). The
  host records the hot set at that tick and sends `tipSnapshot { header, hits, endsInMs }`, then the
  image through blob transfer. `TipSnapshot { id, w, h, mime, bytes }`; `HitArea { targetId, x, y, w, h }`
  in snapshot pixels for every character but the tipper's own (`targetId` is opaque, mapped to an entity
  host-side). The snapshot expires after `balance.tip.snapshotTtlMs`.
- **Blob transfer (`src/shared/blob-transfer/`, from Say Cheese):** base64 `chunk { blobId, i, n, b64 }`
  with `CHUNK_B64_MAX = 12000` so every envelope stays under `RELAY_MAX_PAYLOAD = 16384`;
  `blobAck { blobId }` when all chunks arrived. Chunks may arrive in any order.

### 12.7 Controller app

- **Shell:** `@pcg/controller-kit`'s app shell (Wake Lock, full-screen button, overlays, landscape lock
  and rotate overlay), the scaffold's join screen, and a screen router driven by `screen` messages.
- **Play screen (§6.17):** floating joystick on the left; on the right the context main button (label
  from the host's `context`: SELL, PICKPOCKET or blank; an old host's BROWSE shows blank), Toss coin
  (cooldown ring), Tip guard and Catch!. Sheets (stall view, dialog, the merchant's reply, sell, pawn,
  pack, tip-off) open over the play screen and keep the joystick (except the tip-off, which disables
  it). The reply closes after `MERCHANT_REPLY_MS` (4 s, `controller/state.ts`) or on Close. Toasts use
  the kit's `showToast`; nothing flashes.
- **Holds:** the main button and item tiles drive the `hold` bit; the bar shows `HoldEstimator.progress`.
- **Dev mode** (`/play?dev=1`): `src/controller/dev.ts` with the kit's harness and a fake client that
  plays canned host messages for every screen (TF5).
- **Mode routing (TF0):** `src/host/main.ts` dispatches `?gallery=1` → `host/gallery/index.ts` (TF1),
  `?spike=tipoff` → `host/spike/index.ts` (TF4), `?ui=<screen>` → `host/ui/preview.ts` (TF6), else the
  game. `src/controller/main.ts` dispatches `?dev=1` → `controller/dev.ts` (TF5), `?spike=tipoff` →
  `controller/tipoff/spike.ts` (TF4), else the app. Each target exports `mount(root: HTMLElement): void`.
- **The phone is silent** (§6.20) and never imports Phaser or host code.

### 12.8 Audio

- **TV only, on `@pcg/audio-kit`** (PLATFORM decision #14): one AudioContext unlocked on the first gesture,
  `master` / `sfx` / `music` buses with volume and mute saved per game, per-cue volume, cap, variation and
  priority, ducking, pause, and a lazily loaded Tone.js music host. Nothing under `src/controller/**` or in
  the sim or match imports it or `tone` (lint).
- **Bank** `src/audio/sounds.ts`: exports `bank` (`SoundBankFile`: `sounds`, `tuning`, `notes`) in the kit's
  generated layout between its markers (`bankFile.ts`). ZzFX arrays, layered sounds and sequences; no
  `file` entries. Tuned in the sound lab, which finds the game by this path; sound values live here and in
  the songs, not in `balance.ts` (the §7 ambience rows stay there).
- **Songs** `src/audio/music/`: `index.ts` exports `songs` (`Song`: `forumLobby`, `forumRound`,
  `forumPodium`), each instrument group a named layer. They import `tone` types only. The music host plays
  **one song at a time**, so the crowd bed is a shared helper (`crowd.ts`; layers `rumble`, `murmur`,
  `chatter`) that the lobby and round songs build as extra layers, not a song of its own.
- **Engine:** `createSfx()` (`src/host/audio/`) wraps `createAudioEngine({ bank, storageKey:
  'pcg:audio:thieves-forum' })` and `createMusicHost`. `installUnlock` unlocks on the first gesture. The kit
  imports Tone.js only once unlocked, as its own chunk; if that fails, the effects still play.
- **`Sfx` interface** (`src/shared/sfx.ts`): `play(cue, opts?)` and `scene(name)`, with `noopSfx` for
  tests and phones. `SfxCue` is the §6.20 list (`coinClink`, `glanceSwoosh`, `thiefShout`,
  `guardWhistle`, `gateCreak`, `stocksClank`, `roundBell`, `revealPop`, `fanfare`, `firework`): **no grab
  or pickpocket cue exists**, so none can be played, and no bank id is one. One table maps each cue to its
  bank id. `opts.pan` passes through as the kit's `PlayOptions.pan` (added by TF19a). Cues fire only from
  `tv` events and the match's own TV moments (hands up, reveal cards, first place, firework bursts; no
  fireworks sound under `prefers-reduced-motion`).
- **One-shots** (`src/host/audio/ambience.ts`): the `amb_*` cues at random gaps (§7), random pan ±0.8, small
  pitch and volume variation, never the same one twice running, injectable `rng`. Their tuning is
  `bus: 'music'`, so one duck covers them, the bed and the music.
- **Ducking:** `engine.duck(8, 1000)` (dB, ms) under THIEF!, the whistle and catches; `duck(8, 1500)` under
  the fanfare.
- **Director** (`src/host/audio/director.ts`): picks the song from the TV phase, its only input.

  | TV phase | Song | Crowd bed | One-shots |
  | --- | --- | --- | --- |
  | Lobby | `forumLobby`, level `full` | faint | off |
  | How to play | `forumLobby`, level `lobby` (−12 dB) | faint | off |
  | Round start, play, hands up | `forumRound` | full | on |
  | Reveal, round transition | none (fade out over about 800 ms) | off | off |
  | Podium | `forumPodium`: intensity 0 until first place is shown, then 1 | off | off |

  `MusicHost.play` cuts the playing song dead, so each change is `stop(fadeMs)`, then `play` once the fade
  is over (dropped if the phase has moved on), always passing `intensity` and `level`, which the host
  otherwise keeps. A hidden tab calls `setPaused`.
- **Debug:** `__pcg.audio()` reports unlocked, the current song, intensity and the last cues played.

### 12.9 Testing

- **Headless sim:** `src/host/sim` and `src/host/match` run in Node under Vitest with no Phaser and no DOM.
- **Disguise invariants** (§12.3): the `CharacterView` type and key allowlist test (TF0), the scene
  consumes only `tv` events (TF7), no `tv` event or cue for grab success, pickpocket success or tip
  payout (TF12, TF14), and a full-match audit (TF21).
- **Latency tests** (TF3): a simulated link (delay, jitter, loss) between a fake phone and the host hold
  machine; holds complete, cancel and catch correctly, and the estimator's error stays within a frame
  budget after correction.
- **Seeded crowd run** (TF2): the same seed and inputs, run twice, give identical state hashes; the NPC
  count stays within tolerance; `scripts/crowd.ts` and `scripts/bench.ts` for numbers.
- **Economy harness** (TF17): seeded bots play whole matches headless (`scripts/economy.ts`) and report
  earnings per minute by action, which sets the §7 fees by the fee-setting rule.
- **Unit tests:** content (items vs `items.json` and §6.5, grab times, every §7 row in `balance.ts`, the
  placement rule, the layout), protocol guards, licenses (§12.10); each subsystem tests its own rules.
- **Audio:** the bank passes the kit's bank lint (`assertBankClean`, `@pcg/audio-kit/lint`), every `SfxCue`
  maps to a tuned cue, and the scheduler and director are tested with fakes (§12.8).
- **E2E (Playwright):** own relay on 8794 and Vite on 5178 (`package.json` `pcg.e2e`); `?timeScale=` and
  `window.__pcg` hooks run rounds fast. One spec file per milestone (`e2e/tf<N>-*.spec.ts`).

### 12.10 Assets and licensing

- **Art:** `art/forum/**` SVG sources are inputs and never edited (§6.21). TF1 adds `rigs/<id>.json` and
  `sprites.json` beside them and copies Fort Frenzy's atlas script to `scripts/build-atlases.ts`
  (`@resvg/resvg-js` + `maxrects-packer`, run with `tsx`): parts rasterized at 1× and 2×, packed into
  Phaser JSON atlases; output gitignored; a missing piece gets a dev-only shape and a `BUILD_PLAN.md` §8
  line.
- **Audio:** no asset files (§6.20), so nothing to list; `@pcg/audio-kit` carries the ZzFX and Tone.js
  license notices.
- **Licensing:** `assets/LICENSES.json` has one entry per file or pack (path glob or font family,
  source, author, license, commercial). `src/__tests__/licenses.test.ts` fails if any file under `art/`,
  or any font in `brand/head.html`, lacks an entry that allows commercial use. The art is
  `owned`; the fonts are OFL.

### 12.11 Contracts and decision log

**Frozen contracts** (headers say "Frozen at TF0"; additive changes only, each logged as
`- [TF#] contract+: …` in `BUILD_PLAN.md` §8 and reflected here):

| File | Holds |
| --- | --- |
| `src/shared/messages.ts` | `GAME_ID`, `PROTOCOL_VERSION`, phone → host input and events, host → phone screens and private events, guards; additive at TF12-fix-1: host → phone `merchantReply { stall, line }` (`browse` and the `leave` pick stay accepted, unused); additive at TF12-fix-2: `PriceRow.weight?` (the dialog's Buy… rows carry each item's pack weight, so the phone marks rows over the cap "Too heavy"); additive at TF16: `MatchStats` and the `matchEnd` screen's optional `stats` (the private "Your match" panel, §6.17); additive at TF0-fix-1 (C4): phone → host `pickUp`, `MainAction` `pickUp`; additive at TF0-fix-5 (C5): host → phone `context.watched?` |
| `src/shared/hold.ts` | `HoldKind`, `holdStart` / `holdEnd`, `HoldEstimator` |
| `src/shared/viewer/types.ts`, `src/shared/blob-transfer/types.ts` | `StallView`, `TipSnapshot`, `HitArea`; `Chunk`, `Ack`, limits; additive at TF0-fix-5 (C5): `StallView.watched?` |
| `src/shared/sfx.ts` | `SfxCue`, `Sfx`, `noopSfx` (`src/shared/audio/types.ts`, `AudioMap`, is retired by TF19, §11 #50: the bank file and `Song` types of `@pcg/audio-kit` replace it) |
| `src/content/types.ts` | items, shops, rarity, balance, layout; additive at TF9-fix-1: `guards.escortSpeed`; additive at TF0-fix-1 (C4): `coins`, `merchants.frontArcDeg`/`askAboutMs`/`commotion`/`restock`, `npcGlance.frontArcDeg`/`bystanderChance`/`bystanderRange`; additive at TF0-fix-2 (C4 second report): `merchants.servingGlanceIntervalMs`, `merchants.awayGlanceIntervalMs`; TF0-fix-3 (C4 third pass): `merchants.askAboutMs` becomes a `Range` (same name, rolled per ask); `grabMs(def, fromShelf, grab?)` takes an optional grab rule (additive); additive at TF0-fix-5 (C5): `pickpocket.watchedAfterMs` |
| `src/host/sim/types.ts`, `snapshot.ts`, `events.ts`, `systems.ts` | `World` and its entities, `PlayerInput`, `SimCommand`, `RoundStart`; `WorldView`, `RevealView`, `DebugView`; `SimEvent`; the step order and `StepContext`; additive at TF12-fix-1: `MerchantView.glanceToward?` (the glance's aim point, a ground position, never an id); additive at TF14: phone `SimEvent`s `pickpocketFailed`, `closeCall {cause}`, `tipPaid {tip, fee, landed}` (match stats; no `tv` event), and `movement.ts` `POSE_OVERRIDES` (systems that own a pose register a `(c) => PoseId \| null`); additive at TF16: `World.lifecycle?` (`LifecycleState` in `sim/lifecycle/types.ts`: walk-ons, leavers, the transition rush); additive at TF0-fix-1 (C4): `PoseId` `coinLook`/`coinPickUp`, `Activity` `pickingUp`, `NpcState` `pickingUp`, `Coin.source`/`spot`/`rolled`, `SimCommand` `pickUp`, tv `coinDropped`, phone `pickedUp`; additive at TF0-fix-6 (C5 follow-up): `Glance.hold?` |
| `src/host/sim/<subsystem>/{index,types}.ts` | each subsystem's step and API (`raiseAlert`, the ledger keyed by `Side` (additive at TF10: `settleCatch`, `chargeWrongGrab`, `chargeTipFee`, `roundHauls`, optional `createLedger(packCapacity)`), the distraction handler list, `assignOutfit`, …); additive at TF0-fix-1 (C4): merchants `AwayReason` `commotion`/`restock`, away `lookAt?`, `fetch.safeFor?`, `MerchantDesk.restockAt?`, `MerchantsApi.shelfOpenFor?`; additive at TF14-fix-3 (C4): `pickpocket/index.ts` exports `inFrontArc` (citizen front arc, `npcGlance.frontArcDeg`) beside `isBehind`, both from `pickpocket/arcs.ts`; additive at TF8-fix-2: merchants `fetch.until?`, `MerchantDesk.safeHold?`, the `sight.ts`/`commotion.ts` exports, stalls `shelfOpen`; additive at TF0-fix-5 (C5): `MerchantsApi.seesThief?`; additive at TF0-fix-6 (C5 follow-up): `MerchantDesk.turn?` (`MerchantTurn`) |
| `src/host/match/types.ts`, `src/host/ui/types.ts` | `MatchPhase`, `Side`, `MatchState`, `RoundResult`; `TvView`; additive at TF6: `TvControl`, `TvAnchors`; additive at TF18: `TvPodiumRow.outfit?` (last-round outfit for the podium character, §6.15); additive at TF16: `MatchPlayer.outfit?` (last-round outfit, filled into `TvPodiumRow.outfit` at the podium) |
| Mode entries (`host/{gallery,spike}/index.ts`, `host/ui/preview.ts`, `controller/dev.ts`, `controller/tipoff/spike.ts`) | `mount(root)` |
| `src/host/scene/rules/types.ts` (TF15-fix-1) | `RulesScript` (actors with position tracks and step cues, stalls, props, effect and coin cues, guard cones, labels, the phone-controls timeline `ControlsState`), `BOX_W` × `BOX_H`; pure, no Phaser; plus `src/content/rules.ts` `RulesCopy.controls` (replaces `art`); debug: `window.__pcgRules`, `?rulesT=`, `data-rules-*` on the card slot |
| `src/host/render/types.ts` (TF1) | rig JSON (`RigDef`, parts as SVG `id` groups, viewer-relative names, hidden parts), `Clip` (with `pose`, `groups`, `<clip>@<view>` variants; additive at TF1-fix-1: `stages` (`ClipStage`, `ViewRef`, `PartRef`) and `reorder`), `sprites.json`, `AssetManifest` / `FrameMeta` (raster `layers` per tint slot), `Camera`, `RigInstance`, `StallInstance`, `EffectSpawner`; additive at TF1-fix-1: `StocksInstance`; TF20: `EffectOptions.angle` also aims `speedLines`, and `coinArc` (same signature) draws the pot's coin shower |

| `src/host/net/types.ts` + `net/handlers/*.ts`, `net/context/*.ts` (TF12) | the host message-handler registry: `MessageHandler` (one default-exported file per discrete phone message, found with `import.meta.glob`), `HandlerCtx` (queue a `SimCommand`, feed the match, send to one phone, resync a phone), `ContextProvider` (one file per main-button action, `MAIN_PRIORITY` BROWSE > SELL > PICKPOCKET); additive at TF12: `snapshot.ts` re-exports `TvEvent` so the scene reads TV events beside `WorldView`; TF12-fix-1 removed `handlers/browse.ts` and `context/browse.ts` (auto-browse; `MAIN_PRIORITY` keeps the `browse` name, unused; TF13 adds the SELL tap's handler); additive at TF14: `handlers/{tipOpen,tipSend,tipCancel,blobAck}.ts`, `context/pickpocket.ts`, and `snapshot.ts` (`TIP_SNAPSHOT.capture`, set by the TV entry; sheet `targetId`s numbered in screen order); additive at TF16: `handlers/leave.ts` (Leave game) and `net/session.ts` (walk-on, takeover and reclaim commands, late-rejoin aliasing by player key); additive at TF0-fix-5 (C5): `ContextProvider.watched?` and `registry.ts` `mainContext` (`{ main, watched }`) |

Later freezes: the renderer API and asset manifest (TF1), the hold machine and blob-transfer APIs (TF3,
TF4), the host handler registry (TF12). Tuning values in `src/content/` are never frozen.

| # | Date | Decision | Choice | Why |
|---|---|---|---|---|
| 1 | 2026-11-25 | Shared code | Copy Fort Frenzy's rig/atlas/sim helpers and Say Cheese's blob transfer into extraction-ready folders; no package changes | User decision; each extraction is a post-v1 PR migrating both games |
| 2 | 2026-11-25 | World units | Tiles on the ground plane, 48 px wide, ground factor 0.6, one `Camera` | Fort Frenzy's projection and numbers carry over unchanged |
| 3 | 2026-11-25 | Entity model | ECS-lite arrays, pure systems in a fixed 13-step order | As Fort Frenzy; trivial to hash and test headless |
| 4 | 2026-11-25 | Sim scope | One deterministic sim per round from `RoundStart`; match flow outside it | Rounds are independent (fresh purse, outfits); smaller state |
| 5 | 2026-11-25 | Disguise by construction | `WorldView` has no player field; events tagged `tv` / `phone`; the scene, HUD and audio read only `tv` | The invariant becomes a type and a tag the tests check |
| 6 | 2026-11-25 | Holds | Host-measured from the `hold` bit; GRAB armed by a discrete `grab {stall, slot}`; PICKPOCKET target picked by the host | §3 "measured on the host"; a grab names an item, a pickpocket names nobody |
| 7 | 2026-11-25 | Hold estimate | `holdStart` carries `elapsedMs`; the phone re-anchors on receipt | Corrects for latency without a clock handshake |
| 8 | 2026-11-25 | Timers on phones | Screens carry `endsInMs`; deadline set on receipt | Say Cheese decision; no clock sync |
| 9 | 2026-11-25 | Input | `input {x, y, bits}` (hold, catch) at 30 Hz while touched, 5 Hz idle, on every bit change | Pure input state (PLATFORM §2); Catch! held ≥ `CATCH_MIN_MS` so a tap spans a sample |
| 10 | 2026-11-25 | Main button context | Host sends `context` (label, cooldowns) per phone | Only the host knows who is behind whom or beside which stall |
| 11 | 2026-11-25 | Private views | Stall view as state; tip-off as one JPEG via blob transfer with hit areas | The platform viewer rule (§2); a still frame keeps traffic small |
| 12 | 2026-11-25 | Tip snapshot | 960 × 540 JPEG, overlay excludes the tipper, TTL 20 s, hot set recorded at the snapshot tick | §6.13's two judging moments; a forgotten sheet can't land a late tip |
| 13 | 2026-11-25 | Ledger | Money and pack keyed by `Side` (`{kind: 'player', id}` in v1) | §9 pairs-mode prep |
| 14 | 2026-11-25 | Distractions | A handler list, coin toss first | §9 noisy-distraction prep |
| 15 | 2026-11-25 | Outfits | One `assignOutfit(rng, pool)` callable mid-round; hair and skin as tone indices | §9 outfit-stall prep; the brand kit has no hair or skin palette |
| 16 | 2026-11-25 | Config | TS data with `satisfies`; items, shops, layout and audio map are data | §6.5 and §9: more items and maps are content |
| 17 | 2026-11-25 | Open stalls | Pawnbroker + jewelry + bakery or pottery, then random to players + 2 (5–10), once per match (players + 4, 6–10 since §11 #31) | Spans the value range (§6.3); joins never reopen stalls |
| 18 | 2026-11-25 | Stocks | Several standing slots | Two catches within 20 s are likely with 8 players |
| 19 | 2026-11-25 | Catches | In-person: mid-steal + 300 ms grace; tip-offs: hot hands 5 s | §6.13 as written |
| 20 | 2026-11-25 | Takeover | A disconnected player's character stays catchable and robbable; the reveal includes them | Behaving differently would expose them |
| 21 | 2026-11-25 | Audio | Web Audio module in `shared/audio/`, `AudioMap` config, `SfxCue` without grab or pickpocket cues | §6.20; a missing cue can't be played by mistake |
| 22 | 2026-11-25 | Testing | Headless sim, disguise invariants, latency simulator, seeded crowd, economy harness, e2e with `?timeScale=` | Risks first: the crowd, holds under latency, the snapshot |
| 23 | 2026-11-25 | e2e speed | `?timeScale=` on the host (debug only); holds driven through `__pcg` hooks in e2e | Real-time holds on a phone page would be flaky |
| 24 | 2026-12-23, 2026-12-24 | Audio on `@pcg/audio-kit` | ZzFX bank in `src/audio/sounds.ts`, Tone.js songs in `src/audio/music/`, no audio files; replaces #21's module and `AudioMap` (and #16's audio map), keeps its cue list; adds `pan` to the kit | User decisions (§11 #50); one shared engine, tuned by ear in the sound lab |
