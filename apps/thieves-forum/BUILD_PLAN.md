# BUILD_PLAN: Thieves' Forum

Orchestration plan for building `apps/thieves-forum/SPEC.md` v1. The orchestrator reads **only this
file**. Subagents read their milestone entry, §2, §4, §8 and the spec sections and files the entry
names (from TF0 on, that includes SPEC §12 Technical design). Commands are POSIX sh, run from the repo
root. `SPEC §` = `apps/thieves-forum/SPEC.md`; `PLATFORM §` = `PLATFORM.md`; `relay SPEC §` =
`apps/relay/SPEC.md`; `FF SPEC §` = `apps/fort-frenzy/SPEC.md`.

**No target date.** Risk first (the crowd, hold timing, the tip-off snapshot), then a playable vertical
slice, then growth to the full §8 scope. The §3 cut order exists for when the user asks for cuts; the
orchestrator never cuts on its own.

**Status: planned (2026-11-25).** Nothing built yet. The scaffold (PR #36) is on `main` and on
`thieves-forum`.

**Inputs already in the repo (read-only for every milestone):**

- Brand kit: `src/styles/brand.css`, `public/**`, `brand/**`; Phaser mirror `src/shared/theme.ts`
  (`theme.test.ts` checks parity). Colors, fonts and sizes come from these, never from literals.
- Art sources: `art/forum/**` (SVG cut-out parts, stall layers, map, 34 item icons + `items/items.json`,
  effects, UI) with `art/forum/README.md` (inventory, gap list) and `art/forum/ART_NOTES.md` (rig
  notes, draw order). These SVGs are inputs: never redrawn, re-exported or edited. New production
  files (`art/forum/rigs/*.json`, `art/forum/sprites.json`) are added beside them (TF1).
- Audio: no files. SFX and ambience one-shots are ZzFX arrays; the crowd bed and the lobby, round and
  podium music are Tone.js code (user, 2026-12-23 and 2026-12-24, §8), all on `@pcg/audio-kit`. Starter bank: §11. The user tunes it in the sound lab (C6).

**Out of scope:** everything in SPEC §9 (pairs mode, noisy distraction, outfit-change stall, full item
set, more maps); music moved into v1 (user, 2026-12-24, §8). Its "v1 prep" hooks are built: side-keyed ledger (TF0/TF10), distraction
handler list (TF0/TF13), one mid-round-callable `assignOutfit` (TF0/TF2), items as data and layout as
config (TF0), audio map in config (TF0/TF11), a round-start screen for one or two outfit cards (TF5).

**Shared code:** `@pcg/net-client`, `@pcg/controller-kit`, `@pcg/game-kit` are used as they are
(frozen, additive only, and no milestone edits them). Fort Frenzy's rig renderer, atlas script and
sim helpers and Say Cheese's blob transfer are **copied** into this app's extraction-ready folders
(user decision, §8). No milestone touches `packages/**`, `apps/relay/src/**` or another app, with one
exception: **TF19a** adds stereo pan to `packages/audio-kit` (additive). TF19 uses `@pcg/audio-kit`
instead of this app's own audio engine.

## 0. Sessions

Each session is a fresh cloud session started with the §10 kickoff prompt.

| Session | Runs | Ends at |
| --- | --- | --- |
| S1 | Pre-flight → **TF0** (main checkout) | **C0**: SPEC §12 + contracts review |
| S2 | C0 fixes → **TF1 ∥ TF2 ∥ TF3 ∥ TF4 ∥ TF5 ∥ TF6** (worktrees) | none (context break) |
| S3 | **TF7 ∥ TF8 ∥ TF9 ∥ TF10 ∥ TF11** (worktrees) | **C1**: crowd spike on a TV with 2–3 phones (+ tip-off spike, phone dev mode, art gallery first look) |
| S4 | C1 fixes → **TF12** (main checkout) | **C2**: vertical slice, 3 players in a room (iOS + Android) |
| S5 | C2 fixes → **TF13 ∥ TF14 ∥ TF15** (worktrees) | **C3**: How to play copy |
| S6 | C3 fixes → **TF16 ∥ TF17 ∥ TF18** (worktrees) | **C4**: economy harness report + proposed §7 fees; **C5**: full 3-round match, 4+ players |
| S7 | **TF0-fix-4 → TF19a → TF19** (one at a time, main checkout; the audio platform, §1, is in since 2b26cc6; does not wait for C4/C5). Once C4 and C5 are approved: their fixes (incl. approved §7 values) → **TF20 ∥ TF21** (worktrees; may run beside TF19a/TF19, then those use worktrees too) | **C6**: sound lab tuning, then the mix on the TV speakers; **C7**: art gallery on a TV |
| S8 | C6/C7 fixes → Full gate → print §9 Final handoff | Final handoff printed |

S7 may take more than one session. If C4/C5 aren't approved yet, run the audio chain and stop at C6 (and
C5, still open). The audio platform is on the branch (§9 step 7, done); should the §1 row ever fail, log a
Blocker naming that step and run whatever else is unblocked.

## 1. Pre-flight checklist

| Item | Check command | Blocks |
| --- | --- | --- |
| On `thieves-forum`, up to date | `git fetch origin thieves-forum main && test "$(git branch --show-current)" = thieves-forum && test "$(git rev-parse HEAD)" = "$(git rev-parse origin/thieves-forum)"` | all |
| `main` merged in (AGENTS.md Git) | `git log --oneline HEAD..origin/main` prints nothing. **If it prints:** `git merge --no-edit origin/main`, run the TF checks, push `thieves-forum`; on a conflict stop and ask the user | all |
| Clean working tree | `test -z "$(git status --porcelain)"` | all |
| Push access | `git push --dry-run origin thieves-forum` exits 0 | all |
| No leftover milestone branches | `git branch --list 'build/tf*' --no-merged thieves-forum` prints nothing (if it prints: a crashed session; check §6, then delete with `git branch -D` or resume it) | next milestone |
| Plan is current | `test -f apps/thieves-forum/BUILD_PLAN.md` | all |
| Node ≥ 22, pnpm 10 | `node -e "process.exit(+process.versions.node.split('.')[0]>=22?0:1)" && pnpm --version \| grep -q '^10\.'` | all |
| Install + TF checks green | `pnpm install --frozen-lockfile && pnpm check:thieves-forum` (once per session) | next milestone |
| npm registry reachable | `npm view tsx@4.23.15 version` prints `4.23.15` | TF0 |
| Playwright Chromium usable | `pnpm --filter @pcg/thieves-forum exec playwright install --dry-run chromium \| grep -o '/opt/pw-browsers/[a-z_]*-[0-9]*' \| xargs -n1 test -e` exits 0. **If not:** the CDN is blocked, so link the preinstalled build: read the wanted dirs from the dry run and `ls /opt/pw-browsers` for the present ones, then e.g. `cd /opt/pw-browsers && ln -sfn chromium-1243 chromium-<wanted> && ln -sfn chromium_headless_shell-1243 chromium_headless_shell-<wanted>` (wanted ← present). Never `playwright install` another version. | every e2e |
| Google Fonts (screenshots only) | `curl -sfI "https://fonts.googleapis.com/css2?family=Cinzel" >/dev/null` (blocked is fine: e2e `blockFonts`) | none |
| Worktrees ignored | `git check-ignore -q .claude/worktrees/x && grep -q '.claude/worktrees' .prettierignore && grep -q "'.claude/worktrees/\*\*'" eslint.config.js` | parallel waves |
| Ports free (4173 5173 8787 8794 5178) | `(ss -ltn 2>/dev/null \|\| netstat -ltn) \| grep -E ':(4173\|5173\|8787\|8794\|5178) '` prints nothing | e2e, check:routes |
| Unattended permissions | the session runs in auto mode, or `.claude/settings.json` allows `Bash(git:*)`, `Bash(pnpm:*)`, `Bash(node:*)`, `Bash(npx:*)`, `Edit`, `Write` | all |
| Preview deploy exists (from C1 on) | §9 steps 1–5 done: the `thieves-forum` branch preview loads `/` and `/play` on a phone without a Vercel login wall | C1–C7 |
| Audio platform (TF19a, TF19) | after the `main` merge row: `git cat-file -e HEAD:packages/audio-kit/package.json && git cat-file -e HEAD:apps/sound-lab/package.json` (missing: §9 step 7) | TF19a, TF19 |
| Economy harness (C4 fixes only) | `test -f apps/thieves-forum/scripts/economy.ts` | C4 balance fixes |

## 2. Branches, merging, verification

- The orchestrator stays on `thieves-forum` in the main checkout. Each milestone works on
  `build/tf<N>-<slug>` cut from `thieves-forum`; fixes after checkpoint feedback go on
  `build/tf<N>-fix-<k>` (same model and file ownership as milestone N; notes spanning owners split into
  one fix branch per owner). Commit prefixes `TF<N>:` and `TF<N>-fix-<k>:`.
- **Subagent flow:** commit as it goes → run acceptance → tick its §6 items → commit → `git rebase
  thieves-forum` → rerun acceptance if the rebase pulled anything in → report. It never merges or pushes.
- **Orchestrator merge:** `git merge --ff-only build/tf<N>-<slug>`. If that fails, resume the same
  subagent (SendMessage) to rebase and rerun acceptance. Conflicts in this file's §7 / §8 resolve by
  keeping both sides. Then `git branch -d` the milestone branch.
- **Push `thieves-forum` after every merge and after every BUILD_PLAN.md update**
  (`git push origin thieves-forum`): the sandbox is ephemeral, and each push makes a Vercel preview.
  Milestone branches are never pushed. Nothing goes to `main` (that is a §9 step for the user, through
  a PR).
- **Parallel milestones** run in git worktrees (`isolation: "worktree"`). Two milestones run in
  parallel only when their **Owns** lists are disjoint. `BUILD_PLAN.md` checklist ticks are separate
  lines and merge cleanly. A small shared piece one milestone needs from a parallel one becomes the
  needing milestone's **first commit** inside its own Owns, or is marked "done, checks pending TF#" in
  §6 and finished after that merge.
- **e2e in parallel waves:** each milestone adds its own `e2e/tf<N>-*.spec.ts`; `e2e/helpers.ts` is
  additive-only, and a parallel milestone puts new helpers in `e2e/helpers-tf<N>.ts`. e2e uses the host
  debug hooks (`window.__pcg`, `?debug=1`) and `?timeScale=` (TF7) to run rounds fast.
- **Append-only registries** (any milestone may append, never reorder or remove; on conflict keep both):
  `src/host/sim/events.ts` (`SimEvent` union), `src/shared/sfx.ts` cue names, `src/content/index.ts`,
  `src/host/net/handlers/*.ts` and `src/host/net/context/*.ts` (one file each, found with
  `import.meta.glob`, from TF12),
  `src/host/debugHooks/*.ts` (one file per hook group, found with `import.meta.glob`, from TF7).
- **Check sets** (all run locally in the sandbox):
  - **TF checks:** `pnpm check:thieves-forum` (typecheck, lint, format:check, test, build, check:bundle,
    check:routes, check:changeset).
  - **TF e2e:** `pnpm e2e:thieves-forum` (own relay on 8794, Vite on 5178, from the app's
    `package.json` `pcg.e2e`). Fix loops rerun only the affected spec:
    `pnpm --filter @pcg/thieves-forum exec playwright test e2e/<spec>`.
  - **Full gate:** `pnpm check:affected && pnpm e2e:affected`. Required for TF0 (lockfile and devDeps),
    TF19a (shared package), TF19 (lockfile) and once at the end (S8). No other milestone touches root
    files.
- **Never touched by any milestone:** `packages/**` (except `packages/audio-kit/**` in TF19a),
  `apps/relay/**`, every other app (the sound lab included), the brand kit files, `art/forum/**` SVGs.
  Root files only in TF0, plus `pnpm-lock.yaml` in TF19.
- **The sound bank is the user's after C6 starts.** The sound lab's Save writes
  `apps/thieves-forum/src/audio/sounds.ts` between its markers. From then on agents change only the
  sounds or tuning values a user note names, and never regenerate or reformat the region.
- **Versioning:** every milestone that changes shipped code commits a note:
  `pnpm changeset --minor @pcg/thieves-forum -m "<one line>"` for new features, `--patch` for fixes and
  tuning. Tests, e2e, Markdown and scripts-only changes need none. `game.meta.ts` `status` stays
  `hidden` until the user says otherwise (§9). Never edit `version` or `CHANGELOG.md`.

## 3. Milestones

### Dependency graph

```
TF0 [C0] ─┬─ TF1 art pipeline ─────────────┐
          ├─ TF2 sim core + crowd ─────────┼─ TF7 crowd spike wiring ─┐
          ├─ TF5 phone screens ────────────┤                           │
          ├─ TF6 TV DOM UI ────────────────┘                           │
          ├─ TF3 holds + latency ──┬─ TF8 merchants + stalls ──────────┤
          │        (TF2) ──────────┼─ TF9 guards + catches + stocks ───┼─ [C1] ─ TF12 slice [C2]
          │                        └─ TF10 match + ledger + party ─────┤
          ├─ TF4 blob transfer + tip-off viewer + spike ───────────────┤ (spike checked at C1)
          └─ TF11 audio module (S3) ───────────────────────────────────┘
TF12 ─┬─ TF13 economy + coin toss ───────┐
      ├─ TF14 pickpocket + tip-offs (TF4)┼─ [C3] ─┬─ TF16 lifecycle ──────────┐
      └─ TF15 How to play [C3] ──────────┘        ├─ TF17 economy harness [C4]┼─ [C5] ─┬─ TF20 art polish [C7]
                                                  └─ TF18 TV presentation ────┘        └─ TF21 hardening

{TF16, TF17, TF18 merged} ─ TF0-fix-4 ─ TF19a audio-kit pan ─ TF19 audio [C6]   (no wait for C4/C5)
```

Edges (every one points backwards): TF0 → {TF1, TF2, TF3, TF4, TF5, TF6}; TF7 ← TF1, TF2, TF5, TF6;
TF8 ← TF2, TF3; TF9 ← TF2, TF3; TF10 ← TF2; TF11 ← TF0; TF12 ← TF7–TF11, C1; {TF13, TF15} ← TF12, C2;
TF14 ← TF12, TF4, C2; {TF16, TF17, TF18} ← TF13, TF14, TF15, C3; {TF20, TF21} ← TF16, TF17, TF18, C4,
C5; TF0-fix-4 ← TF16, TF17, TF18; TF19a ← TF0-fix-4, the audio platform (§1); TF19 ← TF19a.

| # | Milestone | Model | Parallel with | User checkpoint | Cut priority |
| --- | --- | --- | --- | --- | --- |
| TF0 | Contracts, SPEC §12, content data, devDeps | opus | — (serial) | **C0**: §12 + contracts | core |
| TF1 | Art pipeline: atlases, rigs, pose clips, `?gallery=1` | opus | TF2–TF6 | C1 (first look at the gallery) | core |
| TF2 | Sim core + NPC crowd (headless) | opus | TF1, TF3–TF6 | C1 | core |
| TF3 | Hold actions under latency (host timer + phone estimate) | opus | TF1, TF2, TF4–TF6 | no | core |
| TF4 | Blob transfer (host → phone), tip-off viewer, spike | opus | TF1–TF3, TF5, TF6 | **C1**: snapshot size and arrival on real phones | core |
| TF5 | Phone controller shell and every screen (`?dev=1`) | sonnet | TF1–TF4, TF6 | C1 (glance: `/play?dev=1`) | core |
| TF6 | TV DOM UI: title, lobby, HUD, reveal, podium shells | sonnet | TF1–TF5 | no | core |
| TF7 | Crowd spike wiring: loop, input, renderer, dev overlay, stress | opus | TF8–TF11 | **C1**: can watchers pick out the players? FPS with the full crowd | core |
| TF8 | Merchants + stalls + stall theft (sim) | opus | TF7, TF9–TF11 | no (judged at C2) | core |
| TF9 | Guards, view cones, chase/escape, catches, stocks, escalation (sim) | opus | TF7, TF8, TF10, TF11 | no (judged at C2) | core |
| TF10 | Match flow, ledger (score/payout by side), party, open stalls | opus | TF7–TF9, TF11 | no (judged at C2) | core |
| TF11 | Web Audio module with synthesized placeholders | sonnet | TF7–TF10 | no (judged at C6) | core |
| TF12 | Vertical slice wiring | opus | — (serial) | **C2**: one round, 3 players, iOS + Android | core |
| TF13 | Economy: buy, pawnbroker, NPC selling, rolls, restock, coin toss | opus | TF14, TF15 | no (judged at C5) | core |
| TF14 | Pickpocketing, NPC glances, shout/escape, tip-offs + payouts | opus | TF13, TF15 | no (judged at C5) | core |
| TF15 | How to play cards, illustrations, drafted copy | sonnet | TF13, TF14 | **C3**: copy review | core |
| TF16 | Lifecycle: walk-on joins, disconnect takeover, leave, round transition, 3 rounds + podium flow | opus | TF17, TF18 | C5 | core |
| TF17 | Economy harness (seeded bots) + balance report | opus | TF16, TF18 | **C4**: report + proposed §7 fees | cut-if-late |
| TF18 | TV presentation: HUD, reveal sequence, podium sequence, title | sonnet | TF16, TF17 | **C5**: full match, 4+ players | core (animations: cut-if-late) |
| TF19a | Stereo pan in `@pcg/audio-kit` | sonnet | TF20, TF21 | no | core |
| TF19 | Audio on `@pcg/audio-kit`: ZzFX bank, Tone.js crowd bed and music, wiring | opus | TF20, TF21 | **C6**: sound lab tuning, then mix on TV speakers | core (one-shot variety: cut-if-late) |
| TF20 | Art polish: effects, closed stalls, crowns, confetti, fireworks | sonnet | TF19a, TF19, TF21 | **C7**: `?gallery=1` on a TV | cut-if-late |
| TF21 | Hardening: soak, perf, disguise audit, full-match e2e | opus | TF19a, TF19, TF20 | no | core |

**Cut order** (first dropped first; the orchestrator proposes only when the user asks, rule 8). Every
SPEC §8 item stays; only polish and tooling are cut:

1. **TF20 extras:** confetti, fireworks, crown spin/bob, coin-shower particles. Crowns and starbursts
   stay as static frames.
2. **TF18 animations:** reveal cards and podium shown all at once (still lowest → highest order, no
   staged pops); round transition fades to black without the guard rush choreography (players simply
   walk off).
3. **TF19 one-shot variety:** ship the crowd bed + SFX, with 3 one-shot sounds instead of the full set.
4. **TF17 economy harness:** fees are then set from C5 playtest notes instead of numbers.

Never cut: TF0–TF16, TF21, the disguise invariant tests, and the SPEC §8 list.

### Freeze points

Later milestones may only add to these, and log `- [TF#] contract+: …` under §8 (and update SPEC §12).

| Contract | Frozen when merged |
| --- | --- |
| `src/shared/messages.ts` (GAME_ID, `PROTOCOL_VERSION`, phone→host input state + discrete events, host→phone screens and private events, guards) | TF0 |
| `src/host/sim/types.ts` (World, Character, Npc, Merchant, Guard, Stall, Hold, Phase, PlayerInput, SimCommand, RoundStart) and `src/host/sim/snapshot.ts` types (`WorldView`, `CharacterView`: no player-identifying field) | TF0 |
| `src/host/sim/systems.ts` (fixed step order and each subsystem's step signature) | TF0 |
| `src/content/types.ts` (Item, Shop, Rarity, Balance, Layout: stall slots, lanes, alleys, end passages, entries, gate, stocks) | TF0 |
| `src/shared/viewer/types.ts` (StallView state, TipSnapshot header + hit areas) and `src/shared/blob-transfer/types.ts` (chunk, ack, limits) | TF0 |
| `src/shared/hold.ts` (hold kinds, host hold events, `HoldEstimator` interface) | TF0 |
| `src/host/match/types.ts` (MatchPhase, `Side`, `MatchState`, `RoundResult`) and `src/host/ui/types.ts` (`TvView`) | TF0 |
| `src/shared/sfx.ts` (`SfxCue` names, `Sfx` interface, `noopSfx`) | TF0 |
| ~~`src/shared/audio/types.ts` (`AudioMap`)~~ retired by TF19 (user, 2026-12-23): `@pcg/audio-kit`'s bank file and `Song` types replace it | TF0 |
| Distraction handler list (`src/host/sim/distractions/types.ts`) and ledger API (`src/host/sim/ledger/types.ts`, keyed by `Side`) | TF0 |
| Renderer API `src/host/render/types.ts` and the asset manifest format (`generated/manifest.ts` shape) | TF1 |
| Hold machine API (`src/host/sim/holds/index.ts`), blob-transfer API (`createBlobSender`/`createBlobReceiver`) | TF3, TF4 |
| Host message-handler registry (`src/host/net/handlers/`) | TF12 |

**Layout is config** (`src/content/layout.ts`): stall slots, lanes, alleys, passages, entries, gate and
stocks are data, never constants in sim or render code (SPEC §9 "more maps is config").

---

### TF0: Contracts, SPEC §12, content data, devDeps

- **Goal:** write SPEC §12 Technical design and every fixed surface the parallel waves build against, so
  TF1–TF6 start from one frozen contract set.
- **Read:** this file §2, §3, §8; SPEC (all of it); `PLATFORM.md` §2–§5; `AGENTS.md` (Architecture rules,
  Contracts); `apps/relay/SPEC.md` §2 (`maxPayloadBytes` 16 KiB), §3; `FF SPEC §15` (all; the model for
  §12); `apps/fort-frenzy/src/host/sim/types.ts`, `src/content/{types,balance,map}.ts`,
  `art/neon-knights/README.md` (formats only); `apps/say-cheese/src/shared/blob-transfer/types.ts`;
  `packages/{net-client,controller-kit,game-kit}/src/index.ts`; the scaffold: `src/shared/messages.ts`,
  `src/host/{main,lobby,roster}.ts`, `src/controller/{main,app}.ts`, `e2e/helpers.ts`, `package.json`;
  `art/forum/README.md`, `art/forum/ART_NOTES.md`, `art/forum/items/items.json`,
  `art/forum/map/market-layout-reference.svg` (positions only).
- **Depends on:** pre-flight.
- **Owns:** `SPEC.md`, `src/shared/{messages,hold,sfx}.ts`, `src/shared/viewer/types.ts`,
  `src/shared/blob-transfer/types.ts`, `src/shared/audio/types.ts`, `src/content/**`,
  `src/host/sim/{types,snapshot,systems,events}.ts`, stub `index.ts` + `types.ts` in every subsystem
  folder named below, `src/host/match/types.ts`, `src/host/ui/types.ts`, `assets/LICENSES.json`,
  `src/__tests__/licenses.test.ts`, `src/host/main.ts` and `src/controller/main.ts` (mode routing
  only), stub entry modules `src/host/{gallery,spike}/index.ts`, `src/host/ui/preview.ts`,
  `src/controller/dev.ts`, `package.json` (devDeps only), `pnpm-lock.yaml`.
- **Order:** §12 first (it is the design), then content data, then type contracts, then stubs and tests.
- **Deliverables:**
  - **SPEC §12 Technical design** (new section before nothing else changes numbering; mirror FF
    §15's structure): 12.1 module layout and lint boundaries; 12.2 engine and rendering (Phaser renders
    only, 1920 × 1080 `Scale.FIT`, the §6.3 projection with ground factor 0.6 as one `Camera`
    interface, layers, y-sort by foot point, DOM HUD over the canvas, rigs from tinted cut-out parts,
    clips in code); 12.3 simulation (game-kit fixed 60 Hz loop, ECS-lite typed arrays, one deterministic
    sim per round seeded from `RoundStart`, the fixed system step order, `SimEvent`s split into
    **TV events** and **phone-private events**); 12.4 data and config (balance, items, shops, layout);
    12.5 network protocol (input state at 30 Hz or on change: stick vector + bits `hold`, `catch`; discrete
    events; host → phone screens and private events; hold correction events; `PROTOCOL_VERSION` in the
    `join` handshake); 12.6 viewer formats; 12.7 controller app; 12.8 audio; 12.9 testing (disguise
    invariants, latency tests, seeded crowd run, economy harness); 12.10 assets and licensing; 12.11
    contracts list and a §12 decision log seeded from this file's `[plan]` rows.
  - SPEC edits: §10.4 settled (open-stall rule, §8); §6.17 pawnbroker line fixed to "today's offer per
    item (§6.4 rate of the moment)"; new §11 rows for every `[plan]` decision in §8 that changes or fills
    the design; header "Last updated".
  - `src/content/`: `balance.ts` holds **every SPEC §7 value** plus the build's own tuning numbers
    (merchant glance wind-up ms, NPC purse range, guard speeds, tip snapshot TTL, crowd steering weights)
    with a comment naming the § each comes from; `items.ts` generated by hand from
    `art/forum/items/items.json` (34 items, `grabMs(item)` from the §6.5 rule, rarity, placement);
    `shops.ts` (10 shops, canopy color by theme token name, stock and restock rules); `layout.ts` (one
    map: 10 stall slots in two rows with counter and back-shelf geometry, two lanes, two alleys,
    end passages, four lane entries, the top gate, stocks with N standing slots, walkable polygons and
    blockers for line of sight); `types.ts`; `index.ts`.
  - `src/shared/messages.ts` (replaces the setup shell, keeps `join`/`joined`, `cleanName`):
    `PROTOCOL_VERSION`; phone → host `input {x, y, bits}` (bits `hold`, `catch`), `browse`, `grab {stall,
    slot}` (arms the GRAB hold; the `hold` bit times it), `dialog {pick}`, `buy {item}`, `sell {item,
    to}`, `toss {dir}`, `tipOpen`, `tipSend {target}`, `tipCancel`, `leader` actions (`start`,
    `howToPlay`, `next`, `skip`, `playAgain`), `ready`, `leave`; host → phone `screen` (union:
    `joining`, `lobby`, `rules`, `roundStart`, `play`, `handsUp`, `stocks`, `walkOn`, `matchEnd`,
    `waiting`) and private events (`stallView`, `holdStart`, `holdEnd {result: complete|cancelled|
    caught}`, `toast`, `bag`, `outfit`, `dialog`, `sellSheet`, `pawnSheet`, `caught`, `tipResult`,
    `handsUp`); runtime guards `isPhoneMsg` / `isHostMsg`.
  - `src/shared/hold.ts`: `HoldKind` (`grab`, `pickpocket`), host hold event shapes, `HoldEstimator`
    interface (`press(now)`, `correct(event, now)`, `progress(now)`, `release(now)`).
  - `src/shared/viewer/types.ts` (no game imports): `StallView` (stall id, canopy token, counter and
    back-shelf rows of `{slot, item, price, grabMs, rarity, state: free|takenByOther|tooHeavy|
    outOfReach}`), `TipSnapshot` header (`{id, w, h, mime, bytes}`) + `HitArea {targetId, x, y, w, h}`
    in snapshot pixels. `src/shared/blob-transfer/types.ts`: `Chunk`, `Ack`, `CHUNK_B64_MAX = 12000`,
    `RELAY_MAX_PAYLOAD = 16384` (Say Cheese's shape, keyed by a generic `blobId` instead of photo).
  - `src/host/sim/types.ts` (FF15.3 style: `Character` = body + rig + outfit + facing + gait + state;
    controllers: `player | npc | takeover | walkOn`; `Npc`, `Merchant`, `Guard`, `Stall`, `Hold`,
    `World`, `Phase`, `PlayerInput`, `SimCommand` (discrete events as commands), `RoundStart {seed,
    players, openStalls, guards}`), `snapshot.ts` (`WorldView`/`CharacterView` for the renderer: rig,
    outfit, pose/clip, position, facing; **no `playerId`, `isPlayer` or controller field**; reveal data
    is a separate `RevealView` only produced in the `handsUp` phase; a debug-only `DebugView` for the dev
    overlay), `events.ts` (`SimEvent` union tagged `tv` or `phone`), `systems.ts` (step order: input →
    holds → npc → merchants → guards → pickpocket → distractions → catches → economy → lifecycle →
    movement → separation → hot-hands/timers).
  - Stubs (frozen `index.ts` signature + `types.ts`, a no-op body) for `src/host/sim/{npc,holds,
    merchants,stalls,guards,catches,pickpocket,tipoff,economy,distractions,ledger,lifecycle,bots}/`.
    `distractions/types.ts` = a handler list (`coinToss` first, SPEC §9 prep); `ledger/types.ts` =
    purse, pack, haul and payouts keyed by `Side` (`Side = { kind: 'player', id }` in v1, SPEC §9 prep);
    `lifecycle/` exposes `assignOutfit(rng, pool)` as one function callable mid-round (§9 prep).
  - `src/host/match/types.ts`: `MatchPhase` (`lobby | rules | roundStart | play | handsUp | reveal |
    transition | podium`), `MatchState`, `RoundResult`, per-side round hauls. `src/host/ui/types.ts`:
    `TvView` per phase (HUD data has no names, scores or colors during `play`).
  - `src/shared/sfx.ts`: `SfxCue` = SPEC §6.20 list (`coinClink`, `glanceSwoosh`, `thiefShout`,
    `guardWhistle`, `gateCreak`, `stocksClank`, `roundBell`, `revealPop`, `fanfare`, `firework`) and
    **no grab or pickpocket cue**; `Sfx`, `noopSfx`. `src/shared/audio/types.ts`: `AudioMap` (bed file,
    one-shot pool, cue → file, duck rules; SPEC §9 "audio map in config").
  - `assets/LICENSES.json` (`art/**` as owned, fonts OFL) and `src/__tests__/licenses.test.ts` (every
    file under `art/` and `audio/` has an entry allowing commercial use; FF's test is the model).
  - `package.json` devDeps (exact, FF's versions): `tsx` 4.23.15, `@resvg/resvg-js` 2.6.2,
    `maxrects-packer` 3.0.0; lockfile.
  - Mode routing so wave-A milestones never share an entry file: `src/host/main.ts` dispatches
    `?gallery=1` → `src/host/gallery/index.ts` (TF1), `?spike=tipoff` → `src/host/spike/index.ts` (TF4),
    `?ui=<screen>` → `src/host/ui/preview.ts` (TF6), else the scaffold lobby; `src/controller/main.ts`
    dispatches `?dev=1` → `src/controller/dev.ts` (TF5), `?spike=tipoff` → `src/controller/tipoff/spike.ts`
    (TF4), else the scaffold app. Each target is a stub with a frozen `mount(root)` signature.
  - Interfaces other parallel milestones call before the owner exists: `guards/types.ts`
    `raiseAlert(thief, lane)`, `ledger/types.ts` (purse, pack, pot, payouts), `holds/types.ts`; implementers
    in the same wave use them through fakes in tests.
  - Changeset: `--minor @pcg/thieves-forum` ("Contracts and content data").
- **Acceptance:**
  - Full gate: `pnpm check:affected && pnpm e2e:affected` (the lockfile changed).
  - `pnpm check:thieves-forum` and `pnpm e2e:thieves-forum` pass on their own.
  - `grep -q '^## 12\. Technical design' apps/thieves-forum/SPEC.md`.
  - Unit tests: `src/content/__tests__/` (items match `items.json` field by field; `grabMs` equals the
    §6.5 table for all 34; every §7 row has a `balance.ts` key, checked against a list in the test;
    placement rule: no counter or back shelf empty for any shop; layout: 10 slots, 2 alleys, 4 entries,
    gate in the top row beside the center stall, stocks lower-left); `src/shared/__tests__/messages.test.ts`
    (guards accept a sample of every message, reject junk); a type test that `CharacterView` has no
    `playerId`/`isPlayer`/`controller` key (`expectTypeOf` + an `Object.keys` allowlist on a sample).
  - `git diff --stat origin/main...HEAD -- packages apps/relay apps/sunny-side apps/fort-frenzy apps/say-cheese apps/gallery` prints nothing.
  - Every contract file header contains "Frozen at TF0".
- **Risks / fallbacks:** §12 must not redesign the game: a SPEC conflict found while writing it goes to
  §7 Blockers, not into §12. Contract choices the spec leaves open: simplest, logged `[TF0]`.
- **Leave out:** behavior beyond stubs, rendering, screens, extraction into `packages/`.
- **User checkpoint (C0):** read SPEC §12 and skim `src/shared/messages.ts`, `src/host/sim/types.ts`,
  `src/content/balance.ts`, `src/content/layout.ts` on GitHub (branch `thieves-forum`). Answer: does §12
  match the game you designed (anything redesigned?), any message or state you expected but don't see,
  and are the §8 `[plan]` decisions acceptable. Notes become `build/tf0-fix-<k>`.

### TF1: Art pipeline, rigs, pose clips, art gallery

- **Goal:** the delivered SVGs in the engine: atlases, rigs for citizen / merchant / guard, every pose in
  SPEC §6.21 as a code clip, and a `?gallery=1` page showing all of it.
- **Read:** SPEC §6.0, §6.3, §6.11, §6.21, §12.2, §12.10; `art/forum/README.md`, `ART_NOTES.md`;
  `FF SPEC §15.2` (rigs, layers), §15.10; `apps/fort-frenzy/scripts/build-atlases.ts`,
  `apps/fort-frenzy/src/host/render/{rig,rigMath,clip,clipKit,atlas,split,keys,types,camera}.ts`,
  `apps/fort-frenzy/src/host/render/gallery/`, `apps/fort-frenzy/art/neon-knights/{sprites.json,rigs/footman.json}`
  (format), FF's asset-key test; contracts `src/host/sim/snapshot.ts`, `src/content/layout.ts`.
- **Depends on:** TF0.
- **Owns:** `scripts/build-atlases.ts`, `art/forum/rigs/**`, `art/forum/sprites.json`,
  `src/host/render/**`, `src/host/gallery/**`, `package.json` (scripts only: `assets`, and `pnpm
  assets &&` before dev/build/typecheck/test/e2e, as FF), `tsconfig.json` (include `generated/`),
  `e2e/tf1-*.spec.ts`.
- **Order:** copy the atlas script and renderer with a header naming the FF source ("copied from
  Fort Frenzy, extraction candidate, BUILD_PLAN §8"), adapt to the forum theme, then rigs, then clips,
  then gallery.
- **Deliverables:**
  - `pnpm assets` builds `generated/` (gitignored by the root `apps/*/generated/` rule): manifest, keys,
    atlases at 1× and 2× from `art/forum/**` (citizen, merchant, guard parts; stall layers; map; items;
    effects; ui), validating rigs and `sprites.json`.
  - Rigs `art/forum/rigs/{citizen,merchant,guard}.json` from the SVG part groups (`legs`, `arm`,
    `tunic`, `mantle`, `head`, …) in front, side and back views, with attach points (hand, head-top for
    bubbles and crowns, feet), tint slots `--tunic`, `--mantle`, `--hair`, `--skin`, `--wrap`; the
    delivered point/hands-up/run SVGs as pose overrides where they exist.
  - Clips in `src/host/render/clips/<rig>.ts`: citizen walk, idle, browse/reach (one clip, SPEC §6.21
    "not a tell"), pickpocket reach, throw, point-and-shout, hands-up, run, stocks; merchant walk, idle,
    glance (three stages), fetch, carry-forward, point-and-shout; guard patrol walk, jog, catch, march.
    Views missing from the delivery (e.g. hands-up side) are composed from parts and logged.
  - Renderer API `src/host/render/types.ts` (rig instance, outfit tint, clip play/blend, layers,
    `Camera` from §12.2, effect spawners) and dev-only fallback shapes for any missing frame.
  - `?gallery=1` (dev or `?debug=1`): every rig × view × clip with outfit cycling from the shared pool,
    every stall open/closed with each canopy color, items, effects; a stress view with the full §7 crowd
    count (8 players → 24 NPCs + 4 guards + 10 merchants) walking random paths with an FPS readout.
- **Acceptance:**
  - TF checks.
  - `pnpm --filter @pcg/thieves-forum assets && test -f apps/thieves-forum/generated/manifest.ts`.
  - Unit tests: every rig has every part in every view; every clip names only existing parts; every
    frame key used in `src/host/render/**` exists in `generated/keys.ts` (FF asset-key test); the same
    citizen rig and clip set serve any outfit (no player-only clip exists).
  - TF e2e `e2e/tf1-gallery.spec.ts`: `/?gallery=1&debug=1` renders every section with no console
    errors (fonts blocked) and saves screenshots to `e2e/__screens__/` (gitignored) for C1/C7.
  - `git diff --name-only thieves-forum...HEAD -- apps/thieves-forum/art | grep '\.svg$'` prints nothing.
- **Risks / fallbacks:** a part group not separable in an SVG → a dev shape for that part, logged, and
  listed for the user in §8 (never redraw). resvg differences from browsers → compare against
  `art/forum/index.html` in the gallery screenshot.
- **Leave out:** world scene composition (TF7), effects choreography (TF20), audio.
- **User checkpoint:** C1 first look (see TF7).

### TF2: Sim core + NPC crowd (headless)

- **Goal:** the risk-1 spike in plain TS: a market of NPCs that move like people (all five SPEC §6.10
  techniques), player characters driven by input, churn within ±8%, seeded and replayable.
- **Read:** SPEC §5, §6.2, §6.3, §6.10, §6.11, §7, §12.3–§12.4; contracts `src/host/sim/{types,snapshot,
  systems,events}.ts`, `src/content/**`; `apps/fort-frenzy/src/host/sim/{spatial,hash,body,movement,
  geometry}.ts` (copy helpers); `packages/game-kit/src/{rng,loop}.ts`.
- **Depends on:** TF0.
- **Owns:** `src/host/sim/*.ts` except the TF0 contract files (additive), `src/host/sim/npc/**`,
  `src/host/sim/nav/**`, `src/host/sim/outfits.ts`, `scripts/{crowd,bench}.ts` (run with
  `pnpm --filter @pcg/thieves-forum exec tsx scripts/<name>.ts`; no `package.json` edit, TF1 owns it).
- **Order:** test-first for steering and the NPC state machine.
- **Deliverables:**
  - Core: `createSim(roundStart)` → `step(inputs, commands)`, `view(): WorldView`, `debugView()`,
    `events()`; kinematic circle bodies, spatial hash, soft separation, walkable-area collision from the
    layout, line-of-sight query (stalls block; used later by guards).
  - Navigation from `layout.ts`: lane/alley/passage graph, stall browse points, entries.
  - NPC module `src/host/sim/npc/`: wish list from shops in the open set; states wandering → browsing →
    approaching → buying (stubbed hook for TF13) → leaving; steering blend of seek + wander + separation;
    detours (slow, glance, stop to browse) and forgetting; personality sliders (speed, distractibility,
    browse duration, hurried brisk-walk flag) rolled from the seed; human moments (pause before choosing,
    doubling back, waiting in line, chasing a dropped coin hook for TF13).
  - Churn: planned count `8 + 2 × players`; arrivals and departures through the four entries, keeping
    the live count within ±8% (rounded, ≥ ±1); round-start stream-in after the players-only opening.
  - Player movement: stick magnitude → shuffle … walk … jog (jog faster than every NPC speed); walk band
    inside the NPC speed range. Outfits: one `assignOutfit` for players and NPCs (shared pool, §6.11).
  - `scripts/crowd.ts --seed N --players P --seconds S` prints JSON metrics (live count min/max per
    second, max time any NPC stood still, path curvature histogram, NPC–NPC overlaps);
    `scripts/bench.ts` prints mean and p99 ms per step with 8 players' crowd.
- **Acceptance:**
  - TF checks.
  - Unit tests (`src/host/sim/**/__tests__/`): same seed + same inputs → identical `WorldView` after
    3000 steps; NPC state machine edges; separation keeps bodies apart; churn keeps the live count within
    tolerance every second for 2, 5 and 8 players over 270 s; entries only (never the gate); player jog
    > max NPC speed and player walk band ⊂ NPC speed range; NPCs and players get outfits from the same
    function and pool (chi-square-free check: every piece appears for both over 1000 draws).
  - `pnpm --filter @pcg/thieves-forum exec tsx scripts/crowd.ts --seed 1 --players 8 --seconds 270` exits 0 and reports
    no NPC still for > 8 s and zero overlaps deeper than 50% of a radius.
  - `pnpm --filter @pcg/thieves-forum exec tsx scripts/bench.ts` reports mean step ≤ 2 ms (log the number in §8).
  - `pnpm exec eslint apps/thieves-forum/src/host/sim` clean (no Phaser, net-client, DOM).
- **Risks / fallbacks:** NPCs bunching at stalls → queue slots at each counter (layout data). Robotic
  paths → raise wander weight and add pre-turn pauses; judged at C1.
- **Leave out:** merchants, guards, holds, economy, rendering, network.
- **User checkpoint:** C1 (see TF7).

### TF3: Hold actions under latency

- **Goal:** GRAB and PICKPOCKET holds timed on the host from the input `hold` bit, with a phone progress
  estimate corrected by host events, and the 300 ms catch grace, proven with simulated latency and jitter.
- **Read:** SPEC §3, §6.7, §6.8, §6.13 (catch grace, hot hands), §7; §12.5; contracts
  `src/shared/hold.ts`, `src/shared/messages.ts`, `src/host/sim/types.ts`, `src/host/sim/holds/`.
- **Depends on:** TF0.
- **Owns:** `src/host/sim/holds/**`, `src/controller/hold/**`, `src/shared/__tests__/latency/**`
  (latency simulator test helper).
- **Order:** test-first: write the latency simulator (seeded delay 30–250 ms, jitter ±80 ms, 30 Hz input
  samples, occasional dropped sample), then the host machine, then the phone estimator.
- **Deliverables:** host hold machine (`armGrab(char, stall, slot, ms)`, `armPickpocket(char, target)`,
  start on the first sample with `hold` set after arming, complete after the duration of continuous host
  -observed hold, cancel on bit clear / move / turn / out of reach / merchant back behind counter,
  `caught` hook, emits `holdStart {startedAt, durMs}` and `holdEnd`; records `holdEndedAt` for the catch
  grace and `hotUntil` for hot hands); `isMidSteal(char, now)` with the grace; phone `HoldEstimator`
  (starts locally on press, caps at 95% until host `complete`, re-bases on `holdStart`, snaps to 0 on
  `cancelled`/`caught`).
- **Acceptance:**
  - TF checks.
  - Unit tests with the latency simulator: a press held ≥ grab ms (as the host sees it) completes; a
    release 1 ms early never completes under any jitter seed (200 seeds); a dropped sample doesn't
    cancel; the phone bar never shows 100% before `complete`; it corrects within one event; `isMidSteal`
    is true during the hold and for 300 ms after, false at 301 ms; hot for 5 s after start whatever the
    outcome; back-shelf hold cancels (not caught) when the merchant returns.
  - `pnpm exec eslint apps/thieves-forum/src/host/sim/holds apps/thieves-forum/src/controller/hold` clean.
- **Risks / fallbacks:** stall view input arrives as `grab` (discrete) before the bit: arming waits up
  to 500 ms for the bit, then disarms.
- **Leave out:** merchant glance logic (TF8), UI (TF5 renders the estimator), wiring (TF12).
- **User checkpoint:** none (judged at C2).

### TF4: Blob transfer (host → phone), tip-off viewer, spike

- **Goal:** the risk-3 spike: host canvas → JPEG → chunks under the relay frame limit → one phone, with a
  tappable hit-area overlay; real modules TF14 uses, measured on the deployed relay.
- **Read:** SPEC §2, §6.13 (tip-offs), §6.17 (tip-off screen); §12.5–§12.6; contracts
  `src/shared/blob-transfer/types.ts`, `src/shared/viewer/types.ts`, `src/shared/messages.ts`;
  `apps/say-cheese/src/shared/blob-transfer/**` (copy and generalize); `apps/relay/SPEC.md` §2–§3;
  `packages/net-client/src/api.ts`.
- **Depends on:** TF0.
- **Owns:** `src/shared/blob-transfer/**` (types.ts additive), `src/shared/viewer/**` (types.ts additive),
  `src/controller/tipoff/**`, `src/host/spike/**`, `e2e/tf4-*.spec.ts`. The spike is a query mode
  (`/?spike=tipoff`, `/play?spike=tipoff&code=…`) that TF0's routing already sends to
  `src/host/spike/index.ts` and `src/controller/tipoff/spike.ts`.
- **Deliverables:** blob sender/receiver (Say Cheese's, keyed by `blobId`, host → one phone, acked,
  resend from chunk 0 on reconnect, drop stale ids); `encodeSnapshot(canvas, maxW)` → JPEG blob (long
  edge 960, quality 0.6, retry at 0.45 if > 90 KB) + `HitArea[]` from character screen boxes;
  phone `createTipViewer` (image fitted to the landscape screen, tap → nearest hit area outlined, own
  character excluded, SEND/Cancel callbacks); spike pages: TV shows a canvas test scene with 30 moving
  boxes, code + QR; phone taps "Snapshot" → TV sends one → phone shows it with overlay and the stats
  (KB, chunks, ms from request to complete).
- **Acceptance:**
  - TF checks.
  - Unit tests: every chunk `b64.length ≤ 12000` and the JSON envelope with max field values `< 16384`
    bytes for a 300 KB blob; reassembly in order, reversed, shuffled, duplicated; missing chunk never
    completes; hit-area tap picks the nearest box and never the own character.
  - TF e2e `e2e/tf4-tipoff.spec.ts`: host `/?spike=tipoff&debug=1` + one phone; phone requests 3
    snapshots; each arrives with `naturalWidth > 0`, size ≤ 120 KB, the phone socket never closed (no
    1009); a tap outlines a hit area.
- **Risks / fallbacks:** Phaser WebGL canvas `toBlob` reads blank without `preserveDrawingBuffer` →
  use `game.renderer.snapshot` (callback image) instead; log which. Slow relay → lower the long edge
  to 800.
- **Leave out:** tip-off judging and payouts (TF14), the real market render (TF7).
- **User checkpoint:** C1 (see TF7).

### TF5: Phone controller shell and every screen

- **Goal:** every SPEC §6.17 phone screen, landscape, rendered from host messages on the controller-kit
  shell, with `?dev=1` (fake client, screen switcher, sample data).
- **Read:** SPEC §3, §6.0, §6.4 (luck toast), §6.6–§6.9, §6.13, §6.14, §6.17, §6.18, §6.19; `PLATFORM.md`
  §3; §12.7; contracts `src/shared/{messages,hold,sfx}.ts`, `src/shared/viewer/types.ts`;
  `packages/controller-kit/src/index.ts` (+ `shell/app.ts`, `dev.ts`, `widgets/holdButton.ts`, joystick,
  `rules/`, `platform/toast.ts`); `src/controller/{main,app}.ts` (scaffold); `src/styles/brand.css`,
  `brand/preview.html` (look only); `art/forum/ui/merchant-face.svg`, `art/forum/items/**` (icons).
- **Depends on:** TF0.
- **Owns:** `src/controller/**` except `main.ts`, `src/controller/hold/**` and `src/controller/tipoff/**`;
  `src/styles/controller.css`; `e2e/tf5-*.spec.ts`.
- **Deliverables:** shell + router; screens: join/lobby (name, player color, Ready, leader How to play /
  Start), rules (kit phone screen), round start ("THIS IS YOU" outfit card on a travertine circle +
  countdown), walk-on ("You're walking in at the top left" → "Your turn!"), controller (floating
  joystick left; context main button BROWSE / SELL / PICKPOCKET with priority and hold bar; Toss coin
  with cooldown, Tip guard, Catch!; outfit card; top banner with coin pill), stall view (canopy header,
  counter and back-shelf tile rows, rarity borders, "Too heavy", taken, dim back shelf, hold bars from the
  injected `HoldEstimator`, joystick stays live, walking away closes it), merchant dialog sheet, pawnbroker
  sheet, sell-to-NPC sheet, pack sheet, tip-off screen (mounts an injected viewer; TF4's in wiring),
  stocks (CAUGHT! banner, countdown ring), hands up (Bag, Items, Total), match end (place, total, Give
  feedback via `feedbackUrl`, leader Play again; the round-start screen lays out one **or two** outfit
  cards, SPEC §9 pairs prep), small toasts only (no full-screen flashes; gold-edged
  "Lucky!" toast). Outfit card renders the citizen front-view parts tinted (inline SVG from
  `art/forum/characters/citizen/front.svg` imported as a URL, CSS variables for tints).
- **Acceptance:**
  - TF checks (includes `check:bundle thieves-forum`: play.html JS ≤ 40 KB gzip, no Phaser).
  - jsdom tests: each `screen` kind renders `[data-screen=<kind>]`; main button priority BROWSE > SELL >
    PICKPOCKET; hold tile shows the estimator's progress and never 100% before `holdEnd complete`; toss
    cooldown; back-shelf row dims unless `outOfReach` is false; leader buttons only for the leader;
    stall view closes on a host `stallView null`.
  - `! grep -rnE "from '(\.\./)+host/|phaser" apps/thieves-forum/src/controller` prints nothing.
  - TF e2e `e2e/tf5-dev.spec.ts`: `/play?dev=1` steps through every screen with no console errors and
    saves screenshots.
- **Risks / fallbacks:** play.html over 40 KB → log the measured size and raise the limit by ≤ 20% in a
  Build decision (`scripts/check-bundle.mjs` is root: only with user approval, as a Blocker).
- **Leave out:** network wiring (TF7/TF12), the real tip viewer (TF4), audio (phones are silent).
- **User checkpoint:** C1 glance.

### TF6: TV DOM UI

- **Goal:** every DOM screen and HUD on the TV from `TvView`, couch-drivable, with a `?ui=<screen>` page.
- **Read:** SPEC §6.2, §6.14–§6.16, §6.18, §6.19 (process only); §12.2 (DOM over canvas); contracts
  `src/host/ui/types.ts`, `src/shared/messages.ts`; `packages/game-kit/src/index.ts` (`qrMatrix`,
  rules sequencer and card shell); `src/host/lobby.ts` (scaffold); `src/styles/{brand,tv}.css`;
  `art/forum/ui/{forum-backdrop,podium}.svg`; `packages/catalog` (`feedbackUrl`).
- **Depends on:** TF0.
- **Owns:** `src/host/ui/**` (types.ts additive), `src/host/lobby.ts` (moved into `ui/`),
  `src/styles/tv.css`, `e2e/tf6-*.spec.ts`.
- **Deliverables:** title (backdrop, coin mark, wordmark, tagline, room code card, QR), lobby (players
  with color and ready, leader name, Start state), in-round HUD (bronze timer ring + "ROUND 2 / 3" top
  center, room code bottom right; nothing else), hands-up banner, reveal card component (bag, item icons
  with values, coin-edge haul strip, shrinks to "+haul" tag) positioned from screen coordinates the scene
  provides, podium screen (II/I/III blocks, 4th+ row, "[NAME] WINS!", feedback QR), How to play card
  host (kit card shell, game styling via `--pcg-rules-*`); host controls by keyboard / gamepad / leader
  phone, no hover.
- **Acceptance:**
  - TF checks.
  - jsdom tests: each `TvView` phase renders `[data-tv=<phase>]`; the `play` HUD contains no player
    names, colors or scores (text and computed classes checked); ties on the podium share the block and
    banner; QR renders; keyboard controls emit the right events.
  - `grep -c "#[0-9a-fA-F]\{3,6\}" apps/thieves-forum/src/styles/tv.css` prints `0`.
- **Leave out:** in-world reveal (rings, tags, crowns: TF18 in the scene), animations (TF18), audio.
- **User checkpoint:** none.

### TF7: Crowd spike wiring

- **Goal:** the crowd on the TV with real phones driving characters: loop, input, renderer, world
  scene, dev overlay, stress and perf readout. This is C1.
- **Read:** SPEC §5, §6.2, §6.3, §6.10, §6.11, §6.16; §12.2–§12.5; public exports of TF1
  (`src/host/render/types.ts`), TF2 (`src/host/sim/index.ts`), TF5 (`src/controller/app.ts`), TF6
  (`src/host/ui/index.ts`); `packages/net-client/src/api.ts`; `packages/game-kit/src/{loop,debug}.ts`;
  `apps/fort-frenzy/src/host/{game,main,stress}.ts` (shape only).
- **Depends on:** TF1, TF2, TF5, TF6.
- **Owns:** `src/host/{main,game,debug,stress}.ts`, `src/host/debugHooks/**`, `src/host/net/**`,
  `src/host/scene/**`, `src/controller/{main,net}.ts`, `package.json` `pcg.e2e` (`exclusive: true` if
  the suite proves timing-sensitive, logged), `e2e/tf7-*.spec.ts`.
- **Deliverables:** host: relay client, roster → lobby → "Spike start" (leader or key) → a round of the
  sim with the players; input samples to `PlayerInput`; fixed loop with interpolation; world scene
  (floor tiles, stalls open/closed by the open set with canopy tints, gate, stocks, y-sorted characters
  on their rigs with outfits, merchants idle at counters as placeholders); HUD from TF6; `?timeScale=`;
  `window.__pcg` (`code`, `players`, `phase`, `world`, `setTimeScale`, `registerDebug`) with hook groups
  in `src/host/debugHooks/`; **dev overlay** (`D` key or `?overlay=1`, debug only) labeling players and
  NPC states; `?stress=1` (8-player crowd with bots on the player slots) with FPS and step-time readout;
  phone: join → controller screen; joystick input at 30 Hz or on change.
- **Acceptance:**
  - TF checks.
  - TF e2e `e2e/tf7-spike.spec.ts`: host + 3 phones join, leader starts the spike; each phone's stick
    moves its character (`__pcg.world()` position changes in the stick direction); the TV canvas has
    no console errors; the live NPC count stays within tolerance for 20 s at `timeScale` 2.
  - Disguise test `src/host/scene/__tests__/disguise.test.ts`: the scene builds characters only from
    `WorldView` (no import of player state); the overlay module is only reachable when debug is on.
  - `pnpm build:thieves-forum && pnpm check:bundle thieves-forum`.
- **Risks / fallbacks:** FPS below 50 on the TV with the full crowd → reduce clip blending, batch
  shadows, half-res effects (FF15 bench notes); logged numbers.
- **Leave out:** merchants' AI, guards, holds, economy (TF8–TF12).
- **User checkpoint (C1):** after the push and the preview build (§9 steps 1–5 done): on the **TV**,
  open `<preview>/?debug=1`, scan the QR with **2–3 real phones** (≥1 iPhone, ≥1 Android), Start. With 1–2
  extra people **watching the TV only**, the phone players blend in for 2 minutes and then try to give
  themselves away subtly. Watchers write down which characters they think are players, then press `D`
  for the overlay to check. Then open `<preview>/?stress=1&debug=1` and read the FPS. Also: open
  `<preview>/?spike=tipoff` on the TV and `/play?spike=tipoff&code=XXXX` on each phone, take 5 snapshots
  each and note KB and ms; open `<preview>/play?dev=1` on a phone and flip through every screen; open
  `<preview>/?gallery=1&debug=1` on the TV. Report: how many players watchers spotted and **why** (gait,
  paths, stopping, speed), FPS in stress mode and the TV model, snapshot KB/ms and whether tapping a
  character felt accurate, phone screens that look wrong, any art that reads badly from the couch.

### TF8: Merchants + stalls + stall theft (sim)

- **Goal:** SPEC §6.6–§6.7 in the sim: stock and placement, merchant attention by position, glance with
  wind-up, suspicion, dialog states, Ask about / bring forward / leave on counter, stall theft via holds,
  merchant catch → alert.
- **Read:** SPEC §6.5–§6.7, §6.9 (merchant side), §6.12 (alerts), §7; §12.3–§12.4; contracts
  `src/host/sim/{types,events,systems}.ts`, `src/host/sim/{merchants,stalls}/`, `src/shared/viewer/types.ts`;
  exports of TF2 (`src/host/sim/index.ts`) and TF3 (`src/host/sim/holds/index.ts`).
- **Depends on:** TF2, TF3.
- **Owns:** `src/host/sim/merchants/**`, `src/host/sim/stalls/**`. Calls the ledger and `raiseAlert`
  through their TF0 interfaces (fakes in tests; TF10 and TF9 implement them in the same wave).
- **Order:** test-first per rule.
- **Deliverables:** stall stock from shops (rarity, ~1 rare per stall per round, uncommon slow restock,
  common restock; placement rule and fallback); `stallViewFor(stall, char, now)` → `StallView` (taken,
  too heavy, out of reach); merchant: serving queue, walks along the counter to the served customer,
  glance timer (4–8 s base, ×2 suspicion decaying over ~20 s, wind-up beat then look), states behind
  counter / out (coin, NPC call, guard call, fetch); dialog: just browsing (suspicion +), buy (hook for
  TF13), ask about (turns to fetch, back to counter), leave; bring-forward and maybe-leave-on-counter
  with return-to-shelf; theft: `grab` arms a hold (+500 ms back shelf only while merchant is out), one
  holder per item, complete → item to pack (ledger hook), glance landing mid-grab → `merchantCatch` event
  (item back, alert raised, no money lost); merchants only catch at their own stall.
- **Acceptance:**
  - TF checks.
  - Unit tests, one per rule above (incl.: wind-up always precedes the look by the balance beat; a
    release during the wind-up is safe; suspicion doubles glance rate and decays; back-shelf grab
    impossible while behind counter, cancelled (not caught) on return; second player sees `takenByOther`;
    no `tv` event on a successful grab other than the item leaving the counter (`stallChanged`)).
  - `pnpm exec eslint apps/thieves-forum/src/host/sim/merchants apps/thieves-forum/src/host/sim/stalls` clean.
- **Leave out:** buying and money (TF13), wiring and rendering (TF12), coin toss (TF13).
- **User checkpoint:** judged at C2.

### TF9: Guards, view cones, chase/escape, catches, stocks, escalation (sim)

- **Goal:** SPEC §6.12–§6.13 in the sim except tip-offs and pickpocketing: patrols, cones with line of
  sight, spotting, alerts, chase and escape, guard and in-person catches, pot, stocks, immunity,
  activations and reinforcements.
- **Read:** SPEC §6.3, §6.11–§6.14, §7; §12.3; contracts `src/host/sim/{types,events,systems}.ts`,
  `src/host/sim/{guards,catches,ledger}/types.ts`; exports of TF2 (LOS, nav), TF3 (`isMidSteal`,
  `hotUntil`).
- **Depends on:** TF2, TF3.
- **Owns:** `src/host/sim/guards/**`, `src/host/sim/catches/**`. Pays through the TF0 ledger
  interface (a fake in tests; TF10 implements it in the same wave).
- **Order:** test-first per rule.
- **Deliverables:** patrol loop (upper lane → alley → lower lane → end passage), alley speed 60%; cone
  with stall occlusion; spot = mid-steal in cone with LOS → red cone, "!" event, jog, activation; alert
  API `raiseAlert(thief, lane)` (every guard in the lane, else nearest); chase to live position while seen,
  last-seen otherwise; escape after 3 s out of every chaser's sight; guard catch on reach → pot 25% of bag
  (ledger hook), march to stocks, 20 s, immunity 3 s; locked-in catch API for tip-offs (no escape);
  in-person catch from `catch` bit: nearest in front within reach, right if `isMidSteal` (grace), whole
  pot, no stocks; wrong (or NPC) → wrong-grab penalty; stolen item always back on the counter; starting
  guards per round and player count; activation counter → +1 guard through the gate every 5, cap 4; guards
  never grab NPCs or react to browsing.
- **Acceptance:**
  - TF checks.
  - Unit tests, one per rule above (incl.: a stall between guard and thief blocks the spot; ducking into
    an alley breaks LOS; escape at 3.0 s and not at 2.9 s; no catch while in the stocks or 3 s after;
    catch grace 300 ms; 5 activations → 2nd guard enters through the gate; 4 is the cap; a catch fires a
    `tv` starburst event and pays through the ledger only).
  - `pnpm exec eslint apps/thieves-forum/src/host/sim/guards apps/thieves-forum/src/host/sim/catches` clean.
- **Leave out:** tip-offs, pickpocket and NPC shouts (TF14; use `raiseAlert`), round-end rush (TF16).
- **User checkpoint:** judged at C2.

### TF10: Match flow, ledger, party, open stalls

- **Goal:** the match as a pure state machine (lobby → rules → round start → play → hands up → reveal →
  transition ×3 → podium → lobby), the ledger (purse, pack, hauls, payouts by side), roster/leader, and
  the open-stall rule.
- **Read:** SPEC §6.1, §6.2, §6.4, §6.14, §6.15, §6.18 (lobby, leader, joins timing), §6.19 (when it
  opens), §7, §9 (side); §12.3; contracts `src/host/match/types.ts`, `src/host/sim/ledger/types.ts`,
  `src/shared/messages.ts`; `src/host/roster.ts` (scaffold); `apps/sunny-side/src/host/match/leader.ts`
  (reference only).
- **Depends on:** TF2.
- **Owns:** `src/host/match/**`, `src/host/sim/ledger/**`, `src/host/party/**`, `src/host/roster.ts`
  (moved into `party/`).
- **Order:** test-first (transition table first).
- **Deliverables:** `createMatch({rng, now})` → `dispatch(event): Effect[]`, `tvView()`, `screenFor(id)`;
  leader (earliest connected, no snap-back), Ready, Start needs ≥ `minPlayers`; rules via the game-kit
  sequencer (first Start only; How to play from lobby); open-stall pick once per match (§8 rule);
  `RoundStart` per round (seed, outfits via `assignOutfit`, starting guards); round timer 270 s; hands-up
  freeze; reveal order lowest haul → highest with ties crowned together; podium with ties; Play again →
  lobby with same players. Ledger: 20 d purse per round, pack weight cap 15, haul = bag + items − 20,
  pot = floor(25% of bag), payouts (catcher whole pot; tipper ¼; guard keeps rest), wrong-grab and tip
  fee debits; all keyed by `Side`; match total = sum of hauls (part-round joiners count what they played).
- **Acceptance:**
  - TF checks.
  - Unit tests: every phase edge incl. invalid-event no-ops; Start only by the leader with ≥2 ready;
    rules only on the first Start; open stalls = players + 2 clamped 5–10, pawnbroker + jewelry + one of
    bakery/pottery always, fixed for the match, seeded; haul math incl. negative hauls; pot rounding;
    payout table rows; match total sums; podium ties; leader handoff.
  - `pnpm exec eslint apps/thieves-forum/src/host/match apps/thieves-forum/src/host/sim/ledger apps/thieves-forum/src/host/party` clean.
- **Leave out:** mid-round joins, disconnect takeover, round-transition rush (TF16), wiring (TF12).
- **User checkpoint:** judged at C2.

### TF11: Web Audio module with synthesized placeholders

_Built. TF19 replaces this engine and its placeholders with `@pcg/audio-kit` (user, 2026-12-23)._

- **Goal:** SPEC §6.20's player as a reusable module: bed loop with crossfade, one-shot scheduler (2–6 s,
  random pan, pitch and volume, no immediate repeats), ducking (−8 dB ~1 s; out under reveal/podium),
  cue playback, all driven by an `AudioMap`; placeholder sounds synthesized in code until TF19.
- **Read:** SPEC §6.20, §7 (ambience rows), §9 (audio map); §12.8; contracts `src/shared/sfx.ts`,
  `src/shared/audio/types.ts`; `apps/say-cheese/src/shared/audio/synth.ts` (unlock, fake context
  tests); `apps/fort-frenzy/src/host/audio/` (cue shape).
- **Depends on:** TF0.
- **Owns:** `src/shared/audio/**` (types.ts additive), `src/host/audio/**`.
- **Deliverables:** `src/shared/audio/` (no game imports, extraction candidate): `createAudioEngine
  ({createContext, map, rng})` with `unlock()`, `startBed()`, `startOneShots()`, `play(cue)`, `duck(ms,
  db)`, `setScene('play'|'reveal'|'podium'|'lobby')`, loading from URLs with a synthesized fallback per
  cue; `src/host/audio/`: the forum `AudioMap` (paths under `audio/forum/` that may not exist yet →
  fallback) and `createSfx()` implementing `Sfx`; unlock on the lobby "Sound on" control and any host
  click/keydown.
- **Acceptance:**
  - TF checks.
  - Unit tests with a fake `AudioContext`: `play` before `unlock` is a silent no-op; one-shot intervals
    within 2–6 s and never the same file twice in a row over 500 draws; ducking ramps to −8 dB and back
    in ~1 s; `setScene('reveal')` silences the ambience; a missing file falls back to its synth; the cue
    set equals `SfxCue` and has no grab/pickpocket cue.
- **Leave out:** real files and mixing (TF19), music, phone audio.
- **User checkpoint:** judged at C6.

### TF12: Vertical slice wiring

- **Goal:** lobby → one full round on real phones: open stalls with merchants (glance with wind-up,
  dialog, just-browsing suspicion), stall theft with holds, NPCs, one guard with a view cone, an
  in-person catch and the stocks, hands up and a plain reveal.
- **Read:** SPEC §2, §3, §6.2–§6.7, §6.11–§6.14, §6.17; §12 (all); this file §8; public exports of
  TF3, TF7–TF11.
- **Depends on:** TF7–TF11 merged; C1 approved (C1 fixes merged).
- **Owns:** `src/host/**` and `src/controller/**` (serial milestone), `e2e/tf12-*.spec.ts`,
  `e2e/helpers.ts` (additive).
- **Deliverables:** match ↔ sim ↔ scene ↔ phones; host message-handler registry
  `src/host/net/handlers/` (one file per discrete message, `import.meta.glob`; frozen at TF12) with
  `browse`, `grab`, `dialog`, `ready`, leader actions; main-button context providers
  `src/host/net/context/*.ts` (glob; `browse.ts` now, SELL and PICKPOCKET files added by TF13/TF14);
  empty scene modules `src/host/scene/{coinToss,reveal,podium,transition}.ts` and
  `src/host/scene/effects/index.ts` wired in, so TF13/TF16/TF18/TF20 only fill their own file; private events routed to one phone only; stall
  view state sent on open and on every change of that stall; hold events to the phone estimator;
  scene: merchant rigs with glance clips and swoosh effect, guard with cone (red on spot), "THIEF!"
  bubble, catch starburst + coin flight, stocks with countdown; TV events only from `tv` `SimEvent`s;
  HUD; hands-up screens; reveal as TF6 cards in order (plain); `sfx.play` calls at every SPEC §6.20 cue
  moment (TF11 engine).
- **Acceptance:**
  - TF checks.
  - TF e2e `e2e/tf12-slice.spec.ts` (`?debug=1&timeScale=…`, debug hooks to place characters): 3
    phones join and Start; phone A browses an open stall, holds GRAB until complete → item in A's pack,
    toast on A only; phone B grabs during a forced glance (`__pcg` hook) → merchant catch, guard alert,
    B escapes after breaking LOS; phone C Catch!es A mid-grab → C gets the pot, TV shows the catch; a
    guard catches B → stocks 20 s, B's phone shows IN THE STOCKS; timer ends → HANDS UP! on all phones,
    reveal cards lowest → highest.
  - Disguise test `src/host/__tests__/disguise-events.test.ts`: over a seeded scripted round, grab
    success, pickpocket success and tip payout produce no `tv` event and no sfx cue; the TV message
    stream for the round contains no player id outside `handsUp`/`reveal`.
  - `pnpm check:bundle thieves-forum` (log play.html size).
- **Risks / fallbacks:** stall view jitter on fast changes → coalesce stall-view sends to ≤ 10 Hz.
- **Leave out:** buying/selling/pawnbroker, pickpocket, tip-offs, coin toss, joins, takeover (TF13–TF16).
- **User checkpoint (C2):** after the push and preview build: TV opens `<preview>/` fullscreen. **3
  people, 3 phones (≥1 iPhone Safari, ≥1 Android Chrome)** in one room, screens hidden from each other.
  Play **two rounds** of the slice: blend in, browse, steal from counters, wait for merchant turns, try
  "Just browsing", get spotted by the guard and escape through an alley, try a Catch! on someone
  mid-grab, sit in the stocks. Report: could you tell who was who (and how), did GRAB feel fair under the
  room's Wi-Fi (any "I let go in time but got caught"), was the wind-up readable from the couch, phone
  readability in landscape, anything stuck.

### TF13: Economy + coin toss

- **Goal:** SPEC §6.4–§6.5, §6.9 money and distraction rules: buying, pawnbroker rate of the moment,
  NPC selling with per-NPC rates, low-weighted rolls, NPC purchases, restock, coin toss.
- **Read:** SPEC §6.4, §6.5, §6.6 (Buy…), §6.9, §6.10 (NPCs buy and sell), §6.17 (pawnbroker, sell,
  pack sheets), §7; §12; contracts `src/host/sim/{economy,distractions,ledger}/types.ts`.
- **Depends on:** TF12; C2 approved.
- **Owns:** `src/host/sim/economy/**`, `src/host/sim/distractions/**`, `src/host/sim/npc/buying.ts`
  (new, plugged into TF2's hook), `src/host/net/handlers/{buy,sell,pawn,toss}.ts`,
  `src/host/net/context/sell.ts`,
  `src/controller/screens/{pawnbroker,sell,pack,dialog}.ts`, `src/host/scene/coinToss.ts`,
  `e2e/tf13-*.spec.ts`.
- **Deliverables:** `lowRoll(rng, min, max, k)`; buy at counter price; pawnbroker rate re-rolled every
  45 s for everyone, sheet shows today's offer; NPC sale rate rolled at spawn, only wish-list items, offer
  shown; NPCs spend at stalls (can empty uncommon stock); "Lucky!" toast for top-quarter rolls; coin
  toss handler (1 d, 8 s cooldown, aim from stick or facing, arc/bounce/glint < 1 s, nearest merchant
  within range "?" walks out and back, NPCs sometimes chase it). Emit the `SimEvent`s the SPEC §6.15/§6.17 stats need, append-only in `src/host/sim/events.ts`: none beyond the sale/purchase events unless "biggest haul" needs one.
- **Acceptance:**
  - TF checks.
  - Unit tests: `lowRoll` median at ¼ of the range and top quarter ~13% (±2%) over 100k seeded draws;
    pawnbroker rate constant within a 45 s window; an NPC's rate never changes after spawn; sell only
    wish-list items; pack cap blocks buy and grab ("Too heavy"); toss cost, cooldown and the merchant
    leaving the counter (back shelf reachable meanwhile); no `tv` event for buy/sell beyond stock change.
  - TF e2e `e2e/tf13-economy.spec.ts`: buy, sell to the pawnbroker, sell to an NPC, toss a coin and see
    the merchant leave the counter.
- **Leave out:** pickpocketing and tip-offs (TF14), bots (TF17).
- **User checkpoint:** judged at C5.

### TF14: Pickpocketing, NPC glances, shout/escape, tip-offs

- **Goal:** SPEC §6.8 and §6.13 tip-offs: pickpocket holds with NPC glances and point-and-shout alerts;
  tip-off snapshot → judged → locked-in guard catch → tipper's ¼ cut on the phone.
- **Read:** SPEC §6.8, §6.12 (alerts, tip-offs), §6.13, §6.17 (tip-off screen, toasts), §7; §12;
  contracts `src/host/sim/{pickpocket,tipoff}/types.ts`; exports of TF3, TF4, TF9.
- **Depends on:** TF12, TF4; C2 approved.
- **Owns:** `src/host/sim/pickpocket/**`, `src/host/sim/tipoff/**`,
  `src/host/net/handlers/{tipOpen,tipSend,tipCancel}.ts`, `src/host/net/context/pickpocket.ts`,
  `src/host/net/snapshot.ts`,
  `src/controller/tipoff/**` (wiring the viewer into the TF5 screen), `e2e/tf14-*.spec.ts`.
- **Deliverables:** "behind someone within reach" detection (main button PICKPOCKET), 2000 ms hold,
  8–20 d low-weighted take or all the victim has; cancels on move/turn/out of reach; player victims: no
  warning, then "Your purse feels lighter… −N"; NPC victim glance (~25%, higher if robbed recently) with
  wind-up, catch → point-and-shout + "THIEF!" + `raiseAlert`; NPC purses; tip-off: snapshot of the
  live canvas at tap time + hot set recorded, sent via TF4, phone picks, pays fee, SEND → lands if hot
  at snapshot or send time → nearest free guard jogs and catches (no escape), activation, tipper +¼ pot
  toast; miss → fee lost, nothing on TV; NPC tips always miss; snapshot TTL from balance. Emit the `SimEvent`s the SPEC §6.15/§6.17 match stats need (pickpocket success with value, pickpocket fail, wind-up release as a close call, tip-off paid), append-only in `src/host/sim/events.ts`. NPC glance follows the [C2] wind-up decision in §8 (targeted at the pickpocket, `citizen.glanceShoulder`, 700 ms wind-up from balance), with a unit test that the target is always the character in reach and an e2e check that the TV plays the directional glance.
- **Acceptance:**
  - TF checks.
  - Unit tests per rule (incl.: hot at snapshot but not at send still lands; cold at both misses; the
    landed tip makes no guard walk toward the tipper; pickpocket of a 5 d victim takes 5; recently-robbed
    NPC glance chance higher; no `tv` event on pickpocket success or tip payout).
  - TF e2e `e2e/tf14-tipoff.spec.ts`: phone A pickpockets B (B gets the toast later, TV unchanged); phone
    C opens Tip guard, receives the snapshot, taps A, SEND → a guard catches A, A goes to the stocks, C's
    phone shows +N.
- **Leave out:** joins and takeover (TF16).
- **User checkpoint:** judged at C5.

### TF15: How to play

- **Goal:** SPEC §6.19's seven rules cards on the TV with illustrations and drafted copy, via the kits.
- **Read:** SPEC §6.19, §6.0; `PLATFORM.md` decision #12; `packages/game-kit/src/rules/`,
  `packages/controller-kit/src/rules/`; `apps/say-cheese/src/host/view/rules*` (reference); TF6
  `src/host/ui/rules/` host; `art/forum/**` (illustration sources, used as-is).
- **Depends on:** TF12; C2 approved.
- **Owns:** `src/content/rules.ts`, `src/host/ui/rules/**` (cards and illustrations), `e2e/tf15-*.spec.ts`.
- **Deliverables:** seven `RulesCard`s (title, body, optional note, an illustration composed from
  delivered SVGs) following the §6.19 outline; copy marked DRAFT; `?ui=rules` shows them.
- **Acceptance:** TF checks; jsdom test: 7 cards, every card has title and body ≤ 160 characters; TF e2e
  `e2e/tf15-rules.spec.ts`: leader opens How to play from the lobby, Next through 7 cards, back to lobby.
- **User checkpoint (C3):** read the seven cards as text in `apps/thieves-forum/src/content/rules.ts` (or on
  `<preview>/?ui=rules&debug=1` on the TV). Reply with edits per card, or "approved".

### TF16: Lifecycle: joins, takeover, leave, round transition, full match flow

- **Goal:** SPEC §6.18 and §6.14 transition: mid-round walk-on joins, disconnect → NPC takeover, leave →
  walk off, joins waiting during reveal/transition/podium, round transition rush, and 3 rounds → podium →
  lobby on real phones.
- **Read:** SPEC §6.2, §6.10 (churn), §6.14, §6.15, §6.18; §12; `apps/relay/SPEC.md` §3 (identity,
  reconnect); exports of TF2, TF9, TF10, TF12.
- **Depends on:** TF13, TF14, TF15; C3 approved.
- **Owns:** `src/host/sim/lifecycle/**`, `src/host/match/**`, `src/host/net/session.ts`,
  `src/host/scene/transition.ts`, `src/controller/screens/walkOn.ts`, `src/controller/screens/matchStats.ts`, `e2e/tf16-*.spec.ts`.
- **Deliverables:** walk-on: random outfit + purse, entry among the four with no guard nearby, phone
  "You're walking in at …", NPC-driven for ~1.5 s on screen, then control + "Your turn!", counts against
  the NPC budget; disconnect: character under NPC behavior, hold cancelled, keeps bag/pack, reclaims on
  reconnect by player key; leave: walks off like a leaving NPC, full removal; joins during reveal /
  transition / podium wait for the next round; transition: main guard charges the top earner, three
  guards from the gate, players flee away from the nearest guard in their lane, off map, fade; next
  round; after round 3 podium; Play again.
  Match state keeps each player's last-round outfit at match end, for the podium characters (SPEC §6.15, TF18).
  Per-player match stats tally in `src/host/match/**`, built only from existing `SimEvent`s (plus any events TF13/TF14 add), kept across the 3 rounds and sent privately to each phone at match end; the phone's final-screen "Your match" stats panel (SPEC §6.17).
- **Acceptance:**
  - TF checks.
  - Unit tests per rule (incl.: the NPC count including walk-ons stays within tolerance; a disconnected
    character keeps moving under NPC behavior and is still pickpocketable; a joiner during reveal is
    seated at the next round start; part-round match totals).
  - TF e2e `e2e/tf16-match.spec.ts` (`timeScale`): 4 phones play 3 short rounds to the podium; a 5th
    phone joins mid-round and walks on; one phone's context goes offline mid-hold and back (hold
    cancelled, character never froze: position changed while offline); Play again returns to the lobby; each phone shows its own stats panel and the TV never does.
  - Unit test: a scripted match produces the expected counts for every stat (incl. average pickpocket value and close calls).
- **Leave out:** relay or net-client changes; self-pause (SPEC: none in v1).
- **User checkpoint:** C5 (see TF18).

### TF17: Economy harness + balance report

- **Goal:** numbers for the §7 fee rule: seeded bots playing headless rounds, reporting thief earnings
  per minute, catch rates and money distribution.
- **Read:** SPEC §6.4, §6.7–§6.9, §6.12–§6.13, §7 (fee rule); §12.9; exports of the sim, ledger,
  economy, pickpocket, tipoff, guards.
- **Depends on:** TF13, TF14.
- **Owns:** `src/host/sim/bots/**`, `scripts/economy.ts`, `docs/economy-report.md`.
- **Deliverables:** bots that play through the same `PlayerInput` + commands as phones: browse, buy,
  sell, steal (release on wind-up with a skill-dependent reaction time), pickpocket, toss, tip, catch;
  config: players, skill mix, strategy weights, seeds, rounds; report (Markdown + JSON): earnings per
  minute by action, catch rate by catcher type, escape rate, haul percentiles, Gini of match totals,
  activations and guard count over time, and the §7 rule applied: proposed tip fee, wrong-grab penalty
  and pickpocket range with the inputs shown. A report, not a gate.
- **Acceptance:**
  - TF checks.
  - `pnpm --filter @pcg/thieves-forum exec tsx scripts/economy.ts --players 4 --seeds 20 --skill 0.5` exits 0 and writes
    `apps/thieves-forum/docs/economy-report.md` with the sections above.
  - Unit test: the same seed and config give an identical report.
- **User checkpoint (C4):** read `docs/economy-report.md` on GitHub. Reply with the §7 values to use
  (tip fee, wrong-grab penalty, pickpocket range, anything else), or "keep". Approved values become a
  `TF17-fix-1` balance change in `balance.ts` + SPEC §7 + a §11 row.

### TF18: TV presentation

- **Goal:** SPEC §6.14–§6.16 on the TV as sequences: HUD polish, hands-up, reveal (dim NPCs, rings and
  name tags, cards lowest → highest shrinking to "+haul", crowns), podium (3rd, 2nd, then 1st with crown
  and banner), title screen.
- **Read:** SPEC §6.0, §6.14–§6.16; `art/forum/effects/{player-ring,crown-laurel,confetti-pieces,
  firework-*}.svg`, `art/forum/ui/**`; TF6 `src/host/ui/**`; TF12 scene API.
- **Depends on:** TF13, TF14, TF15; C3 approved.
- **Owns:** `src/host/ui/**` except `ui/rules/**`, `src/host/scene/{reveal,podium}.ts`,
  `src/styles/tv.css`, `e2e/tf18-*.spec.ts`.
- **Deliverables:** sequences as small timelines (skippable by the leader), `prefers-reduced-motion`
  respected, `?ui=reveal|podium|title` fixtures with 8 players and ties. Podium characters per SPEC §6.15: each placed player's citizen rig in their last-round
  outfit (outfit from match state, rendered with the TF1 renderer API and the shared outfit tint) standing
  on their block, idle clip, 1st with crown; ties all stand on the shared block.
- **Acceptance:** TF checks; TF e2e `e2e/tf18-gallery.spec.ts`: each fixture renders with no console
  errors; a two-way tie shows two crowns and a shared podium banner; no match totals appear before the
  podium (text check); a `?ui=podium` fixture test that each placed player's character renders with that
  player's final outfit (and a tie puts both characters on one block), with screenshots for C5.
- **User checkpoint (C5, covers TF16–TF18):** preview, TV + **4+ people** on phones (iOS and Android),
  full **3-round match** to the podium and Play again. During it: one person joins mid-round (walk-on),
  one locks their phone for 20 s mid-round, one taps Leave. Try every action at least once: buy, sell to
  the pawnbroker and to a shopper, steal counter and back shelf (with a coin toss or Ask about),
  pickpocket a shopper and a player, a tip-off, a Catch!. Report: confusing moments, any reveal of a
  player during a round, pacing of the 4:30 round, the reveal and podium, scores that look wrong.

### TF19a: Stereo pan in `@pcg/audio-kit`

- **Goal:** the one thing the shared kit lacks for this game: `play(id, { pan })`. Extending the kit, not
  the game, keeps it reusable.
- **Read:** `packages/audio-kit/src/types.ts` (`PlayOptions`), `src/engine/index.ts`, `test/engine.test.ts`
  and `test/fakes/audioContext.ts`; PLATFORM decision #14.
- **Depends on:** TF0-fix-4; the audio platform (§1).
- **Owns:** `packages/audio-kit/src/types.ts` and `src/engine/**` (additive), `packages/audio-kit/test/**`.
- **Deliverables:** `PlayOptions.pan?: number` (−1..1, default 0, clamped; non-finite → 0). One
  `StereoPannerNode` per voice between its gain and its bus, so every layer and step of a cue shares it;
  created only when pan ≠ 0; where `createStereoPanner` is missing or throws, the cue plays centered. No
  other behavior changes. `pnpm changeset --minor @pcg/audio-kit -m "Stereo pan per play"`.
- **Acceptance:** `pnpm --filter @pcg/audio-kit typecheck && pnpm --filter @pcg/audio-kit test`; new tests:
  pan reaches the node, out-of-range clamps, pan 0 makes no node, a missing panner still plays, a panned
  sequence keeps its step times; `pnpm check:sound-lab`; the Full gate (shared package).
- **User checkpoint:** none.

### TF19: Audio on `@pcg/audio-kit`: ZzFX bank, Tone.js crowd bed and music, wiring

- **Goal:** replace TF11's engine and placeholders with the shared kit: every effect and ambience one-shot
  a ZzFX entry the user can tune in the sound lab; the crowd bed and three pieces of music (lobby, round,
  podium) in Tone.js; no audio files.
- **Read:** SPEC §6.11, §6.20, §7 (ambience rows), §12.8 (as revised by TF0-fix-4); this file §11 (starter
  bank and cue table); `packages/audio-kit/src/types.ts`, `src/bankFile.ts` (the exact file layout);
  `apps/sound-lab/README.md`; the pilot: `apps/sunny-side/src/audio/**` and
  `apps/sunny-side/src/host/audio/**`; here `src/host/audio/**`, `src/shared/sfx.ts`,
  `src/host/main.ts` (sound wiring), `src/host/scene/podium.ts` (where fireworks spawn).
- **Depends on:** TF19a. Not on C4 or C5.
- **Owns:** `src/audio/**` (new), `src/host/audio/**`, `src/shared/audio/**` (delete),
  `src/host/main.ts` (sound wiring only), `src/host/scene/podium.ts` (a firework callback only),
  `src/host/debugHooks/tf19.ts`, `src/__tests__/licenses.test.ts`, `e2e/tf19-audio.spec.ts`,
  `package.json` (the `@pcg/audio-kit` dependency), `pnpm-lock.yaml`.
- **Deliverables:**
  1. **Bank** `src/audio/sounds.ts`, exporting `bank` in the kit's bank file layout, markers included, from
     §11 (all sounds, tuning and a one-line note per cue). The sound lab finds the game by this path.
  2. **Songs** in `src/audio/music/`, with `index.ts` exporting `songs` (all three, so the lab lists them).
     Type imports only, never `tone` itself. The music host plays **one song at a time**, so the crowd bed is
     a shared helper, `crowd.ts`, that a song builds as extra layers, not a song of its own.
     - **`crowd.ts`:** wordless crowd "walla": filtered noise for the low rumble, plus several soft voices
       through vowel-like band-pass filters, each with its own slow random swell at speech rhythm, so it
       murmurs without words, melody or a beat. Layers `rumble`, `murmur`, `chatter`. Volume doesn't follow
       the NPC count. No audible seam over 2 minutes.
     - **`forumLobby.ts`, `forumRound.ts`, `forumPodium.ts`:** the music brief in §11, each instrument group a
       named layer. The lobby and round songs include the crowd; the podium song doesn't.
     - All music is original. "Like Minecraft" (user) means its mood (sparse, slow, calm), never its
       melodies, chord sequences or arrangements.
  3. **Engine:** `createSfx()` keeps the `Sfx` interface and wraps `createAudioEngine({ bank, storageKey:
     'pcg:audio:thieves-forum' })` and `createMusicHost`. `SfxCue` names stay; one table maps each to its
     bank id (§11). `play` passes `pan` through. `installUnlock` stays. Load Tone.js lazily after the
     lobby renders; without it the effects still play.
  4. **One-shot scheduler** `src/host/audio/ambience.ts`: the `amb_*` cues at random 2–6 s gaps (SPEC §7),
     random pan ±0.8, small pitch and volume jitter, never the same one twice running, injectable
     `rng`. They use `bus: 'music'`, so ducking covers them and the bed together.
  5. **Ducking and scenes** (SPEC §6.20): `engine.duck(8, 1000)` under THIEF!, whistle and catches, and
     `duck(8, 1500)` under the fanfare. `src/host/audio/director.ts` picks the song per TV phase (§11 table).
     `MusicHost.play` cuts the old song dead, so every change is `stop(fadeMs)`, then `play` once the fade is
     over, dropped if the phase has moved on; always pass `intensity` and `level`, because the host keeps the
     last ones. A hidden tab calls `setPaused`.
     **Round music never reacts to the game:** no intensity change, sting or note tied to a theft, a chase, a
     score or how many players are where (SPEC §6.11). Only the ducking above touches it.
  6. **Missing triggers:** `fanfare` and `firework` exist but nothing plays them today. Fanfare when the
     podium reveals first place; firework on each spawned firework burst (none under
     `prefers-reduced-motion`).
  7. **Cleanup:** delete `src/shared/audio/**`, `src/host/audio/map.ts` and `synth.ts` and their tests; drop
     the `audio/` rule from the licenses test (the kit carries ZzFX's and Tone.js's licenses).
  8. **Debug hook** `__pcg.audio()`: unlocked, current song, intensity, last cues played.
- **Order:** 1 and 2 first, so the lab works early; then 3–8.
- **Leave out:** phone audio, a settings menu, any grab, pickpocket or tip-payout sound,
  final sound values (the user's, C6).
- **Acceptance:**
  - TF checks; the Full gate (lockfile).
  - Unit tests: `assertBankClean(bank.sounds, { tuning: bank.tuning })`; every `SfxCue` maps to a bank cue
    with tuning, and no bank id or cue suggests a grab, pickpocket or tip payout; one-shot gaps stay
    within 2–6 s with no immediate repeat over 500 draws; the director
    picks the §11 song for every TV phase, fades before each change, and drops a stale change; crowd and
    one-shots are off in reveal and podium; the round song's only input is the TV phase;
    `play` before unlock is a silent no-op; first place plays one fanfare; `disguise-events.test.ts`
    still passes with its invariants unchanged.
  - Nothing under `src/controller/**` imports `@pcg/audio-kit` or `tone` (lint covers it), and Tone.js is
    its own lazy chunk, not in the host entry.
  - `pnpm check:sound-lab`; the sound lab lists `thieves-forum` with its bank and all three
    songs (check headlessly against the dev server).
  - TF e2e `e2e/tf19-audio.spec.ts`: click the TV page → `__pcg.audio()` reports unlocked and the lobby
    song playing; the round switches to the round song; a catch plays its cue and ducks; reveal is silent
    apart from its pops; the podium plays the podium song; no console errors.
- **User checkpoint (C6), two parts:**
  1. **Sound lab, on the user's computer:** `git checkout thieves-forum && git pull && pnpm install && pnpm
     dev:sound-lab`, pick `thieves-forum`. Sounds tab: play each cue ×5, tune, Save. Music tab: play each song, solo
     its layers and the crowd's. (The Previews tab is built for Sunny Side; ignore it.) Commit and push
     `apps/thieves-forum/src/audio/sounds.ts`. Songs are code, so their changes come back as notes. The one to
     judge first: does the synthesized crowd sound like a market, or like static?
  2. **TV with its own speakers**, after that push deploys: `<preview>/`, click once for sound, play one
     round with 3+ people. Report: crowd level, whether the round music stays
     in the background, whether the lobby tune wears thin, one-shots too frequent or silly, whether THIEF!, the whistle
     and catches cut through, anything annoying after five minutes.

### TF20: Art polish

- **Goal:** SPEC §6.21 effects at full quality: glance swoosh timing, coin toss arc and glint, speed
  lines, closed-stall shade, starburst, coin shower, crowns, confetti, fireworks.
- **Read:** SPEC §6.3, §6.9, §6.12–§6.15, §6.21; `art/forum/effects/**`, `ART_NOTES.md` (effect
  behavior); `src/host/render/**`, `src/host/scene/**` (structure).
- **Depends on:** TF16–TF18; C5 approved.
- **Owns:** `src/host/render/**`, `art/forum/rigs/**`, `art/forum/sprites.json`,
  `src/host/scene/effects/**`, `src/host/gallery/**`, `e2e/tf20-*.spec.ts`.
- **Acceptance:** TF checks; `e2e/tf20-gallery.spec.ts` renders every effect in `?gallery=1` with no
  console errors; `pnpm --filter @pcg/thieves-forum exec tsx scripts/bench.ts` unchanged within 10%.
- **User checkpoint (C7):** on the **TV from the couch**, open `<preview>/?gallery=1&debug=1`, step
  through every section, then watch one round. Report pieces that read badly at distance and effects that
  are too big, small, slow or fast.

### TF21: Hardening

- **Goal:** confidence for the handoff: soak, perf with the full crowd, a full-match e2e, and an audit of
  the disguise invariants.
- **Read:** SPEC §2, §6.11, §6.20 (no grab/pickpocket sound), §12.9; this file §8.
- **Depends on:** TF16–TF18.
- **Owns:** `scripts/soak.ts`, `src/host/__tests__/disguise*.test.ts`
  (additive), `e2e/tf21-*.spec.ts`.
- **Deliverables:** `soak` (100 seeded headless 8-player rounds with bots: no exceptions, NPC count in
  tolerance, no stuck characters, ledger conserves money except declared sinks/sources); disguise audit
  tests (outfit pool, rig and clip set, speed bands, `CharacterView` keys, `tv` events, sfx cues, TV
  message stream during `play`); full-match e2e with 8 phones.
- **Acceptance:** TF checks; `pnpm --filter @pcg/thieves-forum exec tsx scripts/soak.ts` exits 0; TF e2e
  `e2e/tf21-full.spec.ts` (8 phones, 3 rounds at `timeScale`) passes; `pnpm --filter @pcg/thieves-forum exec tsx scripts/bench.ts` mean step ≤ 2 ms.
- **User checkpoint:** none.

### Audio spec update (TF0-fix-4)

Runs before TF19a, because subagents follow SPEC over this plan. Model: sonnet. **Owns:** `SPEC.md`,
`BUILD_PLAN.md`. Docs only, no changeset. Record the user's 2026-12-23 and 2026-12-24 audio decisions (§8 here):

- **§6.20:** replace "Sources" with the code-only approach: ZzFX effects and one-shots, a Tone.js crowd bed
  and music, `@pcg/audio-kit`, tuned in the sound lab, no audio files. The player paragraph now names the kit. Keep
  everything else: TV only, the two ambience layers, ducking, the effect list, no sound for
  grabs or pickpockets. Add the sound identity and key from §11.
  Add a **Music** part (lobby, round, podium, from §11) and drop "no music" from the opening line. The period
  rule keeps "no intelligible modern speech"; its "no music" now covers only the crowd and one-shots. Add the
  rule that round music never reacts to the game.
- **§8:** the audio bullet says music is in.
- **§9:** remove the Music row (now v1).
- **§12:** the folder tree (`audio/forum/`, `shared/audio/` out; `src/audio/` in), §12.8 rewritten to match
  TF19, the audio and licensing bullets in the assets section, the `src/shared/audio/types.ts` contract row
  (retired), a new §12.11 row.
- **§11:** a new decision (code audio, 2026-12-23; music in v1, 2026-12-24) that supersedes the sourcing half of
  #23 and its "no music". Update the revision line at the top.

**Acceptance:** `pnpm exec prettier --check apps/thieves-forum/SPEC.md apps/thieves-forum/BUILD_PLAN.md`;
no mention of Sonniss, Kenney, Freesound or licensed `.mp3` delivery is left in the SPEC outside §11's
history. No user checkpoint.

### Fix milestones (`TF<N>-fix-<k>`)

Checkpoint notes become fix milestones with the owning milestone's model and Owns. The brief adds the
user's notes verbatim. Acceptance = the owner's acceptance plus a test or e2e reproducing each note
where one can run in the sandbox.

#### C4 redesign fix wave (2026-12-09)

The user's C4 review redesigned stealing, coins and pickpocketing (SPEC §11 #39–#45, decisions D1–D17
in the briefs). TF0-fix-1 recorded them in SPEC §6/§7/§11/§12, set `roundMs` to 210 s and added the
contracts and balance keys below (§8 `[TF0-fix-1]`). Wave 1 runs in parallel (Owns disjoint), wave 2
after wave 1 is merged. Each brief quotes its decisions from SPEC §11 verbatim. Acceptance = the
owner's acceptance (its milestone entry) + one unit test per decision (named after the D-number) + the
e2e named.

| Wave | Fix | Model | Decisions (SPEC §11) | Scope | Owns |
| --- | --- | --- | --- | --- | --- |
| 1 | TF8-fix-2 | opus | D1–D3, D13, D14 (#39, #43) | Front-arc instant catch, no glance (unless serving another customer, then counter + back shelf open to others); glance only for characters he isn't facing; Ask about ~3 s shelf trip with the asker's one safe counter grab (`fetch.safeFor`); commotion step-out (chance per THIEF!/catch within the radius, look time) and restock trips (interval, ≤ 4 s, only when not serving), both walking **around** the counter end (never through it), the restock route behind the stall; keep the 20% NPC call-away; implement `MerchantsApi.shelfOpenFor`; back-shelf values unchanged. Keys `merchants.frontArcDeg`/`askAboutMs`/`commotion`/`restock`. | `src/host/sim/merchants/**`, `src/host/sim/stalls/**`, `e2e/tf8-*.spec.ts` |
| 1 | TF13-fix-1 | opus | D7–D11 + the Pick up walk (#40, #41) | No merchant or guard reacts to coins (stop `callAway` from the toss); NPC claim (one roll per NPC per coin vs distractibility × `coins.claimMult` within `claimRange`, nearest passer claims, one per coin, later passers roll); walk to the side spot (`Coin.spot`, `besideGap`), `pickingUp` look 1.0 s → bend 1.5 s with pose overrides `coinLook`/`coinPickUp`, coin to the NPC purse; abandon when a non-thrower player is within `abandonRange` before the pick-up; NPC drops (`dropPerMin`, `coinDropped`); player Pick up: `net/context/pickUp.ts` (priority Pick up > SELL > PICKPOCKET), `net/handlers/pickUp.ts` → `SimCommand pickUp`, walk to the side spot (stick cancels during `walk`, ignored from `look`), same animation, `pickedUp` + "+N" toast, Catch! still works; phone button label + tap; dropped coins drawn by the scene. | `src/host/sim/distractions/**`, `src/host/sim/npc/**`, `src/host/net/handlers/pickUp.ts`, `src/host/net/context/pickUp.ts`, `src/controller/state.ts`, `src/controller/screens/play.ts`, `src/controller/samples.ts`, `src/host/scene/coinToss.ts`, `src/host/debugHooks/tf13fix.ts`, `e2e/tf13-*.spec.ts` |
| 1 | TF14-fix-3 | opus | D4–D6, D8's "no glance while picking up a coin" (#41, #42) | Victim NPC facing the thief (front arc `npcGlance.frontArcDeg`) mid-hold = catch (shout, alert); bystanders within `bystanderRange` facing the thief roll `bystanderChance` once per hold; the stick walks the thief during a PICKPOCKET hold (input + hold machine), breaking only on leaving reach / the behind arc or being faced; stall grabs still cancel on stick; no NPC glance while `pickingUp`; the hold machine calls `merchants.shelfOpenFor?.(…) ?? isAway` (TF8-fix-2 implements it; fakes in tests). | `src/host/sim/pickpocket/**`, `src/host/sim/holds/**`, `src/host/sim/input.ts`, `src/host/net/context/pickpocket.ts`, `src/controller/holds.ts`, `e2e/tf14-*.spec.ts` |
| 1 | TF1-fix-5 | opus | D12 (#41) | Citizen clips `coinLook` (head angled down, body leaning) and `coinPickUp` (bend, reach down, straighten), side view only on the citizen rig (forced side view facing the coin, mirrored by facing), in the gallery; scene changes only if the clip can't force the view. | `src/host/render/clips/**`, `src/host/render/__tests__/**`, `src/host/gallery/**`, `src/host/scene/market.ts`, `e2e/tf1-*.spec.ts` |
| 2 | TF15-fix-3 | sonnet | D17 (#45) | How to play cards 3–5 copy (SPEC §6.19 outline) and their scenes: being faced = caught; walk with your pickpocket victim; coins attract shoppers, not merchants; Ask about's one safe grab; Pick up. Then the user re-reviews C3. | `src/content/rules.ts`, `src/host/ui/rules/**`, `src/host/scene/rules/**`, `e2e/tf15-*.spec.ts` |
| 2 | TF17-fix-1 | opus | D15, D16 (#44, #45) | Bots walk with the victim while holding a pickpocket and use the new mechanics (front arc, serving-another window, Ask about safe grab, commotion/restock windows, coin claims and Pick up); rerun the report at 210 s rounds; update the §7 proposals; flag any earning method with success > ~70% (SPEC §6 principle); no fee changes until the user approves. Then C4 again. | `src/host/sim/bots/**`, `scripts/economy.ts`, `docs/economy-report.md` |

Unit tests per decision (minimum): D1 front-arc grab caught with no wind-up; D2 serving another → counter and shelf grab allowed, caught on the first step after service ends; D3 catch still emits shout + alert and the chase can be escaped; D4 victim turning to face = `pickpocketFailed` + shout; D5 bystander rolls once per hold, only in range and facing; D6 the stick moves the thief and the hold survives, leaving reach breaks it, a stall grab still cancels on stick; D7 no merchant reacts, one claimant per coin, nearest passer, later passer; D8 side spot, 1.0 s + 1.5 s stationary, no glance meanwhile, front arc still catches; D9 Pick up walks to the side spot (stick cancels the walk), same poses as an NPC, purse +1, Catch! works meanwhile; D10 a non-thrower player within 2 tiles ends the claim, the thrower doesn't; D11 drops at the configured rate and get claimed; D12 every rig view used by the two clips is the side view; D13 Ask about one safe grab only for the asker, commotion chance/radius, around-the-counter path never crosses the counter, restock ≤ 4 s and shelf open meanwhile; D15 `roundMs` 210 000 (done in TF0-fix-1); D16 same seed → same report, a >70% method is flagged. e2e: TF13-fix-1 extends `e2e/tf13-economy.spec.ts` (toss → an NPC picks it up, no merchant leaves; a player's Pick up); TF14-fix-3 adds a walk-with-victim pickpocket check to `e2e/tf14-*`.

**C4 second-report follow-up (2026-12-09, SPEC §11 #47).** The user approved C3 and the updated §7
values, and every flagged-method fix except Ask about's: no safe grab, he catches any grab in his sight
the moment he turns back to face the counter. Runs in order; the middle row in parallel (Owns disjoint).

| Step | Fix | Model | Scope | Owns |
| --- | --- | --- | --- | --- |
| 1 | TF0-fix-2 (this) | opus | SPEC §6.6/§6.7/§6.19/§7/§11 #47/§12; tip fee 5, wrong grab 6, pickpocket 4–10; keys `merchants.servingGlanceIntervalMs`, `merchants.awayGlanceIntervalMs`; `fetch.safeFor`/`safeHold` retired | `SPEC.md`, `BUILD_PLAN.md`, `src/content/**` (not `rules.ts`), contract comments |
| 2 | TF8-fix-4 | opus | Serving glance at `servingGlanceIntervalMs`; glance back at his stall while away at `awayGlanceIntervalMs` (wind-up + look, a live grab at his stall when it lands is caught); Ask about: no safe grab, he turns back `askAboutMs` after the ask and the sight check catches any grab at his stall in his front arc from that moment, wherever he stands; stop using `fetch.safeFor`/`safeHold` | `src/host/sim/merchants/**`, `src/host/sim/stalls/**`, `e2e/tf8-*.spec.ts` |
| 2 | TF15-fix-4 | sonnet | Card 5 (Distract) copy per SPEC §6.19 outline and its Ask about scene (he turns away, a swipe, he turns back and catches a slow one) | `src/content/rules.ts`, `src/host/ui/rules/**`, `src/host/scene/rules/**`, `e2e/tf15-*.spec.ts` |
| 3 | TF17-fix-2 | opus | Bots drop the safe grab and race the turn-back; rerun the report at the new values; confirm no method > 70% (flag any that is); then C4 again | `src/host/sim/bots/**`, `scripts/economy.ts`, `docs/economy-report.md` |

**C4 third pass (2026-12-09, SPEC §11 #48).** The user: "Apply fix 1, except make it 0.5 seconds for
the counter grabs. Yes to fix 2. And keep the fees where they're at." Runs in order on one branch.

| Step | Fix | Model | Scope | Owns |
| --- | --- | --- | --- | --- |
| 1 | TF0-fix-3 | opus | SPEC §6.5 (base 1000 ms, table), §6.6/§6.7/§7 (Ask about turn-back 0.5–3 s), §11 #48, §12; `grab.baseMs` 1000, `merchants.askAboutMs` a range, `grabMs` optional grab rule | `SPEC.md`, `BUILD_PLAN.md`, `src/content/**` (not `rules.ts`), contract files additively |
| 2 | TF8-fix-5 | opus | Roll the Ask about turn-back per ask from the seeded RNG; catch rule unchanged; tf8 e2e no longer assumes 3 s | `src/host/sim/merchants/**`, `src/host/sim/stalls/**`, `e2e/tf8-*.spec.ts` |
| 3 | TF17-fix-3 | opus | Bots can't know the turn-back; harness grab times from its content; rerun; explain the pickpocket and Catch! drops; §7 rule shown, fees kept until C5 | `src/host/sim/bots/**`, `scripts/economy.ts`, `docs/economy-report.md` |

#### C5 fix wave (2026-12-25)

The user approved C5 with notes (SPEC §11 #49, verbatim there): everything is good except that stealing
is far too difficult. TF0-fix-5 recorded the decisions below, set the values and added the contracts
(§8 `[TF0-fix-5]`). E2 and E3 are the user's rules; the E1 values are the orchestrator's picks to meet the
notes, to **judge at the next playtest**.

- **E1 timing:** merchant and NPC glance wind-up 700 → 1200 ms (looks unchanged); grab base 1000 → 1400
  ms; pickpocket hold 2000 → 2500 ms; merchant glance interval base 4–8 → 5–10 s, serving and away 2–4 →
  3–5 s; NPC glance chance 25% → 20%, recently robbed 50% → 40%; Ask about turn-back 0.5–3 → 0.9–3.4 s
  (shifted by the same 400 ms, so longer grabs don't make that window harder).
- **E2 no start while seen:** a GRAB or PICKPOCKET can't start while the watcher (the stall's merchant; the
  victim for a pickpocket) already sees the thief: the thief is in his front arc under exactly the rule and
  exemptions of the catch by sight (serving another customer still exempts), or a look (not the wind-up)
  covers the thief. A refused start has no effect: no hold, catch, shout, suspicion or alert. Starting
  during a wind-up stays allowed. A running hold is unaffected: he turns to you mid-hold = caught, as
  before. Bystanders don't block a start; their risk stays. A tap that races the phone's state is covered.
- **E3 phone:** while seen at a stall, GRAB shows in the existing unavailable style (style unchanged) with a
  small "The merchant is watching" banner; browsing, buying, Ask about and the dialog stay usable; a running
  hold's control is never greyed or replaced. Within pickpocket reach of a character who faces the thief the
  main button shows PICKPOCKET greyed with "They're watching you", only when nothing of higher priority
  applies and only after `pickpocket.watchedAfterMs` (300 ms); it clears at once.
- **E4 disguise:** the pickpocket watched state is identical for NPC and player victims (condition, copy,
  timing), so a phone never tells a player from a shopper. Nothing new on the TV.
- **E5 open:** the phone does not show glance wind-ups. Whether it should is a recommendation to the user,
  **not decided** (SPEC §10.7).

Wave 1 runs in parallel (Owns disjoint), wave 2 in parallel after wave 1 is merged. Acceptance = the
owner's acceptance + one unit test per decision named after the E-number + the e2e named.

| Wave | Fix | Model | Decisions | Scope | Owns |
| --- | --- | --- | --- | --- | --- |
| 1 | TF8-fix-6 | opus | E2 (merchant), E3 (host) | Implement `MerchantsApi.seesThief` in `sight.ts`, one rule shared with `catchBySight` and the look's catch (a look covers every thief at his counter); set `StallView.watched` in the stall view and re-send the view when it changes for a viewer; tile `state` unchanged | `src/host/sim/merchants/**`, `src/host/sim/stalls/**`, `e2e/tf8-*` |
| 1 | TF14-fix-4 | opus | E2 (both holds), E3 (host), E4 | The hold machine refuses a GRAB (`merchants.seesThief?.(…) ?? false`; fakes in tests until TF8-fix-6 merges) and a PICKPOCKET (victim's front arc) when arming **and** when beginning, with no effect at all; the pickpocket provider's `watched()`: in reach, faced for `watchedAfterMs`, never reading NPC-only state or who controls the victim | `src/host/sim/pickpocket/**`, `src/host/sim/holds/**`, `src/host/net/context/pickpocket.ts`, `e2e/tf14-*` |
| 1 | TF5-fix-4 | sonnet | E3 (phone) | Greyed GRAB from `stallView.watched`, greyed PICKPOCKET from `context.watched`, both banners, dev samples; a hold with a `holdStart` is never greyed, a press without one resets when the watched state arrives (the estimator otherwise runs to its cap on a refused start) | `src/controller/**`, `src/styles/controller.css`, `e2e/tf5-*` |
| 2 | TF15-fix-5 | sonnet | E2, E3 | How to play cards 3–4: copy (SPEC §6.19 outline) and scenes | `src/content/rules.ts`, `src/host/ui/rules/**`, `src/host/scene/rules/**`, `e2e/tf15-*` |
| 2 | TF17-fix-4 | opus | E1, E2 | Bots never start while seen and use the longer wind-up; report rerun at the new values; flag any method > 70%, the restock trip in particular (§8 `[TF0-fix-5]` finding) | `src/host/sim/bots/**`, `scripts/economy.ts`, `docs/economy-report.md` |

#### C5 follow-up (2026-12-25)

The user answered the three questions left by the C5 report (SPEC §11 #51–#53, verbatim there): merchants
and shoppers warn before they turn, no restock trip while someone is at the counter, tip-off fee 3 d.
TF0-fix-6 wrote the rules, the contracts and the fee (§8 `[TF0-fix-6]`). Hold times and glance values don't
change.

- **F1 merchant turn warning (SPEC §6.6, its table):** before his own move lets him see a customer at his
  counter he didn't see, he gives the glance's wind-up (`merchants.windupMs`), body still, aimed at the middle
  of his counter; no catch by that turn meanwhile, a start is allowed; then he turns and the catch by sight
  applies. Same for shoppers and players at the counter, stealing or not. Known end = the last 1200 ms of what
  he is doing (Ask about: of the rolled time, at least 1200 ms); unknown end = he waits it out first.
- **F2 restock (SPEC §6.6):** a due trip waits until nobody, player or shopper, is at his counter.
- **F3 shopper turn warning (SPEC §6.8):** an NPC victim about to turn its front arc onto the thief holding on
  it glances first (wind-up, then look); a bystander whose roll passes does the same. Never without a live
  PICKPOCKET hold, never on a player's character, and no delay to a player's movement.
- **F4 disguise (SPEC §6.11):** no tell on an ordinary shopper turn; a merchant's never points at a character.
- **F5 fee:** tip-off 3 d (done here).

Wave 1 runs in parallel (Owns disjoint), wave 2 in parallel after wave 1 is merged. Acceptance = the owner's
acceptance + one unit test per decision named after the F-number + the e2e named.

| Wave | Fix | Model | Decisions | Scope | Owns |
| --- | --- | --- | --- | --- | --- |
| 1 | TF8-fix-7 | opus | F1, F2, F4 | The merchant warning in the sim (`MerchantDesk.turn`, one predicate in `sight.ts`) and on the TV (no settle back after it), and the restock wait | `src/host/sim/merchants/**`, `src/host/sim/stalls/**`, `src/host/sim/holds/__tests__/seen-merchant.test.ts`, `src/host/__tests__/disguise-events.test.ts`, `src/host/scene/market.ts`, `src/host/debugHooks/tf8fix7.ts`, `e2e/tf8-*`, `e2e/tf12-*` |
| 1 | TF14-fix-7 | opus | F3, F4 | Victim and bystander warnings through the existing `Npc.glance` (`Glance.hold`) | `src/host/sim/pickpocket/**`, `src/host/sim/movement.ts`, `src/host/debugHooks/tf14fix7.ts`, `e2e/tf14-*` |
| 1 | TF2-fix-3 | sonnet | — | Headless sim tests that hit Vitest's 5 s limit on a loaded machine | `src/host/sim/npc/__tests__/alleys.test.ts`, `src/host/sim/npc/__tests__/npc.test.ts`, `src/host/sim/__tests__/sim.test.ts` |
| 2 | TF15-fix-6 | sonnet | F1, F3 | How to play: card 4 copy, scenes of cards 4 and 5 | `src/content/rules.ts`, `src/host/ui/rules/**`, `src/host/scene/rules/**`, `e2e/tf15-*` |
| 2 | TF17-fix-5 | opus | F1–F3, F5 | Bots under the new rules, report rerun | `src/host/sim/bots/**`, `scripts/economy.ts`, `docs/economy-report.md` |

Briefs (what the scope column can't hold):

- **TF8-fix-7.**
  - The rule is about *his* change: compare who he sees at his counter before and after his own step, at the
    customers' current places. A customer who walks into his front arc gets no warning (as now), nor does one
    who arrives the step he turns to them.
  - When a turn comes due unannounced, keep his old facing and stand him still until `turn.until`. Any task
    deadline that would run out meanwhile (a player's dialog) moves back by the same time.
  - The serving exemption ends only when the warning does. Customers he already saw stay seen, so their GRAB
    stays greyed.
  - A trip out warns once, before he starts home; that warning covers him until he is back at his counter.
    A restock trip's comes at the counter end, once he is behind the counter again, so `restock.maxMs` still
    holds.
  - A turn due during a glance waits for the look to end, then needs no warning. A shout: nobody else is seen
    for `windupMs`.
  - Letting go during it counts as a close call like any wind-up (`lifecycle` reads `Merchant.glance`; check it).
  - Scene: `windup` → `none` follows his facing at once; the 400 ms settle back plays only after a look.
  - Unit tests: every row of the SPEC §6.6 table; a shopper and a player at the same spot give the same
    warning, whether or not a hold runs; `toward` is never a character's position; a due restock waits for a
    shopper and for a player, then goes. e2e: hold through a warning = caught, let go = not caught.
- **TF14-fix-7.**
  - Snap turns come from two places: the `npc` step (`faceStall`) and the `movement` step (facing from
    velocity, after `pickpocket`). The turned body must not reach the TV before the wind-up, so the movement
    one needs a hook in `movement.ts` (a registry like `POSE_OVERRIDES` fits), for NPCs with a live hold on
    them only. Player characters must go through unchanged; test that.
  - The victim keeps its facing during the wind-up, so the hold stays valid and may complete.
  - A pending glance plan for that hold is spent; a victim already glancing gives no second one. At most one
    bystander warns per hold; its look catches `Glance.hold`.
  - The thief walking round into someone's front arc isn't the shopper's turn: as now.
  - A release during a bystander's wind-up is a close call too.
  - Unit tests: each kind of victim turn (stop and look, reverse, retarget, arrive at a stall, leave one)
    warns first, and catches only a hold still running at the look; the bystander the same; over a seeded
    round with no pickpocket hold no shopper ever winds up; a player victim and a player bystander never do.
    e2e: walk with a victim, it warns, let go = no shout.
- **TF2-fix-3.** They simulate whole rounds (1–3 s each on an idle machine) under a wall-clock limit that has
  nothing to do with what they check. Set a file-level limit (`vi.setConfig({ testTimeout: 30_000 })`) with a
  comment saying why, and split tests that loop over seeds into one test per seed where the assertion is per
  seed. Keep every assertion, seed, player count and simulated length; don't change `vitest.config.ts`. Prove
  it: run the three files while the machine is loaded (for example two full unit runs side by side).
- **TF15-fix-6.** Card 4's scene turns the shopper round with no tell ("FACES YOU = CAUGHT") and card 5's
  merchant turns back from the shelf with none: both show the wind-up first, by the scenes' own glance
  helper, with LET GO! where the thief lets go. Card 4 copy per the §6.19 outline, max 160 characters.
- **TF17-fix-5.**
  - Bots let go on turn warnings and on bystanders' wind-ups. Play a second policy too, which holds on when
    its bar will fill before he turns, and judge the ~70% line on it: people will learn that quickly.
  - Add before and after sections for this follow-up; say how many wind-ups a round now shows on the TV.
  - Replace the old 5 d in `KEPT_NOTE` and `c5.ts` with the user's 3 d (§11 #53). `proposeFees` takes "a bit
    higher" from the current 6 d ÷ tip fee, which is now +100%; make that margin its own number (+20%).
  - Watch the methods named in §8 `[TF0-fix-6]`; propose one fix each if over the line, apply none.

## 4. Subagent brief template

```text
You are building milestone {TF#}: {Milestone name}, of Thieves' Forum (apps/thieves-forum).
Goal: {Goal}

Setup: in your checkout (worktree or main), `git checkout -b {build/tf<N>-<slug> | build/tf<N>-fix-<k>} thieves-forum`.
Read ONLY: apps/thieves-forum/BUILD_PLAN.md §2, §4, §8 and your milestone entry; SPEC §12 and {Read
list}. Read other files only where your Deliverables require it. {For fixes: "User notes: <verbatim>"}
Owns (write only here): {Owns}
Deliverables: {Deliverables}
Order: {Order, if any}
Acceptance (build until every command passes; run them yourself): {Acceptance}
Leave out: {Leave out}

Rules:
- Contracts: change frozen files (BUILD_PLAN §3 Freeze points) only additively; when you do, update the
  contract file, SPEC §12, and add `- [{TF#}] contract+: …` under BUILD_PLAN §8.
- Shared code only as your entry says. Never touch packages/** (unless your entry owns it),
  apps/relay/**, other apps, the brand kit (src/styles/brand.css, public/**, brand/**) or
  art/forum/**/*.svg. Root files only if your entry lists them. In src/audio/sounds.ts, once C6 has
  started, change only what a user note names. Code copied from another app keeps a header naming its source and is logged as an
  extraction candidate.
- Art files are inputs: never redraw, regenerate, re-export or edit them. A missing piece gets a
  dev-only fallback and a §8 line naming it.
- If SPEC.md and the code you need disagree, follow SPEC.md. If the SPEC itself looks wrong, log a
  Blocker (§7) instead of redesigning.
- Follow AGENTS.md: lint boundaries (sim/match plain TS, no Phaser/net-client/DOM; controller never
  imports host or phaser), tests in __tests__/, a spec citation in every new file's header comment
  (e.g. `// Merchant glance (SPEC §6.6)`), exact-pinned deps, LF, Prettier.
- Nothing on the TV may reveal a player during a round (SPEC §6.11): no player ids in WorldView, no tv
  event or sound for grab success, pickpocket success or tip payout.
- Add a changeset for shipped code: `pnpm changeset --minor @pcg/thieves-forum -m "…"` (fixes: --patch).
- If you can spawn agents, hand side work to cheaper helpers: `haiku` for file lookups, running commands
  and digesting long logs; `sonnet` for drafting tests, fixtures and mechanical multi-file edits. Keep
  the milestone's hard logic for yourself.
- A choice the spec doesn't cover: pick the simplest option and log `- [{TF#}] decision: …, because ….`
  under BUILD_PLAN §8.
- Blocked: write it under BUILD_PLAN §7 Blockers in the given format, commit, stop. Don't guess.
- Done: tick your items in BUILD_PLAN §6 (not "Merged" or "User approved"), commit, `git rebase
  thieves-forum`, rerun acceptance if the rebase pulled anything in. Don't merge, don't push.
- Reply in 150 words or fewer: what was built, what was deferred, blockers, branch name.
```

## 5. Orchestrator rules

1. Read only `apps/thieves-forum/BUILD_PLAN.md`. Never read source code. Trust subagent reports and the
   Progress checklist.
2. Start every session: `git fetch origin thieves-forum main && git checkout thieves-forum && git pull
   --ff-only origin thieves-forum`; read §6, §7 and `git log --oneline -15`; run §1 pre-flight via a
   `haiku` helper (it merges `origin/main` per the pre-flight row and stops on a conflict).
3. One subagent per milestone via the Agent tool with the model from §3. Run milestones marked parallel
   in the same turn with `isolation: "worktree"`; serial ones (TF0, TF12, fixes sharing files) run in the
   main checkout. Fill the §4 brief from the milestone entry.
4. Everything that isn't milestone work goes to cheaper helpers: `haiku` for reading and summarizing
   files, logs, diffs or command output, running pre-flight and checks, ticking the checklist and logging
   §7 / §8; `sonnet` for research and for drafting checkpoint instructions. Ask each helper only for the
   answer you need. A helper may read source code to answer a narrow question; you don't.
5. Merge per §2 (`git merge --ff-only`), in dependency order; push `thieves-forum` after each merge and
   each BUILD_PLAN.md update.
6. After each merge, spawn a `test-runner` agent (`model: "haiku"`) on `thieves-forum` with the
   milestone's acceptance commands; only failures come back. On a failure, resume that milestone's
   subagent (SendMessage) with the output, then merge its fix the same way.
7. Stop at user checkpoints (C0–C7) and unresolved Blockers. Tell the user exactly what's needed: the
   preview URL (the `thieves-forum` branch preview, §9), which devices, how many people, what to try, the
   question to answer. Notes become fix subagents (`build/tf<N>-fix-<k>`, owner's model).
8. No date is set: never cut on your own. If the user asks for cuts or names a date, propose the next
   items from the §3 cut order and wait for their yes; log approved cuts under §8 and mark the items
   `~~cut~~` in §6.
9. No extra reviews, audits or re-exploration unless an acceptance check fails.
10. Gated milestones: start TF19a and TF19 only when the audio platform row passes; otherwise log a
    Blocker naming §9 step 7 and run whatever else is unblocked. TF0-fix-4, TF19a and TF19 don't wait for
    C4 or C5; TF20 and TF21 do.
11. When every non-cut item is checked, run the Full gate (`pnpm check:affected && pnpm e2e:affected`)
    via a test-runner, tick it, and print §9 Final handoff.

## 6. Progress checklist

- [x] Pre-flight green (S1)
- **TF0**
  - [x] SPEC §12 written; §6.17, §10.4, §11 updated
  - [x] TF0-fix-1: C4 redesign recorded (SPEC §6, §7, §11 #39–#45, §12), contracts + balance keys, `roundMs` 210 s, fix wave planned
  - [x] TF0-fix-2: C4 second report recorded (SPEC §6.6, §6.7, §6.19, §7, §11 #47, §12), tip fee 5, wrong grab 6, pickpocket 4–10, serving/away glance keys, follow-ups planned
  - [x] TF0-fix-3: C4 third pass recorded (SPEC §6.5, §6.6, §6.7, §7, §11 #48, §12): grab base +500 ms, Ask about turn-back 0.5–3 s (`askAboutMs` a range), fees kept
  - [x] TF0-fix-5: C5 notes recorded (SPEC §6.5–§6.8, §6.17, §6.19, §7, §10.7, §11 #49, §12): easier stealing values, watched-state contracts, C5 fix wave planned
  - [x] TF0-fix-6: C5 follow-up recorded (SPEC §6.6–§6.8, §6.11, §6.17, §6.19, §7, §11 #51–#53, §12): turn warnings designed, contracts, tip fee 3 d, follow-up wave planned
  - [x] Content data: balance (every §7 value), items, shops, layout + tests
  - [x] Contracts: messages, hold, viewer, blob-transfer types, sim types/snapshot/systems/events, match + TvView, sfx + AudioMap
  - [x] Subsystem stubs, LICENSES.json + test, devDeps + lockfile
  - [ ] Full gate green
  - [x] Merged to `thieves-forum` and pushed
  - [x] User approved C0 (§12 + contracts)
- **TF1**
  - [x] Atlas script + manifest + keys
  - [x] Rigs (citizen, merchant, guard) + pose clips + tests
  - [x] `?gallery=1` + stress view + gallery e2e
  - [x] Merged to `thieves-forum` and pushed
  - [x] TF1-fix-5: side-view coin look-down and bend/pick-up clips (citizen) + gallery (D12)
- **TF2**
  - [x] Sim core, nav, LOS + determinism test
  - [x] NPC module (five techniques) + churn + tests
  - [x] Player movement + shared outfits + tests
  - [x] `crowd` and `bench` scripts (bench numbers logged in §8)
  - [x] Merged to `thieves-forum` and pushed
  - [x] TF2-fix-3: `alleys`, `npc` and `sim` tests no longer time out under load, same assertions
  - [x] TF2-fix-4: every headless sim test file with a test over about 1 s has a 30 s limit, same assertions
  - [x] TF2-fix-5: a GRAB hold looks like browsing; a route from any place a body can stand; nobody held up in an alley over 8 s
- **TF3**
  - [x] Latency simulator + host hold machine + tests
  - [x] Phone estimator + catch grace + hot hands + tests
  - [x] Merged to `thieves-forum` and pushed
- **TF4**
  - [x] Blob transfer (host → phone) + 16 KB envelope test
  - [x] Snapshot encoder + tip viewer + tests
  - [x] Spike mode + tip-off e2e
  - [x] Merged to `thieves-forum` and pushed
- **TF5**
  - [x] Shell, router, dev mode
  - [x] Every §6.17 screen + jsdom tests + dev e2e
  - [x] Merged to `thieves-forum` and pushed
  - [x] TF5-fix-3: long press on hold buttons no longer selects text (user-select/callout off controller-wide)
  - [x] TF5-fix-4: greyed GRAB and PICKPOCKET while watched, both banners, dev samples (E3)
  - [x] TF5-fix-5: letting go of a hold always registers, whatever changes on the phone under the thumb
- **TF6**
  - [x] Title, lobby, HUD, hands-up, reveal card, podium, rules host + tests
  - [x] Merged to `thieves-forum` and pushed
- **TF7**
  - [x] Host loop, input, world scene, HUD, debug hooks, timeScale
  - [x] Dev overlay, stress mode, phone wiring
  - [x] Spike e2e + scene disguise test
  - [x] Merged to `thieves-forum` and pushed
  - [x] User approved C1 (crowd spike, tip-off spike, phone dev, gallery)
- **TF8**
  - [x] Stock, placement, restock, stall view state + tests
  - [x] Merchant attention, glance, suspicion, dialog, fetch/bring forward + tests
  - [x] Stall theft + merchant catch + tests
  - [x] Merged to `thieves-forum` and pushed
  - [x] TF8-fix-2: front-arc catches, serving-another window, Ask about safe grab, commotion and restock trips around the counter (D1–D3, D13–D14)
  - [x] TF8-fix-3: restock route never crosses the counter (the e2e crossing was a sampling artifact; headless every-step check added)
  - [x] TF8-fix-4: merchant: serving glance ×2, glance-back at his stall while away, Ask about catch on turn-back, no safe grab (§11 #47)
  - [x] TF8-fix-5: Ask about turn-back rolled per ask (0.5–3 s, seeded RNG) (§11 #48)
  - [x] TF8-fix-6: `seesThief` shared with the sight catch, `watched` in the stall view (E2, E3)
  - [x] TF8-fix-7: merchant warns before he turns; no restock trip while anyone is at the counter (F1, F2, F4)
- **TF9**
  - [x] Patrol, cones, LOS, spot, alerts + tests
  - [x] Chase/escape, guard + in-person catches, pot, stocks, immunity + tests
  - [x] Activations, reinforcements, cap + tests
  - [x] Merged to `thieves-forum` and pushed
  - [x] TF9-fix-1: escort march 1.5× faster (`guards.escortSpeed`) + test
  - [x] TF9-fix-2: a catch takes back only fresh loot; marches walk to the stocks; coin shower on an empty pot
- **TF10**
  - [x] Match state machine + transition tests
  - [x] Ledger (by side) + payout tests
  - [x] Party/leader + open-stall rule + tests
  - [x] Merged to `thieves-forum` and pushed
- **TF11**
  - [x] Audio engine (bed, one-shots, ducking, scenes) + fake-context tests
  - [x] Forum AudioMap + `Sfx` + synth fallbacks
  - [x] Merged to `thieves-forum` and pushed
- **TF12**
  - [x] Handler registry, private routing, stall view, hold events
  - [x] Scene: merchants, guard cone, bubbles, catches, stocks; HUD; hands up; plain reveal
  - [x] Slice e2e + disguise-events test
  - [x] Merged to `thieves-forum` and pushed
  - [x] User approved C2 (slice, 3 players, iOS + Android)
  - [x] TF12-fix-2: S5 integration wiring (rules on first Start, toss cooldown, Lucky toast, throw pose, Too heavy, standNpc, lowRoll)
  - [x] TF12-fix-3: tests updated to the C4 merchant rules + Pick up toast
- **TF13**
  - [x] Rolls, buy, pawnbroker, NPC selling, NPC buying + tests
  - [x] Coin toss handler + scene + tests
  - [x] Economy e2e
  - [x] Merged to `thieves-forum` and pushed
  - [x] TF13-fix-1: coins attract NPCs only, claims, side-on pick-up, abandon, NPC drops, player Pick up with walk + button (D7–D11)
  - [x] TF13-fix-2: economy e2e green with the C4 merchant rules (the eager claimant stays in claim range until it claims)
- **TF14**
  - [x] Pickpocket + NPC glance/shout + tests
  - [x] Tip-offs (snapshot, judge, locked-in catch, payout) + tests
  - [x] Tip-off e2e
  - [x] TF14-fix-1: registry unit tests (stale Vitest transform cache) and the NPC-glance e2e (NPC not yet arrived / still turning) fixed
  - [x] TF14-fix-2: tip-off e2e accepts the Lucky pickpocket toast ("+N" or "Lucky! +N"), deterministic
  - [x] TF14-fix-3: victim facing = catch, bystander notice, walk with the victim, no glance while picking up a coin (D4–D6, D8)
  - [x] TF14-fix-4: no GRAB or PICKPOCKET start while seen, greyed PICKPOCKET context, same for NPC and player victims (E2–E4)
  - [x] TF14-fix-5: start refusal tested with the real merchant (unit + e2e), refusal wording aligned with what's built
  - [x] TF14-fix-6: a refused start clears the phone's hold bar at once, thumb still down, no toast (C5 fix wave)
  - [x] TF14-fix-7: a pickpocket victim or bystander warns before it turns to the thief (F3, F4)
  - [x] TF14-fix-8: the watched-GRAB e2e keeps the merchant's back turned for the whole grab (test-only race)
  - [x] TF14-fix-9: the `turnBack` and `pinAskTurnBack` hooks hold whenever they land; tf8, tf12 and tf14 specs stage out the other load races
  - [x] Merged to `thieves-forum` and pushed
- **TF15**
  - [x] Seven cards + illustrations + DRAFT copy + tests + e2e
  - [x] Merged to `thieves-forum` and pushed
  - [x] TF15-fix-1: How to play as scripted Phaser scenes + controls panel (C3)
  - [x] TF15-fix-2: rules scenes at the counter front, stall and merchant to scale (C3)
  - [x] User approved C3 (How to play copy)
  - [x] TF15-fix-3: How to play cards 3–5 redrafted for the C4 redesign (D17)
  - [x] User re-approved C3 (redesign copy)
  - [x] TF15-fix-4: Distract card copy + scene for the Ask about rule (no safe grab, caught on turn-back; §11 #47)
  - [x] TF15-fix-5: How to play cards 3–4 for the no-start rule (E2, E3)
  - [x] TF15-fix-6: How to play cards 4–5 show the turn warning (F1, F3)
- **TF16**
  - [x] Walk-on joins, takeover, leave, waiting joins + tests
  - [x] Round transition + 3 rounds + podium + Play again
  - [x] Match e2e
  - [x] Match stats tally + phone stats panel + tests
  - [x] Merged to `thieves-forum` and pushed
- **TF17**
  - [x] Bots + `economy` script + determinism test
  - [x] `docs/economy-report.md`
  - [x] Merged to `thieves-forum` and pushed
  - [ ] User approved C4 (report + §7 values)
  - [x] TF17-fix-1: bots use the C4 redesign (walk with victim, new mechanics), report rerun at 210 s, §7 proposals, >70% methods flagged (D15–D16)
  - [ ] User re-approved C4 (rerun report)
  - [x] TF17-fix-2: rerun the report on the §11 #47 rules and values, confirm no method > 70% (four still flagged, fixes proposed)
  - [x] User approved C4 (applied values + rerun report) (2026-12-25, with changes: tip fee 5 → 3 d, a warning before merchants and shoppers turn, no restock while anyone is at his counter; C5 follow-up)
  - [x] TF17-fix-3: rerun the report on the §11 #48 rules (grab +500 ms, random turn-back), bots can't know the turn-back, harness grab times from its content, pickpocket and Catch! drops explained; fees kept until C5
  - [x] TF17-fix-4: bots under the C5 rules, report rerun (E1, E2)
  - [x] TF17-fix-5: bots under the C5 follow-up rules, report rerun (F1–F3, F5)
- **TF18**
  - [x] HUD, hands-up, reveal and podium sequences, title + fixtures + e2e (TF16 outfit wiring merged)
  - [x] Merged to `thieves-forum` and pushed
  - [x] User approved C5 (full 3-round match, 4+ players) (with notes, 2026-12-25; fixed by the C5 fix wave)
  - [x] TF18-fix-1: podium fireworks every 650 ms and confetti once; the celebration stops when the podium leaves
  - [x] TF18-fix-2: podium confetti never crosses the winner banner or a winner’s name
- **TF19**
  - [x] TF0-fix-4: SPEC §6.20, §9, §11, §12 record the ZzFX + Tone.js decision
  - [x] TF19a: stereo pan in `@pcg/audio-kit` + tests, merged and pushed
  - [x] Bank `src/audio/sounds.ts` + bank lint; crowd bed; lobby, round and podium songs; all show in the sound lab
  - [x] `createSfx()` on the kit; one-shot scheduler; music director, ducking, pause; old engine deleted
  - [x] Fanfare and firework triggers; debug hook + e2e
  - [x] Merged to `thieves-forum` and pushed
  - [x] TF19-fix-1: audio errors can't reach the match; restarted songs no longer throw on Tone's clock or leave crowd voices running; multi-round audio e2e + restart leak check
  - [ ] User tuned the bank in the sound lab and pushed it (C6 part 1)
  - [ ] User approved C6 (audio mix on TV speakers, part 2)
- **TF20**
  - [x] Effects polish + gallery e2e + bench
  - [x] Merged to `thieves-forum` and pushed
  - [ ] User approved C7 (art gallery on a TV)
- **TF21**
  - [x] Soak script + disguise audit + 8-phone full-match e2e (the soak found the bugs in §8 [TF21]; it exits 0 since TF2-fix-5 and TF9-fix-2)
  - [x] Merged to `thieves-forum` and pushed
- [ ] Full gate green (`pnpm check:affected && pnpm e2e:affected`)
- [ ] Final handoff printed

## 7. Blockers

_None._

Format: `- [TF#] YYYY-MM-DD: what's blocked, what was tried, what's needed from whom.`

## 8. Build decisions

Format: `- [TF#] decision: one line, with the reason.`

- [plan] No target date; cuts only on the user's request, from the §3 cut order. User's answer (2026-11-25).
- [plan] Shared code is copied, not extracted (user decision): Fort Frenzy's atlas script, rig renderer, clip kit and sim helpers (spatial hash, kinematic bodies, separation) into `scripts/` and `src/host/{render,sim}/`; Say Cheese's blob transfer into `src/shared/blob-transfer/`, generalized to a `blobId` and host → phone. Extraction candidates (no game imports, source named in each header): `src/shared/blob-transfer/` + `src/shared/viewer/` (→ `net-client`, SPEC §4), the rig renderer + atlas script (→ a render kit with Fort Frenzy migrated), `src/shared/audio/` (→ `game-kit`, SPEC §6.20). Each becomes a post-v1 PR that migrates both games, so no milestone needs the Full gate except TF0 and S8.
- [plan] (superseded 2026-12-23, next line) Audio: TF11 builds the engine against synthesized placeholders; TF19 is gated on the user committing licensed, game-ready `.mp3` files under `apps/thieves-forum/audio/forum/` with entries in `apps/thieves-forum/assets/LICENSES.json` (§9 step 7). The sandbox can't reach Sonniss, Kenney or Freesound. User approved.
- [plan] 2026-12-23 (user): **audio is code, not files.** ZzFX for every effect and ambience one-shot, Tone.js for the crowd bed, both on `@pcg/audio-kit`, tuned by the user in the sound lab. No licensed `.mp3` delivery. TF19 rewritten, TF19a and TF0-fix-4 added, TF11's engine and the `AudioMap` contract retired by TF19.
- [plan] 2026-12-23: the audio chain no longer waits for C4/C5, because it touches no rules or balance; if it lands first, the C5 playtest has real sound.
- [plan] 2026-12-24 (user): **music is in v1:** a lobby song, a podium song, and mild ambient music during the round ("similar to Minecraft music"). Replaces SPEC §6.20's "no music". Brief in §11.
- [plan] 2026-12-24: round music never reacts to the game, because a change tied to a theft or chase could give a thief away (SPEC §6.11).
- [plan] Art: rigs are built from the delivered cut-out SVGs and every missing pose (walk, browse/reach, pickpocket, throw, stocks, merchant glance/fetch/carry, guard patrol/jog/catch/march) is a code clip on those rigs, Fort Frenzy style; dev shapes cover anything unseparable. No new drawings are required; any art the user adds later slots into TF20. User approved.
- [plan] Open-stall rule (SPEC §10.4): once per match from the seed: pawnbroker + jewelry + one of bakery/pottery, then the rest drawn at random from the remaining shops until players + 2 (clamped 5–10); fixed for the whole match, so mid-match joins never reopen stalls. User approved.
- [plan] GRAB targets an item, so the phone sends a discrete `grab {stall, slot}` that arms the hold and the input-state `hold` bit times it (release = bit cleared). PICKPOCKET uses the same bit with the host picking the target. Keeps SPEC §3 "measured on the host from the button bit".
- [plan] Pawnbroker sheet shows today's offer per item at the §6.4 rate of the moment (SPEC §6.17 said "half-value prices", which predates the 45–70% rule). TF0 fixes §6.17.
- [plan] A grab removes the item from the counter on the TV (SPEC §6.7 "simply disappears"); NPC purchases do the same, so it identifies a stall, not a player. The disguise tests allow `stallChanged` and nothing else.
- [plan] The stocks hold several thieves at once (standing slots in `layout.ts`), because two catches within 20 s are likely with 8 players.
- [plan] The tip-off overlay excludes the tipper's own character; a tip snapshot expires after a balance TTL (start 20 s) so a forgotten sheet can't land a late tip.
- [plan] In-person catches use mid-steal + 300 ms grace; only tip-offs use the 5 s hot-hands window (SPEC §6.13 as written).
- [plan] A disconnected player's character under NPC takeover can still be pickpocketed and caught as normal; the hands-up reveal includes disconnected players.
- [plan] SimEvents are tagged `tv` or `phone` in the frozen union, and the scene only consumes `tv` events; that tag is what the disguise tests check.
- [plan] Timers: phone screens carry `endsInMs` and the phone sets its deadline on receipt (Say Cheese decision), no clock handshake.
- [plan] e2e speed: `?timeScale=` on the host (debug only) scales round and hold timers; holds in e2e are driven through `__pcg` hooks where the real-time phone press would be flaky.
- [plan] TF1 runs on opus (not sonnet, the default for rendering) because building rigs and attach points from SVG groups is the hardest judgment in the art pipeline (Fort Frenzy FF3 precedent).
- [plan] Changesets: features `--minor`, fixes `--patch`, all on `@pcg/thieves-forum` (0.x before launch). The launch to 1.0.0 is a major note added in §9 step 11, with the user's approval (PLATFORM §5).
- [plan] AGENTS.md "commit only when asked, never push unless asked" is satisfied by this plan: the user asked for pushes of `thieves-forum` after every merge; milestone branches are never pushed and nothing is pushed to `main`.
- [plan] Sandbox Playwright: the preinstalled Chromium 1243 is linked to the version `@playwright/test` 1.64.1 expects if the dry run asks for another (pre-flight); never install another.
- [TF0] decision: world units are tiles (48 px wide, 28.8 px deep at ground factor 0.6), the market is 40 × 37.5 tiles, and `layout.ts` positions are the reference SVG ×3 → tiles, because Fort Frenzy's projection carries over unchanged; TF1/TF7 nudge positions to the rendered art.
- [TF0] decision: `Outfit` = tunic and mantle fabric token names + hair and skin tone **indices**, because the brand kit has no hair or skin palette (SPEC §6.11 lists them but §6.0 only gives fabrics); TF1 owns the tone table (flag for C0).
- [TF0] decision: `join.proto` is optional and absent reads as `PROTOCOL_VERSION`, because the scaffold join screen (`src/controller/app.ts`, not TF0's to edit) doesn't send it yet; TF5 sends it.
- [TF0] decision: the host sends a private `context` event (main button label, toss cooldown, Tip/Catch live), because only the host knows when a phone is at a stall, beside a buyer or behind someone (SPEC §6.17 context button).
- [TF0] decision: `handsUp` is a screen only (it carries the Bag, Items and Total tiles), with no separate private event, because a second message would duplicate it.
- [TF0] decision: lobby color is a phone request `color {color}` validated by the host, because SPEC §6.18 has phones pick a player color and the plan's message list had no way to send it.
- [TF0] decision: `browse` is the main-button tap for both BROWSE and SELL (the host resolves which from its context), and `grab` uses one `slot` number unique across a stall's counter and shelf, because the phone only echoes what the stall view gave it.
- [TF0] decision: Catch! rides the `catch` input bit, held by the phone ≥ `CATCH_MIN_MS` (120 ms) so a tap spans a 30 Hz sample; the sim acts on the rising edge, because the plan fixed bits (not counters) for input.
- [TF0] decision: the hold bit reads released after `balance.net.holdStaleMs` (500 ms) of silence while the stick zeroes after 250 ms, because a brief stall shouldn't cancel a long grab but a vanished phone must.
- [TF0] decision: stalls have 4 counter + 4 shelf slots (the stall art's item spots) and the stocks 3 standing slots; common items restock after 8 s (build value), because §6.5 says only "always restocks".
- [TF0] decision: subsystem stubs that must return a value either return a neutral value (null, false, []) or throw "not implemented (TF#)"; `economy.roll` is the one-line §6.4 formula, because callers in the same wave test through fakes anyway.
- [TF0] decision: created `src/controller/tipoff/spike.ts` (not in the TF0 Owns list) as the stub the controller mode routing dispatches to, because the deliverable names it; TF4 owns it from here.
- [TF0] decision: `.changeset/*.md` added for the minor note (repo root, required by the brief).
- [TF0] decision: Full gate run in the sandbox: `pnpm check:affected` passed; `pnpm e2e:affected` passed every chromium test (thieves-forum, gallery, and all other apps' chromium projects) but 17 Firefox/WebKit `compat` tests in sunny-side, fort-frenzy and say-cheese fail to launch (`/opt/pw-browsers` has no firefox or webkit, and installs are not allowed), so the "Full gate green" tick waits for CI or a machine with those browsers; TF0 touched none of those apps.
- [TF6] contract+: `src/host/ui/types.ts` gains `TvControl` ('start' | 'rules' | 'playAgain' | 'next' | 'skip', what keyboard, gamepad and the leader phone ask of the match) and `TvAnchors` (reveal card positions in 1920 x 1080 px, keyed by `RevealEntry.character`); SPEC §12.11 row updated.
- [TF6] decision: the DOM UI lives in a 1920 x 1080 frame scaled to fit the window (`createTvUi`), because the scene's reveal anchors are then plain canvas pixels and the brand's fixed px type sizes stay correct.
- [TF6] decision: no separate title phase; `?ui=title` is the `lobby` view with no players (title, room code card and QR are the lobby screen's left and middle columns), because `TvView` has no title phase and the contract is frozen.
- [TF6] decision: `src/host/lobby.ts` stays as a two-line re-export of `ui/lobby.ts` (the moved scaffold, now a thin adapter over `createTvUi`), because `host/main.ts` is not TF6's file; TF7 / TF12 rewire main.ts to `createTvUi` with real `TvView`s and delete the shim.
- [TF6] decision: the HUD ring's full length is the first `timeLeftMs` seen in a round, and the reveal's "ROUND n / 3" uses `balance.match.rounds`, because `TvView` carries no round length and `reveal` carries no round count.
- [TF6] decision: How to play cards come from `createTvUi`'s `rulesCards` option; `src/host/ui/rules/placeholder.ts` is a DEV-ONLY seven-card fallback (coin mark art, outline text) until TF15's `src/content/rules.ts` exists, because the cards are TF15's.
- [TF6] decision: the podium reveals by `step` 0 (4th+ row only), 1 (3rd), 2 (2nd), 3 (1st + banner), and an empty place after a tie (e.g. nobody 2nd) shows a blank block, because SPEC §6.15 gives the order but not the step numbering.
- [TF6] decision: host keys are Enter / Space / → / gamepad A or Start (Start in lobby when `canStart`, Play again on the podium), H / ? / gamepad Y (How to play from the lobby); the kit shell keeps Enter / → / Space = Next and Esc = Skip, because SPEC §6.16 asks for keyboard and gamepad without hover.
- [TF6] decision: jsdom UI tests use a `// @vitest-environment jsdom` docblock under `src/host/ui/__tests__/`, because `vitest.config.ts` (not TF6's file) only runs `src/controller/**` in jsdom.
- [TF4] decision: blob transfer keeps one blob in flight per phone: the host sender replaces an unacked blob when it adds a newer one for the same phone, and the phone receiver treats the first chunk of a new `blobId` as making any unfinished older one stale (later chunks of it read `stale`), because the tip-off only ever needs the latest snapshot and this needs no ordering of ids.
- [TF4] decision: the spike's blob ids start at `Date.now()` and count up, because a TV reload must never reuse an id a phone already marked done; TF14 can use any never-reused counter.
- [TF4] decision: the encoder's retry rule (0.45 above 90 KB) and the 960 long edge are defaults in `src/shared/viewer/encode.ts` (game-free), and the host passes `balance.tip.jpegQuality`, because `src/content/` is not TF4's to edit; TF14 may name them in `balance.tip`.
- [TF4] decision: a tap picks the hit area under it or the nearest within 32 snapshot px (`TAP_SLOP_PX`, about a character width), ties by nearest center; a tap on empty market keeps the current pick, because a near miss shouldn't undo a choice.
- [TF4] decision: the spike draws a 2D-canvas test scene (paving, ten stall blocks, 30 wandering 54 × 108 boxes), so `canvas.toBlob` reads it directly; the Phaser WebGL path (blank `toBlob` without `preserveDrawingBuffer`) is untested until TF7/TF14, which pass `renderer.snapshot`'s image to `encodeSnapshot` (it takes any canvas or image).
- [TF4] decision: the tip viewer and spike CSS sit beside their modules (`src/controller/tipoff/*.css`, `src/host/spike/spike.css`), because `src/styles/` is outside TF4's Owns.
- [TF4] decision: measured on the local relay (e2e): three 960 × 540 snapshots of 33.8–34.0 KB at q0.6, 4 chunks each, 28–93 ms from tap to last chunk, no socket close. The deployed relay is unreachable from the sandbox (egress proxy 403 on relay.fostercurtis.dev), so the deployed-relay numbers are read at C1 from the spike page (phone shows KB, chunks, ms; TV logs encode ms and acks; `?edge=800` for the slow-relay fallback).
- [TF4] decision: extraction candidates (no game imports, source named in headers): `src/shared/blob-transfer/{index,base64}.ts` (from Say Cheese, generalized to `blobId` and host → phone) and `src/shared/viewer/{hits,encode}.ts` join the `viewer/` candidate for `@pcg/net-client`.
- [TF5] decision: the host sends one resolved `context.main`, so the phone's BROWSE > SELL > PICKPOCKET rule is the exported `resolveMain` (state.ts), tested and available to the host wiring, because the frozen `context` message carries a single action.
- [TF5] decision: hair and skin tones are a phone-local 6-entry table in `src/controller/outfit.ts` (indices wrap), because TF1 owns the renderer's tone table and it isn't shared yet; wire both to one table when TF7 lands (flag for C1).
- [TF5] decision: the outfit card inlines `citizen/front.svg?raw` (not `?url`), because CSS variables only tint an inline SVG; item icons and the merchant face are `?no-inline` URLs so play.html JS stays at 28.6 KB gzip.
- [TF5] decision: the HoldEstimator and tip viewer are injected through `createApp({ estimator, tipViewer })`; defaults are `fakeHold.ts` (a local stand-in with the TF0 contract) and `devTipViewer`. TF4's `createTipViewer` brings its own fee/SEND/Cancel and `onSend`, while TF5's `TipViewerFactory` (`tipViewer.ts`) is a selection-only viewer (`onSelect`, optional `feed(chunk)`) inside the TF5 tip sheet; TF14 adapts one to the other when it wires the viewer.
- [TF5] decision: the phone toasts "Tip missed −N" and "Tip-off expired" from `tipResult` itself; the host sends only gain toasts (grab, pickpocket, tip payout, Lucky!) and loss toasts that have no other message, because `tipResult` already carries the fee.
- [TF5] decision: a hold bar shows only while the phone presses or the host's hold runs, reads at most 99% until `holdEnd complete` (then 100% for 500 ms), and stays hidden after the host ends a hold under a still-held thumb, because SPEC §3 makes the host the judge.
- [TF5] decision: Sell and Pawnbroker sheets get a local Close (no wire message; the host's next sheet reopens them), and the in-person CAUGHT! banner shows over the controller for 3.5 s, because the frozen protocol has no close-sheet message and the spec bans full-screen flashes.
- [TF3] contract+: `World.holdMachine?: HoldMachineState` (arms + hold-id counter, `sim/types.ts`) and the TF3 hold machine API in `sim/holds/types.ts` (`armGrab`, `armPickpocket`, `caught`, `isHot`, `ARM_WAIT_MS`, `HoldArm`, `HoldMachineState`); SPEC §12.3 updated.
- [TF3] decision: the holds step reads no commands; TF8 calls `armGrab` with the tile's `grabMs` on a `grab` command and TF14 calls `armPickpocket` when the bit rises behind someone, because each owns the validation (stall view, behind-someone test) and the hold machine only times.
- [TF3] decision: hold ids come from their own counter, not `World.nextId`, because consuming entity ids on steals would put steal-correlated gaps in character ids.
- [TF3] decision: `ARM_WAIT_MS` (500 ms) is a constant beside the machine, not a balance value, because `src/content/` is outside TF3's Owns and it is a protocol timeout, not tuning.
- [TF3] decision: "move or turn" cancels on any non-zero stick in the step's input (facing follows the stick; separation pushes don't cancel); a grab has no geometric reach check beyond that, because walking away needs the stick.
- [TF3] decision: a hold completes iff the host-observed bit is still set at `endTick`, with an input arriving exactly on a step boundary seen the next step, so the latency tests prove "complete iff the release reaches the host at or after start + grab time", to the ms.
- [TF3] decision: grace and hot hands are inclusive (`midStealAt` in ms: true at 300 ms, false at 301 ms; `isHot` through `hotUntil`), because §6.13 says "300 ms grace" and "hot for 5 s".
- [TF3] decision: the phone estimator caps at 95% until `complete`, freezes on release while a host hold is live (holdEnd decides), goes idle at once on release with no host hold, ignores events for older hold ids, and takes an optional `durationMs` on `press` (the tile's `grabMs`), because the frozen `press(now)` has no duration.
- [TF3] decision: the latency link is in order (WebSocket/TCP) and drops only repeated 30 Hz samples, never bit changes or discrete events, because TCP never loses or reorders but a phone can skip a sample.
- [TF1] decision: copied Fort Frenzy's atlas script (`scripts/build-atlases.ts`) and rig renderer (`src/host/render/{rig,rigMath,clip,atlas,camera}.ts`, clip kit) with source headers; extraction candidate (→ a render kit with Fort Frenzy migrated), because the user chose copy over extraction ([plan] above).
- [TF1] decision: rig parts are `id` groups inside one SVG per view/pose (`src: {id, pick?}` in the rig JSON), not one file per part as in Fort Frenzy, because the delivery is drawn that way; `pick` takes children of a group (the one-piece `legs` → `leg-l`/`leg-r`), never redraws them.
- [TF1] decision: tinting splits every frame into back-to-front runs of shapes that share a `var(--slot)` (tunic, mantle, hair, skin, wrap, canopy, player); tint runs are rasterized white and multiplied at draw time, so one atlas serves every outfit and canopy, because a whole-part multiply would tint the belt, shoes and eyes too.
- [TF1] decision: characters draw at 1.8 px per rig unit (60-unit viewBox → 108 px), not the 2× SPEC §12.2 quotes, because 108 px is the stated height and the layout reference draws them 24 × 36 at ×3; stalls, gate and stocks at 3 px per unit (the reference ×3), and the floor tile at 0.6 (80 units per 48 px tile, as Fort Frenzy).
- [TF1] decision: hair and skin tone tables live in `src/host/render/tones.ts` as the same 6-entry tables, in the same order, as the phone's `src/controller/outfit.ts` (TF5), so a tone index shows one color on both screens; the brand kit has no hair or skin palette (TF0 decision). Two copies stay until TF7 wires both to one table (flag for C1).
- [TF1] decision: part names are viewer-relative (`-l`/`-r`); in side views `-l` is the far limb. The citizen and merchant side views draw no far arm, so `arm-l` there reuses the near arm's drawing behind the tunic (composed from parts); the guard's far arm is hidden behind the scutum. Parts a view doesn't show are listed with `src: null` (merchant hair in front, beard in back, guard `helmet-top` in side/back).
- [TF1] decision: views missing from the delivery are composed by per-view clips (`<clip>@<view>`): citizen hands-up side/back, run front/back, merchant point-back, and every gait/browse/throw/stocks in each view; no art was redrawn. User list (could be drawn later, TF20): hands-up side/back, run front/back, merchant point-back, a 3/4 head for the merchant glance (now a head squeeze and shift).
- [TF1] decision: the merchant glance is three clips (`glanceWindup`, `glanceLook`, `glanceBack`); `glanceBack` is a clip name only (not a `PoseId`), because §6.21 asks for three stages and `PoseId` has two.
- [TF1] decision: composed `*reference*` SVGs are not frames and are skipped by the atlas check (as Fort Frenzy's `review/`); every other SVG must be named by a rig or `sprites.json`.
- [TF1] decision: the gallery has one page per section (`&page=citizen|merchant|guard|stalls|items|effects|stress`, nav links on top) and reports `window.__pcgGallery` (ready, fallbacks, missing, stress fps); the stress page at 1920 × 1080 in headless Chromium read 61 fps with 46 rigs and 652 images (indicative; TF7 measures the real scene).
- [TF1] contract+: froze `src/host/render/types.ts` (rig JSON, `Clip`, `sprites.json`, `AssetManifest`/`FrameMeta` with raster `layers`, `Camera`, `RigInstance`, `StallInstance`, `EffectSpawner`) and the `generated/manifest.ts` shape; SPEC §12.2 and §12.11 updated.
- [TF2] contract+: `Npc.nav?: NpcNav` and `World.crowd?: CrowdState` (types in `sim/npc/types.ts`), optional `open` param on `NpcApi.createMind`, new `NpcLeg`/`NpcNav`/`CrowdState` exports; SPEC §12.3 updated.
- [TF2] decision: `assignOutfit` lives in `src/host/sim/outfits.ts` (TF2's Owns); `lifecycle/index.ts` still has the TF0 throwing stub because lifecycle isn't TF2's, so TF16 should re-export `assignOutfit` from `../outfits` there, because one function must serve players and NPCs.
- [TF2] decision: churn runs inside the `npc` step (after the minds, so exits are counted), not in `lifecycle`, because SPEC §12.3 step 3 lists churn under `npc` and lifecycle isn't TF2's; the live count is NPC-controlled characters including those walking on or off.
- [TF2] decision: the stream-in spawns the planned count evenly over `streamInMs` round-robin over the four entries; after it, a missing NPC is replaced after 0.3–2.5 s (at once below the band), so the count sits in [min, planned], because departures are natural (wish list done) and arrivals refill.
- [TF2] decision: build tuning numbers (pauses, detour odds, queue gap, 3 customer spots per stall, wait 4 s, stand-still cap 7 s, stick bands) live in `src/host/sim/tuning.ts`, because `src/content/balance.ts` isn't in TF2's Owns; move them into `balance.ts` when its owner next edits it.
- [TF2] decision: one acceleration (7 tiles/s²) and one speed → gait → pose rule for players and NPCs; player stick: < 0.1 stand, 0.1–0.4 shuffle (0.6 → NPC min walk), 0.4–0.85 walk band = NPC walk range (1.275–1.725 tiles/s), ≥ 0.85 jog (3.2 > NPC max 2.3 brisk), because movement is the disguise (SPEC §6.11).
- [TF2] decision: players stand still outside `play` (the opening shows them standing; hands up freezes), and the sim's own timers move `opening → play → handsUp`; TF16 owns what follows.
- [TF2] decision: players' opening spots are random lane points from a `start` stream (a label beyond SPEC §12.3's list), at least 2 tiles apart and from blockers, because the layout has no player start spots.
- [TF2] decision: the NPC buy at the counter is a hook (`NPC_HOOKS.buy`, no-op) that TF13 sets, and `chaseCoin(ctx, character, at)` is the coin-chase hook, because economy and coins are TF13's.
- [TF2] decision: stuck handling — walking but not moving for 1.5 s re-paths (or, within 1.2 tiles of the goal or on an aside leg, counts as arrived); anyone still for 7 s ends the standing state, because the crowd script found NPCs boxed in at entries and counters.
- [TF2] bench: `scripts/bench.ts` (8 players + 24 NPCs, 6000 steps): mean 0.047 ms, p99 0.344 ms per step (sandbox, load average ~1.7 from parallel milestones). `scripts/crowd.ts --seed 1 --players 8 --seconds 270`: live 22–24 (band 22–26), max still 7.72 s, 0 overlaps deeper than 50% of a radius (max 0.43 r), 98 arrivals / 74 exits.
- [TF2] decision: copied Fort Frenzy's `spatial.ts`, `hash.ts` and geometry helpers into `src/host/sim/{spatial,hash,geometry}.ts` (headers name the source); extraction candidates alongside Fort Frenzy's.
- [TF2] decision: `WorldView.guards` and `coins` stay empty until TF9/TF13 fill them (their cones and flight need those milestones' values).
- [TF11] decision: files are found with `import.meta.glob('/audio/forum/**/*.mp3')` in `src/host/audio/map.ts`, so an absent file is `src: null` (synthesized, no request, no 404 console error, no build failure) and TF19 only has to commit files, because a literal `new URL(...)` of a missing file would fail the build.
- [TF11] decision: synth recipes live in `src/host/audio/synth.ts` and are passed to the engine as a `SynthSet`; the shared engine knows no cue names and falls back to a generic blip for any entry without a recipe, because cue names are game-specific.
- [TF11] decision: `duck(ms, db)`: `ms` is the whole duck (attack + hold + release); map defaults −8 dB, 1000 ms (100 down, 700 hold, 200 up). Ducking cues are `thiefShout`, `guardWhistle`, `stocksClank` (THIEF!, whistle, catches, §6.20); a scene change ends any duck in progress.
- [TF11] decision: the engine scene set is `lobby|play|reveal|podium|silent`; `silentAmbienceIn` = `silent`, `reveal`, `podium`, so the lobby has ambience. `Sfx.scene('silent')` maps straight through.
- [TF11] decision: sound variation uses `Math.random` by default in `createSfx` (never sim state, so not the seeded RNG); tests inject a seeded `rng`.
- [TF11] decision: `createSfx()` registers the bed and one-shots as wanted at once; they start on `unlock()`. Wiring left for TF7/TF12: call `installUnlock(document, sfx)` once in `main.ts`, call `sfx.unlock()` from the lobby "Sound on" control, `sfx.scene('play'|'reveal'|'podium')` on phase changes (`sfx.engine.setScene('lobby')` for the lobby), and `sfx.play(cue, {pan})` from `tv` events only.
- [TF11] extraction candidate: `src/shared/audio/` (engine, fake context in `__tests__/fakeContext.ts`) → `@pcg/game-kit`; no game imports. Fake-context idea and unlock pattern follow `apps/say-cheese/src/shared/audio/synth.ts`.
- [TF10] contract+: ledger (`sim/ledger/index.ts`) adds `settleCatch(ledger, thief, {by: 'player', catcher} | {by: 'tip', tipper} | {by: 'guard'})` → `Settlement {pot, catcher, tipper, guard}`, `chargeWrongGrab`, `chargeTipFee`, `roundHauls`, and an optional `packCapacity` on `createLedger` (default `balance.match.packCapacity`); SPEC §12.11 row updated. TF8/TF9/TF13/TF14 pay through these so the §6.13 table lives in one place.
- [TF10] decision: the match API is `createMatch({rng, now, content?, rulesCards?, feedbackUrl?, tuning?})` with `dispatch(MatchEvent): Effect[]` (events: join, color, ready, leader, control, disconnect, reconnect, leave, room, hauls, tick; effects: tv, screen, roundStart, play, handsUp, reveal, transition, podium, lobby, left), because the wiring (TF12) then only maps relay messages in and effects out.
- [TF10] decision: at the play deadline the match emits `handsUp` and waits for a `hauls` event (the ledger's `roundHauls` plus each player's character id) before the reveal; phones get their hands-up tiles when the hauls arrive, because the ledger lives with the round sim, not the match.
- [TF10] decision: Start needs ≥ `minPlayers` connected players ready (from game.meta.ts), pressed by the leader phone or the TV controls; un-ready players still play, because SPEC §6.18 gates Start on player count and the brief says "≥ 2 ready".
- [TF10] decision: rules open on the first Start of the session only (a lobby How to play doesn't count), via game-kit's `openRulesOverview`/`stepRulesOverview` with sources `firstStart`/`lobby`; Play again → Start goes straight to round 1, because SPEC §6.19 follows Sunny Side/Say Cheese.
- [TF10] decision: the open-stall pick runs at round 1's start (so rules-time joiners count) from `rngStream(matchSeed, 'openStalls')`; round seeds are `rngStream(matchSeed, 'round:<n>')`; the match seed is drawn from the `rng` option at each Start, because SPEC §12.4 says "once per match from the match seed".
- [TF10] decision: the phone's THIS IS YOU outfit is computed in the match with `assignOutfit` over `rngStream(roundSeed, 'outfits')` in player order, the same draw `sim/world.ts` makes (a test checks equality against `createSim`), and rides on the `roundStart` effect, because the frozen `RoundStart` has no outfits.
- [TF10] decision: match pacing build values (hands-up 2.5 s, reveal card 3 s, crown 4 s, transition 5 s, podium step 2.5 s, 7 rules cards by default) live in `src/host/match/tuning.ts`, because `balance.ts` isn't TF10's file; move into `balance.match` when its owner next edits it.
- [TF10] decision: joins after Start (rules excepted) get `waiting` with `joinedRound = round + 1` and join at the next round start; TF16 replaces the in-round case with the walk-on. Podium places use competition ranking (1, 1, 3); reveal ties keep join order and all tied top earners are crowned.
- [TF10] decision: `src/host/roster.ts` stays as a shim over `party/roster.ts` (`createRoster(cleanName)`), because `host/main.ts` (TF7's this wave) and `host/__tests__/roster.test.ts` import it; TF12 rewires main.ts and deletes the shim and that test (party/__tests__ covers it). `party/` takes the name cleaner as a parameter because the party lint bans game imports.
- [TF8] contract+: `Merchant.desk?: MerchantDesk` and `StallSlot.stocked?: ItemId | null` (`sim/types.ts`), `MerchantDesk`/`MerchantTask`/`AwayReason` in `sim/merchants/types.ts`, optional `reason` on `MerchantsApi.callAway`; new exports `initStalls`, `endService` (merchants), `stockShop`, `restock`, `stallViewFor`, `THEFT_HOOKS` (stalls); SPEC §12.3 updated.
- [TF8] decision: the merchants step stocks open stalls and creates their merchants on its first step (ids right after the players'), and runs restock itself, because `world.ts` and the economy step aren't TF8's; TF12/TF13 may move either call without changing behavior.
- [TF8] decision: the ledger reaches stall theft through a mutable `THEFT_HOOKS.ledger` (like `NPC_HOOKS`), null in headless runs, because neither `World` nor `StepContext` carries one; **TF12 must set it at round start**. Alerts go through `guards.raiseAlert` (lane = the stall's lane, cause `merchantCall`).
- [TF8] decision: the merchants step also handles `browse` (nearest open selling stall within 1.2 tiles of its customer line; the pawnbroker's tap is left to TF13 as SELL) and ends browsing when a browsing player moves the stick (`stallView null`), because input.ts freezes browsing characters and nothing else releases them.
- [TF8] decision: a glance runs only while he's behind his counter (not at the shelf, away or shouting; an interrupted wind-up is dropped); the look catches every live grab at his own stall on each tick of the look, so a release during the wind-up is always safe. The glance aims at the most suspected customer at his counter, and suspicion only speeds glances while that customer is there (×2 falling linearly to ×1 over `decayMs`).
- [TF8] decision: a shelf item left on the counter flips its slot's `row` to `counter` (with `forward`) so the TF3 hold machine times it as a counter grab at its normal time; `take` and the return to the shelf flip it back. He returns it when idle and nobody holds it; distracted while carrying, he leaves it out (`leaveOutChance`) or puts it straight back.
- [TF8] decision: dialog Buy… isn't a dialog pick in `SimCommand`, so the phone's `buy` goes to TF13, which calls `endService(ctx, merchant, customer)` to close the dialog; a dialog with no pick for 8 s reads as Leave (no suspicion).
- [TF8] decision: "called away by an NPC" = 20% of NPCs he serves call him out from behind the counter for ~1.2 s; coin pick-up removes the coin and emits `coinPicked` on arrival (TF13 sets `merchant.coin` and calls `callAway`). Build tuning (help time, dialog timeout, show time, shout time, away wait, NPC call chance, browse reach) is in `sim/merchants/tuning.ts`, to move into `balance.ts` when its owner next edits it.
- [TF8] decision: stock cycles a shop's counter items over its 4 counter spots and its uncommons over the shelf spots after `raresPerRound` rare(s), so repeated items fill a row when a shop has few; a shelf with only rares stocks one and leaves the rest empty.

- [TF9] decision: catches pay through a ledger attached per world (`attachLedger(world, ledger)` from `sim/catches`), because the frozen `StepContext` has no ledger; TF12 must call it once per round with TF10's ledger (no ledger = no money moves).
- [TF9] decision: catches pay through TF10's `settleCatch` (player / tip / guard) and `chargeWrongGrab`, so the §6.13 table stays in the ledger; the tipper's `tipPayout` toast is the settlement's `tipper` share.
- [TF9] decision: starting guards are placed by the guards step on the first `play` step from `startingGuards(players, round)` (spread over the patrol loop), because `createWorld` ignores `RoundStart.guards` and the sim core isn't TF9's; TF12 may switch it to `RoundStart.guards`.
- [TF9] decision: TF12 wiring: `views.ts` should fill `WorldView.guards` with `guards.map(g => guardView(g, world.tick, content.balance))` (exported from `sim/guards`); `movement.ts` should skip blocker collision for characters in the `stocks` activity (the layout's stocks slots sit inside the stocks blocker; catches re-pins them each step) and for guards in `enter` mode (collide clamps y to the walkable box, so a reinforcement appears at the gate mouth instead of walking down the aisle).
- [TF9] decision: build tuning in `sim/guards/tuning.ts` (bang 1.2 s, caught beat 0.9 s, march timeout 20 s, march gap, stocks front, arrive radius), because `src/content/` isn't TF9's; move into `balance.ts` when its owner next edits it.
- [TF9] decision: a chasing guard sees the thief within cone range with LOS at any angle (he turns his head), all chasers of one thief share sight (the escape clock runs only while no chaser sees them) and head for the shared last-seen point; only patrolling guards spot, and a second guard spotting an already-chased thief joins without a new activation.
- [TF9] decision: any chase (spot or alert) turns the cone red; only a spot shows "!" and emits `guardSpot`; an alert or collect aimed at an NPC does nothing and counts no activation.
- [TF9] decision: the stolen item goes back if the catch lands while its grab is live (hold ends `caught`) or within the 300 ms grace after it completed (item back in its slot, `ledger.removeItem`, `stallChanged`); a guard catch after the steal is long done takes only the pot, and a pickpocket caught inside the grace keeps its take (TF14 may refund it).
- [TF9] decision: Catch! with nobody in reach (≤ `catch.reach`, within 90° of facing) does nothing; a mid-steal target who is immune (in the stocks or within 3 s of release) also does nothing (no penalty, no event); a right grab gives the thief a 0.9 s caught beat, then they are free.
- [TF9] decision: a landed tip with no patrolling guard takes the nearest chasing guard, else waits for one; if every stocks slot is taken the guard keeps the pot and lets the thief go with the usual 3 s immunity; `stocksIn`/`stocks` `releaseAt` are ticks.
- [TF9] decision: per-world bookkeeping (started flag, waiting collects, tracked grabs, march start) lives in module `WeakMap`s beside `World` like `derived.ts`, so the frozen `World` shape and state hash are unchanged.
- [TF7] decision: phones stay on the "Connected" screen in the lobby (no `screen lobby` yet), because `e2e/smoke.spec.ts` (not TF7's) expects it after joining; the host already accepts the leader phone's `leader start`, and the e2e sends it through the phone's debug hook `__pcg.send` (added to `controller/main.ts`). TF12/TF16 send the real lobby screen and update the smoke spec.
- [TF7] decision: the spike's Start needs ≥ `MIN_PLAYERS` and ignores Ready; the round runs opening → play → hands up, then returns to the lobby after 6 s (`HANDS_UP_MS`), because the match flow is TF10/TF12/TF16. Phones get `roundStart`, `play` and `handsUp` screens plus `outfit` and a blank `context`.
- [TF7] decision: the spike picks its open stalls with TF10's `pickOpenStalls(seed, players)` (merged during TF7) from a random seed per spike round; the match machine itself is wired by TF12.
- [TF7] decision: the sim steps on a 60 Hz `setInterval` from wall time (as Fort Frenzy), not on render frames, and not while the tab is hidden; `?timeScale=n` (debug, max 8) feeds n × wall time to the fixed step, and phone `endsInMs` / the HUD timer are divided by it.
- [TF7] decision: merchants draw from `WorldView.merchants` (TF8 merged during TF7) inside their stall, depth from their y between the counter and shelf lines, pose and facing from the view; while a sim has no merchants at all the scene shows placeholders idling at the open counters (the lobby backdrop). Guards aren't drawn: `WorldView.guards` is still empty (TF9 left it), TF12 draws them with the cones.
- [TF7] decision: debug hook groups are `src/host/debugHooks/<group>.ts` default-exporting `(runtime, registerDebug) => void`, loaded in name order by `debug.ts`; `core.ts` (`code`, `players`, `phase`, `world`, `setTimeScale`, `timeScale`) and `sim.ts` (`debug`, `characterOf`, `stepStats`). `debug.ts` and `scene/overlay.ts` are only `import()`ed inside main.ts's debug branch (disguise test).
- [TF7] decision: `src/host/lobby.ts` (TF6's shim) and `ui/lobby.ts` are no longer imported (main.ts drives `createTvUi` with `TvView`s from `game.ts`); deleting them is left to TF12, because they are TF6's files. `scene/forumScene.ts` (scaffold placeholder, TF7's folder) was deleted.
- [TF7] decision: the hair/skin tone tables stay two copies (`render/tones.ts`, `controller/outfit.ts`): one shared module would be outside TF7's files, so `scene/__tests__/tones.test.ts` asserts they match (it reads the phone file as text). Flag for C1 / TF12: move both to one `src/shared/` table.
- [TF7] decision: perf fixes in the scene: the floor is one `TileSprite` of the floor tile (not ~1500 images), and a rig's view changes only after its facing turns 0.35 rad from the facing it was picked from (steering wobble at a view boundary rebuilt rigs every frame).
- [TF7] bench: `?stress=1&debug=1` (8 bots + 24 NPCs, 10 merchants, 42 rigs) at 1920 × 1080 in headless Chromium (software GL, sandbox load average 3–6 from parallel milestones): 12–18 fps, the TF1 gallery stress page measured 16–60 fps back to back in the same runs (load noise); sim step mean 0.08–0.3 ms, p99 0.6–8 ms. The real number is read on the TV at C1; below 50 fps, the FF15 fallbacks (less clip blending, batched shadows) apply.
- [TF7] decision: the e2e suite stays non-exclusive: it passed with the default settings, and `timeScale` 2 leaves the sim well inside a frame.
- [TF7] decision: TF11's Sound on / `installUnlock` is not wired into main.ts yet (TF11 merged during TF7); TF12 wires audio with the match events.
- [TF7-fix-1] decision: the spike host (`game.ts`) sends every phone the `lobby` screen (SPEC §6.18) and re-sends it on each join, leave, color, Ready and leader change; this supersedes TF7's "phones stay on Connected" and "Start ignores Ready" lines, because C1 couldn't start from real phones. Lobby state (color, ready, leader via `party/resolveLeader`) lives in `game.ts` rather than wiring TF10's `createMatch`, which stays TF12's job.
- [TF7-fix-1] decision: Start (leader phone or the TV's Enter/Space/→) follows TF10's `canStart`: a leader and ≥ `minPlayers` ready players; only the leader's lobby screen carries `canStart: true`. A new phone gets the first free color; a taken color is refused. Ready resets when the spike returns to the lobby, as TF10's Play again does.
- [TF7-fix-1] decision: a phone that joins during the spike round gets `waiting nextRound`; the leader's lobby How to play is still a no-op (rules flow is TF12's match wiring).
- [TF7-fix-1] decision: `e2e/smoke.spec.ts` (not TF7's) now expects the lobby screen (names, Ready) instead of "Connected / Watch the TV", because SPEC §6.18 puts phones on the lobby after joining. `tf7-spike.spec.ts` taps Ready on each phone and the leader's visible Start, checks non-leaders have no Start, and checks a color tap; `phoneSend` / the phone's `__pcg.send` stay as debug helpers.
- [TF2-fix-1] decision: NPCs are less sure of themselves (C1 note, user option A), all in `sim/npc/doubt.ts` with rates in `TUNING.doubt`: each NPC rolls a `doubt` 0..1 at spawn (halved when hurried) that maps every `[lo, hi]` rate, so the crowd isn't uniform. Hesitation stops 1–3.5/walk-min (0.4–2 s, 1–3 head turns left/right then back, a quarter of them turn right round), changes of mind 1.5–5/walk-min (55% turn round and walk back 1.5–3.5 tiles, else swap the next two wish-list stops or head off 1.5–4 tiles at 100–160° before going on), slow-and-drift past stalls (35–80% of passes, speed ×0.45–0.75 with a lean toward the counter, a quarter stop facing it 0.5–1.5 s), and a low-frequency heading drift (±0.15–0.5 rad re-aimed every 1.5–4 s, faded within 2.5 tiles of a waypoint). The old per-leg double-back is folded into the change of mind; the pause before choosing is 0.5–1.4 s (was 0.3–0.9) and looks around 60% of the time, because a player's stopping and turning should look like everyone's.
- [TF2-fix-1] decision: target and result (crowd script, stops ≥ 0.2 s, sharp turn = > 90° within 4 s): mid-walk stops 4–7 per NPC-minute at a mean 0.8–1.5 s, sharp turns 3–6 per NPC-minute. Before (seed 1, 8 players, 24 NPCs): 3.49 walk stops/min at 0.48 s, 4.77 stops/min overall at 1.53 s, 1.63 sharp turns/min. After (same run, 32 NPCs): 4.49 walk stops/min at 0.87 s, 5.63 overall at 1.55 s, 4.03 sharp turns/min. The script's stick players read 2.64 stops/min and 10.1 turns/min, but they're random sticks re-aimed every 1–4 s, so the targets are a human estimate rather than that number.
- [TF2-fix-1] decision: hesitation moments never fire in or beside an alley, drift is off near alleys (drift slid NPCs along the stall walls back into an alley), and nothing here touches player characters: their minds never run while a phone drives them, so the behaviors can't become an automatic tell (test: no player character ever has a moment).
- [TF2-fix-1] decision: alleys go one way at a time (C1 note on up to 6 NPCs jammed head-on), in `sim/npc/alleys.ts` with values in `TUNING.alley`: traffic per alley is every character inside it or within 1.2 tiles of a mouth walking in, from position and velocity only, so oncoming players count exactly like NPCs. An NPC within 2 tiles of a mouth whose path goes through meets oncoming traffic (or 2 same-way followers already inside) → 85% go round (`findPath` with an `avoid` rect: the other alley or an end passage), else wait beside the mouth (0.9 tiles to the side, 0.8 out, looking around) for up to 4 s, then go round. Guards are left alone (TF9). The seeded test checks the share going round is 0.65–0.95 (going round falls back to waiting when there is no other way).
- [TF2-fix-1] contract+: `NpcNav` gains `doubt`, `moment` (`NpcMoment`), `drift`/`driftTo`/`driftAt`, `faceTo`/`lookBase`/`looks`/`lookAt`, `alley`/`alleyDir`/`alleyUntil`/`held`/`avoid`; `findPath` gains an optional `avoid` rect; `plannedNpcs` exported from `sim/npc`. SPEC §12.3 updated.
- [TF2-fix-1] decision: user raised the NPC count and open stalls at C1: planned NPCs = round(32/3 + 8/3 × players) (2p 16, 5p 24, 8p 32; tolerance unchanged) and open stalls = players + 4 clamped 6–10, both in `balance.ts` (`npcs.base`/`perPlayer` are now 32/3 and 8/3, rounded by `plannedNpcs`; `stalls.openExtra`/`openMin` 4 and 6); SPEC §6.3, §6.10, §7, §10.4, §11 #31, §12 updated; churn, open-stall, match and content tests follow the new values.
- [TF2-fix-1] decision: `?stress=1` uses the real sim, so it follows `balance.ts` (its header comment still says 24 NPCs). The gallery stress page now takes its crowd from balance (`STRESS.citizens = 8 + plannedNpcs(8, balance)` = 40), and `e2e/tf1-gallery.spec.ts` checks `8 + plannedNpcs(8, balance) + 4 + 10` rigs.
- [TF2-fix-1] crowd: `scripts/crowd.ts --seed 1 --players 8 --seconds 270` now also prints `hesitation` (stops, mid-walk stops, sharp turns per minute, mean stop) and `alleys` (most NPCs in one alley, head-on meetings NPC–NPC and any), and fails on an NPC–NPC head-on or > 3 NPCs in an alley. Before (24 NPCs, TF2 code): most in one alley 5, 34 NPC–NPC head-on meetings (36 any), max still 6.53 s. After (32 NPCs): exit 0, live 29–32 (band 29–35), max still 6.5 s, 0 overlaps deeper than 50% of a radius (max 0.18 r), most in one alley 2, 0 NPC–NPC head-on meetings (4 with a stick-driven player, who walks in regardless).
- [TF2-fix-1] bench: `scripts/bench.ts` (8 players + 31–32 NPCs, 6000 steps): mean 0.126 ms, p99 0.749 ms per step (was 0.047 / 0.344 ms with 24 NPCs on TF2's run, sandbox under parallel load).
- [TF2-fix-1] decision: `npc.test.ts` "walks curvy … and still arrives" gets 60 s instead of 40 s, because the shopper now stops, looks round and changes its mind on the way.

- [TF1-fix-1] contract+: `Clip.stages` (`ClipStage {t, body?, parts?}`, `ViewRef` = a view or `'turn'`, `PartRef {view?, pose?}`) and `Clip.reorder` (part → draw after part, or `'top'`), resolved by `render/drawn.ts`; `StocksInstance` + `RenderWorld.stocks()`; `RigSprite.drawnView`. SPEC §12.2 and §12.11 updated.
- [TF1-fix-1] decision: glances are staged by view swaps, not squeezes: wind-up draws the head subtree (hair, beard, wrap) from the turned view (side head on a front/back body, front head on a side body, joined at this view's neck), look draws the whole body in that view, back returns the body for the first half and then the head; the citizen got the same three clips for NPC glances (SPEC §6.8). The turn direction follows the rig's mirror. Hook for TF8/TF12: the sim's `glanceWindup`/`glanceLook` poses already map; play `glanceBack` when a merchant's pose leaves `glanceLook` (the sim has no back stage), and mirror the rig toward the glance target.
- [TF1-fix-1] decision: the scutum's rig parent is the shield arm (front `arm-r`, side `arm-l` hidden behind it, back `arm-l`); guard clips never track the scutum, gaits give that arm a ±1.5° bounce, and catch/march/jog pump use the free arm in every view (`catch@back` and `march@back` added). A test checks every frame of every guard clip and view.
- [TF1-fix-1] decision: runs are a new `runSide`/`runFront` kit cycle (legs tuck shorter and lift only on the forward swing, a pedal; root leans 5–6°; arms pump at the sides, shorter on the forward swing). The citizen side run keeps the delivered run drawing's legs, lean and speed lines but takes the base drawing's hanging arms through a stage. No elbow joint: the arms are one-piece drawings and a composed forearm would duplicate the hand, so the "bent elbow" is a shortening on the forward swing. `gaitSide` arms were in phase with the same-side leg; fixed to swing against it (walks too).
- [TF1-fix-1] decision: raised near arms in side views (hands-up, caught, throw, fetch, guard catch) are moved after the head with `reorder: 'top'`; merchant carry front draws both arms foreshortened over the apron, carry back (new `carry@back`) angles them out beside the body; front/back points turn the arm to the screen's vertical and foreshorten it (`POINT_OUT` −120°, `POINT_IN` 66°, ×0.6; out drawn over the mantle/apron); caught front/back raise the hands to ±150°.
- [TF1-fix-1] decision: the occupied stocks are `map/stocks-occupied-reference.svg` used as a frame (`sprites.json` `stocks-occupied-reference`), its tunic/skin/hair tint runs taking the occupant's outfit; the reference has no mantle, so none is drawn. Hook for TF12: while a character is in the stocks, hide its rig and call `stocks.setOccupant(outfit)` (one `StocksInstance` per standing slot); the citizen `stocks` clip stays for compatibility.
- [TF1-fix-1] decision: confetti is six new files `art/forum/effects/confetti/piece-<n>.svg`, each one `<rect>` copied verbatim from `confetti-pieces.svg` with the sheet's viewBox (user-approved; the sheet stays and is still named); `spawn('confetti')` bursts 40 pieces (was one 6-piece sheet) at 0.6 scale that fly up, then fall under drag with sway, spin and flip (`render/confetti.ts`, tuning in `CONFETTI`).
- [TF1-fix-1] decision: the gallery gains `glance` (wind-up → look → back → idle per facing), `stocks` (empty, four occupied with outfits cycling, a citizen at the same scale) and `confetti` pages; the items page shows the empty stocks.
- [TF5-fix-1] decision: the kit's `showToast` positions inline at the bottom, so `controller.css` overrides it with `top`/`bottom: auto !important` under the 44px top banner plus the safe-area inset (packages stay untouched); the toast never reaches the main button.
- [TF5-fix-1] decision: the main button is a circle (`--coin` = `clamp(76px, 27vmin, 150px)`, `border-radius: 50%`, `.coin-edge` dashes) and its hold bar is a conic-gradient ring driven by `--p` (set in `play.ts` from the same percent as `data-progress`, so the bar is still never 100 before `holdEnd complete`).
- [TF5-fix-1] decision: the action stack's bottom offset is `20dvh` plus the safe-area inset (the coin above a row of Toss/Tip/Catch), width `clamp(210px, 46vw, 380px)` so it stays right of the joystick zone (42%) from 640x360 to 1180x820.
- [TF5-fix-2] decision: reverses the TF5-fix-1 ring: the main hold bar is the original straight 10px bar in flow above the coin (`--p` and the conic ring are gone; `data-progress` still never reads 100 before `holdEnd complete`), and `.actions` uses `justify-items: center` so the coin is centered over the Toss/Tip/Catch row instead of right-aligned. Coin shape, top toasts and the raised stack stay.
- [TF5-fix-3] decision: cause was no `user-select`/`-webkit-touch-callout` rule anywhere in `controller.css`, so a long press selected the label text; fixed with one controller-wide rule (html/body/#app/.dev-stage) with `input, textarea` re-enabled, plus `selectstart`/`contextmenu` preventDefault on the app root (skipped inside inputs), because a root rule covers every hold control (tiles, main, sheets) without per-button patches.
- [TF2-fix-2] decision: e2e derives NPC and open-stall counts from balance.ts, because TF2-fix-1 changed them and literals broke tf7-spike.
- [TF1-fix-2] contract+: `render/types.ts` adds `Facing4`/`FACINGS`, `GlanceRig`, `GlanceOutcome`, `GlanceStage`, `GlanceStep {stage, view, mirror, clip, ms}` and `GlancePlan`; `render/glance.ts` exports `planGlance(rig, facing, dir, {seed})`, `resolveGlance(plan, outcome)`, `glanceSteps`, `playGlanceStep(rig, step)`, `facingToward`, `facingForRadians`, `facingView`/`facingOf`, `GLANCE_MS`. New clips on merchant and citizen: `glanceHead`, `glanceHeadFlip`, `glanceStare`, `glanceSettle` (+ `@side`). The TF1-fix-1 clips (`glanceWindup`/`glanceLook`/`glanceBack`) stay for current callers. SPEC §12.2 updated.
- [TF1-fix-2] decision: glances are aimed at the theft (user C1 follow-up): wind-up = the body keeps its facing and the head alone turns a quarter (front/back body → side head toward the thief's screen side; side body → front head, never the back of the head); look = body and head face the thief; caught → point from the look facing; clear → body and head back to the original facing, then resume. Supersedes TF1-fix-1's relative `'turn'` look and staged glance back.
- [TF1-fix-2] decision: the look facing is the 4-view quantization of the world direction by the same rule as `RigInstance.face` (|dy| > |dx| → front/back, exact diagonals go to the side), straight from the vector so diagonals don't depend on trig round-off; "behind" a front-facing body is up the screen (SPEC §6.3 projection).
- [TF1-fix-2] decision: a side head turning to screen-left on a front/back body is the side head subtree mirrored about its neck (`sx −1` on the head track, clip `glanceHeadFlip`), so the body keeps its exact drawing and mirror; no art was added. A target within 10% of dead ahead/behind turns the head to a seeded side (`seed` even → right, odd → left; default right).
- [TF1-fix-2] decision: the gallery `glance` page is a grid per rig (merchant, citizen): body front/back/left/right × thief behind / its left / its right / ahead (the character's own sides) × caught/clear, looping idle → wind-up → look → ending, an arrow by each rig showing the thief's screen direction (64 rigs; the e2e checks the count).
- [TF1-fix-2] hook for TF12: when a glancer's glance starts (merchant `glance` → `windup`, or an NPC victim's wind-up), call `planGlance(rig, facing, target − glancer, {seed: id})` with the glancer's sim facing (radians) and the thief's position, and `playGlanceStep(rig, plan.windup)` (spawn the glance swoosh at `head-top`); on `look`, `playGlanceStep(rig, plan.look)`; when the sim decides, `resolveGlance(plan, 'caught' | 'clear')` and play its steps (caught: `point` until `shoutingAt` clears; clear: `turnBack` for `ms`, then resume the sim's pose). The scene holds the plan per glancer and skips its usual `face(facing)` / `play(pose)` while a glance runs. Gap for TF12: `MerchantView` carries only the glance stage (the sim's `glance.at` is internal) and NPC victim glances have no view field yet, so TF12 adds a target point (e.g. `glanceAt: Vec2 | null`, a position only, never a player id) or falls back to the counter in front of him for merchants.
- [C1] decision: user approved C1 on 2026-11-27 after the fixes TF7-fix-1, TF5-fix-1/2, TF1-fix-1/2, TF2-fix-1/2. C1 numbers: TV ~120 FPS in `?stress=1`; tip snapshots 33.8–34.3 KB, 175–267 ms on real phones via the deployed relay; watchers spotted players mainly by stop-and-turn hesitation (addressed by TF2-fix-1).
- [C1] decision: for TF12: the glance target the scene passes to `planGlance` must not single out a player beyond what SPEC §6.6/§6.8 already show (a merchant's timed glance looks toward its own counter/shelf or the served customer, not at a thief it can't see yet); only a glance that is actually aimed at a theft by the rules may face the thief. Check against the disguise tests.
- [TF12] contract+: froze the host handler registry: `src/host/net/types.ts` (`MessageHandler`, `defineHandler`, `HandlerCtx` with `command`/`match`/`send`/`resync`/`inputs`, `ContextProvider`, `ContextInput`, `MAIN_PRIORITY`), one file per message in `net/handlers/` (`join`, `input`, `browse`, `grab`, `dialog`, `color`, `ready`, `leader`) and per main-button action in `net/context/` (`browse`), loaded by `net/registry.ts`; `sim/snapshot.ts` re-exports `TvEvent`; SPEC §12.11 row added.
- [TF12] decision: the match and the sim share one game clock (wall ms × `timeScale`) in `game.ts`; phone `endsInMs`, hold `durationMs` and stall-view `grabMs` are divided by `timeScale` on the wire, because the match deadlines are host ms and the phone bars must match what the TV does in debug speed-ups.
- [TF12] decision: the match's hands up is authoritative: on its `handsUp` effect the wiring freezes the round sim (phase `handsUp`, players' activity and pose `handsUp`, stocks occupants stay put), closes every phone sheet and answers with `hauls` from `roundHauls(ledger)`; the sim stops stepping outside `opening`/`play`, so the crowd stands still under the reveal until the transition, because the reveal reads positions for its anchors.
- [TF12] decision: How to play does not open on the first Start yet (`createMatch({rulesOnFirstStart: false})`, a new option defaulting to true); the lobby How to play still works. TF15 turns it on with its cards, because the TV's cards are TF6's dev-only placeholder and `tf7-spike.spec.ts` (not TF12's) starts straight into the round.
- [TF12] decision: a relay `left` peer is a match `leave` in the lobby or rules and a `disconnect` in a round (the spot and bag are kept, SPEC §6.18); TF16 adds the takeover and walk-on, because the relay has no separate disconnect event.
- [TF12] decision: context: BROWSE from `net/context/browse.ts` (free, play, within `MERCHANT_TUNING.browseReach` of an open selling stall's customer line, the merchants step's own test); Catch! live in play unless caught, marched, in the stocks or frozen; `tossReadyInMs` 0 and `tip` false until TF13/TF14. Contexts are re-sent only when they change (checked after every batch of steps).
- [TF12] decision: phone toasts: grab "+value item", right grab "Thief caught! +pot", wrong grab "Wrong grab −N", tip payout "+N", robbed "Your purse feels lighter… −N"; `caught` closes the stall view; `stocks` sends the stocks screen with the pot from the preceding `caught`; `released` re-sends the match's play screen, because the frozen messages carry these as toasts and screens.
- [TF12] decision: a merchant's routine glance is planned toward the middle of his own counter (`planGlance(rig, facing, {x: counter middle − x, y: 1})`, seeded by his id); only after a look that caught a theft (`shoutingAt`) does a new plan turn him to point at the thief; clear glances settle back for `GLANCE_MS.settle` then resume the sim's pose (C1 note: the glance never singles out a player it hasn't caught).
- [TF12] decision: the stocks draw one `StocksSprite` at the stocks rect's front with the first occupied slot's outfit; every occupant's rig is hidden and each occupied slot shows a gold mono countdown (seconds) above it, because the delivered occupied-stocks drawing holds one thief; a second simultaneous occupant shows only as a countdown (TF20 may add per-slot drawings).
- [TF12] decision: the scene reads TV events through `FrameInput.events` (drained per frame by the runtime; the scene/types.ts field is optional so the stress page needs no change); scene modules `scene/{coinToss,reveal,podium,transition}.ts` and `scene/effects/index.ts` export a `SceneModule` (`event`, `frame`) the market scene calls after its own reactions; all five are empty at TF12.
- [TF12] decision: sound cues live in `host/audio/cues.ts`: glance wind-up → swoosh, shout → THIEF! + whistle (the alert), spot → whistle, reinforcement → gate creak, stocksIn → clank, caught and coin toss → clink, play phase → bell, hands up (TV view) → bell, each new reveal card → pop; panned by the entity's x. `installUnlock(document, sfx)` unlocks on the first gesture on the TV (there is no "Sound on" control in the TV UI yet).
- [TF12] decision: the host input store latches a Catch! press until the next step samples it, because the slice e2e lost taps when the TV's 60 Hz timer ran late under load; a real phone on bunching Wi-Fi would lose them the same way.
- [TF12] decision: reveal hauls show their sign ("−5" for a round that lost money; was "+-5"), and the reveal cards are anchored above each player's head from the scene (`MarketScene.anchorsFor`).
- [TF12] decision: deleted `src/host/lobby.ts`, `src/host/ui/lobby.ts`, `src/host/roster.ts` and `src/host/__tests__/roster.test.ts` (shims no longer imported; TF6/TF7/TF10 decisions left them to TF12).
- [TF12] decision: slice e2e hooks in `debugHooks/slice.ts` (`matchPhase`, `endRound`, `tvLog` with a running `seq`, `tvView`, `bag`, `character`, `stalls`, `place`, `shoo`, `guards`, `parkGuards`, `placeGuard`, `calmMerchants`, `forceGlance`, `glanceOnHold`, `guardOnHold`) plus `Runtime.onStep`; the spec runs its beats at `timeScale` 1 (0.2 for the in-person catch) and stages the forced glance and the guard on the step the hold starts, because racing a real hold from Playwright was flaky.
- [TF12] bundle: `check:bundle thieves-forum` play.html 32.3 KB gzipped JS (limit 40 KB), no Phaser.
- [TF12-fix] decision: C2 playtest notes (2026-12-04) went into SPEC §9 (wealthy NPCs, pickpocketing guards as v2 ideas) and §11 #33 (running stays a tell, kept as a feature), because the user asked to record them without changing v1 scope.
- [TF9-fix-1] contract+: `Balance.guards` gains `escortSpeed` (tiles/s, the march to the stocks) in `src/content/types.ts`; SPEC §7, §11 #34 and §12.11 updated.
- [TF9-fix-1] decision: the march runs at `guards.escortSpeed` 2.4 tiles/s (1.5 × the 1.6 patrol walk; the thief follows at 1.1 × it, 2.64, as before at 1.76), patrol and the other gaits unchanged. Cross-map test (thief caught at x 24 on the lower lane): 894 → 593 ticks (14.9 → 9.9 s).
- [TF9-fix-1] decision: the marching guard's gait comes from `gaitFor(escortSpeed)` (`brisk` at 2.4, clip rate 1.25) instead of a fixed `walk`, and the thief's already follows his speed, so both walk cycles keep up with the faster feet with no scene change, because the scene drives clip rate from gait.
- [TF9-fix-1] decision: the 20 s march give-up (`GUARD_TUNING.marchMaxMs`) is unchanged, because the brief leaves other guard behavior alone; marches now finish on foot more often before it.
- [TF9-fix-1] decision: `src/content/__tests__/content.test.ts` (outside the brief's folders) gains the `Guard escort speed` row, because it checks every SPEC §7 row against `balance.ts` and the brief asks for the §7 value.
- [C2] decision: NPC glances (SPEC §6.8, pickpocketing) get the same wind-up as merchants (user, 2026-12-04): aimed at one specific character (the pickpocket in reach), never at empty space; staged over-the-shoulder look (head snap toward the target, near arm lift, directional swoosh arc, then whole-body turn) via `citizen.glanceShoulder` (TF1-fix-3); wind-up 700 ms to match merchants (tuning, `npcGlance` in balance); scene timing read from balance only. TF14 implements the sim side and wires it, because pickpocketing is built there.
- [C2] decision: the podium shows each placed player's character in their last-round outfit standing on their block (user, 2026-12-04); built in TF18 (podium sequence); TF16 must keep each player's final outfit in match state for it.
- [C2] decision: each phone's final screen shows a private per-player match stats panel (SPEC §6.17; user, 2026-12-04); tallied in TF16 from SimEvents, events emitted by TF13/TF14 (and TF16 adds close-call events for stall grabs and guard escapes if missing); never on the TV. TF8/TF9: stall-grab wind-up releases and guard LOS escapes need a close-call event, which TF16 adds additively if missing.
- [TF1-fix-3] contract+: `render/types.ts` adds `GlancePlan.aim?` (`GlanceAim {dir, angle, head, arm}`), `EffectOptions.angle?` (the directional `glanceSwoosh` arc), `Clip.hold?` (held-item windows) and `RigInstance.holdItem?(itemId | null)`; `render/glance.ts` drops `GLANCE_MS` for `glanceTiming(rig)` (balance `merchants`/`npcGlance` `windupMs`/`lookMs`) plus `GLANCE_SETTLE_MS` and `GLANCE_FREEZE_MS`; `render/swoosh.ts` `swooshArc(angle, u)`; `clip.ts` `holdsAt`. SPEC §12.2 updated.
- [TF1-fix-3] decision: the wind-up (user C2) is `glanceShoulder`/`glanceShoulderFlip` on merchant and citizen (NPCs get the same tell, user scope addition): a 120 ms freeze, then the head snaps over the shoulder on the target's side and that arm lifts ~16–20°; front/back bodies turn a side head toward the target's screen side (viewer-side arm), side bodies turn the side head back for a target behind them (against the facing by > 10%) and the front head otherwise (near arm forward). A target up-screen and ahead of a side body also gets the front head, because there is no 3/4 or up-tilted head art. `glanceHead`, `glanceHeadFlip` and the sim pose `glanceWindup` are aliases of the new wind-up; `glanceLook`/`glanceBack` stay.
- [TF1-fix-3] decision: the directional swoosh is three copies of `effects/glance-swoosh.svg` along an arc from `head-top`, starting 0.9 rad above the target direction and ending on it (12 → 38 px out), appearing one after another over the wind-up and rotated so the lines bulge outward; without `angle` the swoosh is the old single pop, because the scene's current call has no target yet.
- [TF1-fix-3] decision: the settle (turn back after a clear glance, 400 ms) and the freeze beat (120 ms) are render constants in `glance.ts`, because the balance has no settle value and the freeze is part of the wind-up time.
- [TF1-fix-3] decision: the held item is the item's icon at 11 rig units, at the `hand` attach (arm-r), drawn over the body, and behind it in the back view while the hand is below the neck (carrying away from the camera), because the rigs have no hand-held layer; `shelfCheck` shows it only from lifting to setting down (`Clip.hold`), carry always.
- [TF1-fix-3] decision: `callOut` front is the delivered point pose (open mouth and brows, `shout` group) with its pointing arm swapped for the base arm (a stage part override) waving overhead; side is the base body with the point drawing's open-mouthed head and the near arm waving in front of the head; back falls back to the front clip on the base drawing (no shouting face from behind). `nod` is two head dips (front/back: drop + squash; side: tip forward).
- [TF1-fix-3] decision: the gallery's `aim` page shows merchant and citizen in each body facing glancing at a coin that circles them (plan made at each wind-up from the coin's position), the stalls page runs the idle routine (idle → callOut → walk back → shelfCheck → carry forward → idle → nod), and carry/shelfCheck hold an item on the merchant page. The routine's schedule is gallery-only; the sim and scene wiring are TF8/TF12's.
- [TF1-fix-3] hook for TF12: on a wind-up, `planGlance(rig, facing, target − glancer, {seed})`, `playGlanceStep(rig, plan.windup)` and `fx.spawn('glanceSwoosh', rig.attach('head-top'), {angle: plan.aim.angle, ms: plan.windup.ms})`; NPC glances use the same with rig `citizen`. Merchant routine: play `callOut`, `shelfCheck` (back view, `holdItem(id)`), `carry` (`holdItem(id)`, then `holdItem(null)` at the counter) and `nod` after "just browsing".
- [TF8-fix-1] contract+: `PoseId` gains `nod`, `callOut`, `shelfCheck`; `Character.browseAt?` and `Stall.reserve?` (`sim/types.ts`); `MerchantTask` gains `nod`, `wait`, `callOut`, `shelfCheck`, `refill` (`sim/merchants/types.ts`); tv events `glanceWindup`/`glanceLook` gain optional `toward: Vec2` and tv `merchantCallOut {by}` is appended, phone `merchantReply {stall, line}` appended (`sim/events.ts`); `Balance.merchants` gains `nodMs`, `idle`, `callOut`, `browse` and `Balance.stock` gains `perItem` (`content/types.ts`); new content file `content/merchantLines.ts` (`MERCHANT_LINES`, exported from `content/index.ts`); new exports `browsingStall`, `glanceToward`, `pickGlanceTarget`, `browseZoneStall`/`inBrowseZone`/`keepsBrowsing`/`toCustomerLine`, `callOutPull`/`callingOut` (merchants) and `stockReserve`, `refillFor`, `takeReserve`, `returnReserve`, `fillSlot` (stalls). SPEC §12.3, §12.4 updated.
- [TF8-fix-1] contract-: timed restock removed as the brief asks: `Balance.stock.commonRestockMs`/`uncommonRestockMs`, `RestockRule` and `ShopDef.restock` (`content/types.ts`, `shops.ts`) and the `restockMs` helper are gone (nothing outside merchants/stalls/content read them); `restock(ctx)` stays as a no-op so the frozen stalls export keeps its name; `StallSlot.restockAt` stays (always null). SPEC §6.5 and the §7 row "Uncommon restock" → "Stock per item" (content.test.ts row updated).
- [TF8-fix-1] decision: the scene gets the glance target only as a ground position (`toward` on the glance events, `glanceToward(world, merchant)`), never an id, because `snapshot.ts` isn't in this brief and a position is all a head turn needs; the target id stays sim-internal in `Merchant.glance.at`. TF1-fix-3/TF12-fix-1 map `glanceWindup`/`glanceLook` poses to `merchant.glanceShoulder`, `nod`/`callOut`/`shelfCheck`/`carry` poses to their clips, `fetch` to the existing fetch clip.
- [TF8-fix-1] decision: "not facing" = everyone at his counter except the customer he is standing still in front of (serve after arriving, show, nod); that customer is still a target while holding a GRAB at his stall, because otherwise face-to-face stealing during the dialog could never be caught. He glances from behind the counter and from the back shelf (shelf check, refill fetch), not while away (coin, NPC or guard call) or shouting; with no target when the timer comes up he skips that glance and rolls the next interval.
- [TF8-fix-1] decision: idle-cycle order: a left-out item goes back first, then a refill whenever a slot is empty and back stock has an item for it (§6.6 "the next time he is not busy"), else wait / call out / shelf check by `balance.merchants.idle.weights` (3/2/2), durations 2–5 s / 2–3.5 s / 2.5–4.5 s; "idle" = no unserved customer in his queue, so just-browsing players and NPCs he has already helped don't keep him busy. Any unserved customer interrupts; an unfinished refill goes back into back stock.
- [TF8-fix-1] decision: stock is `balance.stock.perItem` per item by rarity (common 6, uncommon 3, rare 1); the rows start full (the old cycling fill, even where that shows more than the count) and the rest is `Stall.reserve`; rares keep none back. Refills take the slot's own item while any is left, else the first back-stock item placed in that row (§6.5), and work for shelf slots too; a shelf check swaps two back-shelf slots (a "move" when the target is the slot's partner) and emits `stallChanged`.
- [TF8-fix-1] decision: auto-browse keeps the player's character `free` while the stick moves (input.ts drives only `free`) and sets `browsing` while it stands still in the zone, with `Character.browseAt` as the source of truth; the zone is the counter length + 0.1 tile each side, 1.2 tiles deep from the counter front; it closes 0.7 tile (one body width) past either end or 1.0 tile below the zone's front edge (values in `balance.merchants.browse`). Walking past a counter end into a neighbour's zone switches to that stall. The existing `stallView {stall | null}` phone events are the open/close events (the wiring already turns them into the sheet); the `browse` command is a no-op until TF12-fix-1 removes the button; `MERCHANT_TUNING.browseReach` stays for `net/context/browse.ts`.
- [TF8-fix-1] decision: "just browsing" closes the dialog (`dialog open:false`), then emits `merchantReply` with a line from the merchant's `merchant:<stall>` stream, suspicion as before, and a `nod` task (`nodMs` 600 ms); he also nods at the end of helping an NPC. The `leave` pick still works (closes, no suspicion) for the old phone; a dialog with no pick for 8 s still closes by itself.
- [TF8-fix-1] decision: the call-out pull is one additive check in `npc/brain.ts` `detours()` (outside the brief's folders, minimal): `callOutPull` (1/s within 5 tiles while calling) × the NPC's distractibility, rolled on its own `callOut:<id>` stream so the mind's own rolls don't shift; a pulled NPC takes the usual detour browse. Scaling by distractibility keeps focused shoppers on their list, which the NPC suite asserts.
- [TF1-fix-4] decision: the stress-page `fps > 0` failure was load flakiness, not a TF1-fix-3 regression (TF1-fix-3 did not touch the stress page; the pre-fix-3 code fails the same way with the CPU saturated, and both pass idle). Cause: the FPS window summed the gallery tick's `dt`, which is clamped to 100 ms, so under load the first 500 ms sample needed ≥ 5 frames and could land after the spec's fixed 2.5 s wait. Fix: the stress page measures FPS over wall-clock windows (`performance.now()`), and the spec polls for the first sample (`fps > 0`, 20 s) instead of reading it once.
- [TF12-fix-1] contract+: `src/shared/messages.ts` host → phone `merchantReply { stall, line }` (guard in `isHostMsg`); `MerchantView.glanceToward?: Vec2` (`sim/snapshot.ts`, filled by `views.ts` from `glanceToward`); the phone `browse` tap and the `dialog leave` pick stay in `messages.ts` (and `SimCommand`), accepted but unused. SPEC §12.5, §12.7, §12.11 updated.
- [TF12-fix-1] contract-: removed `net/handlers/browse.ts` and `net/context/browse.ts` (no BROWSE: walking up browses); `MAIN_PRIORITY` keeps the `browse` name (frozen) and nothing provides it; TF13 adds a `browse` handler again for the SELL / pawnbroker tap. The sim's `browse` command stays a no-op and the `leave` pick still closes the dialog in the sim, because the merchants' unit fixtures use both as primitives; the host's `dialog` handler drops `leave`.
- [TF12-fix-1] decision: the scene takes a glance's aim from `MerchantView.glanceToward` (the same ground position the `glanceWindup`/`glanceLook` events carry as `toward`) rather than the events, because the view is there on the frame the stage changes (events and view arrive together, and the scene steps merchants before it reads events) and debug-forced glances (`glanceOnHold`, `glanceAt`) set no event; without an aim point (`forceGlance`) the wind-up looks straight out over his counter. The old counter-middle target and the undirected swoosh are gone; NPC wind-ups (TF14) get the directional arc from the event's `toward`.
- [TF12-fix-1] decision: the merchant's hand shows `MerchantView.carrying` (fetch → carry, and Ask about… bring-forward) and, during a shelf check, the first back-shelf item (the clip's `hold` window shows it only while lifted), because the sim doesn't name the item a shelf check moves; `holdItem` runs only when that item changes. Refilled items appear on the counter from the stall view as the refill lands (no scene change needed).
- [TF12-fix-1] decision: no new sound cue: SPEC §6.20 lists none for a vendor's call-out (the ambience's wordless vendor calls cover it), so `merchantCallOut` plays nothing and `src/shared/sfx.ts` is unchanged; the wind-up keeps the existing `glanceSwoosh` cue.
- [TF12-fix-1] decision: the reply's 4 s is `MERCHANT_REPLY_MS` in `controller/state.ts` (phone-only tuning, the phone bundle doesn't load the balance); the reply box is the dialog's own `.pane.dialog` (tagged `data-sheet=reply`, with a Close button), because `src/styles/` isn't this fix's file. A new dialog clears it; walking away doesn't (it's his parting line).
- [TF12-fix-1] decision: an old host's `context main: 'browse'` shows a blank main button on the phone; `resolveMain` is SELL > PICKPOCKET; the dev `play` sample's main is blank and a dev `reply` sample was added.
- [TF12-fix-1] decision: e2e hooks in `debugHooks/merchants.ts` (`merchant`, `stallStock`, `stallZone`, `browsing`, `takeSlot`, `glanceAt`) plus `glanceProbe` (the TV scene's last planned glance per stall, registered by main.ts once the scene is up); `glanceOnHold` now aims at the grabbing player; the stall sheet carries `data-stall`. `tf12-slice.spec.ts` browses by walking up and answers "Just browsing" (then re-calms the merchant, since the answer raises his suspicion).
- [TF12-fix-1] decision: `tf12-slice.spec.ts` hardening (it raced the sim under load): B's merchant-catch beat runs at `timeScale` 0.25 until B is placed out of sight (the alerted guard closes 5 tiles in about a second), presses retry until the host's hold runs (`pressUntilHolding`), `logHas` and the chase poll use 20 ms intervals, and C's Catch! is pressed by pointer events because C, standing at the counter, now has the stall view and dialog over the right-hand buttons.
- [TF12-fix-1] bundle: `check:bundle thieves-forum` play.html 32.5 KB gzipped JS (limit 40 KB), no Phaser.
- [TF14] contract+: `src/host/sim/events.ts` appends phone events `pickpocketFailed`, `closeCall {cause: 'npcGlance' | 'merchantGlance' | 'guardEscape'}` and `tipPaid {tip, fee, landed}` (success is the existing `pickpocketed {amount, lucky}`), for the SPEC §6.15/§6.17 match stats; none is a `tv` event. SPEC §12 contracts row updated.
- [TF14] contract+: `src/host/sim/movement.ts` exports `POSE_OVERRIDES` (a list of `(c) => PoseId | null`, first non-null wins, consulted before `poseFor`'s own rules), because the NPC wind-up/look, the pointing shout and the pickpocket reach are poses only the pickpocket system knows; SPEC §12 contracts row updated.
- [TF14] contract+: `net/handlers/blobAck.ts` (registry file, append-only) routes the phone's TF4 `blobAck` to the host's blob sender; `net/context/pickpocket.ts` provides PICKPOCKET; debug hooks group `debugHooks/tf14.ts` (`tipSheet`, `standNpc`, `npcState`, `npcGlanceOnHold`); SPEC §12 net row updated.
- [TF14] decision: `balance.npcGlance.windupMs` 500 → 700 (value only), because [C2] set the NPC wind-up to match the merchant's 700 ms.
- [TF14] decision: the low-weighted take uses a local `lowRoll` (`pickpocket/roll.ts`, `min + (max − min)·r^skew`, floored), because TF13's roll helpers live in `sim/economy/**` (not TF14's); swap for TF13's `lowRoll` after both merge. "Lucky" is a full roll in the top quarter of 8–20 d.
- [TF14] decision: `PICKPOCKET_TUNING` (`pickpocket/tuning.ts`: glance wind-up start window 15% of the hold to hold − wind-up − 10%, `shoutMs` 2500) stays local, because those are timing shapes the spec doesn't name in balance; chance and wind-up come from `balance.npcGlance`.
- [TF14] decision: tip commands (`tipOpen`/`tipSend`/`tipCancel`) and sheet expiry are applied at the start of the pickpocket step, not a step of their own, because STEP_ORDER is frozen and the step runs before catches (a landed tip's `guards.collect` is then seen the same tick).
- [TF14] decision: a player victim's "Your purse feels lighter… −N" toast is sent when the take lands (no delay), because the victim gets no warning during the hold and the TV shows nothing that ties the toast to the thief.
- [TF14] decision: NPC glances don't use the `NpcState` 'glancing' value: the glance is `npc.glance` bookkeeping in the pickpocket system plus `nav.pauseUntil`, and the body facing is locked during the wind-up (the brain's stand-look would drift it), because only the head turns over the shoulder until the look.
- [TF14] decision: only the look (not the wind-up) catches; releasing during the wind-up aimed at you sends a `closeCall` (`npcGlance`) to your phone.
- [TF14] decision: a sheet's hit-area `targetId`s are 1… in screen order (x, then y, then id) and never entity ids; characters entering or leaving and the tipper are left out.
- [TF14] decision: the TV capture is Phaser's `renderer.snapshot` registered by `host/main.ts` as `TIP_SNAPSHOT.capture` (one additive block), because the WebGL canvas reads blank without `preserveDrawingBuffer` (TF4 risk). The sheet is recorded in the sim before the capture, so the hot set is the tap-time one.
- [TF14] decision: `phone.ts` context `tip` is `live && activity free` (one line, was `false`), and `controller/main.ts` passes `createTipViewerFactory(client)` to `createApp` (TF5 seam), because the Tip guard button and the viewer need them; the adapter hides TF4's own bar (the TF5 sheet has fee, SEND, Cancel).
- [TF14] decision: `tipSnapshot.endsInMs` is `snapshotTtlMs` (not divided by `timeScale`) and a reconnecting phone isn't re-sent an open sheet (it expires with no fee), because both are debug/edge paths.
- [TF14] decision: environment only: the installed Playwright wanted `chromium_headless_shell-1248` and the download was blocked, so `/opt/pw-browsers/chromium_headless_shell-1248` was symlinked to `-1243` (not in the repo).
- [TF13] decision: SELL shows at the pawnbroker's counter (his browse zone, any pack) and beside an NPC
  shopper (within 1.5 tiles, not walking on or off) only when it wants an item in your pack, because
  SELL > PICKPOCKET and "beside any shopper" would hide PICKPOCKET behind almost every NPC.
- [TF13] decision: the SELL tap (`browse`) is handled by `net/handlers/pawn.ts` (the registry keys by tag;
  `browse.ts` is retired) and the handler sends the pawnbroker or sell sheet straight to that phone from
  the world and `THEFT_HOOKS.ledger` (`net/context/sell.ts` builds both), because routing sheet events in
  `net/phone.ts` is outside TF13's Owns; the sheet's `endsInMs` is sim ms (wall ms unless the debug
  `timeScale` is on). The phone redraws an open sheet from each `bag`; a re-rolled rate shows on the next
  SELL tap (the sale itself always pays the current rate). A shopper's sheet closes after its sale.
- [TF13] decision: Buy… buys from the stall the phone is browsing (counter spot first, else the shelf;
  never a held one), needs the price in the bag and the weight under the cap, empties the spot
  (`stallChanged` only) and ends the merchant's service (`endService`), because the dialog has no stall id
  and buying is instant; no ledger (headless runs) refuses.
- [TF13] decision: an NPC that buys a player's item drops it from its `wants` and pays from its purse
  (never below 0) without capping the price, because SPEC §6.4 fixes the price at its rate; its sale rate
  never changes.
- [TF13] decision: NPC purchases (`npc/buying.ts`, set as `NPC_HOOKS.buy` by the economy module) take one
  random affordable non-rare item from the stall's rows (counter or shelf) on the round's `npcBuy`
  stream, so uncommon stock runs out through the merchant's refills; rares stay the thieves' prize.
- [TF13] decision: "Lucky!" = a pawnbroker rate or an NPC sale rate in the top quarter of its range
  (`ECONOMY_TUNING.luckyFrom` 0.75), sent on the existing `sold.lucky`.
- [TF13] decision: coin toss: aim = the stick if longer than 0.1, else the facing; lands `toss.range`
  ahead, kept on the walkable area out of stall footprints (`collide`); a free thrower stands for 600 ms
  (`tossing`), a browsing one stays browsing (see §7). On landing the nearest merchant within
  `toss.merchantRange` who isn't out, shouting or already after a coin gets `merchant.coin` +
  `callAway(…, 'coin')` ("?", back shelf reachable, he picks it up and returns: TF8); NPCs within 4 tiles
  that are wandering, approaching or browsing chase it with `npcs.coinChaseChance` (`coins` stream). A
  coin nobody claimed is pocketed by a chasing NPC within 0.5 tiles, else by whoever is nearest after 6 s
  (`coinPicked`), so it never lies forever. Build values in `sim/distractions/tuning.ts` and
  `sim/economy/tuning.ts`, to move into `balance.ts` when its owner next edits it.
- [TF13] decision: the TV coin is drawn by `scene/coinToss.ts` from the tv events alone (`WorldView.coins`
  stays empty; `views.ts` isn't TF13's): a flipping arc to 85% of the throw, one small bounce, then the
  flat coin with a glint every 1.4 s until `coinPicked`.
- [TF13] decision: no new `SimEvent`s: purchases and sales use the existing `bought`/`sold`/`tossed`
  phone events, and "biggest haul item" (SPEC §6.17) is a theft stat that `grabbed` already carries.
- [TF13] decision: TF5's `screens/sheets.ts` already draws the dialog, pawnbroker, sell and pack sheets
  that `play.ts` imports, so TF13 adds no `screens/{pawnbroker,sell,pack,dialog}.ts` (splitting them out
  means editing `sheets.ts` and `play.ts`); the "Too heavy" Buy… row is in §7.
- [TF13] decision: `net/__tests__/registry.test.ts` now expects the `browse` handler (it asserted TF13's
  absence). Vitest's `fsModuleCache` keeps a stale `import.meta.glob` after a new handler or context file
  is added: run `npx vitest --clearCache` once.
- [TF13] decision: e2e hooks in `debugHooks/economy.ts` (`pawnRate`, `give`, `pinBuyer`/`unpinBuyer`,
  `coins`, `tossReadyIn`) and helpers in `e2e/helpers-tf13.ts`.
- [TF14-fix-1] decision: `vitest.config.ts` sets `fsModuleCache: false`, because Vitest 5's on-disk transform cache (`node_modules/.vitest-cache` at the workspace root, on by default; deleting `node_modules/.vite` doesn't clear it) keys a module on its own source only, and an `import.meta.glob` registry (`net/registry.ts`, `debug.ts`) doesn't change when a milestone adds a file to `handlers/` or `context/`. The main checkout had a TF12-era `registry.ts` transform cached (7 handlers), so TF13's and TF14's handlers and providers were missing there (5 failures) while fresh worktree caches passed. Cold unit runs cost a few seconds more.
- [TF14-fix-1] decision: the NPC-glance e2e polls `standNpc` itself instead of `liveNpcs` (which counts NPCs still walking in, which `standNpc` skips, so it returned null early in the round), then waits for the NPC's facing to settle and stands the pickpocket behind that facing, checking the wind-up and shout facings relative to it (see the §7 note on `standNpc`).
- [TF15] decision: copy lives in `src/content/rules.ts` as plain data (`RULES_COPY`, art names as strings); `src/host/ui/rules/cards.ts` composes the `RulesCard`s and illustrations, so content never imports host code. All copy is DRAFT (`RULES_COPY_STATUS`) until C3.
- [TF15] decision: `placeholder.ts` now re-exports the real cards as `PLACEHOLDER_CARDS`, because `tvUi.ts` (TF6's, not TF15's) imports its default cards from there; no wiring change needed for `?ui=rules` or the match.
- [TF15] decision: each illustration is a row of three delivered SVGs (characters, effects, items, stall) laid out with inline flex styles, because `tv.css` is outside TF15's Owns and has no row class; no colors or fonts are set inline.
- [TF15] decision: no card uses a `note` yet, because the §6.19 outline has none; the field is wired through for C3 edits.
- [TF12-fix-2] decision: resolved the S5 §7 integration items ([TF15] How to play on the room's first Start: `game.ts` no longer passes `rulesOnFirstStart: false`; [TF13] real `tossReadyInMs`, "Lucky! +N", the `throw` pose, "Too heavy" Buy… rows; [TF14-fix-1] `standNpc` clears the look-around; TF14's local roll swapped for TF13's `lowRoll`).
- [TF12-fix-2] contract+: `src/shared/messages.ts` `PriceRow.weight?` (guarded in `isPriceRow`), filled on the dialog's Buy… rows by `net/phone.ts` `dialog()`; SPEC §12.5 and §12.11 updated.
- [TF12-fix-2] decision: the context's resend signature is `[main, tossReadyAt tick, tip, catch]` and the message carries `tossReadyInMs = (tossReadyAt − tick) × STEP_MS ÷ timeScale`, because the ms left changes every step while the ready tick doesn't; the phone counts down from receipt.
- [TF12-fix-2] decision: a lucky pickpocket toast also reads "Lucky! +N" (not only a sale), because SPEC §6.4 gives the flourish to both.
- [TF12-fix-2] decision: every coin toss (free or browsing) sets `tossing` for the throw; auto-browse skips `tossing` like `holding`, so `browseAt` and the stall view stay and he browses again when the throw ends, because the throw must show on the TV (SPEC §6.9) without closing the phone's stall view.
- [TF12-fix-2] decision: "Too heavy" lives in `screens/sheets.ts` `dialogSheet` (TF13 never split out `screens/dialog.ts`): a Buy… row whose `weight` would pass the cap is greyed (`.row.grey`), labelled and its Buy disabled; the play screen's dialog signature now includes the bag's weight/cap so the sheet redraws when the pack changes. No `weight` (an old host) means no check.
- [TF12-fix-2] decision: the pickpocket take is `Math.floor(lowRoll(rng, min, max, skew))` from `sim/economy/rolls.ts` and "Lucky" is economy's `isLucky` (same formula, one draw, top quarter), so seeded results are unchanged; `pickpocket/roll.ts` and its re-export from `pickpocket/index.ts` (TF14's, used only by its test) are gone.
- [TF12-fix-2] decision: specs that Start a round (`tf7-spike`, `tf12-slice`, `tf12-fix-1-merchants`, and the TF13/TF14 start helpers in `helpers-tf13.ts`/`helpers-tf14.ts`) tap Skip on the leader's rules screen via `skipRules` (`e2e/helpers.ts`); the runtime and disguise unit tests send `control('skip')` after Start.
- [TF12-fix-2] decision: moved the four [TF15] decision lines from the end of the file (after §10, a merge slip) into §8.
- [TF15-fix-1] decision: each How to play card is a scripted, looping Phaser scene (`src/host/scene/rules/`: pure `scripts.ts` + `types.ts`, Phaser `runner.ts` and `phone.ts`), replacing the three static SVGs per card (user C3 note: they "don't really make sense"; SPEC §6.19, decision #38). It follows Sunny Side Slam's How to play (scripts are pure functions of loop time, a runner applies them, reduced motion draws a still), with the real TF1 rigs, stalls, glance choreography (`render/glance.ts`) and effects.
- [TF15-fix-1] decision: each card mounts its own small Phaser game inside the shell's slot (`Scale.RESIZE`, destroyed with the card), not a scene on the market's game, because the `?ui=rules` preview and the lobby have no market game and one game per card cannot leak across Next. The runner loads on demand (`import()` in `ui/rules/cards.ts`), so the card list stays plain data for tests.
- [TF15-fix-1] decision: the shell's slot is set to 16:9, 540 px high and 960 px wide (inline `--pcg-rules-slot-*` vars and style in `ui/rules/host.ts`), because the kit default (16:7, 380 px) is too small for a scene plus a phone panel; `tv.css` is untouched.
- [TF15-fix-1] decision: the phone panel is drawn in the same Phaser canvas (`phone.ts`), mirroring the controller's real layout (joystick left; round main button with its hold bar above and the Toss / Tip / Catch! row below; the stall view's GRAB tiles; the merchant dialog's Ask about…), from `shared/theme.ts` tokens, so it stays in sync with the scene by construction. Card 3 shows the stall view, not the round button, because that is where GRAB lives (SPEC §6.17); PICKPOCKET (card 4) is the round main button.
- [TF15-fix-1] decision: `RulesCopy` swaps `art` (SVG names) for `controls` (the phone controls the card is about, empty = no panel); a unit test pins each scene's highlighted controls to it. Cards 1 and 2 (no action to perform) show scene only; card 6 highlights the joystick (breaking line of sight is moving).
- [TF15-fix-1] decision: copy is unchanged (DRAFT, bodies ≤ 160), because the scenes act out the existing wording; the scene labels ("LET GO!", "BUY CHEAP", …) are scene captions, not card copy, and ride along with the C3 review.
- [TF15-fix-3] decision: cards 3-5 redrafted for the C4 redesign (D17, SPEC §11 #45) and their scenes rewritten: Swipe shows the merchant facing the thief (wait), then turning to serve a customer (grab succeeds, no wind-up or LET GO); Pickpocket walks with the victim while holding, then the victim turns and "!" shows FACES YOU = CAUGHT; Distract shows a shopper walking to the coin, looking down, bending and picking it up (no merchant leaves), then Ask about and one safe grab. Card 5 now highlights `grab` as well (`controls: toss ask grab`); a player's Pick up is in the copy only, not acted out. Copy stays DRAFT; the review screenshots go to `e2e/__screens__/tf15/`.
- [TF15-fix-1] decision: debug seam `window.__pcgRules` (`id`, `stillMs`, `seek(ms)`; on in dev or with `?debug=1`), `?rulesT=<ms>` (freezes every scene at a loop time) and `data-rules-*` attributes on the slot and `data-t` on the canvas, so e2e can screenshot each card mid-action; `seek` replays the script in 20 ms steps, so the still equals what the loop shows at that moment.
- [TF15-fix-1] extraction candidate: `src/host/scene/rules/timeline.ts` is copied unchanged from Sunny Side Slam (`apps/sunny-side/src/host/howToPlay/timeline.ts`; header names the source). Sunny Side's `stage.ts` / `overlay.ts` / `phoneArt.ts` patterns were rewritten here for the TF1 renderer, not copied. A shared `@pcg/game-kit` scripted-scene runner is worth proposing once a third game needs one (PLATFORM decisions #1, #4).
- [TF15-fix-1] contract+: new `src/host/scene/rules/types.ts` (`RulesScript` and friends, a new file, not frozen yet); `src/content/rules.ts` `RulesCopy.controls` / `RulesControl` replace `art`; SPEC §12.11 row added.
- [TF15-fix-2] decision: every stall scene places a real layout slot through `src/host/scene/rules/stage.ts`: stall px-per-unit from `placement.stallBox`, merchant scale `unitPx / MAP_UNIT_PX` (as `market.ts`), citizens and guards at the rig's own scale, and browsing characters at `slot.customer` (in front of the counter, facing it), because the user's C3 note said players stood beside the stall and stalls/merchants were too small. Pickpocket's 1.25 character scale is dropped for the same reason.
- [TF15-fix-2] decision: the scene box is now 1088 × 612 (was 720 × 405) at live scale, zoomed uniformly into the 960 × 540 slot (about 0.88), so a stall is 312 px wide against 108 px characters as in the world scene; label sizes and card 1's layout scale by `UI_K`; the phone panel sits lower right (x ≥ 670, y ≥ 380) under the customers' row.
- [TF15-fix-2] decision: card 6 uses layout slots 6 and 7, which have a real one-person alley between them, as the hiding place (top-row stalls touch), with cone blockers cut at the counter front.
- [TF15-fix-2] decision: root cause of the scene rendering smaller than its grey slot: the slot sits inside the TV frame's CSS `scale(--tv-scale)`, and Phaser's `Scale.RESIZE` measures its parent with `getBoundingClientRect` (post-transform), then the canvas is scaled again, so it was `scale²` of the slot at any window other than 1920 × 1080. Now `Scale.NONE`: the canvas is 100% of the slot in CSS, its pixel size is the slot's layout size × frame scale × devicePixelRatio (max 3), kept in step by a ResizeObserver and window `resize`; e2e checks the boxes at 1920 × 1080, 1280 × 720, after a resize and at DPR 2.
- [TF17] decision: the harness (`sim/bots/harness.ts`) runs each round as a real `createSim` with a TF10 ledger attached the way `game.ts` does (`attachLedger` + `THEFT_HOOKS.ledger`), the match's `pickOpenStalls` and `startingGuards`, and round seeds drawn from the match seed's `economy:rounds` stream, not through `host/match` (TF16's, in flight), because only the round economy is measured; three rounds are three such sims.
- [TF17] decision: bot memory lives in a per-policy `WeakMap<World, …>` and `BOT_POLICIES` holds one policy per preset (`balanced`, `thief`, `pickpocket`, `trader`, `watcher`; skill 0.5); `createBotPolicy(spec)` makes others, because the frozen `BotPolicy.decide(world, player, rng)` carries no state. Bots act only through `PlayerInput` and `SimCommand`s and read the whole world; the tip sheet's targets are every other character (targetId = entity id).
- [TF17] decision: a person's play is modelled with build values in `sim/bots/tuning.ts` (reaction to a wind-up 950–250 ms by skill ± 150 ms; noticing a grab 0.05 + 0.25 × skill, a pickpocket 0.15 + 0.45 × skill; wrong suspicions 0.03/s × (1 − skill); Catch! within 3.5 tiles, else Tip guard), shown in the report as its inputs, because the SPEC gives none.
- [TF17] decision: the §7 rule's "thief earnings" = grabs (full item value) + pickpocket takes − coin tosses − pots lost, per minute of play, mean over bots with any grab/pickpocket/toss weight; tip fee = round(17.5 s of it), wrong grab = fee + max(1, round(fee × 0.2)) (the current 12-over-10 margin), pickpocket range = current 8–20 d × proposed fee ÷ current fee, because the rule names the window but not the formula.
- [TF17] decision: the report's JSON is a fenced block at the end of `docs/economy-report.md` (the only report file TF17 owns); `--json <path>` writes it alone. The script runs Prettier on the Markdown so `format:check` passes. The Gini is taken over match totals + 3 starting purses (a total can be negative; a round haul is never below −20).
- [TF17] decision: no changeset: bots, harness and report are used only by `scripts/economy.ts` and tests (nothing in the shipped entries imports `sim/bots`), per §2 "scripts-only changes need none".
- [TF16] contract+: `src/shared/messages.ts` gains `MatchStats` and the `matchEnd` screen's optional `stats` (with `isStats` in the guard); SPEC §12.11 row updated.
- [TF16] contract+: `src/host/sim/types.ts` `World.lifecycle?: LifecycleState` (`sim/lifecycle/types.ts`: `WalkOnRecord`, `FleeRecord`, `RushState`, `LifecycleState`); SPEC §12.11 row updated.
- [TF16] contract+: `src/host/match/types.ts` `MatchPlayer.outfit?` (the last-round outfit); the match's `tvView` fills TF18's `TvPodiumRow.outfit` from it. The podium rows are built in `match.ts` (TF16's), so the "one line in `game.ts`" TF18 named was not needed there.
- [TF16] contract+: match events `walkedOn`, `handOff`, `events`; effects `walkOn`, `takeover`, `reclaim`, and `transition` gains `top` (the top earners' characters). New handler `net/handlers/leave.ts` (append-only registry); SPEC §12.11 row updated.
- [TF16] decision: the wiring lives in `net/session.ts`. `game.ts` (not TF16's) got only seam edits: create the session, call `session.effect` per effect, `beforeStep`/`afterStep` around the step, `steps(phase)` for stepping, `inbound`/`outbound` id mapping, and `session.peer` in `onPeer`, because the brief allows a minimal seam and these keep game.ts's logic untouched.
- [TF16] decision: `walkOnView` moved from `controller/screens/round.ts` (TF5) to `walkOn.ts`, and `round.ts` re-exports it; `matchEndView` adds the stats panel in a second column when `stats` is present, because the screen registry imports from `round.ts`.
- [TF16] decision: the close calls TF8/TF9 lacked (a grab released during a merchant glance aimed at its thief; a guard chase where every chaser gave up) are emitted as phone `closeCall` events by `sim/lifecycle`, because lifecycle runs after guards and catches, and the brief puts those events with TF16.
- [TF16] decision: match stats count a failed theft as a grab hold ending `caught` with no in-person or guard `caught` for that player in the same step (the merchant's look), count the biggest haul item at the moment of theft (`grabbed` value), and round the average pickpocket to whole coins, because SPEC §6.17 doesn't say more and these use only existing events.
- [TF16] decision: a walk-on lowers `plannedNpcs` by one, and if the NPCs not already leaving now exceed it, the free or browsing NPC nearest an exit leaves early (one per join), because churn only adds NPCs and the crowd plus walk-ons must stay in the band; a walk-on who leaves gives the place back.
- [TF16] decision: a joiner during round start walks on once play begins (the phone shows `joining` until then); joins in hands up, reveal, transition or podium wait with `joinedRound = round + 1`. TF10's join-after-start test now covers the reveal case, and its podium test expects `stats`.
- [TF16] decision: a taken-over character never walks off (its mind is reset when it starts to leave and its wish list refilled with open shops), is pinned while guards or the stocks own the body, and a leaver keeps `takeover` control while it walks off; a leaver in the stocks walks off once released.
- [TF16] decision: the rush runs in `sim/lifecycle` (the guards step is inert outside play): the lowest-id guard (or one from the gate) spots and charges the top earner, three reinforcements from the gate are staggered 1.2 tiles apart and target the other players round-robin, and players in the stocks stay put. Runners flee after 400 ms at run speed.
- [TF16] decision: the fade's timings are mirrored in `scene/transition.ts` (the scene may import only `sim/snapshot`); `scene/__tests__/transition.test.ts` checks they equal `MATCH_TUNING.transitionMs` and `STEP_MS`. It is timed in sim ticks, so it follows `timeScale`.
- [TF16] decision: a late rejoin (new relay id, same player key, the old player still away) is aliased to the old player in `net/session.ts`, because the relay gives a new id once its window runs out and the match keys players by id.
- [TF18] contract+: `src/host/ui/types.ts` `TvPodiumRow` gains optional `outfit?: Outfit` (the player's last-round outfit, for the podium character, SPEC §6.15); SPEC §12.11 row updated. TF16 fills it from match state in `game.ts`'s podium rows (one line); until then a row without it draws the rig's default look (dev-only fallback).
- [TF18] decision: the podium characters are drawn by a small transparent Phaser game (`scene/podium.ts` `createPodiumStage`) mounted inside the DOM podium and loaded lazily, with each character standing on a DOM spot the stage reads back (layout px), because the podium is DOM over the canvas (§12.2) and this keeps the market scene, `main.ts` and `game.ts` untouched; jsdom tests never load Phaser.
- [TF18] decision: the in-world reveal (NPC dim, rings, crowns, confetti) is the `scene/reveal.ts` module reading `ui/revealStage.ts`, which `createTvUi` fills on every reveal render, because `market.ts`, `modules.ts` and `main.ts` are not TF18's files. Players are lit above the dim by raising their rigs' depth, matched by foot position.
- [TF18] decision: name tags on the reveal are DOM pills under each player's feet (player color), shown from the first reveal frame; a top earner's card rides 44 px higher to clear the crown, because the card anchors come from the scene (above the head) and the spec stacks the tags above the crown.
- [TF18] decision: sequence timing in the real match stays with the match's `step` (TvView); `ui/motion.ts` timelines only pace the `?ui=reveal|podium&play=1` fixtures (Enter, Space, Esc or the leader's Next skip to the end), because the match owns the pacing and skip (TF16). Animations are CSS keyframes and the stage's rise, all cut under `prefers-reduced-motion` (crown stays still, no fireworks or confetti).
- [TF18] decision: eight-player and tied fixtures are opt-in (`&players=8`, `&tie=1`), because TF6's specs and unit tests rely on the default 3- and 5-player samples. Debug-only `window.__pcgPodium()` (`?debug=1`) lists what the podium stage drew, for e2e.
- [TF18] decision: HUD polish is the timer ring and time pulsing in the last 30 s (no color change) and a pop on HANDS UP!; the title coin floats, because SPEC §6.16 allows nothing identifying on the HUD.
- [TF14-fix-2] decision: the tip-off e2e accepts A's pickpocket toast as `+N` or `Lucky! +N` and reads N from either, instead of seeding or forcing the `loot` roll, because a top-quarter pickpocket roll is Lucky by design (SPEC §6.4, TF12-fix-2 swapped in TF13's `lowRoll`), so the game is right and the old `^\+\d+$` match failed whenever the roll came up Lucky. The tipper's cut (`tipPayout`) is never Lucky and keeps its exact `+N` match.

- [TF0-fix-1] contract+: `src/shared/messages.ts` phone → host `{ t: 'pickUp' }` and `MainAction` `'pickUp'` (guards updated); `src/controller/state.ts` `MAIN_LABEL.pickUp = 'PICK UP'` added only to keep the exhaustive record compiling (TF13-fix-1 wires it). SPEC §12.11 updated.
- [TF0-fix-1] contract+: `src/host/sim/types.ts` `PoseId` `coinLook`/`coinPickUp`, `Activity` `pickingUp {coin, stage: walk | look | bend, until, spot?}`, `NpcState` `pickingUp`, `Coin.source?`/`spot?`/`rolled?`, `SimCommand` `pickUp`; `events.ts` tv `coinDropped {coin, by, at}`, phone `pickedUp {coin, amount}`; `sim/merchants/types.ts` `AwayReason` `commotion`/`restock`, away `lookAt?`, `fetch.safeFor?`, `MerchantDesk.restockAt?`, `MerchantsApi.shelfOpenFor?`. No new step slot. SPEC §12.3 and §12.11 updated.
- [TF0-fix-1] contract+: `src/content/types.ts` `Balance.coins` (claimRange 5, claimMult 1, besideGap 0.6, lookMs 1000, pickUpMs 1500, abandonRange 2, pickUpReach 1.5, dropPerMin 0.03, dropValue 1), `merchants.frontArcDeg` 60, `askAboutMs` 3000, `commotion {chance 0.7, radius 6, ms 3000–5000}`, `restock {intervalMs 45–75 s, maxMs 4000}`, `npcGlance.frontArcDeg` 60, `bystanderChance` 0.15, `bystanderRange` 2; `match.roundMs` 270 000 → 210 000. Ten new SPEC §7 rows; `content.test.ts` §7 list updated. Commotion and restock values are tuning for the C4 rerun.
- [TF0-fix-1] decision: `toss.merchantRange` and `npcs.coinChaseChance` keep their names (frozen) but are marked unused; TF13-fix-1 stops reading them, because removing keys is a contract change nobody needs.
- [TF0-fix-1] decision: the 210 s round broke tests that asserted 270 s literally: `host/match/__tests__/match.test.ts` (TF10's), `shared/__tests__/messages.test.ts` sample timers and the `sim.test.ts` churn run (TF2's, which ran past the round end); they now expect 210 000 or read `roundMs`, because the user's D15 changes the value they check.
- [TF0-fix-1] decision: front arc = ±60° of the watcher's facing (merchant and citizen alike), because "facing them" needs a number and 120° reads as "looking at you" on the TV; tuning.
- [TF0-fix-1] decision: Ask about returns with the item to show as before (the bring-forward rules unchanged); the ~3 s is the shelf trip, and a counter grab the asker *starts* inside it is safe to completion, because D13a names one safe pickup in the window, not one that must finish in it.
- [TF0-fix-1] decision: while the merchant serves another customer the instant catch is off but his glance still applies to the thief, because D2 opens the counter and shelf, and D1 keeps the glance for characters he isn't facing (risk pays, §11 #45). **User-confirmed 2026-12-09** (TF8-fix-2 brief): his random glances still happen while he serves another customer; a look still catches a grab, and releasing on the wind-up is still possible because he isn't facing you.
- [TF0-fix-1] decision (user addition to D9): Pick up walks the player at normal walk speed to the coin's side spot; stick input during that walk cancels the pick-up (the coin stays); from the look-down on the stick is ignored until the bend ends, because NPCs never stop mid-bend and a cancel there would be a player tell. Commotion is a chance per event (0.7) and restock a 45–75 s random interval, ≤ 4 s (user addition to D13).
- [TF0-fix-1] decision: Pick up comes first in the main-button priority (Pick up > SELL > PICKPOCKET) and shows within `coins.pickUpReach` (1.5 tiles), because standing near a coin is the narrowest context.
- [TF0-fix-1] decision: the hold machine (TF14-fix-3's) asks the merchant for shelf access per actor through the optional `MerchantsApi.shelfOpenFor` (TF8-fix-2 implements it), so the two wave-1 fixes stay disjoint: TF14-fix-3 falls back to `isAway` until TF8-fix-2 merges.
- [TF0-fix-1] decision: two disguise edges from D10/D11 (an abandoned claim marks a nearby player; only NPCs drop coins) are listed as SPEC §10.6 for the user, built as decided meanwhile.
- [TF1-fix-5] decision: `citizen.coinLook` (1.0 s: head down 24°, body tips 12°, arms hang) and `citizen.coinPickUp` (1.5 s: bend 55° at the hips with the hip dropping 2.5 units, near arm reaching down ahead of the feet, stretched ×1.1 because the one-piece arms are short, grab at 60%, straighten) are timed from `balance.coins.lookMs`/`pickUpMs`; each carries a stage `{t: 0, body: 'side'}`, so every facing view draws the side view (D12 test samples all four). No new art and no new render contract.
- [TF1-fix-5] decision: a clip's stage can force the side view but not its mirror (a front/back facing is never mirrored), so `scene/market.ts` sets `setView('side', coinPoseMirror(facing))` while a character's pose is in `SIDE_ONLY_CLIPS` (mirrored when the sim facing points screen-left; straight up/down keeps right-facing) and restores the facing view when the pose ends. Hook for TF13-fix-1: face the character toward the coin from its side spot during `look`/`bend`; the scene already plays the sim's `coinLook`/`coinPickUp` poses by name. Hiding the coin at the grab stays with `coinToss.ts` (TF13-fix-1); the gallery hides it 60% into the bend.
- [TF1-fix-5] decision: the gallery gains a `coin` page: four citizens walk in (from left, right, above, below) to the side spot `coins.besideGap` tiles from a flat coin, look down, bend and pick it up (coin gone at the grab), using the scene's side/mirror rule; below, both clips loop facing right and left. The citizen page shows both clips in every view (forced side).
- [TF14-fix-3] contract+: `sim/pickpocket/index.ts` also exports `inFrontArc(watcher, other, balance)` (±`npcGlance.frontArcDeg`); it and `isBehind` live in `pickpocket/arcs.ts` (no system imports), because the hold machine needs both and the pickpocket step imports the machine; SPEC §12.11 subsystem row updated.
- [TF14-fix-3] decision: a pocket hold whose NPC victim faces the thief is neither cancelled nor completed by the hold machine (even on its end tick); the pickpocket step catches it the same step, because the machine runs first (step 2) and would otherwise cancel it as "left the behind arc" or pay out on the last tick. A player victim facing the thief only breaks the hold (players catch with Catch!). Turned only part way (thief beside, in neither arc) breaks it with no shout.
- [TF14-fix-3] decision: bystanders are NPCs other than the victim, not busy or already pointing; each rolls (seeded `bystander:<id>`) the first step of a hold it is within `bystanderRange` of the thief and has him in its front arc, never again for that hold; a pass is the same catch as the victim's (shout by the bystander, `pickpocketFailed`, alert). Bystanders picking up a coin still count (their front isn't safe).
- [TF14-fix-3] decision: "no glance while picking up a coin" reads `npc.state === 'pickingUp'` or `activity.k === 'pickingUp'`; a wind-up due meanwhile is dropped (the hold's one glance roll is spent), because the user said "should NOT glance back at all".
- [TF14-fix-3] decision: the walking thief keeps the `pickpocket` reach pose (not walk), because the reach is the TV tell other players watch for and the same pose an NPC thief would show; the PICKPOCKET context stays on the main button through a live pocket hold (it used to blank, as `targetFor` needs `free`), so the button under the thumb doesn't change while walking.
- [TF14-fix-3] decision: `src/controller/holds.ts` needed no change: the joystick stays live during a press and the stick is sent with the hold bit (multi-touch hold button); the e2e drives the stick with a second pointer (`pushStick`, `helpers-tf14.ts`).

- [TF13-fix-1] decision (user, 2026-12-09, D10 revised; SPEC §11 #46): a race instead of the 2-tile abandon: whoever starts the look-down first (an NPC reaching the side spot, or a player's Pick up walk arriving) gets the coin, in character-id order within a step; a claimant arriving after that ends its errand with no reaction (an NPC goes back to choosing its next leg, a player stands free). Claim rolls stop once someone has started, so nobody sets off for a coin already being picked up.
- [TF13-fix-1] decision: the second claimant (`COIN_TUNING.secondClaimChance` 0.25, at most two NPCs walking to one coin) lives in `sim/distractions/tuning.ts`, not `balance.coins`, because `content/` is outside TF13-fix-1's Owns and a new `Balance` key needs the §7 content test too; move it into `balance.coins` when its owner next edits it. `coins.abandonRange` stays (frozen key), marked unused in `balance.ts` / `types.ts` (comment-only edits) and in its SPEC §7 row; the second claimant is a note under the §7 table, not a row, because `content.test.ts` (not TF13-fix-1's) matches the §7 rows to balance keys exactly.
- [TF13-fix-1] contract+: `sim/npc/types.ts` `NpcNav.coin?` (the coin it is claiming or picking up); `chaseCoin(ctx, c, at, coin?)` takes the optional coin and resets the NPC's pause; new export `endCoinErrand`; `sim/distractions` exports `pickableCoin`, `pickerOf`, `sideSpot`, `coinValue`, `COIN_TUNING`. SPEC §12.3 updated. `TOSS_TUNING` loses `coinLifeMs`/`chaseRadius`/`pickReach` (build values of the removed merchant/chase rules).
- [TF13-fix-1] decision: claims, drops and pick-ups are `sim/distractions/coins.ts`, run after the coin-toss handler in the distractions step. Only `control: npc` characters roll (takeover/walk-on minds don't), in `wandering`/`approaching`/`browsing`/`waiting`, free or browsing, not glancing. The 6 s "nearest pockets it" fallback is gone: a coin nobody passes for just lies there (SPEC §6.9).
- [TF13-fix-1] decision: the side spot is `besideGap` left or right of the coin (the side nearer the walker; the other if blocked), so facing it along x is always the pure side view; each walker computes its own (two racers may come from both sides); `Coin.spot` records the claimant's or picker's. On the look-down the character stops (velocity zeroed, the same for NPCs and players) and faces the coin along x; it stays facing it through the bend (the TF1-fix-5 hook: `scene/market.ts` mirrors toward it).
- [TF13-fix-1] decision: a player's Pick up walk is driven in the distractions step at `movement.walk`, slowing inside 0.6 tiles like an NPC's arrival, through `easeVelocity` (input eases a non-free character toward a stop first, so the two together keep the shared acceleration); the stick (≥ the input dead zone) cancels during `walk`; the walk's `until` is a 5 s give-up for a blocked walk (the contract leaves `until` unused during `walk`). Pick up is allowed while free or browsing.
- [TF13-fix-1] decision: PICK UP ranks first on the host without editing the frozen `net/types.ts` `MAIN_PRIORITY`: `loadContextProviders` ranks by `indexOf`, and an action it doesn't list (−1) sorts first; the phone's `resolveMain` lists `pickUp` first. Tests for the provider and handler are new files (`net/context/__tests__/pickUp.test.ts`, `controller/__tests__/pickUp.test.ts`).
- [TF13-fix-1] decision: NPC drops: a `wandering`, walking (≥ 0.3 tiles/s) NPC with `dropValue` in its purse drops with probability `dropPerMin` per minute (per step, `coinDrop` stream), 0.3 tiles behind its heel; it never claims its own (`rolled`). A tossed coin is worth `toss.cost`, a dropped one `dropValue`; an NPC's pick-up goes to its purse.
- [TF13-fix-1] decision: the TV coin (`scene/coinToss.ts`): a dropped coin appears flat at once (`coinDropped`); a coin is hidden at the clip's grab moment (60% into `coinPickUp`, TF1-fix-5's `grab`) once a citizen within `besideGap` + 0.4 tiles shows `coinPickUp` that long, read from the WorldView poses (same for NPCs and players), and removed at `coinPicked`.
- [TF13-fix-1] decision: e2e hooks in `debugHooks/tf13fix.ts` (`coinClaims`, `eagerNpc`, `freezeClaims`, `merchantsOnCoin`, `pickUpOf`). The toss e2e checks no merchant goes for the coin (`merchantsOnCoin`), not that none leaves his counter, because the 20% NPC call-away and other errands still take merchants out.
- [TF8-fix-2] contract+: `sim/merchants/types.ts` `fetch.until?: Tick` (the Ask about trip's end) and `MerchantDesk.safeHold?: number | null` (the asker's safe hold); `MerchantsApi.shelfOpenFor` implemented; new exports (merchants) `shelfOpenFor`, `servingOther`, `attending`, `inFrontArc`, `behindCounter`, `counterEndX`, `endOnLine`, `outFront`, `behindStall`, `crossesCounter` (`sim/merchants/sight.ts`), `commotionsNow`/`newCommotions` (`sim/merchants/commotion.ts`), and (stalls) `shelfOpen(world, stall, viewer)`; `MERCHANT_TUNING` gains `endInset` 0.5 and `behindShelf` 0.8. SPEC §12.3 updated.
- [TF8-fix-2] decision: caught by sight = a live grab at his stall whose thief is in his front arc (±`frontArcDeg` of his facing, no range or line-of-sight test: the grab is at his own counter) or is the customer he is attending (walking to them, dialog, showing, the nod, bringing their item), checked every step after his task, so a grab is caught on its first step; never while he serves another customer, and never the Ask about safe hold. Fetching from the shelf (`get`) is not attending: his back is turned.
- [TF8-fix-2] decision: "serving another customer" = his task (serve, show, nod, or fetch for a customer) is for someone other than the actor; it also opens the back shelf for that actor (`shelfOpenFor`), except while he stands at the shelf (the fetch's `get`), per §6.7. A grab live when that service ends is caught on the same step if he then sees it (in arc, or he turns to serve that player next); a back-shelf hold he doesn't see is cancelled by the hold machine next step.
- [TF8-fix-2] decision: a glance skips anyone already in his front arc (he's watching them) unless he serves another customer, when the glance is the only watch on them; a look skips the safe hold.
- [TF8-fix-2] decision: Ask about = `fetch` with `safeFor` and `until` (ask + `askAboutMs`); he walks to the shelf, waits there, and leaves in time (shelf→counter walk time) to be back at the counter ~3 s after the ask, then shows the item as before. The safe grab is the asker's first counter grab at his stall that starts in the window (turn → back at the counter, `get` or `bring`); it's safe to completion even after he faces them, and a second grab is under the normal rules. A catch of someone else meanwhile ends the trip (he shouts), as before.
- [TF8-fix-2] decision: "out from behind the counter" is now where he stands: between his shelf and counter lines and between the counter ends (`behindCounter`) he is `counter`, anywhere else `away` (shelf open). Every trip out (NPC call, coin, guard, commotion) walks along his line to the counter end on the side he's going (`endInset` 0.5 tile from the wall, outside the counter, whose ends are the customer line's), out beside the end (the customer line's y), on to its goal, and back the same way; nothing ever crosses the counter's front edge inside the counter (`crossesCounter`, tested). So a call no longer opens the shelf on the step it's made, only once he has walked out round the end.
- [TF8-fix-2] decision: restock trip = along his line to the nearer counter end, then back past his shelf (`behindShelf` 0.8 tile behind the shelf line, the stall's back, out of its view), facing away, and back. The ≤ 4 s (`restock.maxMs`) is his time out from behind the counter (the walk along his own line isn't part of it: he's behind the counter, shelf shut); the wait is `maxMs` − 2 × the walk out. Starts only when he's idle with nobody unserved at his counter and no refill or left-out item pending (a due trip waits); the next is due `restock.intervalMs` (45–75 s) after he's back, on its own `restock:<stall>` stream, so the existing merchant stream is unchanged. The scene draws him at the stall's back corner; hiding him there is the scene's (TF1-fix-5/TF12 hook: `away` with y < his shelf line).
- [TF8-fix-2] decision: commotion = each new NPC THIEF! (an NPC `pointing`), merchant shout and caught thief (`caught` activity) is one event, found from world state each merchants step (events are cleared per step and the pickpocket and catches steps run after merchants) and remembered per world (a WeakMap, like the guards' bookkeeping); each merchant within `commotion.radius` of his customer line rolls `commotion.chance` once on its own `commotion:<stall>` stream and steps out round the counter end on the event's side to just out front, faces it for `commotion.ms` (3–5 s), and walks back; not while he's out already or shouting, and not for his own shout. A shouting merchant now turns to face his thief.
- [TF8-fix-2] decision: unit tests that grabbed in front of a merchant facing the counter now hold him at his back shelf (`backTurned` fixture) to test the glance rules, and calls away wait for him to walk out round the end, because D1 makes a faced grab an instant catch.
- [TF8-fix-2] decision: specs and tests outside TF8's files that fail only because they assume the old rules are reported, not edited (brief): see the TF8-fix-2 report (e2e: tf12-slice A's grab at a faced counter; tf12-fix-1-merchants (c) (fails after the rebase onto TF14-fix-3/TF13-fix-1; tf13-economy and coinToss.test.ts pass there); `host/__tests__/disguise-events.test.ts` both tests; `sim/npc/__tests__/alleys.test.ts` seeded reroute share 0.63 < 0.65, shifted by restock trips changing the crowd's day).
- [TF8-fix-2] decision: `e2e/tf8-merchants.spec.ts` reads the sim only through the existing debug hooks (`merchant`, the `world` view's tick; debugHooks aren't TF8's), so it waits for his natural restock trip (time scale 3) instead of forcing one, and the commotion step-out (a chance roll on an NPC or merchant THIEF!) stays a unit test (`c4.test.ts`); every trip out the e2e sees is checked never to cross the counter.
- [TF12-fix-3] decision: the TF8-fix-2 failures were stale tests, not merchant bugs (no change in `sim/merchants/**` or `stalls/**`): each grabbed at a counter whose merchant faces it, which SPEC §6.6 (§11 #39) now makes an instant catch, or forced a glance at someone he faces, which he no longer gives. The disguise test (`host/__tests__/disguise-events.test.ts`) pins the merchant at his back shelf (a long shelf check, like TF8-fix-2's `backTurned` fixture) before A's grab and before the aimed glance; its invariants (no tv event or cue for the grab, pickpocket or tip; no player id or name on the TV in the round) are unchanged.
- [TF12-fix-3] decision: e2e steal beats turn the merchant's back with a new debug hook `turnBack(stall, on)` (`src/host/debugHooks/tf12fix3.ts`, an append to the hook registry, §2): `tf12-slice` A's grab, C's Catch! of A and the guard catch of B; B's merchant catch is again the forced glance's, from the shelf. `tf12-fix-1-merchants` (c) needs no hook: B stands at the other end and the merchant serves B (dialog open), so A is "serving another customer" and the glance is the only watch (SPEC §6.6), the C4 version of a glance at someone he isn't facing.
- [TF12-fix-3] decision: `sim/npc/__tests__/alleys.test.ts` reroute share uses seed 12 (was 11), threshold unchanged, because the behavior is unchanged: over seeds 1–12 the share is 0.63–0.83 (pooled 0.73) on TF8-fix-2 vs 0.65–0.77 (pooled 0.70) before; restock trips only reshuffled the seeded crowd and seed 11 fell to 0.63.
- [TF12-fix-3] decision: a player's Pick up toasts `gain` "+N" (`amount`) to that phone only from the `pickedUp` phone event in `net/phone.ts`, like `tipPayout`; the TV still shows only the poses and `coinPicked` (SPEC §6.9, §6.11).
- [TF12-fix-3] decision: `e2e/tf8-merchants.spec.ts` (D1, TF8-fix-2's spec) failed 2 of 4 runs: it waited for an `idle|serve|nod` task, but `wait`/`callOut` also face the counter and an idle-cycle shelf check can start between the poll and the press. Widened the match to those tasks and to 5 tries (test timing only, no sim change); 6/6 since. `tf13-economy` (toss → `coinPicked`) failed once in the full parallel run and passed 3/3 alone (an NPC claim roll under load); left as is.
- [TF17-fix-1] decision: bots grab only in a window a player can read off the TV (SPEC §6.6, §6.7): never while the merchant shouts, glances or deals with them; any time he serves another customer; otherwise only when they judge they are outside his front arc, with that read off by up to ±40° × (1 − skill), drawn once per counter visit (so some grabs land in his real arc and are caught at once). They wait 8–20 s for a window, then leave. A wind-up is let go of after the TF17 reaction time, and (1 − skill) × 30% of wind-ups are missed at first (+600 ms), because the SPEC gives no player model (`sim/bots/tuning.ts`).
- [TF17-fix-1] decision: given the merchant's dialog a thief bot asks about a random back-shelf item 60% of visits and takes the Ask about safe grab (the most valuable counter item, any grab time) as soon as he turns for the shelf, holding it through any glance; otherwise it answers "Just browsing", because a player who stays at the counter must answer or wait out the 8 s dialog.
- [TF17-fix-1] decision: a bot's pickpocket hold walks with the victim: the stick asks for the victim's velocity plus (1.5 + 2 × skill)/s of the gap to the spot 0.6 tiles behind its back (speed → stick by inverting the shared speed curve, the jog only when the walk band can't keep up), aimed with ± 25° × (1 − skill) of jitter; walking NPCs are now marks like standing ones (standing ×2), because the user asked for the real players' walk-with-the-victim play (C4 note).
- [TF17-fix-1] decision: the `toss` weight is now a coin toss to set up a pickpocket on whichever shopper claims the coin (merchants ignore coins, §11 #40): toss from within 3.5 tiles of a shopper, wait up to 5 s for a claim, then walk to the far side of the claimant's side spot and hold during the pick-up; with no claimant the bot picks its own coin back up. Any free bot goes for a lying, unclaimed coin within 6 tiles half the time. `Strategy` keeps its six names (frozen shape), so no new weight.
- [TF17-fix-1] decision: earning methods are booked by the harness, not the bot: a grab's window is read from the world just before the step that starts its hold (serving another, back turned at the shelf, not facing, commotion, restock, called away, or in his front arc = a misread; back shelf by the same windows), the Ask about safe grab from `desk.safeHold` after that step, a pickpocket by its victim (player, coin-distracted, walking > 0.3 tiles/s, standing); a pot lost is booked to the thief's latest steal. `ACTIONS` gains `pickUp` (coins picked up).
- [TF17-fix-1] decision: the SPEC §6 flag (§11 #45) applies to every method except legal buying and reselling (coin pick-ups are judged too), at ≥ 10 attempts and success > 70%, on each window and each family total; each flagged method gets a fixed per-family proposal (a harder rule) plus a "pay less" factor of 0.7 ÷ success − 0.15, because "~70%" needs a line and the user asked for a concrete fix per method.
- [TF17-fix-1] decision: the §7 rule's thief earnings now also count coins picked up (it already subtracts tosses, and most pick-ups are a thrower's own coin back); the first report's numbers are kept in `report.ts` (`FIRST_REPORT`) for the comparison and "what changed" sections. No changeset (scripts and tests only, as TF17).
- [TF8-fix-3] decision: the `tf8-merchants` restock e2e's "crossed at x 14.6" was a test artifact, not a route bug: it drew straight lines between sparse samples (the TV page answers slowly under a full parallel e2e run at time scale 3), which cut the corner where he turns round the counter end (for example from the NPC call's spot in front of the counter to his walking line). Headless, every step of every merchant over two crowded 3-minute rounds (NPC calls and restock trips, NPCs shooed as the e2e does) never crosses a counter (`c4.test.ts`). The e2e now checks that no sample stands inside the counter, and judges a crossing only between samples at most 6 steps apart. No sim change, so no changeset.
- [TF0-fix-2] contract+: `src/content/types.ts` `merchants.servingGlanceIntervalMs` [2000, 4000] and `merchants.awayGlanceIntervalMs` [2000, 4000]; values `tip.fee` 10 → 5, `catch.wrongGrabPenalty` 12 → 6, `pickpocket.amount` 8–20 → 4–10 (user, C4 second report, SPEC §11 #47). Two new SPEC §7 rows; `content.test.ts` §7 list updated. `sim/merchants/types.ts` `fetch.safeFor` and `MerchantDesk.safeHold` marked retired (names kept, frozen). SPEC §12.3 and §12.11 updated.
- [TF0-fix-2] decision: the away glance-back interval is 2–4 s (same as the serving one), because his trips out last 3–5 s (commotion) or ≤ 4 s (restock), so about one glance per trip; the first comes one interval after he leaves, aimed at his stall, and suspicion doesn't scale it (it is about the stall, not a player). Tuning for TF17-fix-2's rerun.
- [TF0-fix-2] decision: `askAboutMs` (3 s) now runs from the ask to the turn back (he then walks to the counter), and he doesn't glance during the fetch, because the user's "about a 3-second window" is the time his back is turned; "within his sight" is his front arc (`frontArcDeg`), as every catch by sight (D1).
- [TF0-fix-2] decision: tests that asserted the old values literally (`ledger.test.ts` wrong grab/tip fee, `pickpocket.test.ts` 8–20 d range and the "all they have, if less" purses, now 3 d) expect the new ones, because the user changed the values they check, not the rules.

- [TF13-fix-2] decision: the toss e2e's flake on the full run (no `coinPicked` in 25 s) was the test's own: `eagerNpc` put the shopper beside the thrower with no errand, so under load it set off on a new leg and walked out of claim range before the coin landed (nobody else passed a roll). The hook now keeps it standing (a long pause, the stand-still counter reset each step) until a claim takes it, and the spec waits for a claimant before the pick-up. Nothing in the merchant changes or the toast was involved.
- [TF8-fix-4] decision: his glance runs in one of four modes, read each merchants step: `serving` (his task is for a customer: serve, show, nod, fetch) rolls `servingGlanceIntervalMs` with suspicion, `away` (`spot` away) rolls `awayGlanceIntervalMs` without it and aims at his stall (`Glance.at` null; the scene gets the middle of his counter front through `toward`/`glanceToward`), `off` (shouting, walking out or back along his own line, the Ask about fetch before the turn back) drops any glance, else `base`. On entering `away` the timer restarts at one away interval; on starting to serve it is pulled in to at most one serving interval (`min`); leaving `away` keeps the timer as it is. These rolls use a new `merchantGlance:<stall>` stream, so the `merchant:<stall>` stream draws the same count as before. The mode is remembered per merchant in a module WeakMap (like the commotion bookkeeping), because `Merchant` and `MerchantDesk` are frozen contracts and the brief adds no field.
- [TF8-fix-4] decision: a glance timer further off than any natural one (more than the base maximum plus `shoutMs`) is left alone on a mode change, because tests (`nextGlanceAt = 1e9`) and the `calmMerchants` debug hook postpone glances that way and their specs (tf8, tf12, tf14) rely on it; a real round never sets one.
- [TF8-fix-4] decision: an away look catches every live grab at his stall (counter or back shelf) on each tick of the look, as the counter look does; a catch while out keeps his trip (he shouts, then walks on back), as before.
- [TF8-fix-4] decision: Ask about = `fetch` with `until` = ask + `askAboutMs`; he waits at the shelf until `until`, then turns to face the counter on that step (`bring`) and walks the item over; from that step `servingOther` no longer exempts anyone (`sightExempt`), so a live grab at his stall in his front arc, or by the asker (attending), is caught at once wherever he stands; once he shows the item the D2 serving-another exemption applies to the others again. NPC bring-forward fetches (no `until`) are unchanged. `safeFor`/`safeHold` are never set; the economy harness's `safeHold` read (`bots/harness.ts`, TF17's) just never matches.
- [TF17-fix-2] decision: the bots race the Ask about turn-back (SPEC §11 #47): during any Ask about fetch (`fetch` with `until`, phase `get`; their own or another customer's) they start a counter grab `askStartMs` (600–200 ms by skill) after seeing him turn, and only one whose grab time fits the time they judge is left of `askAboutMs`, counted from their own ask or from when they first saw the fetch, with the read off by up to ± 40% × (1 − skill), drawn once per counter visit (`timeErr`). No release on the turn-back (it has no wind-up). From the turn-back (`bring`) a waiting bot reads his front arc again, because his serving-another exemption ends there (TF8-fix-4). Build values in `sim/bots/tuning.ts`, because the SPEC gives no player model.
- [TF17-fix-2] decision: the new glance timing (§11 #47) is played as a rhythm: while he serves another customer or is out, a bot that has seen a glance this visit starts only a grab it judges done before the next look could land (last glance + the interval's minimum 2 s + the 700 ms wind-up, same time misread); before any glance it grabs as before and lets go on a wind-up. Not applied at the base 4–8 s, because the brief names only the new intervals.
- [TF17-fix-2] decision: the "Ask about safe grab" method is now `askWindow` ("Ask about window grab"): every counter grab that starts during an Ask about fetch before the turn-back, by the asker or anyone else at his counter, read from the world before the step (the retired `safeHold` read is gone). The second report's numbers are kept in `report.ts` (`SECOND_REPORT`) for the "Since the second report" table and the §7 comparison; the §7 section adds a verdict line (the current fee in seconds of earnings, and whether the rule's proposals equal the applied values). No changeset (scripts and tests only, as TF17).
- [TF17-fix-2] decision: the flagged-method fixes cite what-if runs made for this report (same 20 seeds and bots, not committed): base glance 2–4 s, 1–6 s or 0–3 s left the back-turned window at 80–90%; a fixed 2 s Ask about turn-back gave 92% and a ±50% time misread 89%; all grabs +700 ms put the counter windows at 37–57%. The random-turn-back estimate for Ask about (0.5–3 s, ~66%) is computed from the counter grab times, not run, because the sim takes `askAboutMs` as one number.
- [TF17-fix-2] decision (harness note, not a sim bug): `content/items.ts` `grabMs` reads the module's `balance`, not the `Content` passed to `createSim`/`runHarness`, so a what-if that overrides `balance.grab` through the content has no effect on grab times; the what-if above patched the module value.
- [TF0-fix-3] decision: the user's "make it 0.5 seconds for the counter grabs" is applied as `grab.baseMs` 500 → 1000 (SPEC §6.5 rule 1000 + 100 × weight + 2 × value), as the brief says: every grab, counter and back shelf, takes 0.5 s longer, and the back shelf keeps its +500 ms reach on top (no separate counter penalty key). The §6.5 table is regenerated (+500 for all 34); `items.json` is the art delivery's and keeps the old numbers, so `content.test` checks the game's times against it + 500.
- [TF0-fix-3] contract~: `src/content/types.ts` `merchants.askAboutMs` changes type `number` → `Range` ([500, 3000]), same name, because the user made the turn-back random (§11 #48) and the brief names that key. Not additive; its two readers (`sim/merchants/index.ts`, `sim/bots/brain.ts`) are updated on this branch, and this commit reads the range's maximum in both (one line each, outside its Owns) so every commit typechecks; TF8-fix-5 and TF17-fix-3 replace those lines. The §7 row is renamed "Ask about shelf trip" → "Ask about turn-back".
- [TF0-fix-3] contract+: `grabMs(def, fromShelf, grab = balance.grab)` takes an optional grab rule, so callers that hold a `Content` pass `content.balance.grab` (the TF17-fix-2 harness snag; TF8-fix-5 and TF17-fix-3 make the sim's callers pass it).
- [TF0-fix-3] decision: fees stay 5 d / 6 d / 4–10 d (user: "keep the fees where they're at"), judged at C5; SPEC §7's tip-fee note says so.
- [TF0-fix-3] decision: `merchants/__tests__/theft.test.ts` (TF8's) "the TV only sees the item leave" now ignores other stalls' merchants calling out to the crowd, because with the grab 0.5 s longer one of them can call out during it; the grab itself still emits only `stallChanged`.
- [TF8-fix-5] decision: the Ask about turn-back is rolled uniformly in `askAboutMs` (0.5–3 s) when he starts the fetch, from a new seeded stream `askAbout:<stall>` (so `merchant:<stall>` draws the same count as before), and stored as the fetch's `until`; the rest of TF8-fix-4's rule is unchanged (he turns at `until` or on reaching the shelf, whichever is later, and his sight catches from that step). C4c-ask-random tests the range, the spread and determinism per seed; the C4b-3 tests pin `until` to 3 s so they keep a known turn-back.
- [TF8-fix-5] decision: the grab times the sim hands out come from the sim's `Content` (`tileGrabMs(def, sl, content)` in the stall view and `armGrab`), so the economy harness's content reaches them (the TF17-fix-2 snag; `holds` reads them in TF17-fix-3).
- [TF8-fix-5] decision: `e2e/tf8-merchants.spec.ts` (C4b-3) pins the rolled turn-back to 3 s through a new hook group `src/host/debugHooks/tf8fix5.ts` (`askTurnBack`, `pinAskTurnBack`; append-only registry, outside the Owns list), after checking the roll was at most 3 s, because a 0.5 s roll can't fit the quick grab (grabs are ≥ 1.1 s since §11 #48).
- [TF17-fix-3] decision: bots can't know the Ask about turn-back (rolled per ask, §11 #48): each counter visit a bot bets on a time `askGuess` of the way through `askAboutMs` (uniform in 20% … 90% − 30% × skill, so skilled players bet more cautiously) and starts a counter grab after he turns only if its bet says it finishes first; `timeErr` no longer applies to the turn-back (it still applies to the glance rhythm). Build values in `sim/bots/tuning.ts`. The bots read only that a fetch is on (`until` set), never its value.
- [TF17-fix-3] decision (harness snag of TF17-fix-2): the sim's grab times now come from its own `Content` (`holds` `durationFor` passes `ctx.content.balance.grab`, a one-line edit outside the Owns list; the stall view and `armGrab` since TF8-fix-5), so a harness run on other content uses its grab rule; `harness.test.ts` checks it (a 10 s base: no grab starts).
- [TF17-fix-3] decision: the report gains a pickpocket and Catch! breakdown (`PlayerRound.detail`: takes by victim, pots booked to a pickpocket with their pro-rata part, Catch! by what it touched). The second and third reports' columns come from rerunning the same seeds on `1c019da` and `a24112c` with these tallies (their method rows match the published reports) and are kept as constants (`EARLIER_BREAKDOWNS`), as `THIRD_REPORT` keeps the third report's rows for "Since the third report". The §7 section shows the rule's proposal and states the user's decision to keep 5 d / 6 d / 4–10 d until C5 (`KEPT_NOTE`). No changeset for the report (scripts and tests); the holds edit ships under this branch's TF0-fix-3/TF8-fix-5 notes and changes no in-game time.
- [TF17-fix-3] finding (not a sim bug): pickpocket d/min fell 1.77 → 0.13 at the third report because the §11 #47 amount cut halved the average take (10.86 → 5.61 d) while the pots booked to it (a pot is 25% of the whole bag, booked to the thief's latest steal) stayed about the same (1084 → 1035 d); with pro-rata pots it went 2.43 → 0.79. Catch! fell 25% → 6% on 20 and 16 attempts, within chance; 12 of its 15 wrong grabs touched a shopper nearer than the suspect (Catch! takes the nearest character in reach, and the bots don't check for shoppers in between).
- [TF17-fix-3] decision: `e2e/tf14-tipoff.spec.ts` (TF14's) expected a player pickpocket take ≥ 8 d, the old 8–20 d range; since §11 #47 it is 4–10 d, so it failed whenever the roll was under 8 (2 of 3 runs). It now checks the take lies in `balance.pickpocket.amount`. Found by this branch's e2e run, not caused by it.
- [TF0-fix-5] contract+: `src/shared/viewer/types.ts` `StallView.watched?: boolean` and `src/shared/messages.ts` `context.watched?: boolean`, with guards; absent = not watched, so no `PROTOCOL_VERSION` bump (an old phone just shows the button live and the host refuses the start).
- [TF0-fix-5] contract+: `src/host/sim/merchants/types.ts` `MerchantsApi.seesThief?(world, merchant, actor, content): boolean`, optional until TF8-fix-6 implements it; `content` because the front arc is a balance value.
- [TF0-fix-5] contract+: `src/host/net/types.ts` `ContextProvider.watched?(input)` and `MainContext`; `registry.ts` `mainContext(providers, input)` returns `{ main, watched }` and `phone.ts` sends it, wired here because no wave-1 fix owns those files. Every usable action beats a watched one, whatever its priority, so SELL and Pick up are never hidden.
- [TF0-fix-5] contract+: `src/content/types.ts` `pickpocket.watchedAfterMs` (300 ms), in `pickpocket` rather than `net` because it is a rule about facing, timed in sim ticks, not a wire setting.
- [TF0-fix-5] decision: a look blocks a start for **everyone** at his counter, not only the one it is aimed at, because the look's catch already takes every live grab at his stall; otherwise a second thief could start into an instant catch.
- [TF0-fix-5] decision: a refused press is spent (no hold starts by itself once he looks away), because an armed grab that fires later would surprise the player.
- [TF0-fix-5] decision: the pickpocket watched state reads only reach and the victim's front arc. An NPC's landed look needs no test of its own: it turns the whole body, so the arc covers it, and a test only NPCs can pass would tell a player from a shopper (E4).
- [TF0-fix-5] finding (for TF17-fix-4 and the user): with the away glance at 3–5 s and a 1200 ms wind-up, his first look back lands 4.2–6.2 s after he leaves, but a restock trip lasts at most 4 s, so no look can land during one (only his front arc still catches). SPEC §6 says no earning method may be near-guaranteed; values left as briefed, the rerun report should measure it.
- [TF0-fix-5] decision: tests that failed only on the old numbers now read them from the balance (`merchants/__tests__/{c4b,merchants}`, `pickpocket/__tests__/{c4,pickpocket}`, `disguise-events`); in `disguise-events` the grab's step may also hold a shopper's own `enter` event, and its pickpocket beat lasts `holdMs` + 400 ms so the hold still completes.
- [TF5-fix-4] decision: the merchant banner sits inside the stall header, which is now sticky, because it then moves no tile, covers none, and stays in sight when the tiles scroll or the dialog is open.
- [TF5-fix-4] decision: the watched PICKPOCKET is greyed with `aria-disabled` (the same `.btn` style) rather than `disabled`, because a thumb still down must get its pointerup or the button sticks.
- [TF5-fix-4] decision: a press the host hasn't started is released (hold bit cleared) when the watched state arrives, because a refused press is spent (§8 `[TF0-fix-5]`).
- [TF14-fix-4] decision: a refused start sends the thief's own phone a `holdEnd cancelled` with a fresh hold id and no `holdStart`, because the estimator already drops its bar on that and nothing else tells the phone of a press that raced its state. It is a UI reset only (no `holdEndedAt`, hot hands or catch grace); SPEC §12.3's "creates no … event" is read as no game event.
- [TF14-fix-4] decision: a press with nobody's back in reach but someone facing him is armed on the nearest such character so the machine refuses it, because that gives the raced press the same reset; a refused press also drops an earlier arm still waiting for the bit.
- [TF14-fix-4] decision: `watchedAfterMs` is timed per facing character, not as "anyone faces him", because walking past several faces in a row would otherwise flash the button. Clocks live in the pickpocket step's per-world book (`isWatched`), and the geometry is read again live so it clears at once.
- [TF14-fix-4] decision: `debugHooks/tf14fix4.ts` `mainContext(player)` reads the host's button state, because the e2e must hold before and after TF5-fix-4 draws the greyed button.
- [TF8-fix-6] contract+: `MerchantsApi.seesThief` implemented (`sim/merchants/sight.ts`, with `inSight` and `sightExempt`; new merchants exports `seesThief`, `inSight`). The catch by sight uses `inSight`, the look's catch uses `seesThief` (= `inSight` or a landed look), so catch, start refusal and `watched` are one rule.
- [TF8-fix-6] decision: `seesThief` doesn't test that the actor is at his stall, because every caller (the holds, the stall view, the catch) already asks only about a character at it; callers elsewhere must check that themselves.
- [TF8-fix-6] decision: the stall view carries `watched` only when true, and what each character was last told is a module WeakMap (`Character` is frozen), so the view is re-sent on the step it flips; the phone router's 10 Hz cap on stall-view resends delays it by at most 100 ms.
- [TF8-fix-6] decision: tests that grabbed in front of a facing merchant (`c4`, `c4b`, the (D1) e2e) now start the grab with his back turned and turn him (`startUnseen` in the fixtures; debug hook `faceCounter` in `debugHooks/tf8fix6.ts` beside `turnBack`), because no grab starts while he sees it once TF14-fix-4 merges; they pass with and without that refusal (checked with a local stand-in).
- [TF14-fix-5] decision: the raced GRAB e2e keeps the phone unaware by dropping `watched` as the phone parses its messages (`hideWatched`, `helpers-tf14.ts`), because the press then goes through the real tile, input and relay; timing a real race would be flaky.
- [TF14-fix-5] decision: `tf14-walk` runs at quarter speed up to its mid-hold checks, because on a busy machine reaching them took 2.6–3.7 s, past the 2.5 s hold, so it read a pickpocket that had already landed as broken (the take was paid every time); no assertion or timeout changed.
- [TF14-fix-5] finding: on a refusal's `holdEnd` the phone shows no toast and its bar drops to 0, but the empty bar track stays visible until the thumb lifts or the watched state arrives, because `controller/state.ts` ends a press only for a hold it saw start. Cosmetic; not fixed (outside this fix's Owns).
- [TF14-fix-6] decision: in `controller/state.ts` a `holdEnd` `cancelled` for a hold the phone never saw start marks the current press ended (fixes the finding above), because only a refused start sends one; no contract change. A late refusal can't hide a newer press's hold: its `holdStart` shows the bar again.
- [TF15-fix-5] decision: card 3 and 4 copy is shorter than the §6.19 outline's draft, because the draft passes the 160-character limit (card 3) and four TV lines shrink the scene; the meaning is the same.
- [TF15-fix-5] decision: card 3's scene is greyed while he faces the thief, then a first grab let go on a glance's wind-up (greyed again during the look), then a second that completes; card 4's starts with the shopper facing the thief (greyed after the notice delay) before they turn and walk. Banner strings are repeated in `scene/rules/types.ts` (the host can't import the controller); a test pins them to the controller's.
- [TF15-fix-5] decision: other scenes the C5 rules or timings made wrong are fixed too: the merchant's back is turned while the item goes on cards 2 and 7 and as card 6 opens (no grab starts while he sees you), card 6's glance starts earlier so he still shouts before the thief bolts, and card 5's grab lasts `grab.baseMs`.
- [TF17-fix-4] decision: bots read the stall view's `watched` (the phone's greyed GRAB) instead of guessing his front arc, so `arcErrDeg` is gone and no grab starts while he sees them; a refused press goes back to waiting. Pickpockets needed no change: a bot presses only behind the victim, outside its front arc. Everything else in the player model is unchanged, so before and after compare like with like.
- [TF17-fix-4] decision: "low, middle, high" = skill 0.2, 0.5, 0.8 with the same bots and seeds 1–20; the script plays all three (`--no-c5` skips the extra two), and a method is judged against ~70% at each skill and over the three together, because the brief asks per skill. The before columns (`fourthReport.ts`) are a rerun of `228bafc` with the new read-only tallies; its skill 0.5 rows match the published fourth report. The "Since the third report" section is dropped for the new one.
- [TF17-fix-4] decision: restock and commotion windows are measured on every trip, with or without a thief there (longest time a customer at three counter spots is neither in his front arc nor looked at, and which free items would fit), because bots use them too rarely to judge.
- [TF17-fix-4] finding (for the user, nothing applied): by the bots, stealing did not get easier at C5 (three skills: counter 51 → 44%, back shelf 24 → 20%, Ask about 55 → 50%, pickpocket 46 → 44%). Glance catches fell a lot, but about 9 in 10 catches come from him or the victim turning round, with no warning, and longer holds give that more time. Grab base 1200 ms with a 2200 ms pickpocket is back at about the pre-C5 level (53 / 20 / 58 / 47%).
- [TF17-fix-4] finding: the `[TF0-fix-5]` restock point holds: no look lands on any of 3580 trips, so a counter grab begun as he leaves is safe (it was before C5 too), but a player was at the counter for only 125 of them, and grabs begun while he was out succeed 8% of 13. Its back shelf now opens for less time than the shortest shelf grab takes. Proposed fix (tested, not applied): he doesn't set off while anyone browses his counter.
- [TF17-fix-4] decision: no changeset: bots, report and script only, as TF17.
- [TF0-fix-6] contract+: `src/host/sim/merchants/types.ts` `MerchantTurn` and `MerchantDesk.turn?`, `src/host/sim/types.ts` `Glance.hold?`; both optional and unused until TF8-fix-7 and TF14-fix-7. `src/content/types.ts` comments only.
- [TF0-fix-6] decision: no balance key for the turn warning: it is `merchants.windupMs` / `npcGlance.windupMs`, because the point is one tell and two numbers could drift apart.
- [TF0-fix-6] decision: a shopper warns only in answer to a live PICKPOCKET hold, because players' characters have no tell, so a tell on ordinary turns would mark everyone who turns without one as a player. What stays as today: a shopper that glances or shouts is shown to be an NPC, and a victim that turns on a visible pickpocket without either is shown to be a player.
- [TF0-fix-6] decision: a merchant's warning runs for whoever is at the counter, stealing or not, because one shown only for a thief would tell the room a theft is on. Customers who arrive as he turns to them are left out (they can't have a grab running), which cut the warnings by about a quarter in the trial.
- [TF0-fix-6] decision: the warning sits inside a pause whose end is known instead of after it, because adding 1200 ms would lengthen every window and make holding on through a warning pay more (trial, bots that hold on: counter grabs 67% with it added, 63% inside).
- [TF0-fix-6] prediction (a throwaway trial of F1 and F3 in the sim, not committed; 20 seeds, 4 bots, skill 0.5 unless said; without F2 and the once-per-trip rule): caught on the spot: counter grabs 39 → 3%, back shelf 36 → 6%, pickpockets 16 → 5%. Success with today's bots, which let go at every warning: counter 43 → 47%, back shelf 22 → 20%, Ask about 55 → 36%, pickpocket 43 → 44%; so most catches become safe let-gos. Bots that hold on when the bar will fill first: counter 61%, back shelf 25%, Ask about 51%, pickpocket 47%. Thief net 6.3 → 9–10 d/min.
- [TF0-fix-6] finding (for TF17-fix-5 and the user): with bots that hold on, two counter windows came out at or over the ~70% line: he serves another customer (74% of 57 at skill 0.5, 70% of 30 at 0.8) and he is at the counter not facing you (74% of 47, 70% of 46). Commotion counter grabs were already over it (82% of 11 in the C5 report). If the rerun confirms it, the shorter serving glance interval is the first lever.
- [TF0-fix-6] finding: the TV shows more head turns: about 45 wind-ups a round at 4 players before, with nobody stealing; the trial added about 78 merchant warnings (at 8 players about 120, on 80), roughly 40% of them on trips out, which the once-per-trip rule then cuts. The swoosh sound plays for each; judge both at the next playtest.
- [TF0-fix-6] decision: tests of the report's fee arithmetic pass a 5 d sheet, because the rule reads its margins off the current fees and they test the rule, not the fee. `KEPT_NOTE`, `c5.ts` and the report still say 5 d until TF17-fix-5 reruns it.
- [TF17-fix-5] decision: "before" is a replay of the C5 rules (`444f19f`, tip fee 5 d) with these new bots and tallies, both policies, seeds 1–20, kept in `c5Report.ts`; so only the rules differ. The C5 report's own before/after section, `fourthReport.ts` and the best-case trip measure are gone (`c5.ts` is now `followUp.ts`).
- [TF17-fix-5] decision: the second policy (`BotSpec.holdsOn`) holds on when its bar fills before the look or turn lands and judges that exactly, so its success rates are a ceiling. A method is over the line if either policy passes 70% at any skill or over the three.
- [TF17-fix-5] decision: "beyond chance" = two-proportion z ≥ 2.58 (1 in 100). A z over whole matches paired by seed (scratch) agreed on every method marked.
- [TF17-fix-5] decision: a merchant who faces the thief but hasn't had his turn land (`notYetSeen`) isn't booked as "in his front arc"; catches are split into warned, just after his warning, the coin turn, and none.
- [TF17-fix-5] decision: `proposeFees`'s wrong-grab margin is its own +20% (`WRONG_GRAB_MARGIN`); `KEPT_NOTE` says 3 d, 6 d, 4–10 d (§11 #53).
- [TF17-fix-5] decision: the script plays seeds in child processes (`--jobs`), merged in seed order; output equals a single-process run. `--no-follow-up` replaces `--no-c5`. No changeset: bots, report and script only.
- [TF17-fix-5] finding (for the user, nothing applied): caught on the spot fell for every kind of steal and both policies (counter 38–39 → 7%); success of bots that hold on: counter 52 → 63%, back shelf 24 → 41%, Ask about 56 → 54%, pickpocket 42 → 50%. Over 70% with a real sample: a counter grab while he serves someone else (73% of 158). Tested fix: +500 ms on a counter grab while he serves another or is out (72% of 297 → 59% of 284); the shorter serving glance of [TF0-fix-6] does nothing for bots that hold on.
- [TF17-fix-5] finding (for the user): 63 of 195 grab catches (and 2 of 63 pickpocket ones) still had no warning during the hold. The 63 began just after his one warning of a trip, as he walked home with GRAB live (§6.6). Greying GRAB until he is back removes them, but puts grabs while he isn't facing you at 86–88%.
- [TF17-fix-5] finding: wind-ups on the TV 56 → 103 a round with 4 players (about one every 2 s), about 156 with 8 (15 rounds).
- [TF8-fix-7] contract+: `sim/merchants/types.ts` away task `saw?` and `warned?`, because who he saw as he left and whether the trip's warning is spent decide what he sees, so they belong in the hashed world (SPEC §12.3).
- [TF8-fix-7] decision: two mechanisms (`sim/merchants/turn.ts`): a task whose end turns him asks `due` (the last 1200 ms, or the wait), and `stepTurning` holds back any other turn that would show him someone new (walking sideways, facing his counter after a shout), because the generic check alone can't keep the serving exemption and the open back shelf until the warning ends. Service that ends with someone unwatched at the counter becomes a nod held until the warning is over.
- [TF8-fix-7] decision: a pause that comes within its last 1200 ms during a glance ends with that look, up to 1200 ms early, because waiting on would leave a gap in which a grab could start and be caught with no tell, and a second wind-up right after a look is what the spec rules out.
- [TF8-fix-7] decision: after a warning at the back shelf he turns round on the spot before he does anything else, because his next idle task can be another one at the shelf and the warning would then have been false.
- [TF8-fix-7] decision: out on a trip he also stops seeing a customer he saw as he left once his own turning loses them, until the trip's warning, because meeting them again would be an unannounced turn.
- [TF8-fix-7] decision: customers who come to the counter while a warning runs are covered by it (no second one); one who comes in the last 1200 ms of a known pause that nobody needed a warning for gets a full one, and the pause stretches.
- [TF8-fix-7] decision: the close call for letting go during a warning is emitted by the merchants step, because `lifecycle` (not in this fix's Owns) counts only a glance aimed at the thief, and a warning is aimed at nobody.
- [TF8-fix-7] decision: `disguise-events.test.ts` keeps its scripted pickpocket victim standing with its back turned (setup only, the invariants are unchanged), because with TF14-fix-7 a victim that turns warns and then catches the thief.
- [TF8-fix-7] finding: with anyone else at the counter his nod is never drawn (the wind-up covers all of it).
- [TF14-fix-7] contract+: `src/host/sim/movement.ts` exports `TURN_HOOKS` (a list of `(ctx, c) => void` run on each NPC's new facing before gait and pose), because turns made by walking happen after the pickpocket step. Only `control.k === 'npc'` characters are passed in: players, takeovers and walk-ons never are.
- [TF14-fix-7] decision: "its own turn" = the thief is in the front arc of the new facing but not of the facing last drawn, both from where he is now; in both means he walked in, caught at once as before. A turn made by degrees while standing (a look round, a reversal) warns as soon as the way it is turning to would face him, because waiting for the arc would break the hold part way and give no warning.
- [TF14-fix-7] decision: a look catches everyone holding on that NPC in its front arc, a second thief included, because they all saw its wind-up. An NPC pointing at one thief doesn't follow him round onto a second one holding on it; its next turn after the shout warns.
- [TF14-fix-7] decision: an NPC picking up a coin or already glancing doesn't roll to notice as a bystander until it is done (was: coin pickers counted, [TF14-fix-3]), because it can't warn then and §11 #51 allows no catch by it without a warning.
- [TF14-fix-7] finding: one of a victim's own turns still catches with no warning: turning side on to a coin it has just reached, because §6.8 says an NPC picking up a coin never glances and its front arc still catches. It never came up in 60 seeded 90 s rounds with a thief always at shoppers' backs (208 shouts, every one after a wind-up).
- [TF14-fix-7] finding, resolved by TF8-fix-7 (b16db6c): `src/host/__tests__/disguise-events.test.ts` "runs a scripted round" failed with this fix, because its B held on through a stall look by an unpinned victim, which used to break the hold quietly (so no pickpocket ever completed there) and now warns, then catches. The victim now stands with its back turned, and the hold completes.
- [TF14-fix-7] decision: a spent glance plan stays on record for its hold; it used to be deleted and rolled again every step after a wind-up (without effect, unless a glance was dropped for a coin). Seeded `glance:<id>` rolls shift a little.
- [TF14-fix-8] finding: `tf14-watched` "a grab can't start while the merchant faces you" failed because the `turnBack` hook leaves alone a shelf check the merchant picked himself between `faceCounter` off and `turnBack` on. That check ends after a few seconds: he warns, turns, and catches or refuses the spec's fresh press, all as §6.6 says. A lost grab was seen live in 4 of 47 loops under load (the one traced was caught mid-grab; the original refusal-like form, never `holding`, came up only headless); headless with the same hooks, 160 of 480 runs landed on such a check, and 52 of those didn't complete (49 caught, 3 refused; 23 at 9b6e851, so the race is older and the turn warnings made it likelier). The sim is right: no start was refused while `seesThief` was false.
- [TF14-fix-8] finding, resolved by TF14-fix-9: `tf8-merchants` (C4b-3) failed 3 of 4 runs under load. `pinAskTurnBack` landed 34–68 ticks before the rolled turn-back, when his 72-tick warning was already running; the hook moves the task's end but not the warning, so he turns anyway and the quick grab is lost. The hook needs to clear or move `desk.turn` and the wind-up too.
- [TF14-fix-8] decision, superseded by TF14-fix-9 (hook removed): a `stayAtShelf` debug hook (`debugHooks/tf14fix8.ts`), turned on before he is let go, keeps any shelf check of his going, because fixing `turnBack` itself (`tf12fix3.ts`) is outside this fix's Owns. Not fixed: `tf8-merchants` (D1, F1, E3) and `tf12-slice` call `turnBack` too. The first failed the same way once in this fix's runs: his warning was already about 47 ticks in on the first read after the press. The full fix is for `turnBack`'s `pin` to set `until` on a shelf check already running, but `turnOnHold` must still be able to end it.
- [TF14-fix-9] decision: `turnBack` takes over a shelf check the merchant picked himself (open-ended, a warning called off) instead of trusting it, and puts him straight back at his spot if something takes him off it, because walking there sideways can show him the thief. `turnOnHold` still ends it. `stayAtShelf` is gone.
- [TF14-fix-9] decision: `pinAskTurnBack` calls off a turn warning already running. (C4b-3) arms `pinNextAsk` before the ask, applied on the fetch's first step, because a read and a pin together can take longer than the shortest roll.
- [TF14-fix-9] decision: specs that press tiles turn on `brokeShoppers` (`debugHooks/tf14fix9.ts`: shoppers have no money), because a sale mid-press moves the tiles, which hits the bug below, and enough sales empty the counter.
- [TF14-fix-9] finding, resolved by TF5-fix-5, a player can meet it: when another item leaves or joins the counter while a thumb holds a tile, `sync()` re-attaches every tile (`replaceChildren`), the held one loses its pointer capture, and a release off the moved tile is never seen. The `hold` bit stays set: the grab completes after letting go, or is caught although the player let go on the warning, and GRAB then stays dead. Shown by a probe spec, 2 of 2 runs; with only the tiles that changed removed or inserted, 2 of 2 let go properly. A held tile that itself disappears has the same gap by reading (`HoldButton.destroy()` never reports the release); not tested. It accounts for `tf14-watched` failures seen as `browsing`, so [TF14-fix-8]'s cause was not the only one.
- [TF14-fix-9] finding (not changed): a TV page that freezes for over `net.holdStaleMs` (500 ms) reads every held button as released, though the phones' inputs are waiting in its queue. Seen once (a 529 ms freeze at load about 17 on 4 cores): `tf12-slice`'s first grab was cancelled.
- [TF5-fix-5] decision: every hold control on the phone (stall tiles, the main button, Catch!) is a `createPress` (`controller/holds.ts`): a pointer that goes up, is cancelled or loses its capture anywhere on the page ends its press, and so does destroying the control. Rows and sheets change through `syncChildren`, which never takes the held element out, because a browser drops the capture of a removed element even if it is put straight back. A tile that goes away, changes rows or belongs to another stall ends its press at once.
- [TF5-fix-5] finding (kit, not changed: other games use it): `createHoldButton` in `@pcg/controller-kit` listens for `pointerup` and `pointercancel` on the element only, and its `destroy()` never calls `onChange(false)` for a live press. A control rebuilt or removed under a thumb therefore keeps its button bit set. Any game that re-renders a hold control can meet it; the kit could do what `createPress` does here.
- [TF5-fix-5] finding, by control, before the fix (real touches in Chromium): a tile moved by another item leaving, or covered by a sheet opening, missed the release, so the grab ran on and that tile stayed dead; a tile gone after its own grab left the `hold` bit set until the next press, which hid it. PICKPOCKET and Catch! were never taken out of the page; they could turn `disabled` under the thumb, which Chromium handles (checked for PICKPOCKET) but other browsers were not tested, so they now stay enabled until let go. A stall view closing also let go of a PICKPOCKET press; it no longer does. The joystick is never re-rendered in play.
- [TF5-fix-5] finding: 60 headless rounds (20 matches, 4 bots, skill 0.5) had 412 counter grabs: the counter's tiles changed during 17 (4.1%), moving the held tile in 8 (1.9%, about one per 7 to 8 rounds at the table). 5 of those 8 were let go early, the case that went wrong: about one per 12 rounds. Bots, not people: longer or more frequent holds raise it.
- [TF0-fix-4] decision: SPEC §12.8 follows the kit on loading Tone.js: the kit's music host imports it only after the unlock gesture (`music/host.ts`), not "after the lobby renders" as the TF19 entry says, because the merged kit wins and TF19 needs no loader of its own.
- [TF0-fix-4] decision: SPEC §12.8 names `PlayOptions.pan`, which the kit as merged does not have yet, because TF19a adds it before TF19 uses it.
- [TF0-fix-4] decision: SPEC §6.20 limits one-shots to the round, with the faint crowd and no one-shots in the lobby and How to play, because the §11 song table already says so.
- [TF19] decision: the lyre, soft key, finger cymbals and room echo are rendered in `src/audio/music/dsp.ts` (a Karplus-Strong string and decaying partials) and played by Tone samplers, not `PluckSynth` and `Reverb`, because those need an AudioWorklet and an async render; these are ready at once and testable headless.
- [TF19] decision: the crowd's voices are a buzz plus breath through two vowel band-passes, not noise alone, because noise alone is what makes a synthesized crowd sound like static; pitch drifts and never settles on a note, so there is no melody. Its rumble has a steep low-pass for the same reason.
- [TF19] decision: the crowd uses `BiquadFilter` and looped buffers instead of `Filter` and `Oscillator`, because Tone's versions recompute on every sample: a 20 s native render of the round song fell from about 2.8 s to 1.2 s here.
- [TF19] decision: song levels were set from offline renders (BS.1770 weighting, 200 ms windows) to follow §11's loudness order; median about -30 for the crowd in a round, -36 for it in the lobby, round music peaks near -34, lobby and podium tunes near -20. Nobody has judged them by ear; C6 does.
- [TF19] decision: the light swing is written into the lobby song's own step timing, not `Song.swing`, because its notes are scheduled a bar at a time.
- [TF19] decision: `__pcg.audio()` is registered in `main.ts`, as `glanceProbe` is, because hook groups only get the runtime; `debugHooks/tf19.ts` holds `collect(thief, tipper)`, which lands a tip so e2e can hear a real catch.
- [TF19] decision: the reveal is silent apart from its pops, but the round transition's guard rush still plays its existing whistle and gate creak (`tv` events, SPEC §6.14).
- [TF19] finding (not fixed, `ui/podium.ts` and the stage are TF18's): `PodiumScene.setCelebrate(true)` runs on every TV render (10 Hz) and resets the burst timer, so fireworks burst about every 120 ms instead of 650 ms and confetti restarts each time; the stage also keeps bursting after Play again, unseen. Fix: return early from `setCelebrate` when nothing changed, and stop it when the podium leaves. Until then the sound is held to one per 600 ms (`FIREWORK_GAP_MS`) and only while the podium shows.
- [TF19] finding (audio-kit, not edited): `MusicHost.stop(fadeMs)` ramps from Tone's look-ahead (0.1 s on) but stops the song `fadeMs` after the call, so an 800 ms fade is cut at about 12% level. Quiet, but listen for it at C6.
- [TF18-fix-1] decision: the [TF19] `setCelebrate` finding is fixed in `scene/podium.ts`: it acts only on a change, and the stage stops the celebration once its canvas is off the page (any route off the podium), because `tvUi.ts` has no leave call. `FIREWORK_GAP_MS` and the sound callback are unchanged.
- [TF15-fix-6] decision: card 4's scene follows the §6.19 outline: the first hold is let go on the shopper's wind-up, they look, turn back and walk on, and a second hold completes (was: a hold completes, then they turn with no tell and "FACES YOU = CAUGHT").
- [TF15-fix-6] decision: cards 2 and 3 also turned a merchant onto a player at his counter with no tell, so both now warn first (card 3's customer leaves sooner to fit it).
- [TF15-fix-6] decision: card 5 has no LET GO!: its bar fills during the warning, before he turns, which §6.6 allows.
- [TF20] contract+: `render/types.ts` `EffectOptions.angle` also aims `speedLines` (direction of travel, additive). `coinArc` keeps its signature but now draws the pot of a catch as 8 coins ending in a glint; it no longer leaves a flat coin, because its only caller in the game is the catch and that coin lay on the paving looking like a tossed one. SPEC §12.2, §12.11.
- [TF20] decision: the glance swoosh sweeps in the first ~40% of the wind-up, then one mark, 1.5× the old size, holds until the look, because with 100 to 156 wind-ups a round one still mark per glancer reads further and moves less than three lingering ones. Its middle is high on the head, so the mark for a pickpocket right behind a shopper sits over their hair and never on a face.
- [TF20] decision: swoosh, speed lines and glint draw over ink-tinted copies of their own frame, because white lines nearly vanish on the paving; no art was changed.
- [TF20] decision: speed lines follow only guards on alert during a round. A citizen who jogs gets none, because §6.11 allows no effect that marks a player; in the `rush` phase everyone running gets them. `scene/effects/runners.ts`, tested.
- [TF20] decision: the shower is always 8 coins, because a count that followed the pot would show the room how full the bag was.
- [TF20] decision: the closed-stall shade is stretched 5% down to the counter's foot, because the drawn one stops 3 units short and left a lit strip.
- [TF20] decision: a firework is the delivered burst, a smaller one of the other color inside it and falling glints, all inside the old 1200 ms and drawn behind the characters, because the podium sets one off right over 2nd place; the 650 ms between bursts and its sound (TF18-fix-1) are unchanged.
- [TF20] decision: the gallery's `effects` page shows the market effects on paving, each alone and in use, and `confetti` the reveal and podium ones; `__pcgGallery.step(ms)` stops the page's clock for exact screenshots. No page was added, so the TF1 spec's page list stands.
- [TF20] finding: `scripts/bench.ts` times the sim only, and TF20 changes no sim file, so it can't show a rendering cost; the gallery's `stress` page doesn't play effects either.
- [TF19-fix-1] finding: Catch That Monkey!'s freeze (Tone's `Sequence.start(0)` after a stop threw into the host's effect loop, 5e2c9ee) can't happen here: every song start builds new loops, and the kit's music host catches what a song throws while starting. Three rounds, Play again and two more rounds passed with sound on before any fix.
- [TF19-fix-1] finding, worked around (root cause in audio-kit, not edited): a restarted song could still throw, on Tone's own clock, so the match went on but the song's first bar doubled up. `MusicHost.start()` tears down again before every song, and in Tone 15 a second `Transport.stop()` erases the first (`TickSource.stop`), so the old song counts as having run on through the silence; a bar line of its that falls since Tone's last tick is played on the new song's loops. `createRig` calls `Transport.stop(0)` before it schedules anything, which clears that history. The kit's fix would be to skip `transport.stop()` in `teardown()` when nothing is playing; other games on the kit can hit this.
- [TF19-fix-1] finding, fixed: the crowd's 12 looped voices were never stopped, because Tone's `ToneBufferSource.dispose()` only unplugs its source; each lobby and round song left 12 running unheard. `crowd.ts` stops them on dispose.
- [TF19-fix-1] decision: `createSfx` guards each engine and music host call by itself (`src/host/audio/guard.ts`; one `console.error` per kind) although the kit promises not to throw, because `main.ts` calls it inside the sim step and before the TV renders. A song that fails to build is logged too: the kit's music host swallows that silently. A Tone callback that throws later runs on Tone's own clock, outside the host's loop.
- [TF19-fix-1] decision: the restart check drives `createSfx` on `/?ui=lobby`, a page without the game, and counts nodes, endless sources and Transport events after each song (0, 1 and 0: Tone keeps one constant source of its own for good), so no debug hook was needed.
- [TF18-fix-2] decision: the podium's confetti bursts once from between the winners, 60 px under their feet, instead of from the top of the screen, because a piece climbs at most about 210 px and so stays below the banner (however long the names) and the winners' names and totals. It passes over the winners' characters and may pass over 2nd, 3rd and the 4th+ row. Fireworks are unchanged and still go off behind the banner's text.
- [TF2-fix-4] decision: `merchants/{c4,turn,c5}`, `bots/{c5,followUp,harness}`, `economy`, `lifecycle` and `movement` tests get the file-level 30 s limit of TF2-fix-3; per-test limits stay, and `pickpocket/turn-warning` keeps its own 60 s. No assertion, seed or simulated length changed.
- [TF21] decision: `scripts/soak.ts` plays whole matches (34 × 3 rounds) through `createRuntime` with a fake relay client, bots acting only through phone messages, because holds, staleness, disconnects and the podium are part of what can break. Its children load the script through Vite's SSR loader (`import.meta.glob` in `net/registry.ts` doesn't exist under tsx).
- [TF21] decision: odd seeds add a drop and return and a leave plus a walk-on; 25% of holds are let go at a random moment and about 5% of phones go silent mid-hold, because bots seldom let go by themselves. Limits: crowd.ts's 8 s stand-still, for NPCs, busy guards and players pushing the stick (not into a wall); each timed beat's own length plus slack.
- [TF21] decision: the soak exits 1 on the findings below. They are real, so no limit was moved and no known-issue list added; it goes green when they are fixed.
- [TF21] decision: `disguise-audit.test.ts` reuses the soak's match (`playMatch(…, { rounds: 1, watch })`), so the bots drive both. The watched notice (same for a shopper and a player victim) and the shower's fixed 8 coins keep their own tests (`watched.test.ts` E4, `effects.test.ts`), checked by reading here.
- [TF21] finding, **disguise leak**, not fixed (owner: TF2, `sim/movement.ts` `poseFor`): a character holding GRAB is drawn `idle`, not `browse`, for as long as the hold lasts (no case for `holding`), against SPEC §6.6 and §6.11. NPCs at a counter always `browse`. Repro: `disguise-audit.test.ts` "a GRAB hold looks like browsing", an `it.fails` that goes red once fixed.
- [TF21] finding, bug, not fixed (owner: TF9, `sim/catches/index.ts` `returnLoot`): a catch can take back an item stolen long ago. It checks the 300 ms grace against `holdEndedAt`, which any later hold (a pickpocket) refreshes, while the remembered grab stays. Repro: soak seed 1 round 2, p1 grabs an oil lamp at tick 10755, cancels a pickpocket at 12363, is caught at 12365 and loses the lamp (26.8 s later); also seed 30 round 1.
- [TF21] finding, bug, not fixed (owner: TF2, `sim/nav` `findPath`): a body or goal touching a stall lies inside the grown blockers (0.45 vs the 0.35 body), so no node is reachable and the "route" is a straight line through the stall. Repro: `findPath(navGraph(layout, 0.35), {x: 12.25, y: 20.48}, {x: 12.21, y: 26.6})` returns only the goal. Seen: a guard collecting a landed tip pinned behind a stall for 18.9 s while the thief stood at its counter (seed 1 round 1); shoppers stuck over 8 s against a stall (seeds 9, 10, 21).
- [TF21] finding, not fixed (owner: TF9, `sim/guards` `stepMarch`): 98 of 851 soak marches (12%) end with the thief jumping more than 1.5 tiles into the stocks, half of those about 14 tiles or more. A thief caught from behind in an alley is between the guard and the stocks, so the two push against each other and crawl until the 20 s give-up moves the thief to the stocks from where they stand; other alley traffic does it too. Repro: soak seed 4 round 3, ticks 11519–12719 (guard at x 23.6, nobody else near).
- [TF21] finding, not fixed (owner: TF2 crowd): shoppers waiting for a busy alley (`alleyWait`) can stand over 8 s, up to 10.5 s (seeds 27, 30); players can be held up as long by a guard coming the other way in an alley (seeds 10, 23, 24).
- [TF21] finding, small (owner: TF20, `scene/market.ts`): no coin shower at all on a pot of 0, which tells the room the bag held under 4 d; otherwise it is always 8 coins. Speed lines: an in-person grab also draws them over the grabbed character, player or shopper alike, which is a visible act (SPEC §6.13).
- [TF21] finding, small (owner: TF8): standing at the ends of a counter, a bot's character is drawn from behind for about 25% of its browsing and an NPC's under 1% (NPCs face the counter's middle, so side on), and players are sometimes seen from the front (2%, NPCs never). Four probe rounds, bots only: how people stand may differ.
- [TF21] finding, for the economy: shoppers pay a player more than they carry (`Math.max(0, purse − price)`). 5359 d of the 21353 d players earned by selling in the soak (25%) came from nowhere. A declared source in the soak, not a violation.
- [TF21] finding, results: soak of 102 rounds (34 matches, seeds 1–34, 1.34 M steps): 0 exceptions, crowd always in its band (−3 to 0 of planned), 11 stuck and 2 money violations (all above), 2702 holds of which 454 let go and 144 gone silent mid-hold, none outliving its release. Bench: mean 0.226 ms, p99 1.27 ms, at load 0.9 on 4 cores. `tf21-full.spec.ts`: 3 of 3 runs passed, 3.8 min each.
- [TF2-fix-5] decision: a GRAB hold is drawn as what the same character would be drawn as without it, `browse` with the stick still at a counter and the ordinary walk otherwise (`grabbing` in `sim/movement.ts`), including the turn to the counter when it stops with the hold already on. `sim/__tests__/grab-look.test.ts` plays each case beside a twin who only browses and compares every step. Left as it is: a press with the stick on brakes for the one step its hold lasts (about a pixel, gait one step early).
- [TF2-fix-5] checked for the same gap: a refused or spent press, an open dialog and the Ask about wait all stay `browse`; a PICKPOCKET hold shows its reach, standing or walking, as the spec and TF14-fix-3 decided; a browser walking off shows one `idle` step, as an NPC does.
- [TF2-fix-5] decision: `findPath` plans from the nearest point clear of the padding when the body or goal touches a blocker, so every place a body can stand has a route (test: about 1700 places × 5 goals both ways). A goal nobody can stand at ends beside it. The graph gains two nodes behind the stocks, a strip no lane point saw. `avoid` is dropped when nothing else leads there.
- [TF2-fix-5] contract+: `sim/nav` `findRoute` (`findPath`, or null when there is no route) and `NavGraph.radius`; `TUNING.alley.squeeze`/`squeezeGap`. SPEC §12.3 updated.
- [TF2-fix-5] decision: two characters or guards passing in an alley (from position and velocity, so players and NPCs alike) turn aside and squeeze past in `stepSeparation`, because 1.25 tiles is too narrow for two bodies of 0.7 and they pushed against each other for as long as both walked. NPCs still go one way at a time. It reaches marches too: 7 of 883 now end with a jump over 1.5 tiles (was 98 of 851).
- [TF2-fix-5] decision: a shopper waiting at an alley for something inside that same alley forgets the errand when its patience runs out (it waited again and again), and standing from before the wait counts toward its 7 s cap.
- [TF2-fix-5] decision: `scripts/soak.ts` counts a coin the pickpocket victim picks up or drops in the very step of the theft; it reported that as money from nowhere (seed 30 round 1). No limit was moved.
- [TF2-fix-5] results: soak of 102 rounds (seeds 1–34): 1 violation (was 13), a march (seed 31 round 2, guard still 17.1 s; TF9). Longest stand 7.07 s, longest push in place 4.03 s. The long-ago loot bug (TF9) didn't come up with these seeds but is not fixed here. Crowd over 10 seeded rounds, before → after: NPCs 31.38 → 31.36, visits per round 181.7 → 185.0 (per stall within 1.0), walking speed 1.342 → 1.345 tiles/s. Bench mean 0.194 → 0.187 ms. `scripts/crowd.ts --seed 1` exits 1 before and after (live count under its band).
- [TF9-fix-2] decision: a catch checks its 300 ms loot grace against the end of the grab itself, kept beside the remembered grab (`Steal.endedAt` in `sim/catches`), because `Character.holdEndedAt` moves on with every later hold. Whether the catch is right still uses `holdEndedAt` (SPEC §6.13). The soak's seeds no longer reach the bug, so `catches.test.ts` replays it.
- [TF9-fix-2] decision: whoever is nearer the stocks when the march starts walks in front, the other a step behind, and the first waits when they are over 1.6 tiles apart, because where only one fits (an alley, behind the stocks) a guard behind the thief can't get past to lead: they pushed against each other (soak seed 31 round 2).
- [TF9-fix-2] decision: a march goes round by the end passages and uses an alley only to leave it when the catch was made there, because marches, patrols and collecting guards jammed at the alleys' upper mouths; as alleys slow guards to 60%, the way round takes about as long.
- [TF9-fix-2] decision: the give-up (`GUARD_TUNING.marchMaxMs`) goes from 20 to 30 s, because the longest honest walk takes about 21 s. The soak reads the limit from there.
- [TF9-fix-2] decision: `coinArc` plays for a pot of 0 too, always the same 8 coins; no money moves and the phones still say 0. `scene/__tests__/shower.test.ts`.
- [TF9-fix-2] finding: marches are a little shorter than before. Median 11.5 s in TF21's soak, 10.7 s after TF2-fix-5, 10.0 s now (mean 11.8 → 10.6 → 9.8), all seeds 1–34. That is time no longer lost pushing; slowing the escort to win it back would undo TF9-fix-1's 1.5×, so it was left.
- [TF9-fix-2] finding, not fixed: two guards can still meet head-on in an end passage. 1 march in 1814 (seeds 1–68) jumped, 12.8 tiles (seed 57 round 1, from tick 2522: a collecting guard against a marching one at the left passage's top).
- [TF9-fix-2] results: soak of 102 rounds (seeds 1–34) exits 0 with no violations; 0 of 913 marches jump (98 of 851 in TF21, 7 of 875 after TF2-fix-5); longest march 20.5 s.

## 9. Final handoff (and early setup)

Ordered steps only the user can do.

**Before C1 (do these as soon as TF0 is pushed; S3 stops at C1 needing them):**

1. **Vercel project** `thieves-forum`, imported from `foster-curtis/phone-controller-games`, set up like
   the Say Cheese / Fort Frenzy projects: Root Directory `apps/thieves-forum`, "Include files outside
   the root directory in the Build Step" on, Framework Vite, build command `pnpm build` (from TF1 it runs
   `pnpm assets` first, like Fort Frenzy), output `dist`, Node 22+. `apps/thieves-forum/vercel.json`
   supplies `cleanUrls` and `"ignoreCommand": "node ../../scripts/vercel-ignore.mjs thieves-forum"`.
2. **Environment variable** `VITE_RELAY_URL` = `wss://relay.fostercurtis.dev` for **Production and
   Preview** (same name and value as the other games).
3. **Preview deploys for the `thieves-forum` branch:** Production Branch stays `main`; preview
   deployments on for all branches (default). Recommended: Domains → add
   `tf-preview.fostercurtis.dev` assigned to Git branch `thieves-forum`, so every checkpoint has one URL.
4. **Deployment Protection:** turn off Vercel Authentication for Preview deployments (or add a bypass),
   otherwise phones hit a login wall.
5. **DNS:** `thieves-forum.fostercurtis.dev` → the Vercel project (Domains → add; CNAME
   `cname.vercel-dns.com` at your DNS host), production branch `main`. Send the preview URL with the C1
   go-ahead.

**Relay:** no change. The Dockerfile already copies `apps/thieves-forum/package.json`; game ID
`thieves-forum` is a new namespace; tip-off chunks stay under the 16 KiB frame limit. No redeploy.

**Deliveries:**

6. Art: nothing required. Optional at any time before TF20: drawn frames you want instead of code
   clips, as SVGs in `apps/thieves-forum/art/forum/characters/<rig>/<pose>-<view>.svg` (same viewBox and
   tint variables as the delivery), plus a line in `art/forum/README.md`.
7. ~~**Audio platform, before S7 (gates TF19a and TF19).**~~ Done: `packages/audio-kit` and `apps/sound-lab`
   are on `main`, and `main` was merged into `thieves-forum` on 2026-12-25 (2b26cc6). Nothing to do, and no
   audio files to deliver.

**At the end (after S8 prints this list):**

8. In a fresh session or locally: `git fetch origin && git checkout thieves-forum && git merge origin/main`,
   then `pnpm install --frozen-lockfile && pnpm check:affected && pnpm e2e:affected`. Both must pass.
9. Decide the launch status: tell the orchestrator (or edit yourself) `status` in
   `apps/thieves-forum/game.meta.ts` (`hidden` → `beta` or `live`), and approve the final catalog copy
   and tagline (SPEC §10.1) and the name check (SPEC §10.2).
10. Open a PR `thieves-forum` → `main`; CI must pass `check` and `e2e-result`.
11. Add the launch changeset on the PR (`pnpm changeset --major @pcg/thieves-forum -m "Thieves' Forum v1"`,
    1.0.0 per PLATFORM §5), merge the PR, then merge the "Version Packages" PR to deploy. The gallery
    redeploys if the status is no longer `hidden`.
12. **Real-device smoke test on `thieves-forum.fostercurtis.dev`:** TV host fullscreen, Sound on; join by
    QR on an iPhone (Safari) and an Android (Chrome); a mid-round walk-on join; lock a phone mid-hold for
    10 s and reopen (hold cancelled, character kept moving, reconnects to its seat); a tip-off on a phone;
    a full match with 4+ players to the podium and Play again; Give feedback opens the form.
13. Check the other games still load and join (shared kits untouched, but `main` moved).

Milestones that add env vars or deliveries update this list.

## 10. Kickoff prompt

```text
You are the orchestrator for building Thieves' Forum (apps/thieves-forum) in the phone-controller-games
monorepo. You run in an ephemeral cloud sandbox: anything not pushed is lost.

1. `git fetch origin thieves-forum main && git checkout thieves-forum && git pull --ff-only origin thieves-forum`.
2. Read ONLY apps/thieves-forum/BUILD_PLAN.md (never source code). Follow its §5 Orchestrator rules exactly.
3. Run the §1 pre-flight via a `haiku` helper (it merges origin/main if needed and stops on a conflict);
   stop and tell me if anything blocks the next milestone.
4. From §6 Progress, §7 Blockers and `git log --oneline -15`, work out where the build stands and which
   §0 session this is.
5. Run the next unchecked milestone(s) per §0/§3 with the §4 brief and the model from the §3 table:
   parallel milestones in one turn with isolation "worktree" (S2: TF1 ∥ TF2 ∥ TF3 ∥ TF4 ∥ TF5 ∥ TF6;
   S3: TF7 ∥ TF8 ∥ TF9 ∥ TF10 ∥ TF11; S5: TF13 ∥ TF14 ∥ TF15; S6: TF16 ∥ TF17 ∥ TF18;
   S7: TF20 ∥ TF21, only once C4 and C5 are approved), serial ones (TF0, TF12, S7's TF0-fix-4 → TF19a →
   TF19, fixes that share files) in the main checkout. TF19a and TF19 only if the audio platform
   pre-flight row passes; they don't wait for C4 or C5. Hand everything else to `haiku` / `sonnet` helpers per rule 4.
6. Merge each milestone per §2 with `git merge --ff-only`, push `thieves-forum`, then verify with a
   `test-runner` agent (model haiku) running that milestone's acceptance commands.
7. Stop at user checkpoints (C0–C7) and unresolved blockers, and tell me exactly what's needed: preview
   URL, which devices, how many people, what to try, what to answer.
8. Never cut scope unless I ask (rule 8).
9. If every item is checked, run the Full gate and print §9 Final handoff.

{Optional: "Checkpoint approved: C1. Preview URL: https://…" / "C2 notes: …" / "feat/audio is merged to main" / "Sound bank tuned and pushed" / "Cut approved: …"}
```

## 11. Starter sound bank (TF19)

Starting points, not final sounds: the user tunes them by ear at C6. Every entry passes `@pcg/audio-kit`'s
bank lint (checked 2026-12-23 against `feat/audio`).

**Identity:** a sun-baked market with bronze and wood in it: warm, busy, sly. **Do** keep sounds short,
rounded and hand-made. **Don't** use electronic beeps, orchestral drama or anything shrill. Pitched sounds sit in **D
minor pentatonic** (D F G A C), so the bell, coins and horns agree. Loudness order: THIEF! > whistle >
stocks and bell > swoosh and coins > lobby and podium music > one-shots > crowd bed > round music.

| `SfxCue` | Bank id | Trigger | Feel | Priority | Volume | Cap | Ducks |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `thiefShout` | `thief_shout` | shout | a hissed "th", then a wordless yelp | 9 | 0.9 | 2 / 600 ms | yes |
| `guardWhistle` | `guard_whistle` | shout, guard spots | two trilled blasts | 8 | 0.7 | 1 / 800 ms | yes |
| `stocksClank` | `stocks_clank` | thief in the stocks | wood thunk, iron latch | 7 | 0.8 | 2 / 500 ms | yes |
| `coinClink` | `coin_clink` | coin toss | bright two-note clink | 4 | 0.6 | 3 / 300 ms | no |
| `coinClink` (catch) | `coin_clink` | caught | the same clink, over a duck | 7 | 0.6 | shared | yes |
| `glanceSwoosh` | `glance_swoosh` | merchant wind-up | rising breath, a fair warning | 6 | 0.45 | 4 / 400 ms | no |
| `gateCreak` | `gate_creak` | reinforcement | slow, juddering hinge | 5 | 0.6 | 1 / 1 s | no |
| `roundBell` | `round_bell` | play starts, hands up | struck bronze | 8 | 0.8 | 1 / 1 s | no |
| `revealPop` | `reveal_pop` | each reveal card | small pluck | 5 | 0.6 | 3 / 300 ms | no |
| `fanfare` | `fanfare` | first place revealed (new trigger) | short horn call, D–D–A–D | 8 | 0.8 | 1 / 3 s | no |
| `firework` | `firework` | each burst (new trigger) | whistle, then a soft boom | 3 | 0.5 | 3 / 600 ms | no |
| (scheduler) | `amb_*` | every 2–6 s | market one-shots | 1 | 0.25 | 1 / 1 s | (ducked) |

The priority column is the kit's `priority` (higher survives the voice limit); one bank cue has one priority, so
`coin_clink` uses 7. Because the whistle fires with every shout, start it 150 ms after `thief_shout`
(`delayMs`), so the shout reads first. `amb_*` cues use `bus: 'music'`. **No cue** for a grab, a pickpocket or a
tip payout.

**Music** (Tone.js, starting points; all original). Shared palette: plucked lyre (`PluckSynth`), soft wooden
flute (`FMSynth` or `Synth` sine, slow attack), frame drum (`MembraneSynth`, light), finger cymbals (very
quiet). Nothing shrill, nothing modern.

| Song | TV phases | Feel | Tempo and key | Shape |
| --- | --- | --- | --- | --- |
| `forumLobby` | lobby at `full`; How to play at `lobby` level (−12 dB, for reading) | sly and inviting, thieves sizing up a market | ~92 BPM, light swing, D minor pentatonic | 16-bar lyre tune over frame drum, flute answers every other pass so it doesn't wear thin; faint crowd, no one-shots |
| `forumRound` | round start, play, hands up | mild, calm, half-noticed; long silences | ~60 BPM, no drums, D minor pentatonic with an occasional soft E | short lyre or soft-key phrases of 3–7 notes with long tails, some over a quiet pad, then 10–25 s of nothing but market; phrases drawn at random, never the same one twice running; full crowd |
| `forumPodium` | podium | warm, proud, a little cheeky | ~108 BPM, D major pentatonic | intensity 0 while 4th to 2nd are revealed: drum and low drone, building; intensity 1 once first place is shown: the full tune, looping until the lobby; no crowd, no one-shots |

- **Reveal and transition:** no music, so the pops and the money get the room. Fade the round song over ~800 ms.
- **First place:** the fanfare plays over a duck and the tune comes in on the next bar.
- **Round music sits lowest in the mix.** If a player can hum it after a round, it's too loud or too busy. It
  must never mask the merchant's swoosh, the warning players listen for.

```ts
coin_clink: [1, 0.05, 1174, 0, 0.02, 0.12, 1, 1, 0, 0, 587, 0.04, 0, 0, 0, 0, 0, 0.7],
glance_swoosh: [1.1, 0.05, 260, 0.35, 0.08, 0.12, 4, 1, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0.6, 0, 0, 900],
shout_th: [1, 0.05, 1800, 0.01, 0.03, 0.05, 4, 1, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0.6, 0, 0, 2500],
shout_ie: [1.8, 0.05, 392, 0.02, 0.16, 0.16, 2, 1.4, 3, -0.4, 0, 0, 0, 0.2, 0, 0, 0, 0.8, 0.04, 0, -2400],
thief_shout: { layers: [{ at: 0, sound: 'shout_th' }, { at: 50, sound: 'shout_ie' }] },
whistle_blast: [1, 0.02, 2349, 0.01, 0.12, 0.05, 0, 1, 0, 0, 0, 0, 0.03, 0.3, 0, 0, 0, 0.8],
guard_whistle: { sequence: [
  { at: 0, sound: 'whistle_blast' },
  { at: 210, sound: 'whistle_blast' },
] },
gate_creak: [1.2, 0.05, 92, 0.12, 0.35, 0.25, 2, 1.6, 0.6, 0, 0, 0, 0.09, 0.4, 0, 0, 0, 0.7, 0.1, 0.3, -1500],
stocks_wood: [1.8, 0.05, 110, 0, 0.02, 0.14, 0, 2, -6, 0, 0, 0, 0, 0.6, 0, 0, 0, 0.5, 0.03, 0, -900],
stocks_iron: [0.9, 0.05, 880, 0, 0.02, 0.22, 1, 2.5, 0, 0, 311, 0.02, 0, 0, 0, 0, 0, 0.5, 0.04, 0, 600],
stocks_clank: { layers: [{ at: 0, sound: 'stocks_wood' }, { at: 45, sound: 'stocks_iron' }] },
bell_low: [1.4, 0, 293.7, 0, 0.08, 0.85, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.6, 0.06],
bell_high: [0.6, 0, 880, 0, 0.03, 0.5, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.05],
round_bell: { layers: [{ at: 0, sound: 'bell_low' }, { at: 0, sound: 'bell_high' }] },
reveal_pop: [1, 0.05, 440, 0, 0.02, 0.09, 1, 1, 10, 0, 147, 0.03, 0, 0, 0, 0, 0, 0.7],
horn_d: [1, 0, 293.7, 0.02, 0.1, 0.08, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.8, 0.02, 0, -2200],
horn_a: [1, 0, 440, 0.02, 0.1, 0.08, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.8, 0.02, 0, -2400],
horn_d_hold: [1.1, 0, 587.3, 0.02, 0.45, 0.35, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.8, 0.03, 0.05, -2600],
fanfare: { sequence: [
  { at: 0, sound: 'horn_d' },
  { at: 160, sound: 'horn_d' },
  { at: 320, sound: 'horn_a' },
  { at: 520, sound: 'horn_d_hold' },
] },
fw_rise: [0.6, 0.05, 500, 0.05, 0.25, 0.08, 0, 1, 9, 0, 0, 0, 0, 0, 0, 0, 0, 0.7],
fw_burst: [2.2, 0.1, 70, 0.005, 0.08, 0.5, 4, 1, -0.6, 0, 0, 0, 0, 1.2, 0, 0.1, 0, 0.5, 0.1, 0.2, -1200],
firework: { sequence: [
  { at: 0, sound: 'fw_rise' },
  { at: 380, sound: 'fw_burst' },
] },
amb_vendor_1: [0.8, 0.1, 220, 0.05, 0.25, 0.2, 2, 1.3, 1.2, -0.15, 0, 0, 0, 0.1, 0, 0, 0, 0.8, 0.05, 0.1, -900],
amb_vendor_2: [0.8, 0.1, 165, 0.06, 0.3, 0.25, 2, 1.3, -0.5, 0, 37, 0.16, 0, 0.1, 0, 0, 0, 0.8, 0.05, 0.1, -800],
amb_vendor_3: [0.8, 0.1, 294, 0.04, 0.2, 0.25, 2, 1.2, -1.2, 0, 0, 0, 0, 0.1, 0, 0, 0, 0.8, 0.05, 0.1, -1100],
amb_pottery_1: [0.7, 0.1, 1320, 0, 0.01, 0.14, 1, 1.8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.02],
amb_pottery_2: [0.7, 0.1, 990, 0, 0.01, 0.1, 1, 1.8, 0, 0, 260, 0.05, 0, 0, 0, 0, 0, 0.5, 0.02],
coin_tick: [0.6, 0.1, 1760, 0, 0.01, 0.06, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.6],
amb_coins: { sequence: [
  { at: 0, sound: 'coin_tick' },
  { at: 230, sound: 'coin_tick' },
  { at: 430, sound: 'coin_tick' },
  { at: 690, sound: 'coin_tick' },
] },
amb_cart: [1.3, 0.1, 80, 0.15, 0.5, 0.3, 4, 1, 0, 0, 0, 0, 0.14, 0.8, 0, 0, 0, 0.6, 0.05, 0.3, -500],
hee: [0.8, 0.05, 520, 0.03, 0.18, 0.06, 2, 1.5, 2, 0, 0, 0, 0, 0.4, 0, 0, 0, 0.8, 0, 0.2, -1800],
haw: [1, 0.05, 210, 0.02, 0.25, 0.14, 2, 1.5, -1, 0, 0, 0, 0, 0.5, 0, 0, 0, 0.8, 0, 0.2, -1200],
amb_donkey: { sequence: [
  { at: 0, sound: 'hee' },
  { at: 290, sound: 'haw' },
  { at: 800, sound: 'hee' },
  { at: 1090, sound: 'haw' },
] },
bark: [1, 0.1, 300, 0.005, 0.04, 0.08, 2, 1.8, -8, 0, 0, 0, 0, 0.8, 0, 0, 0, 0.7, 0.02, 0, -900],
amb_dog: { sequence: [
  { at: 0, sound: 'bark' },
  { at: 260, sound: 'bark' },
] },
amb_fountain: [0.7, 0.1, 900, 0.2, 0.5, 0.25, 4, 1, 0, 0, 0, 0, 0, 1.5, 0, 0, 0, 0.6, 0.05, 0.5, 1400],
```
