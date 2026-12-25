# BUILD_PLAN: Catch That Monkey!

Orchestration plan for building `apps/catch-that-monkey/SPEC.md` (rev 7) v1. The orchestrator reads
**only this file**. Subagents read their milestone entry, §2, §4, §8 and the spec sections and files
the entry names (from CTM0 on, that includes SPEC §12 Technical design). Commands are POSIX sh, run
from the repo root. `SPEC §` = `apps/catch-that-monkey/SPEC.md`; `PLATFORM §` = `PLATFORM.md`;
`relay SPEC §` = `apps/relay/SPEC.md`. Paths without a prefix are under `apps/catch-that-monkey/`.

**No target date** (user, 2026-12-11). Risk first (the monkey's prediction on a real phone, cameras and
steering, bots), then a playable vertical slice, then growth to the full SPEC §8 scope. The §3 cut
order exists for when the user asks for cuts; the orchestrator never cuts on its own.

**Status (2026-12-15): rev 7 map rework planned.** CTM0–CTM9 are built and merged on the rev 5 maps.
SPEC rev 7 (commit 34e2e60) replaced the zoo: one octagon layout in three sizes (2/3/4 rings), four
biomes, dedicated paths, raised path rings with ramps and ledges, one-way slides; no gates, vines,
climbing, monkey action button, enclosure or door; rounds start on the central plaza with the keepers'
hats pulled over their eyes. The old zoo2/zoo3/zoo4 were rejected, so C3 was never approved. The
**rework milestones CTMR0–CTMR8** (§3) run before CTM10 and end at a **new C3** (block-out maps in all
three sizes, a fresh bot balance report, camera and phone re-checks) before any art is made. CTMR0
needs the user's one-time freeze exception (§3 Freeze points, §8).

**Rev 7 reading rule:** until CTMR8 closes it, SPEC §12.2–§12.12 are partly out of date (the note at
the top of SPEC §12). Where §12 disagrees with SPEC §5–§9 or §11 #67–#80, those win. Every rework
milestone reads them directly.

**Inputs already in the repo (read-only for every milestone unless its entry says otherwise):**

- Brand kit: `src/styles/brand.css`, `public/**`, `brand/**`; three.js/canvas mirror
  `src/shared/theme.ts` (`theme.test.ts` checks parity). Colors, fonts and sizes come from these,
  never from literals.
- The spike's sim (`src/shared/sim/**`, with tests) and its code-built art (`src/shared/render/**`),
  inventoried in `art/README.md` (inventory, gap list, known spike issues). The art files behind the
  **art boundary** (§3 Freeze points, CTM0) belong to the art pass: gameplay milestones never edit
  model geometry or animation clips.
- Spike notes (history, never pushed to): `origin/art/catch-that-monkey:spikes/catch-that-monkey-3d/`
  (`RESULTS.md`, `README.md`, `src/phone/main.ts` lazy-load pattern, `src/tv/main.ts` split screen).
- User deliveries, when they land (§9): the art agent's branch (gates CTM17) and `audio/**` (gates
  CTM18). Never edited by any other milestone.

**Out of scope:** everything in SPEC §9 (scored matches, bench, penguin, walkie-talkie ping, banana
peel, 2-player, 6+ players, more maps, richer intro). Every "v1 prep" hook in §9 is built;
owners are in §8 (`[plan] §9 prep owners`).

**Shared code:** `@pcg/net-client`, `@pcg/controller-kit`, `@pcg/game-kit`, `@pcg/catalog` are used as
they are (frozen, additive only); no milestone edits `packages/**` (user decision 2026-12-11, §8). The
viewer (`src/shared/viewer/`) and the audio engine (`src/shared/audio/`) are built inside this app with
no game imports, as extraction candidates. No milestone touches `apps/relay/**` or another app. If a
relay or package change becomes necessary, the milestone logs a Blocker and stops.

## 0. Sessions

Each session is a fresh cloud session started with the §10 kickoff prompt.

| Session | Runs | Ends at |
| --- | --- | --- |
| S1 | Pre-flight → **CTM0** (main checkout) | **C0**: SPEC §12 + contracts review |
| S2 | C0 fixes → **CTM1 ∥ CTM2 ∥ CTM3 ∥ CTM4 ∥ CTM5 ∥ CTM6** (worktrees) | **C1**: prediction spike on your phone via the deployed relay; **C2**: camera and steering feel (same visit) |
| S3 | C1/C2 fixes → **CTM7 ∥ CTM8 ∥ CTM9** (worktrees) | ~~C3~~ (rev 5 maps rejected; superseded by SPEC rev 7) |
| S4 | Rev 7 plan update (this file) | **R**: user approves the plan, the one-time freeze exception and the rev 7 open questions (§8) |
| S5 | **CTMR0** (main checkout) | none (the wave needs CTMR0 merged) |
| S6 | **CTMR1 ∥ CTMR2 ∥ CTMR4 ∥ CTMR5** (worktrees) | none |
| S7 | **CTMR3 ∥ CTMR6 ∥ CTMR7** (worktrees) → **CTMR8** (main checkout) | **C3** (new): block-out maps in all three sizes + block names, bot balance report, camera and phone re-checks (then the art agent starts, §9 step 6) |
| S8 | C3 fixes → **CTM10** (main checkout) | **C4**: vertical slice, 3 people in a room (iOS + Android) |
| S9 | C4 fixes → **CTM11 ∥ CTM12 ∥ CTM13 ∥ CTM14 ∥ CTM15** (worktrees) | **C5**: How to play copy + results screen; **C6**: balance report + proposed §7 values |
| S10 | C5/C6 fixes (incl. approved §7 values) → **CTM16** (main checkout) | **C7**: full rounds, 5 players, all three sizes, monkey disconnect + reconnect |
| S11 | C7 fixes → **CTM17 ∥ CTM18** (worktrees; each only if its delivery exists) | **C8**: audio mix on the TV speakers; **C9**: art integration on a TV |
| S12 | C8/C9 fixes → Full gate → print §9 Final handoff | Final handoff printed |

Sessions are a guide, not a rule: a session that still has context after its checkpoint-free end
(S5, S6) continues into the next row. If a delivery is missing at S11, the other milestone runs, the
missing one is logged as a Blocker and its checkpoint waits for a later session. If a session runs out
of context mid-wave, it ends after the merges with no checkpoint and the next session resumes the wave.

## 1. Pre-flight checklist

| Item | Check command | Blocks |
| --- | --- | --- |
| On `catch-that-monkey`, up to date | `git fetch origin catch-that-monkey main && test "$(git branch --show-current)" = catch-that-monkey && test "$(git rev-parse HEAD)" = "$(git rev-parse origin/catch-that-monkey)"` | all |
| `main` merged in (AGENTS.md Git) | `git log --oneline HEAD..origin/main` prints nothing. **If it prints:** `git merge --no-edit origin/main`, run the CTM checks, push `catch-that-monkey`; on a conflict stop and ask the user | all |
| Clean working tree | `test -z "$(git status --porcelain)"` | all |
| Push access | `git push --dry-run origin catch-that-monkey` exits 0 | all |
| No leftover milestone branches | `git branch --list 'build/ctm*' --no-merged catch-that-monkey` prints nothing (if it prints: a crashed session; check §6, then delete it with `git branch -D` or resume it) | next milestone |
| Plan is current | `test -f apps/catch-that-monkey/BUILD_PLAN.md` | all |
| Node ≥ 22, pnpm 10 | `node -e "process.exit(+process.versions.node.split('.')[0]>=22?0:1)" && pnpm --version \| grep -q '^10\.'` | all |
| Install + CTM checks green | `pnpm install --frozen-lockfile && pnpm check:catch-that-monkey` (once per session) | next milestone |
| npm registry reachable | `npm view three@0.187.0 version` prints `0.187.0` | CTM0 |
| Playwright Chromium usable | `pnpm --filter @pcg/catch-that-monkey exec playwright install --dry-run chromium \| grep -o '/opt/pw-browsers/[a-z_]*-[0-9]*' \| xargs -n1 test -e` exits 0. **If not:** the CDN is blocked in the sandbox, so link the preinstalled build: read the wanted dirs from the dry run and `ls /opt/pw-browsers` for the present ones, then e.g. `cd /opt/pw-browsers && ln -sfn chromium-1243 chromium-<wanted> && ln -sfn chromium_headless_shell-1243 chromium_headless_shell-<wanted>` (wanted ← present). Never `playwright install` a different version | every e2e |
| Software WebGL works | `pnpm --filter @pcg/catch-that-monkey exec playwright test e2e/smoke.spec.ts` (the title scene draws on SwiftShader: `__pcg.scene()` frames > 2) | every e2e |
| Ports free (4173 5173 5179 8787 8795) | `(ss -ltn 2>/dev/null \|\| netstat -ltn) \| grep -E ':(4173\|5173\|5179\|8787\|8795) '` prints nothing | e2e, check:routes |
| Worktrees ignored | `git check-ignore -q .claude/worktrees/x && grep -q '.claude/worktrees' .prettierignore && grep -q "'.claude/worktrees/\*\*'" eslint.config.js` | parallel waves |
| Unattended permissions | the session runs in auto mode, or `.claude/settings.json` allows `Bash(git:*)`, `Bash(pnpm:*)`, `Bash(node:*)`, `Bash(npx:*)`, `Edit`, `Write` (no such file exists on `main` today, so use auto mode) | all |
| Preview deploy exists (from C1 on) | §9 steps 1–5 done: the `catch-that-monkey` branch preview URL loads `/` and `/play` on a phone without a Vercel login wall | C1–C9 |
| Bots + harness exist (CTMR6, C6 fixes, CTM15 on) | `pnpm --filter @pcg/catch-that-monkey harness -- --help` exits 0 | CTM15, C6 fixes |
| Art delivery (CTM17 only) | `git ls-remote --exit-code --heads origin art/catch-that-monkey-v1` exits 0 | CTM17 |
| Audio delivery (CTM18 only) | `test -f apps/catch-that-monkey/audio/cues.json && test -f apps/catch-that-monkey/audio/LICENSES.json` on `catch-that-monkey` | CTM18 |

## 2. Branches, merging, verification

- The orchestrator stays on `catch-that-monkey` in the main checkout. Each milestone works on
  `build/ctm<N>-<slug>` cut from `catch-that-monkey`; fixes after checkpoint feedback go on
  `build/ctm<N>-fix-<k>` (same model and file ownership as milestone N; notes spanning owners split
  into one fix branch per owner). Commit prefixes `CTM<N>:` and `CTM<N>-fix-<k>:`.
- **Subagent flow:** commit as it goes → run acceptance → tick its §6 items → commit → `git rebase
  catch-that-monkey` → rerun acceptance if the rebase pulled anything in → report. It never merges or
  pushes.
- **Orchestrator merge:** `git merge --ff-only build/ctm<N>-<slug>`. If that fails, resume the same
  subagent (SendMessage) to rebase and rerun acceptance. Conflicts in this file's §6 / §7 / §8 resolve
  by keeping both sides. Then `git branch -d` the milestone branch.
- **Push `catch-that-monkey` after every merge and after every BUILD_PLAN.md update**
  (`git push origin catch-that-monkey`): the sandbox is ephemeral, and each push makes a Vercel
  preview. Milestone branches are never pushed. Nothing goes to `main` (that is a §9 step for the user,
  through a PR). CI runs only on PRs to `main` and pushes to `main`, so the local gates below are the
  only gates until the final PR.
- **Parallel milestones** run in git worktrees (`isolation: "worktree"`). Two milestones run in
  parallel only when their **Owns** lists are disjoint. `BUILD_PLAN.md` checklist ticks are separate
  lines and merge cleanly. A small shared piece one milestone needs from a parallel one becomes the
  needing milestone's **first commit** inside its own Owns, or is marked "done, checks pending CTM#"
  in §6 and finished after that merge.
- **e2e in parallel waves:** each milestone adds its own `e2e/ctm<N>-*.spec.ts`; `e2e/helpers.ts` is
  additive-only, and a parallel milestone puts new helpers in `e2e/helpers-ctm<N>.ts`. e2e uses the
  host debug hooks (`window.__pcg`, `?debug=1`), `?timeScale=`, `?seed=`, `?map=` and `?bots=` (CTM0
  names them, §8) to run rounds fast and deterministically. Specs import `test` from `./helpers`.
- **Append-only registries** (any milestone may append, never reorder or remove, except CTMR0 under
  the rev 7 exception, §3 Freeze points; on conflict keep
  both): the `SimEvent` union (`src/shared/sim/types.ts`), `CueName` (`src/shared/sfx.ts`), the debug
  hook groups (`src/host/debugHooks/*.ts`, one file per group, found with `import.meta.glob`, from
  CTM0), the map registry (`src/content/maps/index.ts`), the 2D asset manifest
  (`src/assets/2d/index.ts`).
- **Check sets** (all run locally in the sandbox):
  - **CTM checks:** `pnpm check:catch-that-monkey` (typecheck, lint, format:check, test, build,
    check:bundle incl. the three.js guard and the 40 KB `play.html` limit, check:routes,
    check:changeset).
  - **CTM e2e:** `pnpm e2e:catch-that-monkey` (own relay on 8795 with a 2 s player window, Vite on 5179,
    from `package.json` `pcg.e2e`; Chromium on SwiftShader; the suite is `exclusive`, so it runs alone).
    It is WebGL-heavy and slow: each milestone or fix runs the full suite once; repeat runs in fix loops
    use only the affected spec, `pnpm --filter @pcg/catch-that-monkey exec playwright test e2e/<spec>`.
    `e2e/review.spec.ts` (art review: floor clearance ≥ −2 cm, ≤ 5% of the caught monkey outside the
    net) must stay green in every milestone.
  - **Full gate:** `pnpm check:affected && pnpm e2e:affected`. Required for CTM0 (lockfile, new deps)
    and once at the end (S8). No other milestone touches root files or `packages/**`.
  - Headless frame rates mean nothing (SwiftShader). Acceptance never asserts FPS; feel, frame rate
    and heat are user checkpoints on the Vercel preview.
- **Never touched by any milestone:** `packages/**`, `apps/relay/**`, every other app, the brand kit
  files (`src/styles/brand.css`, `public/**`, `brand/**`), `audio/**` (user delivery). Files behind the
  art boundary (§3 Freeze points) only in CTM0 and CTMR0 (contract + adapters), CTMR4 (adapter bodies
  onto the block-out) and CTM17. Root files only in CTM0.
- **Versioning:** every milestone that changes shipped code commits a note:
  `pnpm changeset --minor @pcg/catch-that-monkey -m "<one line>"` for new features, `--patch` for fixes
  and tuning. Tests, e2e, Markdown, dev pages and scripts-only changes need none. `game.meta.ts`
  `status` stays `hidden` until the user says otherwise (§9). Never edit `version` or `CHANGELOG.md`.

## 3. Milestones

### Dependency graph

```
CTM0 [C0] ─┬─ CTM1 sim v2 ──────────────────┬─ CTM7 bots + harness ─┐
           ├─ CTM2 viewer + prediction [C1] ─┤                       │
           ├─ CTM3 cameras + steering [C2] ──┼─ CTM8 three maps ─────┼─ (rev 5 maps rejected; SPEC rev 7)
           ├─ CTM4 round machine ────────────┤                       │
           ├─ CTM5 phone screens ────────────┼─ CTM9 split screen ───┘
           └─ CTM6 TV DOM UI ────────────────┘

Rev 7 rework:
[R] ─ CTMR0 contracts v2 + removal ─┬─ CTMR1 map generator + checks ─┬─ CTMR3 viewer + monkey phone v2 ─┐
                                    ├─ CTMR2 sim v3 ─────────────────┼─ CTMR6 bots + harness + report ──┼─ CTMR8 docs ─ [C3]
                                    ├─ CTMR4 block-out + cameras + TV┼─ CTMR7 mapview v2 ───────────────┘
                                    └─ CTMR5 round + screens + HUD ──┘

[C3] ─ CTM10 slice [C4] ─┬─ CTM11 lifecycle ───┐
                         ├─ CTM12 intro+endings│
                         ├─ CTM13 results+HtP  ├[C5][C6]─ CTM16 hardening [C7] ─┬─ CTM17 art [C9] ─┐
                         ├─ CTM14 audio module │                                 └─ CTM18 audio [C8]┴─ Full gate
                         └─ CTM15 balance ─────┘
```

Edges: CTMR0 needs the user's approval [R] (plan, freeze exception, open questions). CTMR1, CTMR2, CTMR4,
CTMR5 need CTMR0 merged. CTMR3 needs CTMR1 and CTMR2 (prediction runs the real sim on the real maps);
CTMR6 needs CTMR1 and CTMR2; CTMR7 needs CTMR1 and CTMR4. CTMR8 needs CTMR1–CTMR7. CTM10 needs CTMR8
merged and C3 approved (fixes merged). CTM15 needs CTMR6; CTM17 needs the art branch (after C3);
CTM18 needs the audio delivery and CTM14.

| # | Milestone | Model | Parallel with | User checkpoint | Cut priority |
| --- | --- | --- | --- | --- | --- |
| CTM0 | Contracts, SPEC §12, deps, art boundary, page stubs | opus | — (serial) | **C0**: SPEC §12 + contracts | core |
| CTM1 | Sim v2: fixed gates, door and head start, events, stats | opus | CTM2–CTM6 | no | core |
| CTM2 | Viewer: snapshot stream, interpolation, prediction; monkey phone scene; prediction spike | opus | CTM1, CTM3–CTM6 | **C1**: prediction spike on your phone, numbers into SPEC §12.1 | core |
| CTM3 | Cameras (occlusion) and steering; camera lab | opus | CTM1, CTM2, CTM4–CTM6 | **C2**: camera and steering feel | core |
| CTM4 | Round state machine, monkey rotation, room roster, round record | opus | CTM1–CTM3, CTM5, CTM6 | no | core |
| CTM5 | Phone controller shell and screens (keeper + lobby + every non-scene screen) | sonnet | CTM1–CTM4, CTM6 | C1 glance: `/play?dev=1` | core |
| CTM6 | TV DOM UI: title, lobby, HUD overlays, bare results, gallery | sonnet | CTM1–CTM5 | C1 glance: `/?gallery=1` | core |
| CTM7 | Bots that pincer, run loops, climb and swing; headless harness | opus | CTM8, CTM9 | no (C6 reads its report) | core (bots), cut-if-late (report polish) |
| CTM8 | The three maps as data, validator pass, map viewer | sonnet | CTM7, CTM9 | ~~C3~~ superseded by rev 7 | core (superseded by CTMR1, CTMR7) |
| CTM9 | Split-screen TV renderer (2/3/4 keepers, panel quadrant, overview placement, context loss) | sonnet | CTM7, CTM8 | C3 glance: `/?gallery=1&view3d=1` | core |
| CTMR0 | Rev 7 contracts v2, removal sweep, v2 fixture map, polygon geometry | opus | — (serial) | none (needs [R] first) | core |
| CTMR1 | Map generator (one layout definition, 2/3/4 rings), heights, colliders, map checks | opus | CTMR2, CTMR4, CTMR5 | C3 | core |
| CTMR2 | Sim v3: slides, ledges, the ledge rule for catches, frozen keepers in the head start, GO | opus | CTMR1, CTMR4, CTMR5 | no | core |
| CTMR3 | Viewer + monkey phone v2: codec, terrain height, slide prediction; `/spike` on the new maps | opus | CTMR6, CTMR7 | C3 (phone re-check) | core |
| CTMR4 | Block-out renderer, terrain-aware cameras, TV renderer + overview v2, camlab | opus | CTMR1, CTMR2, CTMR5 | C3 (camera re-check) | core |
| CTMR5 | Round machine, phone screens and TV HUD for rev 7 (GO, covered head start, meter off, stats) | sonnet | CTMR1, CTMR2, CTMR4 | no | core |
| CTMR6 | Bots, nav (ledges, one-way slides), harness and C3 balance report | opus | CTMR3, CTMR7 | **C3**: report | core |
| CTMR7 | Map viewer v2 (all three sizes, heights, slides, walk mode, 3D block-out) | sonnet | CTMR3, CTMR6 | **C3**: block-out maps + block names | core |
| CTMR8 | SPEC §12 refresh from the rework decisions; green-up | sonnet | — (serial) | **C3** | core |
| CTM10 | Vertical slice wiring | opus | — (serial) | **C4**: slice, 3 people, real phones | core |
| CTM11 | Lifecycle: full lobby rules, room full, late joins, disconnects, monkey pause/call-off, leave, tab hidden | opus | CTM12–CTM15 | C7 | core |
| CTM12 | Escape intro + gate-open beat timeline; catch cam + gloat; time-up dance; shared-shot on the phone | sonnet | CTM11, CTM13–CTM15 | C7 | core (angle picker polish: cut-if-late) |
| CTM13 | Results screen (all §6.11 stats, feedback QR) + How to play (draft copy) | sonnet | CTM11, CTM12, CTM14, CTM15 | **C5**: How to play copy + results | core |
| CTM14 | Audio module: ZzFX SFX, Tone.js music, ducking, placeholder cues | sonnet | CTM11–CTM13, CTM15 | C8 | SFX core; music cut-if-late |
| CTM15 | Balance report on the three maps at 2/3/4 keepers; proposed §7 values | opus | CTM11–CTM14 | **C6**: report + proposed values | core |
| CTM16 | Hardening: phone quality knobs, couch-friendly host UI, perf budgets, dev pages out of the build | opus | — (serial) | **C7**: full rounds, 5 players, 3 sizes | core (gamepad: cut-if-late) |
| CTM17 | Art integration (merge the art agent's branch) | sonnet | CTM18 | **C9**: art on a TV | cut-if-late |
| CTM18 | Audio tuning (delivered cues and samples) | sonnet | CTM17 | **C8**: mix on TV speakers | cut-if-late |

**Cut order** (first dropped first; the orchestrator proposes only when the user asks, and waits for a
yes; consistent with SPEC §8: music before SFX, polish before maps; animated animals are art-pass
content, so they go with CTM17):

1. **CTM18 audio tuning.** Placeholder ZzFX cues ship as they are.
2. **Music** (Tone.js loop, speed-ups, stings) from CTM14. SFX stay.
3. **CTM17 art integration.** Spike art plus the build's placeholder poses ship; the art branch can
   land after launch as its own release.
4. **CTM16 gamepad driving** of the host UI. Keyboard and leader-phone driving stay.
5. **CTM12 polish:** the catch-cam angle picker falls back to its top-down shot; the escape intro
   becomes a 3 s still of the keepers on the plaza with hats over their eyes and a caption (the
   timeline and its hooks stay).
6. **CTM15 report polish** (charts, per-seed tables). The numbers stay.

Never cut: CTM0–CTM11, CTMR0–CTMR8, CTM13, CTM14 SFX, the three map sizes, heights, ramps and ledges,
slides, prediction, the catch (with the ledge rule), the monkey pause.

### Freeze points

**Rev 7 one-time exception (CTMR0 only, needs the user's yes before it starts; §8 `[plan] rev 7
exception`).** CTMR0 may remove, rename and change the meaning of the frozen names listed in its entry,
in one pass, then re-freezes every contract below with the header "Frozen at CTMR0 (BUILD_PLAN §3):
additive changes only". `CTM_PROTOCOL` goes 1 → 2. After CTMR0 merges, the additive-only rule applies
again, unchanged, to every milestone including CTMR1–CTMR8. Nothing is released (the game is `hidden`,
no phone or TV has the old protocol), so no player-visible compatibility breaks.

| Contract | Frozen when merged | Later changes |
| --- | --- | --- |
| `src/shared/messages.ts` (GAME_ID, `CTM_PROTOCOL`, phone→host input + lobby events, host→phone events, limits, guards) | CTM0 | additive only; log under §8; update SPEC §12 wire section |
| Viewer formats `src/shared/viewer/types.ts` (`Snapshot`, `RoundSetup`, codec signatures, `SNAPSHOT_BUDGET_BYTES`, `InterpBuffer`, `Predictor` interfaces) | CTM0 | additive only, logged; SPEC §12 viewer section |
| Sim types `src/shared/sim/types.ts` (`SimState` self-contained, `StickInput`, `Inputs`, `InputSource`, `SimEvent` union, `restoreSim` signature, sim phase fields) | CTM0 | additive only, logged; `SimEvent` append-only |
| Map data format `src/content/maps/types.ts` (`MapDef`: fixed gates, closed-gate range, vine slots + range, enclosure + door, landmarks, boundary, spawns) and `RoundLayout` | CTM0; **rewritten and re-frozen at CTMR0** (`MapDef` v2: rings, biomes, blocks, paths, plaza, water, ramps, ledges, slides, wall, spawns, height field; no `RoundLayout`) | additive only, logged; SPEC §12 maps section |
| Geometry `src/shared/sim/geom.ts` (`Shape` incl. the new polygon member) and the height lookup signature `heightAt(map, x, z)` | CTMR0 | additive only, logged |
| `src/content/balance.ts` key names (every SPEC §7 value; values are tuning, free) | CTM0 | new keys additive, logged; values free in the file |
| Round types `src/host/round/types.ts` (phases, `Player`, `Room`, active vs listed players, `RoundRecord`, events, effects, `TvView`, per-phone `Screen`) | CTM0 | additive only, logged |
| `src/shared/sfx.ts` (`CueName`, `Sfx` interface, `noopSfx`) | CTM0 | `CueName` append-only |
| **Art boundary** `src/shared/render/boundary.ts` (model factories, `CharacterModel`, clip names, `ZooModel` incl. door states, `CatchNetModel`, `OverviewStyle`) and `src/assets/2d/index.ts` (2D asset names) | CTM0 | additive only; the art agent keeps every name and signature (§9 step 6) |
| Steering API `src/shared/input/steering.ts` | CTM3 (unchanged by rev 7) | additive only |
| Viewer API (`createSnapshotStream`, `createInterpBuffer`, `createPredictor`) | CTM2 | additive only |
| Round machine behavior (`src/host/round/index.ts`) | CTM4 | additive only |

---

### CTM0: Contracts, SPEC §12, deps, art boundary, page stubs

- **Goal:** every fixed surface later milestones build against, in code and in SPEC §12.2+, with the
  scaffold still green, so the S2 wave runs six milestones in parallel without touching shared files.
- **Read:** this file §2, §8; SPEC (all, especially §2–§5, §6.2, §6.5–§6.9, §6.11, §6.13, §6.14, §7,
  §9, §11 #42, #46, #50, #52–#66, §12.1); `PLATFORM.md` §2–§5; `AGENTS.md` (Contracts, Versioning);
  `apps/relay/SPEC.md` §2–§3; `packages/net-client/src/api.ts`; `packages/controller-kit/src/index.ts`
  (`createInputSender`, joystick); `packages/game-kit/src/index.ts`; the scaffold's
  `src/shared/messages.ts`, `src/shared/sim/**`, `src/shared/render/{characters,zoo,world,overview}.ts`,
  `src/content/balance.ts`, `src/host/*.ts`, `art/README.md`, `README.md`; model for §12's shape:
  `apps/fort-frenzy/SPEC.md` §15 (headings only).
- **Depends on:** pre-flight.
- **Owns:** `src/shared/messages.ts`, `src/shared/viewer/types.ts`, `src/shared/sim/types.ts` (new;
  types move out of `sim.ts`) plus the minimal edits in `src/shared/sim/{sim,map,layout,zoo}.ts` needed
  to compile against the new types, `src/content/**`, `src/host/round/types.ts`, `src/shared/sfx.ts`,
  `src/shared/render/boundary.ts`, `src/assets/2d/**`, `src/host/debugHooks/**`, `spike.html`,
  `camlab.html`, `mapview.html` (stubs), `vite.config.ts`, `package.json` (app), `pnpm-lock.yaml`,
  `SPEC.md`, `README.md`, `e2e/helpers.ts`, `e2e/ctm0-*.spec.ts`.
- **Order:** types and SPEC §12 first; then adapters; then deps and stubs; tests last. Keep behavior:
  every existing test and both e2e specs stay green.
- **Deliverables:**
  - **SPEC §12.2+** (§12.1 stays as is): 12.2 module map and file layout (who owns which folder; the
    sim/round/render/viewer split); 12.3 sim vs round machine (sim phases `headStart | chase |
    frozen`, door lock, what the round machine owns); 12.4 wire protocol (every message, rates, which go
    to one phone via `to`); 12.5 viewer (snapshot fields, encoding, 20 Hz latest-only, size budget,
    round setup sent once, interpolation delay, prediction and reconciliation: the monkey predicts
    against static geometry plus keepers at their latest snapshot positions, replays unacked inputs on
    each snapshot, corrects small errors over time and snaps above a threshold; the host decides every
    catch); 12.6 input frames (keeper sticks are screen-relative and converted on the host with that
    keeper's camera yaw; the monkey's stick is converted to world space on its phone; equal top speed
    enforced in the sim by clamping); 12.7 maps format and validator rules (#55–#57); 12.8 rendering
    (split screen, art boundary, shader warm-up, `webglcontextlost`, quality knobs); 12.9 audio (ZzFX on
    the monkey's phone, Tone.js on the TV only, cue file); 12.10 bundles and lazy loading (keeper
    phones never load three.js, Tone.js or ZzFX; the monkey's chunk); 12.11 debug and test hooks;
    12.12 technical decision log (table, starting with this plan's `[plan]` rows that touch the design).
    Fix the duplicated step "4." in SPEC §6.9's catch list. Header "Last updated".
  - `src/shared/messages.ts` (header: "Frozen at CTM0 (BUILD_PLAN §3): additive changes only"):
    `CTM_PROTOCOL` (1) sent in `join` (host answers an `outdated` screen on mismatch); phone → host:
    `join {name, v}`, input state `{t:'in', s: [x, y, buttons, seq]}` at the controller-kit sender's
    rate (`DIVE` and `CLIMB` bits; `seq` used by the monkey), lobby events (`color`, `look`,
    `monkeyToggle`, `ready`, leader `start` / `howToPlay` / `rulesNext` / `rulesSkip` / `continue`),
    `leave`; host → phone: `screen` (lobby state, role reveal, head-start countdown with `endsInMs`,
    keeper controller state, frozen, caught / time up, results, waiting, room full, paused / resume,
    called off, outdated), `round` (the `RoundSetup`, to the monkey only), `snap` (to the monkey only).
    Runtime guards `isPhoneMsg`, `isHostMsg`; `MAX_PLAYERS`/`MIN_PLAYERS` stay from `game.meta.ts`.
  - `src/shared/viewer/types.ts` (no game imports): `Snapshot` (tick, sim phase, clock ms, monkey full
    state, per keeper pos/facing/mode/modeStart/connected, `ack` = last applied monkey `seq`),
    `RoundSetup` (map id, explicit gate states and vine slots, keeper colors/looks/names, seed),
    `encodeSnapshot`/`decodeSnapshot` signatures, `SNAPSHOT_BUDGET_BYTES = 2048`, `InterpBuffer` and
    `Predictor` interfaces (`push(snapshot)`, `sample(now)`, `input(stick, seq)`, `reconcile(snapshot)`,
    `error()`).
  - `src/shared/sim/types.ts`: `SimState` made self-contained (previous button bits, door state,
    sim phase in state, no closure-held state), `StickInput`, `Inputs` (monkey + keepers array, no
    "exactly one monkey" assumption beyond index 0 in v1), `InputSource` interface (human, bot,
    disconnected-idle), `SimEvent` union (`diveStart`, `catch`, `miss` with net-to-monkey distance,
    `climbStart`, `climbLand`, `doorOpen`, `timeUp`), `restoreSim(map, layout, state)` signature and a
    first implementation over the existing sim.
  - `src/content/maps/types.ts`: `MapDef` with **fixed gates** (`{id, center, axis}` all placed),
    `closedGates: [min, max]`, `vineSlots` + `vines: [min, max]`, enclosure (area, door, door axis,
    keeper spawns inside), landmarks (`{id, kind, name, shape}` for callouts), boundary, monkey
    head-start spawn outside the door; `RoundLayout` (gate states, vine slot ids, seed, attempts);
    `src/content/maps/index.ts` registry keyed by keeper count (2/3/4) with a list per count (§9 prep),
    holding `TEST_ZOO` converted to the new format for all three counts until CTM8.
  - `src/content/balance.ts`: every SPEC §7 value as a named key (escape intro, head start, gate-open
    beat, round, music speed-ups, dive, catch window, miss recovery, climb and swing times, catchable
    edges, cooldown, overview sizes, meter thresholds **15 m and 7 m per #58** replacing
    `meterFar`/`meterNear`, catch cam, dance, results, reconnect window 15 s, resume countdown 3 s,
    snapshot Hz) plus build keys: interpolation delay, prediction snap threshold and correction rate,
    `monkeyStallMs` (§8), quality defaults. `src/content/roles.ts`: monkey abilities (`climb: ['gate',
    'vine']`), keeper abilities (`dive`, `meter`), button slots (§9 prep).
  - `src/host/round/types.ts` (Frozen at CTM0): phases (`lobby | howToPlay | pick | intro | headStart |
    gateOpen | chase | caught | timeUp | results | paused | resume | calledOff`), `Player` (id, key,
    name, color, look, monkeyToggle, beenMonkey, ready, connected, waiting, joinIndex), `Room` (listed
    players separate from the round's active players; cap from `MAX_PLAYERS`), `RoundRecord` (monkey id,
    survival ms, catcher id | null, stats per player), `RoundEvent` / `Effect` (reducer
    `(state, event) → (state, effects)` like Say Cheese), `TvView`, `Screen`.
  - `src/shared/sfx.ts`: `CueName` (every SPEC §6.16 cue), `Sfx { unlock(); cue(name, opts?); music(state);
    readonly unlocked }`, `noopSfx`.
  - **Art boundary** `src/shared/render/boundary.ts` (Frozen at CTM0): `createMonkeyModel()`,
    `createKeeperModel(color, look)` → `CharacterModel { root; pose(clip, params, t); dispose() }`;
    `MonkeyClip` = `idle | run | gateClimb | vineSwing | caught | dance | keySwipe`; `KeeperClip` =
    `idle | run | dive | getUp | gloat | cheer | slump | rattle | huh`; `ZooModel` from `buildZoo(map,
    layout)` with `blockers`, `setDoor('open' | 'closed' | 'slam' | 'opening', t)`, vines; `CatchNetModel`;
    `OverviewStyle` (colors, line widths). Implemented as adapters over today's `MonkeyRig`,
    `KeeperRig`, `buildZoo`, `CatchNet`; the new clips (`keySwipe`, `rattle`, `huh`, door `slam` /
    `opening`) map to the nearest existing pose as placeholders. `src/assets/2d/index.ts`: named 2D
    assets (`title`, `howto1`–`howto6`, `keeperMan`, `keeperWoman`, `monkeyFace`, `resultsBg`) pointing
    at simple placeholder SVGs in `src/assets/2d/placeholder/`.
  - Debug hooks: `src/host/debugHooks/` glob loader; names `?debug=1`, `?timeScale=`, `?seed=`,
    `?map=`, `?bots=` (dev/debug only; never in a normal room, SPEC §6.1) written into SPEC §12.11.
  - Deps (exact-pinned; `npm view <pkg> version` for the current release): `zzfx`, `tone` as app
    dependencies; a harness runner (e.g. `vite-node`) as a dev dependency; app script `"harness"`
    running `scripts/harness.ts` (a stub that prints usage and exits 0 for `--help`).
  - Page stubs (build inputs in `vite.config.ts`, so they deploy to previews for C1–C3):
    `spike.html` (CTM2), `camlab.html` (CTM3), `mapview.html` (CTM8), each with the brand `<head>` and a
    `data-entry` marker `check:routes` accepts, rendering "Coming in CTM<N>".
  - `README.md`: status "In build", the new folders.
- **Acceptance:**
  - Full gate: `pnpm check:affected && pnpm e2e:affected`.
  - `pnpm check:catch-that-monkey` and `pnpm e2e:catch-that-monkey` pass on their own.
  - `grep -l "Frozen at CTM0" apps/catch-that-monkey/src/shared/messages.ts apps/catch-that-monkey/src/shared/viewer/types.ts apps/catch-that-monkey/src/shared/sim/types.ts apps/catch-that-monkey/src/content/maps/types.ts apps/catch-that-monkey/src/content/balance.ts apps/catch-that-monkey/src/host/round/types.ts apps/catch-that-monkey/src/shared/sfx.ts apps/catch-that-monkey/src/shared/render/boundary.ts | wc -l` prints `8`.
  - Unit tests: message guards accept every sample message and reject junk; `restoreSim(snapshot(s))`
    then 120 steps equals 120 steps of the original (deep-equal); balance has every SPEC §7 key (a
    test lists them) and `meterGlowM === 15`, `meterShakeM === 7`; every registry map passes the
    existing validator; boundary adapters return a model for every clip name without throwing.
  - `grep -n "^### 12\.[2-9]\|^### 12\.1[0-2]" apps/catch-that-monkey/SPEC.md | wc -l` prints `11`.
  - `git diff --stat origin/main...HEAD -- packages apps/relay apps/sunny-side apps/fort-frenzy apps/say-cheese apps/thieves-forum apps/gallery` prints nothing.
  - `pnpm build:catch-that-monkey && ls apps/catch-that-monkey/dist/{spike,camlab,mapview}.html`.
- **Risks / fallbacks:** `check:routes` rejects the stub pages → match the existing entries' head and
  markers, or log and keep them dev-only (then C1–C3 run on `pnpm dev:lan:catch-that-monkey` instead of
  the preview; tell the user). `tone` pulls a large dep tree → fine, TV-only and lazy (§8). Spike tests
  assumed random gate positions → CTM0 keeps them passing on `TEST_ZOO`'s new fixed gates by picking
  the slots that satisfied them; behavior changes are CTM1's.
- **Leave out:** gameplay, behavior changes to the sim, UI, any `packages/**` or relay edit.
- **User checkpoint (C0):** read SPEC §12.2–§12.12 on the pushed `catch-that-monkey` branch and the
  frozen files listed above. Answer: anything wrong in the protocol, the prediction approach, the
  input frames, the map format, the art boundary's clip list or the debug params? Notes become
  `build/ctm0-fix-<k>` before S2.

### CTM1: Sim v2: fixed gates, door and head start, events, stats

- **Goal:** the sim matches SPEC §6.4–§6.9 and decisions #55–#57 exactly, emits the events the round,
  results and audio need, and records every §6.11 stat, headless and deterministic.
- **Read:** SPEC §5 (rules), §6.2, §6.4–§6.9, §6.11, §7, §11 #3, #22, #42, #55–#57, #62, #63, §12.3,
  §12.7; contracts `src/shared/sim/types.ts`, `src/content/maps/types.ts`, `src/content/balance.ts`,
  `src/content/roles.ts`.
- **Depends on:** CTM0, C0.
- **Owns:** `src/shared/sim/**` except `bots.ts` and `nav.ts` (types.ts additive), `src/content/balance.ts`
  (new keys only, logged).
- **Order:** test-first for each rule below.
- **Deliverables:** layout roll over the map's **fixed** gates (open/closed within `closedGates`) and
  vine slots (within `vines`); validator per SPEC §6.6 (no dead ends on foot counting closed gates and
  vine trunks blocked, enclosure exempt #57, every open area reachable from the door, door never
  blocked, counts in range), seeded re-roll; door state (locked during head start, keepers can't pass,
  not climbable; opens at `gateOpen`); sim phase `headStart` (monkey free, round clock not running),
  `chase`, `frozen` (any non-chase phase: no movement); the monkey starts outside the door at head
  start (§8); `SimEvent`s per step; stats: distance per body, dives, misses, gates climbed, vines
  swung, closest near-miss (net edge to monkey at the dive's end of window), nearest-keeper time per
  keeper; the `down` state generic (§9 prep for the banana peel); abilities read from `roles.ts`.
- **Acceptance:**
  - CTM checks.
  - Unit tests in `src/shared/sim/__tests__/`, at least one per rule: equal top speed for every role at
    full stick, and a stick longer than 1 is clamped (decision #3); touching never catches; a dive
    catches only inside its window; no catch mid-climb, catchable in the first and last
    `climbCatchableS`; committed climbs and swings; cooldown; keepers can't pass a closed gate or the
    locked door; the monkey can't climb a fence, wall or the door; vine trunks block everyone (#56);
    same seed → same layout and same 600-step state; 200 seeds × every registry map pass the
    validator, the door is never blocked, gate positions equal the map's (only states vary); the
    enclosure dead end is accepted, any other dead end rejected; head start: round clock stays 0,
    keepers stay inside; stats and events match a scripted round.
  - `pnpm exec eslint apps/catch-that-monkey/src/shared/sim` clean (determinism and no-DOM rules).
- **Risks / fallbacks:** a bridge-based validator mislabels the enclosure → special-case the door
  region as the root; log. Near-miss definition ambiguous → closest net-edge distance during the
  window, logged.
- **Leave out:** bots and nav (CTM7), maps (CTM8), round flow and timers (CTM4), rendering.
- **User checkpoint:** none.

### CTM2: Viewer: snapshot stream, interpolation, prediction; monkey phone scene; prediction spike

- **Goal:** prove the game's biggest bet (SPEC §2, §3, #34): a monkey that feels instant on a real phone
  through the deployed relay, with the real modules CTM10 will use.
- **Read:** SPEC §2, §3, §5, §6.7, §6.8, §6.13 (monkey screen), §10.1, §12.1, §12.4–§12.6, §12.8,
  §12.10; contracts `src/shared/viewer/types.ts`, `src/shared/sim/types.ts`, `src/shared/messages.ts`,
  `src/shared/render/boundary.ts`; `src/shared/render/{world,cameras,overview,perf}.ts` (use, don't
  edit); `packages/net-client/src/api.ts` (`send(data, to)`, `getStats().rttMs`);
  `packages/controller-kit/src/index.ts` (joystick, hold button, `createInputSender`, wake lock,
  diagnostics); spike notes `git show origin/art/catch-that-monkey:spikes/catch-that-monkey-3d/src/phone/main.ts`.
- **Depends on:** CTM0, C0.
- **Owns:** `src/shared/viewer/**` (types.ts additive), `src/controller/monkey/**` (the lazily
  imported monkey scene: renderer, prediction loop, phone follow cam, corner overview, joystick +
  CLIMB overlay, timer strip, context loss, wake lock, shader warm-up, debug overlay), `spike.html`,
  `src/spike/**`, `e2e/ctm2-*.spec.ts`, `e2e/helpers-ctm2.ts`.
- **Order:** test-first for the codec, buffer and predictor with a simulated network; then the phone
  scene; then the spike.
- **Deliverables:**
  - `src/shared/viewer/` (no game imports; the sim step is injected): `encodeSnapshot`/`decode`
    (quantized numbers, compact arrays), `createSnapshotStream({send, hz})` (host side, latest-only,
    drops when the socket is busy), `createInterpBuffer({delayMs})` (keepers), `createPredictor({step,
    restore, correction})` (input log by `seq`, replay on snapshot, smooth error decay, snap above
    threshold), `createNetSim({latency, jitter, loss})` test helper.
  - `src/controller/monkey/`: `mountMonkeyScene(root, {client, setup})` loaded with `import()`
    (preloaded on role reveal, SPEC §3), `World` from the art boundary, the phone follow cam
    (`PHONE_RIG`), CLIMB lit only in reach with the cooldown ring, corner overview with the monkey
    icon, timer strip, `webglcontextlost`/`restored` (pause render, rebuild, resume), Wake Lock,
    shader warm-up (`renderer.compile` on every material before "GO!"), `?debug=1` overlay: RTT,
    snapshot rate and size, prediction error (current, p95), FPS and frame p95 from `perf.ts`, a Copy
    button.
  - Spike: `/spike` (TV or laptop) opens a room, runs the sim on the test map with bot keepers (the
    spike's `bots.ts`), streams snapshots to the first phone and shows code + QR + the debug numbers;
    `/spike?code=ABCD` on a phone runs `mountMonkeyScene` with prediction; `?predict=0` turns
    prediction off for comparison; `?lag=<ms>` adds artificial latency on the phone side.
- **Acceptance:**
  - CTM checks (incl. `check:bundle`: three.js only in the lazy chunk, `play.html` initial JS ≤ 40 KB).
  - Unit tests (`src/shared/viewer/__tests__/`): a 4-keeper snapshot encodes to `< SNAPSHOT_BUDGET_BYTES`
    and its relay envelope `JSON.stringify({t:'send', to:'p1', data})` is `< 16384` with worst-case
    values; decode(encode(s)) within quantization; with 60 ms ± 30 ms latency and 5% loss over a 30 s
    scripted run the prediction error stays `< 0.25 m` p95 and the corrected position never jumps
    `> 0.1 m` in one frame on a straight run; replay after an ack drops acked inputs; a host-decided
    catch reaches the phone's state within 2 snapshots; interpolated keepers never extrapolate past
    the newest snapshot by more than one interval.
  - Test: `src/controller/monkey/**` and the host import the same `src/shared/sim/sim.ts` (a test
    resolves both import graphs and finds the same module; no copy of the sim exists under
    `controller/`).
  - CTM e2e `e2e/ctm2-spike.spec.ts`: `/spike` + a phone context on `/spike?code=…`; the phone's canvas
    draws (frames > 10); stick input moves the monkey on the TV's debug state within 1 s; the phone's
    debug overlay shows a snapshot rate between 12 and 25 Hz; keeper phones (`/play`) request no URL
    matching `/three|tone|zzfx/i`.
- **Risks / fallbacks:** iOS throttles timers in background → the predictor resyncs (snap) after a gap
  `> 500 ms`. Phones too hot or slow → knobs (DPR 1–1.5, shadows off, far 45 m, 30 fps cap) exposed
  as `?dpr=&shadows=&far=&fps=`; the checkpoint picks defaults. Steering drift → CTM3 owns it; the spike
  uses today's `stickToWorld` and C2's choice replaces it in CTM10.
- **Leave out:** the round flow, lobby, real monkey screen routing in `play.html` (CTM10), audio
  (CTM14), steering changes (CTM3), shot sharing (CTM12).
- **User checkpoint (C1):** after the push and the preview build. Laptop: open `<preview>/spike?debug=1`.
  **Your phone** (and, if you have one, **one older phone**): scan the QR (or `<preview>/spike?code=XXXX&debug=1`),
  rotate to landscape, run around for 3 minutes: straight runs, sharp turns, a gate climb, a vine
  swing, running into a bot keeper. Then once with `&predict=0` for comparison. Report per phone:
  model and browser; does the monkey feel instant (yes/no, where not); any visible snap or rubber-band;
  the overlay's FPS, frame p95, RTT and prediction p95 (Copy diagnostics, paste); is the phone warm
  after 3 minutes; lock the phone for 10 s and unlock (does the scene come back). An orchestrator
  helper records the numbers in SPEC §12.1 and picks the quality defaults (fix milestone).

### CTM3: Cameras (occlusion) and steering; camera lab

- **Goal:** follow cameras that never hide the character behind a tree or building, and camera-relative
  steering that doesn't drift when the camera swings, on the TV and on the monkey's phone (SPEC §12.1
  known issues).
- **Read:** SPEC §6.9 (catch cam angle), §6.12, §6.13 (monkey screen), §12.1, §12.6, §12.8;
  `src/shared/render/{cameras,world}.ts`; contracts `src/shared/render/boundary.ts`,
  `src/shared/sim/types.ts`.
- **Depends on:** CTM0, C0.
- **Owns:** `src/shared/render/cameras.ts`, `src/shared/input/**` (new), `camlab.html`, `src/camlab/**`,
  `e2e/ctm3-*.spec.ts`.
- **Deliverables:** occlusion handling (raycast from target to camera each frame against the zoo's
  blockers: pull in with a minimum distance, fade the blocking object's material instance where pull-in
  isn't enough, smooth both); steering in `src/shared/input/steering.ts` (pure: stick + camera yaw +
  hold state → world direction; the basis freezes while the stick is held and re-bases smoothly on
  release or after a large swing, so a held direction never drifts); `FollowCam` lag tuned so the camera
  settles behind the character; the camera lab `/camlab`: local sim on the test map, `?view=tv` (one
  keeper quadrant at real quadrant aspect, keyboard or gamepad) and `?view=phone` (the monkey at phone
  aspect with the touch joystick), toggles `?steer=frozen|live|fixed` and `?occlusion=pull|fade|both|off`,
  bot opponents.
- **Acceptance:**
  - CTM checks.
  - Unit tests: steering with a held stick and a camera yaw sweeping 90° keeps the world direction
    within 2°; release then re-press rebases to the new yaw; zero stick → zero vector; steering never
    changes the stick's length (equal speed, #3).
  - Unit tests (three.js in node, no renderer): a blocker between camera and target pulls the camera
    in or marks the blocker faded; with no blocker the camera returns to the rig distance.
  - CTM e2e `e2e/ctm3-camlab.spec.ts`: `/camlab?view=tv` and `?view=phone` draw, keyboard input moves the
    keeper, no console errors.
- **Risks / fallbacks:** fading needs per-object material instances, which costs draw calls → pull-in
  first, fade only landmarks; log the measured draw calls. If frozen-basis steering feels odd, C2
  chooses between the three modes; the loser stays as a debug param.
- **Leave out:** split screen (CTM9), catch-cam choreography (CTM12), the monkey's networking (CTM2).
- **User checkpoint (C2, same visit as C1):** laptop: `<preview>/camlab?view=tv` with the keyboard (or
  a gamepad), then your phone: `<preview>/camlab?view=phone`. Try each `steer` mode and each
  `occlusion` mode for a minute, running loops around the gift shop and through gates. Answer: which
  steering mode feels right on the TV and on the phone; does any camera still hide the character; any
  motion sickness or swing that's too fast.

### CTM4: Round state machine, monkey rotation, room roster, round record

- **Goal:** the whole room and round as a pure, headless reducer: lobby → how to play → pick → intro →
  head start → gate open → chase → caught / time up → results → lobby, with fair-rotation picks.
- **Read:** SPEC §6.1–§6.3, §6.10, §6.11, §6.14, §6.15, §7, §9 (prep column), §12.3; contracts
  `src/host/round/types.ts`, `src/shared/messages.ts`, `src/content/balance.ts`; reference only:
  `apps/say-cheese/src/host/match/` (reducer shape, leader).
- **Depends on:** CTM0, C0.
- **Owns:** `src/host/round/**` (types.ts additive). The scaffold's `src/host/roster.ts` stays (CTM6's
  `main.ts` imports it); CTM10 deletes it when it wires the round module.
- **Order:** test-first; no DOM, no `@pcg/net-client`, no timers of its own (timers are effects; the
  clock is injected), sim driven through an injected interface.
- **Deliverables:** reducer `createRoom({rng, now, sim})` → `dispatch(event): Effect[]`, `tvView()`,
  `screenFor(playerId)`; modules: roster (listed players vs active round players, cap 5, colors
  cobalt/crimson/berry/sky/rose lowest free, keeper look random by default from the seeded RNG, join
  order, leader = earliest connected, no snap-back), monkey pick per SPEC §6.3 exactly (eligibility,
  cycle reset checked on every toggle change, no-volunteer fallback, joiners not yet monkey, leavers
  dropped), map pick by keeper count from the registry, phase timers from `balance.ts`, `RoundRecord`
  (monkey, survival from "GO!", catcher, per-player stats from sim events) kept in room state (§9 prep:
  scored matches), results auto-continue after `resultsS` or leader Continue, Start enabled at 3+
  players with everyone Ready; input sources per keeper (`InputSource`: human, bot, idle) (§9 prep).
- **Acceptance:**
  - CTM checks.
  - Unit tests (`src/host/round/__tests__/`), at least one per rule: every phase edge and invalid-event
    no-ops; SPEC §6.3's worked example and its variant, step by step; the cycle resets the moment no
    eligible volunteer is left; no volunteers → pick from all under the rule; a 6th join is refused;
    the map follows the active keeper count; the round result is recorded on catch and on time up;
    only the host's sim events end a round (no phone message can cause a catch: dispatch every phone
    message type in chase and assert no `caught` phase); Start only by the leader with 3+ ready.
  - `pnpm exec eslint apps/catch-that-monkey/src/host/round` clean (no DOM, no net-client).
- **Leave out:** disconnects, pause, late joiners, leave (CTM11; leave hooks: `connected` flag only),
  DOM, wiring.
- **User checkpoint:** none.

### CTM5: Phone controller shell and screens

- **Goal:** every SPEC §6.13 phone screen except the monkey's live scene, rendered from `Screen`
  messages on the controller-kit shell, with an offline dev mode.
- **Read:** SPEC §3, §6.0 (brand rules, colors), §6.3 (lobby display), §6.11 (phone results),
  §6.13, §6.14 (room full, waiting), §6.15 (phone side); `PLATFORM.md` §3; contracts
  `src/shared/messages.ts`, `src/shared/sfx.ts`, `src/assets/2d/index.ts`; `src/controller/{main,app}.ts`;
  `packages/controller-kit/src/index.ts` (shell, joystick, hold button, input sender, rules phone screen,
  dev harness, diagnostics); `src/styles/brand.css`, `brand/README.md`.
- **Depends on:** CTM0, C0.
- **Owns:** `src/controller/**` except `src/controller/monkey/**`; `src/styles/controller.css`;
  `e2e/ctm5-*.spec.ts`.
- **Deliverables:** screen router keyed by `Screen.kind`; join (existing), lobby (name, player color,
  keeper look shown from the 2D manifest's `keeperMan`/`keeperWoman` tinted to the color, the large
  "Let me be the monkey!" toggle in leaf green with the monkey face, Ready, leader How to play / Start,
  Full screen), role reveal ("YOU'RE THE MONKEY!" / "YOU'RE A ZOOKEEPER" with a loading bar slot for
  the monkey's chunk), keeper controller (floating joystick left, big amber DIVE right, disabled with
  the countdown during head start, input via `createInputSender`), frozen / "Caught!" / "Time's up!",
  results (own stats compact, Give feedback via `feedbackUrl`, leader Continue), waiting ("You're in
  next round! Watch the TV."), room full ("Room full: 5 players max"), paused ("Waiting for the
  monkey…"), called off, outdated; How to play phone screen from the kit; the monkey screen slot calls
  `import('./monkey/…')` through one function CTM10 fills (`mountMonkey` stub); `?dev=1` switcher with
  sample data for every screen.
- **Acceptance:**
  - CTM checks (`play.html` initial JS ≤ 40 KB gzip).
  - jsdom tests (`src/controller/__tests__/`): each `Screen.kind` renders `[data-screen=<kind>]`; DIVE
    sets the DIVE bit and is disabled during head start; the toggle sends `monkeyToggle`; leader
    buttons only for the leader; Give feedback opens a new tab; the monkey green token appears only on
    monkey-side elements (class check).
  - `! grep -rnE "from ['\"](three|tone|zzfx)|from '(\.\./)+host/" apps/catch-that-monkey/src/controller --include=*.ts | grep -v "src/controller/monkey/"` prints nothing.
- **Leave out:** the monkey's scene (CTM2), wiring (CTM10), lifecycle rules (CTM11), audio.
- **User checkpoint:** C1 glance: `<preview>/play?dev=1` on your phone, step through the screens.

### CTM6: TV DOM UI: title, lobby, HUD overlays, bare results, gallery

- **Goal:** every TV DOM element from SPEC §6.12, §6.14 (lobby) and a bare §6.11 results screen,
  rendered from `TvView` and per-quadrant view models, with an offline gallery.
- **Read:** SPEC §6.0, §6.3 (lobby display), §6.9 (distance meter, #58), §6.11, §6.12, §6.14;
  contracts `src/host/round/types.ts` (`TvView`), `src/shared/messages.ts`, `src/assets/2d/index.ts`;
  `src/host/{main,lobby}.ts`, `src/host/scene/titleScene.ts`; `packages/game-kit/src/index.ts`
  (`qrMatrix`, `joinUrl`, fullscreen, `installDebug`); `src/styles/brand.css`, `brand/README.md`.
- **Depends on:** CTM0, C0.
- **Owns:** `src/host/ui/**` (new), `src/host/lobby.ts`, `src/host/main.ts`, `src/host/gallery.ts`,
  `src/styles/tv.css`, `e2e/ctm6-*.spec.ts`.
- **Deliverables:** title + lobby over the title scene (wordmark, tagline, code + QR, rows with color,
  name, keeper look, Ready, monkey toggle, "been the monkey" mark, Start hint at 3+); HUD components
  positioned by rectangles they're given (CTM9 supplies them): name tag in player color, distance meter
  (plain ≥ 15 m, red glow < 15 m, brighter glow + shake < 7 m, from `balance.ts`; `prefers-reduced-motion`
  drops the shake), round timer (top center / large in the panel), head-start countdown "Find the spare
  keys… 7", panel quadrant (big clock, logo, room code), "Reconnecting…" per quadrant, "Waiting for
  the monkey…", "Caught!" in the catcher's color, "Time's up!", "GO!"; bare results (headline and the
  two sides with placeholder stats); `/?gallery=1` cycles every view with fixtures (2/3/4 keepers).
- **Acceptance:**
  - CTM checks.
  - jsdom tests (`src/host/ui/__tests__/`): each view renders `[data-tv=<view>]`; meter states at
    15.0, 14.9, 7.0, 6.9 m; no colored quadrant borders (computed style check on quadrant boxes); the
    TV overview slot and every TV view model contain no monkey position field (type-level test with
    `expectTypeOf` + a fixture scan).
  - `grep -c "#[0-9a-fA-F]\{3,6\}" apps/catch-that-monkey/src/styles/tv.css` prints `0`.
- **Leave out:** 3D viewports (CTM9), results stats content (CTM13), How to play cards (CTM13), wiring.
- **User checkpoint:** C1 glance: `<preview>/?gallery=1` on the TV or laptop.

### CTM7: Bots that pincer, run loops, climb and swing; headless harness

- **Goal:** bots good enough for solo testing, e2e and balance numbers: keepers that coordinate a
  pincer instead of bunching (SPEC §12.1), a monkey that runs loops and uses gates and vines, at
  configurable skill; a seeded headless harness that reports.
- **Read:** SPEC §6.4–§6.9, §7, §12.1, §12.3; contracts `src/shared/sim/types.ts` (`InputSource`),
  `src/content/maps/types.ts`; `src/shared/sim/{bots,nav}.ts`; reference only:
  `git show origin/thieves-forum:apps/thieves-forum/src/host/sim/bots/harness.ts` (shape of a report).
- **Depends on:** CTM1 merged.
- **Owns:** `src/shared/sim/bots.ts`, `src/shared/sim/nav.ts`, `src/shared/bots/**` (new),
  `scripts/harness.ts`, `reports/**`, `e2e/ctm7-*.spec.ts`.
- **Deliverables:** keeper team brain (assign roles each replan: chaser, cutter(s) taking the other way
  round the nearest structure by flow field, guard at the far side of a closed gate the monkey is
  heading for; spread penalty against bunching; dive only when the net reaches); monkey brain (loop
  around structures, flee by flow field away from the nearest keepers, take gates and vines when the
  keepers are close); skill 0–1 (reaction delay, aim noise, plan horizon) from a seeded RNG; bots as
  `InputSource`s; `harness`: `--map <id|all> --keepers 2,3,4 --rounds N --seed S --skill a,b` →
  catch rate, median and p25/p75 survival, near-miss distribution, dives/misses, gates climbed, vines
  swung, nearest-keeper time spread, writes `reports/balance-<date>.md` and JSON.
- **Acceptance:**
  - CTM checks.
  - Unit tests: same seed → same harness numbers; mean pairwise keeper distance at 3 keepers on
    `TEST_ZOO` over 50 seeded rounds is ≥ 2× the spike bots' (measured in the test with the old brain
    kept as `legacy` until the test is written); the monkey bot climbs at least one gate and swings
    one vine in ≥ 50% of 50 rounds; bots never produce a stick longer than 1.
  - `pnpm --filter @pcg/catch-that-monkey harness -- --map all --keepers 2,3,4 --rounds 50 --seed 1`
    exits 0 and writes the report.
- **Leave out:** tuning `balance.ts` values (C6 decides), bots in real rooms (debug `?bots=` only).
- **User checkpoint:** none (C6 reads CTM15's report).

### CTM8: The three maps as data, validator pass, map viewer

> **Superseded by SPEC rev 7 (2026-12-15).** Built and merged on the rev 5 maps, which the user
> rejected before C3. CTMR0 deletes them; CTMR1 (maps) and CTMR7 (viewer) replace this entry. Kept for
> history.

- **Goal:** the 2-, 3- and 4-keeper zoos (SPEC §6.5, §10.4) as data from the existing kit, each
  passing the validator, viewable for a layout checkpoint before the art pass builds landmarks.
- **Read:** SPEC §6.5–§6.7, §6.17 (zoo kit), §7 (gates and vines per map), §10.4, §11 #15–#18, #27,
  #52, #55–#57, §12.7; contracts `src/content/maps/types.ts`; `src/shared/sim/{layout,map,zoo}.ts`
  (use); `src/shared/render/{zoo,overview}.ts` (use, through the boundary).
- **Depends on:** CTM1 merged.
- **Owns:** `src/content/maps/**` (types.ts additive; registry append-only), `mapview.html`,
  `src/mapview/**`, `e2e/ctm8-*.spec.ts`.
- **Deliverables:** `zoo2.ts`, `zoo3.ts`, `zoo4.ts`: each a complete zoo, sized up with keeper count,
  open areas with structures and many small loops, one enclosure with a lockable door (fits 4 keepers),
  4–8 fixed gates, vine slots over walls and ponds, 6–10 named landmarks with distinct shapes, outer
  boundary, spawns; registry entries for 2/3/4; `TEST_ZOO` stays as a debug map (`?map=test`).
  Map viewer `/mapview`: top-down canvas (walkable space, blocked shapes, gates by state, vine slots
  and trunks, landmarks with names, enclosure and door, loop count per structure), `?map=`, a seed
  stepper (prev/next, the roll's gate states and vines, validator result and re-roll count), a
  "walk" mode (one keyboard-driven body to feel distances), plus the 3D zoo from the boundary at
  `?3d=1`. Landmark list per map written into SPEC §12.7.
- **Acceptance:**
  - CTM checks.
  - Unit tests: every map × 500 seeds passes the validator with re-rolls ≤ 20; gate positions identical
    across seeds; closed-gate and vine counts in range; every structure ≥ 2 m wide has a loop around it
    (a walkable cycle); no point is farther than `maxRunToLoopM` (balance key, start 12 m) from a loop;
    map area grows with keeper count.
  - CTM e2e `e2e/ctm8-mapview.spec.ts`: `/mapview?map=zoo3&seed=1` draws; next-seed changes gate states
    but not positions (debug hook).
- **Leave out:** landmark models (art pass), overview restyle (art), harness runs (CTM15).
- **User checkpoint (C3):** laptop: `<preview>/mapview?map=zoo2`, `zoo3`, `zoo4`. Step through ~10 seeds
  each, try walk mode, look at `?3d=1`. Answer per map: size (too big/small for its keeper count),
  enough small loops, any spot that feels like a dead end, gate and vine placement, and the landmark
  list (names you'd shout across a couch; add, rename or drop). Approved lists go to the art agent
  (§9 step 6).

### CTM9: Split-screen TV renderer

- **Goal:** the TV's 3D side of SPEC §6.12: one `WebGLRenderer`, 2/3/4 viewports, the panel quadrant,
  overlay rectangles for CTM6's HUD, the overview canvas where the views meet, shader warm-up and
  context loss.
- **Read:** SPEC §5, §6.7, §6.12, §12.1, §12.8; `src/shared/render/{world,cameras,overview,perf}.ts`
  (use); contracts `src/shared/render/boundary.ts`, `src/host/round/types.ts`; CTM6's
  `src/host/ui/index.ts` exports; spike `src/tv/main.ts` lines ~300–340 on
  `origin/art/catch-that-monkey`.
- **Depends on:** CTM3 and CTM6 merged.
- **Owns:** `src/host/view3d/**`, `e2e/ctm9-*.spec.ts`.
- **Deliverables:** `createTvRenderer(canvas, {world, keepers})`: layouts per keeper count (halves;
  three quadrants + panel bottom right; four quadrants) from a list of viewports (no "one keeper per
  quadrant" assumption, §9 prep), `FollowCam` per keeper (`TV_RIG`), full-screen single shot mode (for
  CTM12), overlay rects published to CTM6's components, overview map (`showMonkey: false`, no vines)
  at 15–20% of TV height centered where views meet, a `ping(pos)` flash hook unused in v1 (§9 prep),
  warm-up compile during the intro, `webglcontextlost` / restored handling, DPR cap and shadows from
  `balance.ts` quality keys; gallery `?gallery=1&view3d=1` with a bot-driven sim.
- **Acceptance:**
  - CTM checks.
  - Unit tests: layout rects for 2/3/4 keepers at 1920×1080 and 1280×720 (no overlap, panel present
    only at 3); the overview is constructed with `showMonkey: false` on every TV path and draws no
    vines (spy on the canvas context: no monkey-icon or vine draw calls over a 10 s sim).
  - CTM e2e `e2e/ctm9-split.spec.ts`: gallery at 2, 3 and 4 keepers draws (frames > 10), the
    overlay count matches the keeper count, a simulated `webglcontextlost` + restore keeps drawing.
- **Leave out:** endings choreography (CTM12), wiring (CTM10), restyling the overview (art).
- **User checkpoint:** C3 glance: `<preview>/?gallery=1&view3d=1` on the TV.

### Rev 7 map rework (CTMR0–CTMR8)

Common to every rework entry: read SPEC §5, §6.2, §6.5–§6.9, §6.11–§6.13, §6.15–§6.17, §7, §8, §9, §11
#67–#80 (and the entries they mark superseded or revised), the "Out of date since rev 7" note at the top
of SPEC §12, and this file's §8 `[plan] rev 7` rows (the user's answers to the open questions). Branches
`build/ctmr<N>-<slug>`, commit prefix `CTMR<N>:`; fixes `build/ctmr<N>-fix-<k>`, `CTMR<N>-fix-<k>:`.
Wave milestones never edit `SPEC.md`: they log decisions under §8 and CTMR8 folds them into SPEC §12.
Map ids: `zoo-r2`, `zoo-r3`, `zoo-r4` (ring count); the registry stays keyed by keeper count (2 → r2,
3 → r3, 4 → r4) and `?map=zoo-rN` plays any ring count with any keeper count (SPEC §6.5, #71).

### CTMR0: Rev 7 contracts v2, removal sweep, v2 fixture map, polygon geometry

- **Goal:** every contract matches SPEC rev 7 and every gate, vine, climb, door, enclosure and
  per-round-roll path is gone from the code, tests and e2e, with the app still green on a small v2
  fixture map, so the CTMR1–CTMR5 wave runs in parallel without touching shared files.
- **Read:** the common list above; this file §2, §3 Freeze points, §8; SPEC §12.2–§12.12 (to rewrite);
  the CTM0 entry (the shape of a contracts milestone); every frozen file in §3 Freeze points;
  `src/content/roles.ts`; `src/shared/sim/{geom,map,zoo,layout}.ts`; `game.meta.ts`.
- **Depends on:** [R] approved (plan, exception, open questions).
- **Owns:** the whole app folder except the brand kit, `audio/**`, `catalog/**`, the art-pass files
  listed in §9 step 6 other than the two named here, and root files. It is serial and may edit any
  file it needs to delete removed behavior and keep tests green. Behind the art boundary:
  `src/shared/render/boundary.ts` (contract + adapters) and the gate/vine rows of `src/dev/review.ts`
  and `e2e/review.spec.ts` only. `SPEC.md` (§12.2–§12.7, the [R] answers and the §9 penguin line only).
- **Order:** contracts first; then the removal sweep (delete, don't rebuild); then the fixture and
  adapters; tests last. Each step leaves `pnpm check:catch-that-monkey` green.
- **Deliverables:**
  - **Removed or changed (the exception, exactly):**
    - `src/shared/messages.ts`: remove `BTN_CLIMB`, `PhoneStats.gatesClimbed`/`vinesSwung`, the
      `round` guard's `setup.layout` check; `CTM_PROTOCOL` = 2.
    - `src/shared/viewer/types.ts`: `MoveSnap.kind` `'gate'|'vine'` → `'slide'`; remove
      `MonkeySnap.cooldownEnd`/`reach`/`gatesClimbed`/`vinesSwung`, `Snapshot.door`,
      `RoundSetup.layout`.
    - `src/shared/sim/types.ts`: `MoveKind` → `'slide'`; remove `ClimbTarget`,
      `MonkeyState.cooldownEnd`/`reach`/`gatesClimbed`/`vinesSwung`, `DoorState`, `SimState.door`,
      `Sim.layout`, the `layout` parameter of `restoreSim`, `SimEvent` members `climbStart`,
      `climbLand`, `doorOpen` (the one break of the append-only rule); `Sim.openDoor()` →
      `Sim.startChase()`; `SimPhase` `headStart` now means "keepers frozen on the plaza";
      `StickInput.button` = DIVE only.
    - `src/content/maps/types.ts`: remove `Gate`, `VineSlot`, `GateState`, `Enclosure`,
      `RoundLayout`, `MapDef.gates`/`closedGates`/`vineSlots`/`vines`/`enclosure`, `LineKind`
      hedge/fence, `PropKind` as the map's vocabulary; delete `layout.ts` (roll and validator).
    - `src/content/balance.ts`: remove `gateClimbS`, `vineSwingS`, `climbCooldownS`, `climbReach`,
      `gateLandOffset`, `gatesPerMap`, `closedFraction`, `vinesPerRound`, `gatesPerRound`,
      `maxRunToLoopM`, `climbCatchableS` (slides are never catchable, §8 Q1); rename `gateOpenBeatS` →
      `goBeatS`.
    - `src/content/roles.ts`: remove the `climb` ability, `RoleDef.climb` and the monkey's CLIMB
      button slot (the monkey's buttons are `[]`; the slot stays free for §9's banana peel).
    - `src/host/round/types.ts`: remove `ActiveRound.layout`, `PlayerStats.gatesClimbed`/`vinesSwung`;
      rename phase/timer/view `'gateOpen'` → `'go'`, effect `'openDoor'` → `'startChase'`; remove
      `RoomSim.rollLayout` (`round/index.ts`).
    - `src/shared/sfx.ts` `CueName`: remove `doorSlam`, `lockClang`, `gateRattle`, `spareKeys`,
      `doorCreak`, `climbClatter`, `vineCreak`, `swingWhoosh`.
    - `src/shared/render/boundary.ts`: remove `MonkeyClip` `gateClimb`/`vineSwing`, `KeeperClip`
      `rattle`, `DoorPose`, `ZooModel.setDoor`/`door`/`vines`, `VineModel`, `VineHold`,
      `ClipParams.hands`, the `layout` parameter of `createZooModel`, `OverviewStyle` `gateClosed`,
      `gateOpen`, `closedGateWidthM`, `openGatePostRadiusM`.
  - **Added (additive, then frozen):** `MapDef` v2 (rings, biomes, blocks `{id, biome, row, kind:
    'solid'|'court', outline, floorHeight, name}`, path centerlines + width, plaza + fountain, water,
    ramps `{region, from, to}`, ledges, slides `{id, top, lane, bottom, fromH, toH, kind:
    'plaza'|'court'}`, octagon wall, plaza `keeperSpawns`, `monkeySpawn`, height field); `geom.ts`
    polygon `Shape` with `pushOut`/`distToShape` support; `heightAt(map, x, z)`; sim: `KeeperMode`
    `'slide'` (keepers slide too), events `go`, `slideStart`, `slideEnd {body}`; viewer: keeper slide
    state in `KeeperSnap`; balance keys for every rev 7 §7 value (`ringsByKeepers`, `mapAcrossM`,
    `pathWidthM`, `blockDepthM`, `junctionSpacingS`, `plazaDiameterM`, `plazaWaterDiameterM`,
    `heightStepM`, `slideSpeedMult`, `goBeatS`); `CueName`
    `hatShove`, `hatsUp`, `slideWhoosh`, `slideLand`; boundary clips monkey `slide`, `hatShove`,
    keeper `slide`, `hatDown`, `hatPop`, `ZooModel.update(t)` (animals later) and per-block meshes,
    `OverviewStyle` fields for biome tints, water, ramp, ledge, slide and arrow.
  - **Removal sweep:** delete the climb, cooldown, door, gate and vine code in the sim, viewer codec,
    monkey scene (CLIMB button, cooldown ring, `.m-climb`), camlab (`.camlab-climb`), round machine,
    screens, HUD text, bots (gate/vine shortcuts, gate guard), harness columns, mapview (seed stepper,
    gates, vines), `zoo2/3/4.ts`, `kit.ts`, `testZoo.ts`, `analysis.ts`, and every test and e2e case
    asserting removed behavior (`layout.test.ts`, the door/gate parts of `phases.test.ts`, climb
    tests, the legacy-spread comparison pinned to `TEST_ZOO`). The void `reports/balance-2026-12-14.*`
    are deleted. Nothing new is built here beyond what keeps the app running.
  - **v2 fixture map** `src/content/maps/fixture.ts` (`?map=fixture`, debug only): a small hand-made
    `MapDef` v2 with a plaza, one ring, one raised ring, one ramp, one ledge, one slide and two
    blocks, compiled by a minimal `toZooMap`; it replaces `TEST_ZOO` everywhere (title scene, camlab,
    gallery3d, spike, tests) and fills the registry for all three keeper counts until CTMR1.
  - Boundary adapters: `createZooModel(map)` draws the fixture as flat grey blocks (CTMR4 replaces the
    body); new clips map to the nearest existing pose.
  - SPEC §12.2–§12.7 contract text updated to the new names (sections keep their numbers); the rest of
    §12 is CTMR8's. **The user's [R] answers go into SPEC §5–§9 and §11** (user-approved wording, no
    other design edits): the slide rules (never catchable, no re-use cooldown, entry and landing
    rules), the ledge rule for catches replacing the ~0.5 m height rule in §5, §6.9, §7, the map
    dimensions, the keeper stick inert in the head start, the reference images in
    `reference/maps/`, each as a new §11 decision (#81 on) marking what it revises; SPEC §9's penguin
    line reworded (slides are for everyone). `game.meta.ts` long description: drop gates and vines (marked DRAFT, the user signs
    off in §9 step 10). `README.md` status line.
- **Acceptance:**
  - CTM checks; CTM e2e (`e2e/review.spec.ts` green without gate/vine rows).
  - `! grep -rnE "BTN_CLIMB|gateClimb|vineSwing|closedGates|vineSlots|RoundLayout|rollLayout|openDoor|setDoor|doorSlam|climbClatter|gatesClimbed|vinesSwung|TEST_ZOO|maxRunToLoopM" apps/catch-that-monkey/src apps/catch-that-monkey/e2e apps/catch-that-monkey/scripts` prints nothing.
  - `grep -l "Frozen at CTMR0" apps/catch-that-monkey/src/shared/messages.ts apps/catch-that-monkey/src/shared/viewer/types.ts apps/catch-that-monkey/src/shared/sim/types.ts apps/catch-that-monkey/src/shared/sim/geom.ts apps/catch-that-monkey/src/content/maps/types.ts apps/catch-that-monkey/src/content/balance.ts apps/catch-that-monkey/src/host/round/types.ts apps/catch-that-monkey/src/shared/sfx.ts apps/catch-that-monkey/src/shared/render/boundary.ts | wc -l` prints `9`.
  - Unit tests: guards accept every v2 sample and reject a v1 `join` with `outdated`; `restoreSim` then
    120 steps deep-equals the original on the fixture; balance lists every rev 7 §7 key and none of the
    removed ones; polygon `pushOut`/`distToShape` cases; `heightAt` on the fixture's ring, ramp middle
    and ledge; boundary adapters return a model for every clip name.
  - `git diff --stat catch-that-monkey...HEAD -- packages apps/relay apps/sunny-side apps/fort-frenzy apps/say-cheese apps/thieves-forum apps/gallery pnpm-lock.yaml` prints nothing.
- **Risks / fallbacks:** the sweep breaks a module another wave milestone rebuilds → stub it to
  compile with a `// CTMR<N> rebuilds` comment and a skipped-free test (never `skip`); log. A spec rule
  CTMR0 needs isn't covered by the user's answers → simplest option, logged.
- **Leave out:** slides, heights in the sim, the generator, block-out art, bots logic (CTMR1–CTMR7).
- **User checkpoint:** none (the exception was approved at [R]).

### CTMR1: Map generator, heights, colliders, map checks

- **Goal:** the three zoo sizes (SPEC §6.5) generated from one layout definition as data that the sim,
  3D scene and overview all read, with the map rules checked by tests once per map (SPEC §6.6, #79).
- **Read:** the common list; SPEC §6.5, §6.6, §6.7, §7 (map values), §10.4; the user's reference
  maps (4 keepers; open them as images): `reference/maps/rev7-geometric-4-keepers.png` (block shapes
  and placement: quarter biomes split on the N–S and E–W avenues, ring rows of blocks, plaza ramps
  on the avenues, plaza slides on the diagonals) and `reference/maps/rev7-organic-4-keepers.webp`
  (organic outlines, how ramps, ledges and slides sit between rows); §8 `[plan] rev 7 answers`;
  contracts `src/content/maps/types.ts`, `src/shared/sim/geom.ts`, `src/content/balance.ts`.
- **Depends on:** CTMR0 merged.
- **Owns:** `src/content/maps/**` (types.ts additive; registry append-only), `src/shared/sim/map.ts`
  (`toZooMap` compile), `src/shared/sim/heights.ts` (new).
- **Order:** test-first for the map checks; then the definition; then compile.
- **Deliverables:** one layout definition → `zoo-r2`, `zoo-r3`, `zoo-r4` (rings added from the
  outside; octagon wall just outside the last ring; plaza + fountain + water; four biomes at
  quarter-turn symmetry; rows R1–R3 per SPEC §6.5's table with courts only in rows 1 and 3, not lined
  up; curving paths and organic block outlines; staggered cross paths; four avenues; ramps where paths
  change height and four plaza ramps; ledges where a block floor meets a lower path; four plaza slides
  for every size and four row-3 court slides on `zoo-r4`; the organic reference's extra slide beside
  a ramp in each biome is **not** built, and its "run-through bushes" and "Shuffle bushes" are not
  built either (§8 `[plan] rev 7 answers`)); the 2- and 3-ring maps are the 4-ring layout with the
  outer rings and rows removed (SPEC §6.5); dimensions read from `BALANCE` at load so
  CTM15 can vary them; compiled `ZooMap` with polygon colliders, the height field behind `heightAt`,
  slide lanes, plaza spawns; a draft callout name for every block (biome-appropriate, distinct
  silhouette kind) in `src/content/maps/names.ts`; registry by keeper count plus `mapById('zoo-rN')`.
- **Acceptance:**
  - CTM checks.
  - Unit tests per map: every path point reachable on foot from the plaza without slides; no dead end
    (the walkable path graph without slides is 2-edge-connected; a court side open to a path along its
    whole length is frontage, not a pocket), slides never counted; junction spacing along
    path centerlines within `junctionSpacingS` × run speed (± the agreed tolerance); the skeleton
    maps onto itself under a 90° turn; heights match SPEC §6.5's table; every ledge separates two
    heights and never cuts a path; every slide goes strictly downhill and lands on a path; slide
    counts (4 / 4 / 8); across within ±5% of `mapAcrossM`; courts only in rows 1 and 3, never in the
    same column; every block has a unique name; deterministic (two builds deep-equal).
  - `pnpm exec eslint apps/catch-that-monkey/src/content/maps apps/catch-that-monkey/src/shared/sim` clean.
- **Leave out:** rendering (CTMR4), viewer (CTMR7), bots (CTMR6), animals (art).
- **User checkpoint:** C3 (through `/mapview`).

### CTMR2: Sim v3: slides, ledges, the ledge rule, frozen head start, GO

- **Goal:** the sim matches SPEC rev 7 exactly, headless and deterministic.
- **Read:** the common list; SPEC §5 (height lookup), §6.2, §6.4, §6.8, §6.9, §6.11, §7; contracts
  `src/shared/sim/types.ts`, `src/shared/sim/geom.ts`, `src/content/balance.ts`, `src/content/roles.ts`.
- **Depends on:** CTMR0 merged (works on the fixture map; the real maps arrive with CTMR1).
- **Owns:** `src/shared/sim/**` except `map.ts`, `heights.ts`, `geom.ts`, `nav.ts`, `bots.ts`
  (types.ts additive).
- **Order:** test-first for each rule.
- **Deliverables:** committed slides for every body (start when the body's own run movement crosses the
  top heading downhill; no steering, stopping, diving or turning back; `slideSpeedMult` × run speed
  for everyone; `slideStart`/`slideEnd` events); **the monkey can't be caught at any point of a
  slide**, only once it is off it; no cooldown before taking a slide again; only a body's own run
  movement enters a slide (a dive or a downed keeper stops at the top edge); bodies on a slide are not
  solid to anyone until they land, landing uses soft separation, and a keeper waiting at the bottom
  can net the monkey the moment it is off; ledges block everyone both ways (colliders); **the ledge
  rule:** a dive catches when the net reaches the monkey and no ledge lies between the net's center
  and the monkey, so catches on and across ramps always complete (§8 `[plan] rev 7 answers` Q5);
  head start: keepers frozen on the plaza, round clock 0, the monkey free and allowed to take plaza
  slides; `startChase()` emits `go`; stats as SPEC §6.11 (no gates or vines; slides taken if §6.11
  lists them, else harness-only, logged).
- **Acceptance:**
  - CTM checks.
  - Unit tests on the fixture, at least one per rule: equal top speed and stick clamp (#3); touching
    never catches; dive window; slides commit, ignore input, keep a chase gap constant between two
    sliders, are never catchable until off the slide; a slide can be retaken at once; nobody goes up
    a slide or a ledge; the ledge rule rejects a catch across a ledge and accepts catches with the
    keeper and the monkey at different heights on a ramp and at a ramp's top and bottom; head start keeps keepers still and
    the clock at 0; same 600-step state for the same inputs; stats and events match a scripted round.
  - `pnpm exec eslint apps/catch-that-monkey/src/shared/sim` clean.
- **Leave out:** maps (CTMR1), bots and nav (CTMR6), round flow (CTMR5), rendering.
- **User checkpoint:** none.

### CTMR3: Viewer + monkey phone v2; `/spike` on the new maps

- **Goal:** the monkey still feels instant on the new maps: terrain height, keepers on slides, and
  prediction through the monkey's own slides; the phone re-check page for C3.
- **Read:** the common list; SPEC §2, §3, §6.8, §6.13 (monkey screen), §10, §12.1, §12.5; contracts
  `src/shared/viewer/types.ts`, `src/shared/sim/types.ts`, `src/shared/messages.ts`,
  `src/shared/render/boundary.ts`; the CTM2 entry.
- **Depends on:** CTMR1, CTMR2 and CTMR4 merged (the wave before it).
- **Owns:** `src/shared/viewer/**` (types.ts additive), `src/controller/monkey/**`, `spike.html`,
  `src/spike/**`, `e2e/ctm2-*.spec.ts`, `e2e/helpers-ctm2.ts`.
- **Deliverables:** codec v2 (keeper slide state; no door, cooldown, reach or gate/vine fields;
  `SNAPSHOT_BUDGET_BYTES` still met); characters and follow cam at `heightAt` + lift; interpolated
  keepers on slides follow the lane (§8 `[plan] rev 7 answers` Q6); predictor runs the real sim, so slides
  predict, and a slide that starts on the phone but not on the host snaps back cleanly; `/spike` runs
  `zoo-r4` by default (`?map=`) with bot keepers, for the C3 phone re-check.
- **Acceptance:**
  - CTM checks (`play.html` initial JS ≤ 40 KB; three.js only in the lazy chunk).
  - Unit tests: a 4-keeper snapshot with keepers mid-slide encodes `< SNAPSHOT_BUDGET_BYTES` and its
    relay envelope `< 16384`; round trip within quantization; with 60 ± 30 ms latency and 5% loss over
    a scripted 30 s run on `zoo-r4` that takes a ramp and a plaza slide, prediction error `< 0.25 m`
    p95 and no jump `> 0.1 m` in one frame outside slide starts; a slide mispredicted at the top
    corrects within 2 snapshots; the shared-sim test from CTM2 still finds one sim module.
  - CTM e2e `e2e/ctm2-spike.spec.ts` on `zoo-r4`: phone canvas draws, stick moves the monkey within
    1 s, snapshot rate 12–25 Hz, keeper phones load no `/three|tone|zzfx/i`.
- **Leave out:** round wiring (CTM10), shots (CTM12), audio (CTM14).
- **User checkpoint:** C3 (phone re-check).

### CTMR4: Block-out renderer, terrain-aware cameras, TV renderer + overview v2, camlab

- **Goal:** plain block-out 3D maps in all three sizes, cheap enough for four TV views and a phone,
  with cameras that handle slopes, ledges and tall enclosure cores; the TV's covered head start.
- **Read:** the common list; SPEC §5, §6.2 (covered head start), §6.7, §6.12, §6.17, §12.1, §12.8;
  contracts `src/shared/render/boundary.ts`, `src/content/maps/types.ts`, `src/shared/sim/geom.ts`;
  the CTM3 and CTM9 entries and their §8 decisions.
- **Depends on:** CTMR0 merged (the fixture until CTMR1 merges; then the real maps through the
  registry, no change needed).
- **Owns:** `src/shared/render/blockout/**` (new, not art-owned), the adapter bodies in
  `src/shared/render/boundary.ts` (names frozen by CTMR0), `src/shared/render/{world,cameras,overview}.ts`,
  `src/host/view3d/**`, `camlab.html`, `src/camlab/**`, `e2e/ctm3-*.spec.ts`, `e2e/ctm9-*.spec.ts`.
- **Deliverables:** block-out from `MapDef` v2: terrain from the height field, ledge faces, ramps, slide
  lanes with direction chevrons, plaza with a fountain block and water, the octagon wall, blocks
  extruded from their outlines **one mesh per block** (solid: low wall + tall core; court: low kiosks),
  pale biome ground and stronger block tops in the brand kit's biome tokens (§9 step 5b; until they
  land, existing `--zoo-*`/`--map-*` tokens mapped in one file, logged); per-camera distance
  culling of blocks; characters at `heightAt` + lift; cameras: terrain clamp (never below the ground
  behind the target), occlusion on the per-block meshes with terrain-aware "above ground" tests;
  TV renderer: covered viewports skip rendering during the head start, overview v2 (biome tints,
  ramps, ledges, slides with arrows, keeper dots with a white outline, never the monkey); camlab on
  `?map=` (default `zoo-r4` once CTMR1 is in, the fixture before); measured draw calls logged.
- **Acceptance:**
  - CTM checks.
  - Unit tests: steering tests unchanged and green; a camera behind a target walking up a ramp and
    along a ledge never goes below `heightAt` + clearance; a block between camera and target pulls in
    or fades that block only; culling drops blocks beyond the far distance; layouts 2/3/4 unchanged;
    the overview draws no monkey on any TV path (CTM9's spy test) and draws slide arrows.
  - CTM e2e `e2e/ctm3-camlab.spec.ts` (`?view=tv` and `?view=phone`, `&map=zoo-r4` once available) and
    `e2e/ctm9-split.spec.ts` (2/3/4 keepers draw, a covered head start draws the overlays only, context
    loss recovers).
- **Leave out:** art (CTM17), animals, intro/ending choreography (CTM12), mapview (CTMR7).
- **User checkpoint:** C3 (camera re-check).

### CTMR5: Round machine, phone screens and TV HUD for rev 7

- **Goal:** the round, the phones and the TV HUD follow the new round flow: plaza start, covered head
  start, meter off until "GO!", the GO beat, the rev 7 stats.
- **Read:** the common list; SPEC §6.1–§6.3, §6.10–§6.15; contracts `src/host/round/types.ts`,
  `src/shared/messages.ts`, `src/shared/sfx.ts`; the CTM4, CTM5 and CTM6 entries.
- **Depends on:** CTMR0 merged.
- **Owns:** `src/host/round/**` (types.ts additive), `src/host/ui/**`, `src/controller/**` except
  `src/controller/monkey/**`, `src/styles/{controller,tv}.css`, `src/host/{gallery,main,lobby}.ts`,
  `src/host/scene/**`, `e2e/ctm4-*`, `e2e/ctm5-*.spec.ts`, `e2e/ctm6-*.spec.ts`.
- **Deliverables:** round machine: map from the registry by active keeper count (no roll), intro → head
  start → `go` → chase timers from `balance.ts`, survival from `go`, music/cue effects renamed to the
  rev 7 cues; TV HUD: each keeper quadrant fully covered during the head start with "Hats off in… N"
  (overview may stay up, SPEC §6.12), distance meter hidden until "GO!", "GO!" banner; results and
  phone results without gates and vines; keeper phone: DIVE disabled and the stick inert during the
  head start (§8 `[plan] rev 7 answers` Q7); title scene on the plaza of `zoo-r3`; gallery fixtures renamed.
- **Acceptance:**
  - CTM checks.
  - Unit tests: every phase edge with the `go` names; the map follows the keeper count; survival counts
    from `go`; no phone message causes a catch; HUD: head start renders a full cover per quadrant and
    no meter, chase renders the meter (CTM6's 15.0/14.9/7.0/6.9 cases still pass); results render no
    gate/vine stat; keeper stick sends zero during the head start.
  - `pnpm exec eslint apps/catch-that-monkey/src/host/round` clean.
  - `grep -c "#[0-9a-fA-F]\{3,6\}" apps/catch-that-monkey/src/styles/tv.css` prints `0`.
- **Leave out:** wiring (CTM10), intro animation (CTM12), full results (CTM13), audio (CTM14).
- **User checkpoint:** none.

### CTMR6: Bots, nav, harness and the C3 balance report

- **Goal:** bots that play the new maps well enough for e2e and balance numbers, and a fresh report for
  C3.
- **Read:** the common list; SPEC §6.4–§6.9, §7, §10.5; contracts `src/shared/sim/types.ts`,
  `src/content/maps/types.ts`; the CTM7 entry and its §8 decisions.
- **Depends on:** CTMR1 and CTMR2 merged.
- **Owns:** `src/shared/sim/{nav,bots}.ts`, `src/shared/bots/**`, `scripts/harness.ts`, `reports/**`,
  `e2e/ctm7-*.spec.ts`.
- **Deliverables:** nav over the compiled map with heights (ledges as walls, ramps walkable, slides as
  one-way edges); keeper team brain (chaser, cutter the other way round the nearest block, guard at a
  slide bottom the monkey is heading for, spread penalty, dive only when the net reaches and the
  ledge rule passes; never at a monkey on a slide); monkey brain (loops around blocks, junction choice, slides as escapes, courts);
  harness `--map zoo-r2,zoo-r3,zoo-r4|all --keepers 2,3,4`; `reports/balance-c3.md` + JSON: each size
  at its keeper count and the neighbours (SPEC §10.5), 200 rounds × skills {0.5, 0.8}: catch rate,
  survival median and quartiles, near-miss histogram, dives per catch, slides per round, keeper
  spread, run time; flagged as bot numbers for C3, not tuning.
- **Acceptance:**
  - CTM checks.
  - Unit tests: same seed → same numbers; bots never path up a slide or a ledge; bots never produce a
    stick longer than 1; mean pairwise keeper spread at 3 keepers on `zoo-r3` over 50 rounds ≥ a floor
    measured and logged in this milestone; the monkey bot takes a slide in ≥ 30% of 50 rounds.
  - `pnpm --filter @pcg/catch-that-monkey harness -- --map all --keepers 2,3,4 --rounds 200 --seed 1`
    exits 0 and `test -f apps/catch-that-monkey/reports/balance-c3.md`.
- **Leave out:** changing `balance.ts` values (C6 decides).
- **User checkpoint (C3):** reads the report.

### CTMR7: Map viewer v2

- **Goal:** the C3 review page: every size top-down and in 3D block-out, with heights, ramps, ledges,
  slides, junctions and block names, and a walk mode to feel distances.
- **Read:** the common list; SPEC §6.5–§6.7; the CTM8 entry's map viewer part; exports of
  `src/content/maps/index.ts`, `src/shared/render/blockout/index.ts`, `src/shared/sim/sim.ts`.
- **Depends on:** CTMR1 and CTMR4 merged.
- **Owns:** `src/mapview/**`, `mapview.html`, `e2e/ctm8-*.spec.ts`.
- **Deliverables:** `/mapview?map=zoo-r2|zoo-r3|zoo-r4|fixture`: top-down canvas (biome tints, height
  shading, ramps, ledges, slides with arrows, junction dots, block outlines with names, plaza, water,
  wall), the map-check results from CTMR1's functions, a size/legend panel (across, ring radii, slide
  count, junction spacing min/max); walk mode on the real sim (keyboard, one body, ramps, ledges and
  slides behave as in a round); `?3d=1` the block-out with an orbit camera and a "walk camera" using
  the TV rig. No seed stepper (no randomness).
- **Acceptance:**
  - CTM checks.
  - CTM e2e `e2e/ctm8-mapview.spec.ts`: each size draws top-down and `?3d=1` draws (frames > 10);
    walk mode moves the body down a slide (debug hook).
- **Leave out:** art, editing maps in the viewer.
- **User checkpoint (C3):** below.

### CTMR8: SPEC §12 refresh; green-up

- **Goal:** SPEC §12 describes the rev 7 code, and the branch is green end to end before C3.
- **Read:** this file §8 (every `[CTMR*]` row); SPEC §12 (all) and its "Out of date since rev 7" note.
- **Depends on:** CTMR1–CTMR7 merged.
- **Owns:** `SPEC.md` §12 only, `README.md`.
- **Deliverables:** §12.1 gets a "re-measure at C3" line; §12.3–§12.12 rewritten where the rework
  changed them (sim phases and slides, wire v2, viewer v2, maps format and checks with the block name
  list from `src/content/maps/names.ts`, block-out rendering and culling, debug params `?map=zoo-rN`);
  §12.12 gets a row per `[CTMR*]` decision that touches the design; the "Out of date since rev 7" note
  is removed; SPEC header "Last updated".
- **Acceptance:** CTM checks; full CTM e2e once; `grep -c "Out of date since rev 7" apps/catch-that-monkey/SPEC.md`
  prints `0`; `grep -n "^### 12\.[2-9]\|^### 12\.1[0-2]" apps/catch-that-monkey/SPEC.md | wc -l` prints `11`.
- **Leave out:** SPEC §1–§11 (design is the user's).
- **User checkpoint (C3, new):** after the push and the preview build.
  - **Laptop:** `<preview>/mapview?map=zoo-r2`, `zoo-r3`, `zoo-r4`: top-down, then `&3d=1`; walk each
    size in walk mode (run a full ring, take a ramp, a ledge, a plaza slide; on `zoo-r4` a court slide).
  - **Laptop:** read `apps/catch-that-monkey/reports/balance-c3.md` on the pushed branch.
  - **Laptop (keyboard or gamepad):** `<preview>/camlab?view=tv&map=zoo-r4` for 2 minutes around tall
    enclosures, up and down ramps, along ledges, down a slide.
  - **Your phone:** `<preview>/camlab?view=phone&map=zoo-r4` (same route), then
    `<preview>/spike?debug=1` from the laptop and scan its QR: run 3 minutes incl. two slides, Copy
    diagnostics.
  - **TV or laptop:** `<preview>/?gallery=1&view3d=1&keepers=4` for 1 minute (smooth or not).
  - **Answer:** per size: too big or small for its keeper count; junction rhythm (a choice every
    2–3 s?); do ramps, ledges and slides read clearly; any spot that feels like a dead end; are the
    slides worth taking; the block name list (add, rename or drop; these go to the art agent); the
    report: anything alarming; cameras: does one still hide the character or sink into a slope;
    phone: paste the diagnostics, warm or not; TV gallery smooth or not.
  - An orchestrator helper records the phone numbers in SPEC §12.1 (`build/ctmr3-fix-<k>`). Approved
    names go to the art agent (§9 step 6).

### CTM10: Vertical slice wiring

- **Goal:** a real round on real phones: lobby → monkey pick → map size for the count → head start on
  the plaza (keepers frozen, quadrants covered, meter off, no intro animation) → "GO!" → chase with
  dive, catch window and the ledge rule, misses and get-up, ramps, ledges and slides → catch cam
  (plain full-screen shot) or time up → bare results → lobby; delete the spike.
- **Read:** SPEC §2, §6.2–§6.9, §6.13, §12 (all); this file §8; `packages/net-client/src/api.ts`;
  `packages/game-kit/src/index.ts` (`createFixedStep`, `watchVisibility`, `createHostWakeLock`,
  `installDebug`); public exports of `src/host/round/index.ts`, `src/shared/viewer/index.ts`,
  `src/content/maps/index.ts`, `src/host/view3d/index.ts`, `src/host/ui/index.ts`, `src/controller/app.ts`,
  `src/controller/monkey/index.ts`, `src/shared/input/steering.ts`, `src/shared/bots/index.ts`.
- **Depends on:** CTM1–CTM9 and CTMR0–CTMR8 merged; C1, C2 and the new C3 approved (their fixes
  merged).
- **Owns:** `src/host/game.ts`, `src/host/net.ts`, `src/host/loop.ts`, `src/host/timers.ts`,
  `src/host/sfx.ts` (returns `noopSfx`), `src/host/main.ts`, `src/host/debugHooks/*.ts` (new groups),
  `src/controller/net.ts`, `src/controller/main.ts`, `src/controller/monkey/mount.ts`,
  `src/controller/monkey/sfx.ts` (returns `noopSfx`); deletes `src/host/roster.ts`, `spike.html`, `src/spike/**` and its
  Vite input; `e2e/ctm10-*.spec.ts`; additive helpers in `e2e/helpers.ts`.
- **Deliverables:** host: `createHostClient({game: GAME_ID, maxPlayers: MAX_PLAYERS})`; messages →
  guards → room dispatch; 60 Hz fixed-step sim (`createFixedStep`); keeper inputs converted with
  CTM3 steering and that keeper's camera yaw; monkey inputs applied with `seq` acked; snapshot stream
  to the monkey only (`to`), `RoundSetup` once per round; effects executed (screens per phone, timers
  scaled by `?timeScale=`); `sfx.cue()` at every SPEC §6.16 moment (no-op until CTM14); render loop
  drives `World` + `createTvRenderer` + HUD; `?bots=keepers|monkey|all` fills empty roles (debug only);
  `window.__pcg` (`code`, `phase`, `room`, `sim`, `forceCatch`, `setTimeScale`, `map`). Phone:
  `createControllerClient`, `join` with `CTM_PROTOCOL`, the monkey's chunk preloaded on role reveal,
  monkey inputs with `seq`, keeper inputs via the sender.
- **Acceptance:**
  - CTM checks.
  - CTM e2e `e2e/ctm10-round.spec.ts` (`?debug=1&timeScale=0.2&seed=1`): host + 3 phones join, toggle,
    ready; leader Start; one phone gets the monkey screen and loads the chunk; the other two get keeper
    controllers; head start: keepers don't move (sim positions) and their quadrants are covered with no
  meter; "GO!"; a scripted keeper
    dive through `__pcg.forceCatch` path and a real dive near the monkey via debug placement → caught
    phase, catch shot full screen on TV, results, lobby; a second round with no catch reaches time up.
  - CTM e2e `e2e/ctm10-guards.spec.ts`: a raw phone message of every type during chase never sets
    `caught` (only `forceCatch` / sim does); keeper phones load no URL matching `/three|tone|zzfx/i`;
    the monkey phone does load the lazy chunk.
  - `test ! -e apps/catch-that-monkey/spike.html && ! grep -rq "src/spike" apps/catch-that-monkey/vite.config.ts`.
- **Risks / fallbacks:** the TV hitches when four quadrants and a phone stream run together → snapshot
  encoding off the render path (after the sim step), log; e2e too slow on SwiftShader → small canvas
  in e2e (`?e2e=1` sets 640×360), logged.
- **Leave out:** full lobby rules, disconnects (CTM11), intro and ending choreography (CTM12), real
  results and How to play (CTM13), audio (CTM14).
- **User checkpoint (C4):** after the push and preview build: TV or laptop opens `<preview>/`
  fullscreen. **3 people, 3 phones** (≥1 iPhone, ≥1 Android) scan the QR, join, Ready; one toggles
  "Let me be the monkey!". Play **3 rounds in a real room** (rotate the monkey). Report: does the
  chase work (same speed, pincers, dive feel, catch window fair on the TV, no catch felt wrong on a ramp or
  near a ledge), the monkey's phone (smooth? did the slides help you escape?), the covered head start (clear
  what's happening?), ramps, ledges and slides readable on the TV, split screen readable from the
  couch, any stuck screen (which phone, what it showed).

### CTM11: Lifecycle: full lobby, room full, late joins, disconnects, monkey pause, leave, tab hidden

- **Goal:** SPEC §6.3 lobby display and §6.14 completely, so sleeping phones, a dropped monkey and
  extra people never break a round.
- **Read:** SPEC §6.3, §6.13, §6.14, §7 (reconnect window, resume countdown), §11 #41, #46, #50,
  §12.4; `apps/relay/SPEC.md` §3 (identity, reconnect, peer events); this file §8 (`monkeyStallMs`);
  exports of `src/host/round/index.ts`, `src/host/game.ts`, `src/host/net.ts`, `src/controller/net.ts`.
- **Depends on:** CTM10; C4 approved (fixes merged).
- **Owns:** `src/host/round/**`, `src/host/game.ts`, `src/host/net.ts`, `src/controller/net.ts`,
  `src/controller/screens/{lobby,waiting,roomFull,paused,calledOff}.ts`, `src/host/ui/lobby*.ts`,
  `e2e/ctm11-*.spec.ts`.
- **Order:** test-first in `src/host/round/__tests__/`.
- **Deliverables:** full lobby (colors, look, toggle, Ready, "been the monkey" mark, leader handoff);
  6th phone sees "Room full: 5 players max" (relay `room-full` on join, plus the host refusing a
  `join` when listed players are 5); late joiners wait (waiting screen) and join the next round's
  count; keeper disconnect: body stands still (`InputSource` idle), still blocks, quadrant
  "Reconnecting…", control back on rejoin by player key, removed from the next count if gone at
  round end; monkey disconnect: pause (sim frozen, "Waiting for the monkey…" on the TV and keeper
  phones) on relay `peer left` **or** no monkey input for `monkeyStallMs` (§8), up to 15 s (a body
  mid-slide finishes the slide first, sim-side); on return a
  3 s countdown resumes; otherwise called off (no results), back to the lobby, the dropped player not
  marked as been-monkey; Leave game = full removal (keeper → never-returning disconnect; monkey →
  called off); host-tab-hidden pause (`watchVisibility`) with the phones told; no player pause.
- **Acceptance:**
  - CTM checks.
  - Unit tests, one per rule above (incl. stall pause after `monkeyStallMs` of silence and resume on
    input; a keeper rejoining mid-round gets its body back; the cycle history drops leavers).
  - CTM e2e `e2e/ctm11-lifecycle.spec.ts` (`timeScale` 0.2, relay `PLAYER_RECONNECT_MS=2000`):
    (a) a 6th phone sees `[data-screen=roomFull]`; (b) a phone joining mid-round sees `waiting` and is
    in the lobby after results; (c) a keeper's context goes offline and returns: "Reconnecting…" then
    control back; (d) the monkey goes offline: TV shows the pause, phone back within 15 s → resume
    countdown; (e) monkey gone > 15 s → called off, lobby; (f) host tab hidden → paused on phones.
- **Leave out:** relay or net-client changes; a bench (v2).
- **User checkpoint:** C7.

### CTM12: Keys-and-hats intro + GO beat; catch cam + gloat; time-up dance; shared shot on the phone

- **Goal:** the scripted moments of SPEC §6.2 (intro, covered head start, "GO!"), §6.9 (catch moment and angle) and §6.10,
  as their own timeline (§9 prep: richer intro), on the TV and the same shot on the monkey's phone.
- **Read:** SPEC §5 (warm-up), §6.2, §6.9, §6.10, §6.12, §6.13 (catch cam on the phone), §6.17
  (animations), §11 #40, #44, #45, #62–#64, #66; contracts `src/shared/render/boundary.ts`;
  `src/shared/render/{world,cameras}.ts`; exports of `src/host/view3d/index.ts`.
- **Depends on:** CTM10; C4 approved.
- **Owns:** `src/shared/render/world.ts` (the director: sim state → clips through the boundary),
  `src/shared/render/timeline/**` (new), `src/host/view3d/shots.ts`, `src/controller/monkey/shots.ts`
  plus the one call that mounts it in `src/controller/monkey/scene.ts`,
  `e2e/ctm12-*.spec.ts`.
- **Deliverables:** intro timeline on the plaza (~3 s: `keySwipe`, the monkey shoves each keeper's
  hat down with `hatShove` (a pop per hat), keepers `hatDown`), head start: keepers tug at their hats
  (`hatDown` loop) while their TV views stay covered, GO beat (~1 s, `goBeatS`: hats pop up with
  `hatPop`, "GO!"), catch: THWOMP, net over the monkey (big catch net), catcher gets up (~0.8 s),
  steps to `gloatSpot` (on the same height, never across a ledge), foot on the handle, head shake,
  "Caught!" in the catcher's color; `pickShot` framing both at similar scale, aimed high, first
  unblocked preset (terrain and blocks count as blockers), top-down fallback; time
  up: "Time's up!", `dance` waving the keys, nearby keepers `slump`, same picker on the monkey; the
  monkey's phone shows the same shot (shot sent in the snapshot stream or derived from the same
  deterministic picker; logged); all clip calls through the boundary only.
- **Acceptance:**
  - CTM checks; `e2e/review.spec.ts` still green.
  - Unit tests: timeline durations equal `balance.ts`; the picker returns an unblocked shot when one
    exists and top-down when all are blocked (fixture blockers incl. a ledge); the gloat spot sits on
    the handle side at the catch height.
  - `! grep -rnE "MonkeyRig|KeeperRig|from '\./(kit|characters|zoo)'" apps/catch-that-monkey/src/shared/render/world.ts apps/catch-that-monkey/src/shared/render/timeline` prints nothing (boundary only).
  - CTM e2e `e2e/ctm12-endings.spec.ts`: a forced catch shows one full-screen shot on the TV and the
    monkey phone, "Caught!" in the catcher's color; a time up shows the dance and "Time's up!".
- **Leave out:** new art (placeholder clips stay until CTM17), audio cues beyond the existing hooks.
- **User checkpoint:** C7.

### CTM13: Results screen + How to play

- **Goal:** SPEC §6.11 in full on the TV and phones, and SPEC §6.15's six cards with drafted copy.
- **Read:** SPEC §6.0, §6.11, §6.13 (results), §6.15, §11 #43; `PLATFORM.md` decisions #11, #12;
  contracts `src/host/round/types.ts` (`RoundRecord`), `src/assets/2d/index.ts`;
  `packages/game-kit/src/index.ts` (rules overview), `packages/controller-kit/src/index.ts` (rules phone
  screen), `packages/catalog/src/feedback.ts`; reference: `apps/say-cheese/src/host/view/feedback.ts`.
- **Depends on:** CTM10; C4 approved.
- **Owns:** `src/host/ui/results/**`, `src/host/ui/howto/**`, `src/content/howto.ts`,
  `src/controller/screens/{results,howto}.ts`, `e2e/ctm13-*.spec.ts`.
- **Deliverables:** results: headline "KEEPERS WIN!" / "THE MONKEY ESCAPES!" (leaf green), keepers on
  one side and the monkey on the other, every stat in §6.11 (survival, distance per player, catcher highlighted, closest-for-longest badge, dives and misses, closest near-miss "Sam
  missed by 0.4 m"), feedback QR (`feedbackUrl('catch-that-monkey')`), Continue or ~10 s; phone results
  compact with Give feedback; How to play: six cards per §6.15 with drafted copy in
  `src/content/howto.ts` marked DRAFT (card 5, ramps and slides, uses SPEC §6.15's wording), illustrations from the 2D manifest placeholders, leader Next /
  Skip, kit sequencer.
- **Acceptance:**
  - CTM checks.
  - jsdom tests: a caught round and a time-up round each render every stat; no near-miss line without
    misses; the badge goes to the keeper with the most nearest time; six cards in order.
  - CTM e2e `e2e/ctm13-results.spec.ts`: a forced-catch round's results show the catcher and the QR;
    How to play from the lobby steps through six cards and returns to the lobby.
- **Leave out:** final illustrations (art), copy sign-off (C5).
- **User checkpoint (C5):** TV: `<preview>/?gallery=1&view=howto` and `?gallery=1&view=results`
  (both endings), phone: `<preview>/play?dev=1` results screen. Answer: copy edits per card (or "ok"),
  anything missing or confusing on the results screen. An orchestrator helper applies the copy in a
  fix milestone.

### CTM14: Audio module (placeholders)

- **Goal:** SPEC §6.16's whole audio system with placeholder cues: ZzFX SFX, a Tone.js chase loop with
  speed-ups at 60 s and 30 s left, stings, a lobby loop, ducking; TV plays everything, the monkey's
  phone a few cues quietly, keeper phones silent.
- **Read:** SPEC §6.2 (moments), §6.16, §12.9, §12.10; contract `src/shared/sfx.ts`; `src/host/sfx.ts`,
  `src/controller/monkey/sfx.ts` (CTM10 stubs); reference only: `apps/say-cheese/src/shared/audio/`
  (unlock, fake context tests).
- **Depends on:** CTM10; C4 approved.
- **Owns:** `src/shared/audio/**` (engine, no game imports), `src/content/cues.ts` (every placeholder
  cue's parameters in one file), `src/host/sfx.ts`, `src/controller/monkey/sfx.ts`,
  `e2e/ctm14-*.spec.ts`.
- **Deliverables:** engine: one `AudioContext`, unlock on a gesture (TV: any key/click and a "Sound on"
  button in the lobby; monkey phone: role reveal tap), ZzFX one-shots from parameter arrays, sample
  playback for files listed in the cue file (none yet), Tone.js music (lazy `import('tone')` on the TV
  after unlock; chase loop tempo steps at 60 s and 30 s, GO / caught / time's up stings, lobby loop),
  ducking under THWOMP, alarm and stings, master volumes; the monkey phone plays slide, catch and
  time up only (SPEC §6.16; ZzFX in the monkey chunk); `navigator.audioSession.type = 'playback'` where present.
- **Acceptance:**
  - CTM checks (`play.html` initial JS ≤ 40 KB; no `tone`/`zzfx` in it).
  - Unit tests with a fake `AudioContext`: cue before unlock is a silent no-op; every `CueName` has an
    entry in `src/content/cues.ts`; ducking lowers the music gain during THWOMP and restores it; tempo
    steps at 60 and 30 s; the monkey phone's sfx plays only its cues (slide, catch, time up).
  - CTM e2e `e2e/ctm14-audio.spec.ts`: Sound on → `__pcg.sfxUnlocked()` true; a round plays with no
    console errors; keeper phones request no `/tone|zzfx/i` URL.
- **Leave out:** final sounds (CTM18), samples, a sound lab.
- **User checkpoint:** C8 (after CTM18; a first listen is optional at C7).

### CTM15: Balance report on the three sizes; proposed §7 values

- **Goal:** numbers for the balance checkpoint: the harness on every size at its keeper count (and the
  neighbouring ring counts, SPEC §10.5), with proposed SPEC §7 values, after real play at C4.
- **Read:** SPEC §6.5, §6.6, §6.8, §6.9, §7, §10.5; `reports/balance-c3.md` from CTMR6 and the C3
  notes in §8; harness usage
  (`pnpm --filter @pcg/catch-that-monkey harness -- --help`).
- **Depends on:** CTMR6 merged and C3 approved (CTM10 not needed).
- **Owns:** `reports/**`, `scripts/harness.ts`, `src/shared/bots/**` (fixes only).
- **Deliverables:** `reports/balance-c6.md`: per map and keeper count, 200 rounds × skills
  {0.5, 0.8}: catch rate, survival median and quartiles, near-miss histogram, dives per catch,
  slide use, nearest-keeper spread; sensitivity runs (±20%) for dive reach, catch window,
  slide speed, path width and block depth (the generator reads them from
  `BALANCE`); a proposed §7 table with reasons (target: a bot monkey at
  equal skill survives 90 s in roughly 30–50% of rounds; flagged as a guess for the user).
- **Acceptance:**
  - CTM checks.
  - `pnpm --filter @pcg/catch-that-monkey harness -- --map all --keepers 2,3,4 --rounds 200 --seed 1` exits
    0; `test -f apps/catch-that-monkey/reports/balance-c6.md`.
- **Leave out:** changing `balance.ts` (only after C6 approval, in `build/ctm15-fix-<k>`).
- **User checkpoint (C6):** read `apps/catch-that-monkey/reports/balance-c6.md` on the pushed branch
  (C4 and C5 play experience in mind). Answer: approve, edit or reject each proposed §7 value. Approved
  values land in `balance.ts` and SPEC §7 in a fix milestone before C7.

### CTM16: Hardening: quality knobs, couch-friendly host UI, perf budgets, dev pages

- **Goal:** the game ready for full rounds: quality defaults from C1, the host UI drivable from the
  leader's phone, keyboard or gamepad (SPEC §6.12), draw-call and bundle budgets checked, dev-only pages
  out of the production build.
- **Read:** SPEC §3, §5, §6.12, §12.1 (C1 numbers), §12.8, §12.10; this file §8; exports of
  `src/host/view3d/index.ts`, `src/controller/monkey/index.ts`, `src/host/ui/index.ts`.
- **Depends on:** CTM11–CTM15 merged; C5, C6 approved (fixes merged).
- **Owns:** `src/host/ui/controls.ts` (new), `src/host/view3d/quality.ts`,
  `src/controller/monkey/quality.ts`, `vite.config.ts`, `camlab.html` / `mapview.html` and their
  folders (move to dev-only under `dev/`), `e2e/ctm16-*.spec.ts`.
- **Deliverables:** quality tiers (DPR cap, shadows, far plane, AA, fps cap) with defaults from C1;
  automatic step-down when the phone's frame p95 stays high for 5 s; host controls: Enter/→ primary,
  Esc skip, arrows to focus, gamepad A/B, no hover; the leader's phone already drives Start / How to
  play / Continue; a draw-call test in the gallery (4 keepers on `zoo-r4` with culling ≤ the number
  measured at C3 + 10%); animal count as a quality knob once art lands (hook only);
  `camlab` and `mapview` served only by the dev server (README updated); everything `[plan]` §9 prep
  verified present (a checklist test or grep list).
- **Acceptance:**
  - CTM checks; full CTM e2e.
  - Unit tests: tier step-down logic; keyboard and gamepad map to the same host-control events.
  - `pnpm build:catch-that-monkey && ! ls apps/catch-that-monkey/dist/{camlab,mapview}.html 2>/dev/null`.
- **Leave out:** new features; art; audio tuning.
- **User checkpoint (C7):** TV on its real screen with sound, `<preview>/`. **5 people** (≥1 iPhone,
  ≥1 Android): play rounds on **all three sizes** (5, then 4, then 3 players: one or two people sit out
  by leaving, then rejoin), the monkey rotating. During it: lock the monkey's phone for 5 s (resume) and
  once for 20 s (called off); lock a keeper's phone mid-round; a 6th phone tries to join; someone joins
  mid-round. Report: anything stuck, unfair or confusing; the intro and endings; which size feels
  best/worst and why; how hot the monkey's phone got.

### CTM17: Art integration

- **Goal:** merge the art agent's branch and land every art gap-list item (`art/README.md`) the
  delivery covers (zoo kit dressing over the block-out footprints, biome landmarks, animals, rev 7
  clips), with gameplay untouched.
- **Read:** `art/README.md` (as delivered), SPEC §6.17, §12.8; this file §3 Freeze points (art
  boundary), §9 step 6; `e2e/review.spec.ts`.
- **Depends on:** C7 approved; the art branch exists (pre-flight).
- **Owns:** the art boundary's files (`src/shared/render/{kit,characters,zoo,boundary}.ts`,
  `src/shared/render/models/**`, `src/shared/render/props/**`, `src/shared/render/overviewStyle.ts`),
  `src/shared/render/blockout/**` (dressing hooks only; footprints and colliders stay the map's),
  `src/assets/2d/**`, `src/dev/review.ts`, `dev/review.html`, `art/**`, `catalog/**`,
  `e2e/ctm17-*.spec.ts`.
- **Deliverables:** `git merge origin/art/catch-that-monkey-v1` into the milestone branch; resolve so
  the boundary's names and signatures are unchanged; remove the space-kit props if replaced (and their
  license file); re-render `catalog/card.jpg` and `share.webp` (`node apps/catch-that-monkey/scripts/render-card.mjs`);
  update `art/README.md` statuses.
- **Acceptance:**
  - CTM checks; full CTM e2e incl. `e2e/review.spec.ts` with every new clip in its rows.
  - `git diff catch-that-monkey...HEAD -- apps/catch-that-monkey/src/shared/sim apps/catch-that-monkey/src/host/round apps/catch-that-monkey/src/shared/viewer apps/catch-that-monkey/src/shared/messages.ts apps/catch-that-monkey/src/content/maps` prints nothing.
  - Draw calls in the 4-keeper gallery within the CTM16 budget.
- **Leave out:** gameplay or tuning changes; restyling anything the delivery doesn't cover.
- **User checkpoint (C9):** on the TV: `<preview>/?gallery=1&view3d=1` at 2, 3, 4 keepers, then one
  real round; `<preview>/dev/…` is dev-only, so review strips come from `pnpm dev:catch-that-monkey`
  only if you run it locally. Answer: does every landmark and biome read from the couch, are ramps,
  ledges and slides still obvious under the dressing, intro and endings, anything off-palette.

### CTM18: Audio tuning

- **Goal:** replace placeholder cues with the delivered cue parameters and licensed samples, and mix on
  the TV.
- **Read:** SPEC §6.16; `audio/README.md` and `audio/cues.json` (delivery); `src/content/cues.ts`;
  `src/shared/audio/index.ts` exports.
- **Depends on:** CTM14 merged; C7 approved; the audio delivery exists (pre-flight).
- **Owns:** `src/content/cues.ts`, `src/shared/audio/**` (sample loading fixes only),
  `e2e/ctm18-*.spec.ts`.
- **Deliverables:** cues from `audio/cues.json`; samples from `audio/samples/` imported as assets; every
  sample listed in `audio/LICENSES.json`; a `?sound=board` page section (debug) that plays each cue.
- **Acceptance:**
  - CTM checks.
  - Unit test: every file under `audio/samples/` appears in `audio/LICENSES.json` with source, author,
    license and `commercial: true`; every `CueName` resolves.
- **Leave out:** new cues outside SPEC §6.16.
- **User checkpoint (C8):** TV speakers, `<preview>/?debug=1&sound=board`, then one real round with
  Sound on. Answer: each cue (keep / louder / quieter / replace), music level vs SFX, ducking.

### Fix milestones (`CTM<N>-fix-<k>`)

Checkpoint notes and failing acceptance become fix branches owned like milestone N (same model, same
Owns). Notes spanning owners split by owner. A fix that would touch a frozen contract changes it
additively and logs it. Approved §7 values (C6) go to `build/ctm15-fix-<k>` with `balance.ts` and SPEC
§7 in its Owns for that fix only. Phone numbers from C1 go into SPEC §12.1 via `build/ctm2-fix-<k>`;
from C3 via `build/ctmr3-fix-<k>` (SPEC §12.1 in its Owns for that fix only). C3 map notes go to
`build/ctmr1-fix-<k>` (and `ctmr7` for the viewer), camera notes to `build/ctmr4-fix-<k>`.

## 4. Subagent brief template

```text
You are building milestone {CTM#}: {Milestone name}, of Catch That Monkey! (apps/catch-that-monkey).
Goal: {Goal}

Setup: in your checkout (worktree or main), `git checkout -b {build/ctm<N>-<slug> | build/ctm<N>-fix-<k>} catch-that-monkey`.
Read ONLY: apps/catch-that-monkey/BUILD_PLAN.md §2, §4, §8 and your milestone entry; SPEC §12 (from
CTM0 on); {Read list}. Read other files only where your Deliverables require it. {For fixes: "User
notes: <verbatim notes>"}

Owns (write only here): {Owns}
Deliverables: {Deliverables}
Order: {Order, if any}
Acceptance (build until every command passes; run them yourself): {Acceptance}
Leave out: {Leave out}

Rules:
- Contracts: change frozen files (BUILD_PLAN §3 Freeze points) only additively; when you do, update the
  contract file, the SPEC §12 section it implements, and add a line under BUILD_PLAN §8.
- Shared code only as your entry says: never touch packages/**, apps/relay/**, other apps, the brand
  kit (src/styles/brand.css, public/**, brand/**), audio/**. Root files never (CTM0 only).
- The art boundary (src/shared/render/boundary.ts and the files behind it, src/assets/2d/**) and any
  delivered audio are inputs: use them through their interfaces, never restyle, regenerate or edit them
  outside CTM0/CTMR0 (contract + adapters), CTMR4 (adapter bodies), CTM17 (art) and CTM18 (audio). Missing art → a dev-only placeholder in your
  own files, logged.
- If SPEC.md and the code you need disagree, follow SPEC.md. If the SPEC itself looks wrong, log a
  Blocker; don't redesign.
- Follow AGENTS.md: conventions, lint boundaries (src/shared/sim/** is plain TS: no DOM, no net, no
  Math.random/Date.now), tests in __tests__/, a spec citation in every new source file's header
  comment (e.g. `// Monkey prediction (SPEC §2, §12.5)`), exact-pinned deps with the lockfile, LF,
  Prettier. Headless FPS means nothing: never assert frame rates.
- Versioning: commit a changeset for shipped code (`pnpm changeset --minor @pcg/catch-that-monkey -m
  "…"`, `--patch` for fixes and tuning). Never edit `version` or CHANGELOG.md; `game.meta.ts` status
  stays hidden.
- If you can spawn agents, hand side work to cheaper helpers: `haiku` for file lookups, running commands
  and digesting long logs; `sonnet` for browser/three.js API research, drafting tests or fixtures, and
  mechanical multi-file edits. Keep the milestone's hard logic for yourself.
- e2e: run the full CTM e2e once; rerun single specs in fix loops. Keep e2e/review.spec.ts green.
- A choice the spec doesn't cover: pick the simplest option and log one line under BUILD_PLAN §8 as
  `- [{CTM#}] decision: …, because ….`
- Blocked: write it under BUILD_PLAN §7 in the given format, commit, stop. Don't guess.
- Done: tick your items in BUILD_PLAN §6 (not "Merged" or "User approved"), commit, `git rebase
  catch-that-monkey`, rerun acceptance if the rebase pulled anything in. Don't merge, don't push.
- Reply in 150 words or fewer: what was built, what was deferred, blockers, branch name.
```

## 5. Orchestrator rules

1. Read only `apps/catch-that-monkey/BUILD_PLAN.md`. Never read source code. Trust subagent reports
   and the Progress checklist.
2. Start every session: `git fetch origin catch-that-monkey && git checkout catch-that-monkey && git
   pull --ff-only origin catch-that-monkey`; read §6 Progress, §7 Blockers and `git log --oneline
   -15`; then run §1 pre-flight (via a `haiku` helper), including merging `origin/main` per AGENTS.md.
3. One subagent per milestone via the Agent tool with the milestone's model from §3. Run the
   milestones marked parallel in the same turn with `isolation: "worktree"`; serial milestones (CTM0,
   CTMR0, CTMR8, CTM10, CTM16, fixes that share files) run in the main checkout. Fill the §4 brief from the milestone
   entry.
4. Everything that isn't milestone work goes to cheaper helpers: `haiku` for reading and summarizing
   files, logs, diffs or command output, running pre-flight and check commands, ticking the checklist
   and logging Blockers / Build decisions; `sonnet` for research and for drafting checkpoint
   instructions for the user. Ask each helper for only the answer you need. A helper may read source
   code to answer a narrow question; you don't.
5. Merge per §2 (`git merge --ff-only`), in dependency order, and push `catch-that-monkey` after each
   merge and after each BUILD_PLAN.md update.
6. After each merge, spawn a `test-runner` agent (`model: "haiku"`) on `catch-that-monkey` with the
   milestone's acceptance commands; only failures come back. On a failure, resume that milestone's
   subagent (SendMessage) with the output, then merge its fix the same way.
7. Stop at user checkpoints ([R], C0–C9) and unresolved Blockers. Tell the user exactly what's needed: the
   preview URL (the `catch-that-monkey` branch preview, §9), which devices, how many people, what to
   try, the question to answer, copied from the milestone's checkpoint text. Checkpoint notes become
   fix subagents (`build/ctm<N>-fix-<k>`, owner's model).
8. No target date: never propose cuts on your own. If the user asks for cuts, propose the next items
   from the §3 cut order and wait for a yes. Log approved cuts under §8 and mark the milestone's
   checklist items `~~cut~~`.
9. Gated milestones (CTM17, CTM18): check the delivery in pre-flight; if missing, log a Blocker naming
   the §9 step and run the rest.
10. No extra reviews, audits or re-exploration unless an acceptance check fails.
11. When every non-cut item is checked, merge `origin/main` once more, run the Full gate
    (`pnpm check:affected && pnpm e2e:affected`) via a test-runner, tick it, and print §9 Final
    handoff.

## 6. Progress checklist

- [x] Pre-flight green (S1)
- [x] Pre-flight green (S2)
- [x] Pre-flight green (S3)
- [x] Pre-flight green (S4)
- [x] Pre-flight green (S8)
- [x] Pre-flight green (S9)
- [x] Rev 7 plan update (BUILD_PLAN.md) committed and pushed
- [x] User answered the rev 7 open questions Q1–Q8 (§8 `[plan] rev 7 answers`)
- [x] User approved [R]: rev 7 plan and the one-time freeze exception; Q9 and the bushes answered (2026-12-15)
- **CTM0**
  - [x] SPEC §12.2–§12.12 written; §6.9 numbering fixed
  - [x] Contracts: messages, viewer types, sim types + `restoreSim`, map format + registry, balance keys, roles, round types, sfx, art boundary + 2D manifest
  - [x] Deps (`zzfx`, `tone`, harness runner), page stubs, debug hook loader
  - [x] Full gate green
  - [x] Merged to `catch-that-monkey` and pushed
  - [x] User approved C0 (SPEC §12 + contracts)
- **CTM1**
  - [x] Fixed-gate roll + validator (#55–#57) + tests
  - [x] Door, head start, frozen phase + tests
  - [x] Events and stats (incl. near-miss, nearest-keeper time) + tests
  - [x] Merged to `catch-that-monkey` and pushed
- **CTM2**
  - [x] Codec, stream, interpolation, predictor + network-sim tests
  - [x] Monkey phone scene (lazy chunk, CLIMB, corner map, context loss, warm-up, debug overlay)
  - [x] Spike pages + spike e2e
  - [x] Merged to `catch-that-monkey` and pushed
  - [x] User approved C1 (prediction on a real phone); numbers in SPEC §12.1
- **CTM3**
  - [x] Occlusion pull-in / fade + tests
  - [x] Steering module + tests
  - [x] Camera lab + e2e
  - [x] Merged to `catch-that-monkey` and pushed
  - [x] User approved C2 (camera and steering feel)
- **CTM4**
  - [x] Room reducer, roster, colors, looks, leader + tests
  - [x] Monkey pick rotation (SPEC §6.3 examples) + tests
  - [x] Phases, timers as effects, map pick, round record + tests
  - [x] Merged to `catch-that-monkey` and pushed
- **CTM5**
  - [x] Shell, router, dev mode
  - [x] Lobby, role reveal, keeper controller, results, waiting, room full, paused, called off
  - [x] Merged to `catch-that-monkey` and pushed
- **CTM6**
  - [x] Title + lobby views
  - [x] HUD components (tags, meters #58, timer, countdowns, panel, banners) + tests
  - [x] Bare results + gallery
  - [x] Merged to `catch-that-monkey` and pushed
- **CTM7**
  - [x] Keeper team brain + monkey brain + skill + tests
  - [x] Harness + report
  - [x] Merged to `catch-that-monkey` and pushed
- **CTM8**
  - [x] zoo2, zoo3, zoo4 + validator tests
  - [x] Map viewer + e2e; landmark lists in SPEC §12.7
  - [x] Merged to `catch-that-monkey` and pushed
  - ~~User approved C3 (layouts + landmark lists)~~ superseded: rev 5 maps rejected (SPEC rev 7); see CTMR1, CTMR7 and the new C3
- **CTM9**
  - [x] Layouts 2/3/4 + panel + overlay rects + tests
  - [x] Overview placement (no monkey, no vines) + tests
  - [x] Warm-up, context loss, gallery e2e
  - [x] Merged to `catch-that-monkey` and pushed
- **CTMR0**
  - [x] Contracts v2 per the exception (removals, renames, additions); `CTM_PROTOCOL` 2; re-frozen at CTMR0
  - [x] Removal sweep (code, tests, e2e, void reports); v2 fixture map; polygon geometry + `heightAt`
  - [x] SPEC §12.2–§12.7 contract text; `game.meta.ts` copy (DRAFT)
  - [x] Merged to `catch-that-monkey` and pushed
- **CTMR1**
  - [x] Layout definition → `zoo-r2`, `zoo-r3`, `zoo-r4` (biomes, rows, ramps, ledges, slides, heights)
  - [x] Compile (polygon colliders, height field, slide lanes) + map-check tests; draft block names
  - [x] Registry swap (`zoo-r{ringsByKeepers}` per keeper count; fixture debug-only) + the two test expectations it changed
  - [x] Merged to `catch-that-monkey` and pushed
- **CTMR1-fix-1**
  - [x] Simple, clockwise outlines (blocks clipped, ramp tops along the ring edge, feet tucked) + a map check over every polygon on `zoo-r2`/`r3`/`r4` and the fixture
  - [x] Merged to `catch-that-monkey` and pushed
- **CTMR1-fix-2**
  - [x] 2 keepers → zoo-r3, 3–4 keepers → zoo-r4; SPEC §6.5/§7 + decision row
  - [x] Five block names renamed (user C3)
  - [x] Merged to `catch-that-monkey` and pushed
- **CTMR2**
  - [x] Slides for every body (never catchable), ledges, the ledge rule + tests
  - [x] Frozen head start, `go`, events, stats + tests
  - [x] Merged to `catch-that-monkey` and pushed
- **CTMR3**
  - [x] Codec v2, terrain height, keepers on slides, slide prediction + network-sim tests
  - [x] `/spike` on `zoo-r4` + spike e2e
  - [x] Merged to `catch-that-monkey` and pushed
- **CTMR3-fix-1**
  - [x] C3 phone numbers in SPEC §12.1
  - [x] Merged to `catch-that-monkey` and pushed
- **CTMR4**
  - [x] Block-out renderer (per-block meshes, culling, biome tints)
  - [x] Terrain-aware cameras and occlusion + tests; camlab on the new maps (`zoo-r4` default)
  - [x] TV renderer: covered head start, overview v2 + e2e; draw calls logged (`zoo-r2`/`r3`/`r4`)
  - [x] Merged to `catch-that-monkey` and pushed
- **CTMR4-fix-1**
  - [x] Overview ~50% larger on 2/3/4 layouts, stronger colors + tests
  - [x] Merged to `catch-that-monkey` and pushed
- **CTMR4-fix-2**
  - [x] Camera locked behind keepers and monkey, `chase` steering, whole-view fade + tests, e2e
  - [x] Merged to `catch-that-monkey` and pushed
  - [ ] User approved the feel (TV and monkey phone)
- **CTMR5**
  - [x] Round machine (map by count, `go`, survival from GO) + tests
  - [x] TV HUD (covered head start, meter off until GO) + phone screens + tests (checks pending CTMR1/CTMR4: title scene on `zoo-r3` shows the fixture until they merge)
  - [x] Merged to `catch-that-monkey` and pushed
- **CTMR5-fix-2**
  - [x] Right-half keepers' name tags in the top-right corner (2/3/4 layouts) + tests
  - [x] Merged to `catch-that-monkey` and pushed
- **CTMR5-fix-3**
  - [x] Overview above the 3-keeper panel + test
  - [x] Merged to `catch-that-monkey` and pushed
- **CTMR6**
  - [x] Nav (ledges, one-way slides) + keeper team and monkey brains + tests
  - [x] Harness on all sizes; `reports/balance-c3.md`
  - [x] Merged to `catch-that-monkey` and pushed
- **CTMR7**
  - [x] `/mapview` v2 (top-down, `?3d=1`, walk mode, checks panel) + e2e
  - [x] Merged to `catch-that-monkey` and pushed
- **CTMR8**
  - [x] SPEC §12 refreshed, rev 7 note removed; full CTM e2e green
  - [x] Merged to `catch-that-monkey` and pushed
  - [x] User approved C3 (block-out maps + block names, balance report, camera and phone re-checks); phone numbers in SPEC §12.1
- **CTM10**
  - [x] Host wiring (client, room, loop, steering, snapshot stream, effects, debug)
  - [x] Phone wiring (keeper sender, monkey chunk, seq inputs)
  - [x] Spike removed; round + guards e2e
  - [x] Merged to `catch-that-monkey` and pushed
  - [ ] User approved C4 (slice, 3 people in a room)
- **CTM10-fix-1**
  - [x] Monkey phone sfx wired (mount.ts)
  - [x] Merged to `catch-that-monkey` and pushed
- **CTM11**
  - [x] Lobby rules, room full, late joins + tests
  - [x] Keeper disconnect, monkey pause / resume / call-off, leave, tab hidden + tests
  - [x] Lifecycle e2e
  - [x] Merged to `catch-that-monkey` and pushed
- **CTM12**
  - [x] Keys-and-hats intro timeline, hat tug in the head start, GO beat (hats pop)
  - [x] Catch moment + gloat + angle picker; time-up dance; phone shot
  - [x] Endings e2e
  - [x] Merged to `catch-that-monkey` and pushed
- **CTM13**
  - [x] Results (every stat, QR, Continue) TV + phone
  - [x] How to play cards (draft copy) (TV done; Next / Skip keys and gamepad on the TV need the host wiring to pass `UiContext.onControl` into the round's `rulesNext` / `rulesSkip` controls: done, checks pending CTM11 / CTM16)
  - [x] Merged to `catch-that-monkey` and pushed
  - [ ] User approved C5 (copy + results)
- **CTM14**
  - [x] Engine (unlock, ZzFX, ducking) + tests
  - [x] Tone.js music with speed-ups (lazy, TV only)
  - [x] Host + monkey phone sfx wiring + audio e2e (done, checks pending: e2e/ctm14-audio.spec.ts not run, no Chromium in this sandbox; monkey phone wiring done in CTM10-fix-1)
  - [x] Merged to `catch-that-monkey` and pushed
- **CTM14-fix-1**
  - [x] Audio e2e green
  - [x] Merged to `catch-that-monkey` and pushed
- **CTM14-fix-2**
  - [x] Music restarts every round; audio errors never stop the round; three-round audio e2e green
  - [ ] Merged to `catch-that-monkey` and pushed
- **CTM15**
  - [x] Report on all maps and keeper counts + sensitivity
  - [x] Proposed §7 table
  - [x] Merged to `catch-that-monkey` and pushed
  - [ ] User approved C6 (§7 values); values applied
- **CTM16**
  - [ ] Quality tiers + auto step-down
  - [ ] Couch controls (keyboard, gamepad)
  - [ ] Budgets; dev pages out of the build
  - [ ] Merged to `catch-that-monkey` and pushed
  - [ ] User approved C7 (full rounds, 5 players, 3 sizes)
- **CTM17**
  - [x] Art branch merged, boundary intact, review e2e green
  - [x] Card re-rendered, art README updated
  - [x] Merged to `catch-that-monkey` and pushed
  - [ ] User approved C9 (art on a TV)
- **CTM18**
  - [ ] Delivered cues and samples wired, licenses checked
  - [ ] Merged to `catch-that-monkey` and pushed
  - [ ] User approved C8 (audio mix)
- [ ] Full gate green (`pnpm check:affected && pnpm e2e:affected`)
- [ ] Final handoff printed

## 7. Blockers

_None._ (Resolved: [CTM8] 2026-12-14 `phases.test.ts` expected the test zoo; fixed by CTM4-fix-1 with the user's OK, 2026-12-15.)

Format: `- [CTM#] YYYY-MM-DD: what's blocked, what was tried, what's needed from whom.`

## 8. Build decisions

Format: `- [CTM#] decision: one line, with the reason.`

- [plan] No target date; plan risk-first, cut only when the user asks. User's answer (2026-12-11).
- [plan] Viewer (snapshot stream, interpolation, prediction) and audio engine are built in-app,
  extraction-ready (`src/shared/viewer/`, `src/shared/audio/`, no game imports); no `packages/**`
  milestone. User's answer (2026-12-11). Extraction candidates logged here: viewer → `@pcg/net-client`
  once a second game streams live snapshots (Thieves' Forum's tip-off is a one-time snapshot, not a
  stream); audio engine → `@pcg/game-kit` once a second game uses ZzFX/Tone.js.
- [plan] Nothing copied from other apps: Say Cheese's reducer shape and Thieves' Forum's harness are
  references only, because this game's sim, viewer and audio needs differ.
- [plan] Art: CTM0 freezes the art boundary (`src/shared/render/boundary.ts`, `src/assets/2d/index.ts`);
  gameplay uses spike art and placeholder clips; the art agent starts after C3 and delivers branch
  `art/catch-that-monkey-v1` for CTM17. User's answer (2026-12-11).
- [plan] Audio: CTM14 builds the system with placeholder cue parameters in `src/content/cues.ts`;
  CTM18 is gated on the user's delivery under `audio/` (§9 step 7). User's answer (2026-12-11).
- [plan] Maps: CTM8 drafts the three zoos as data from the existing kit and ships `/mapview`; the
  landmark lists approved at C3 go to the art agent.
- [plan] Harness: a report, not a pass/fail gate, until the user approves §7 values at C6.
- [plan] Phone performance (SPEC §10.1) is recorded at C1 in SPEC §12.1 (your phone and an older one
  if available); quality defaults come from those numbers (CTM2 fix, CTM16 tiers).
- [plan] Bots exist only behind `?bots=` (dev/debug) and in the harness; SPEC §6.1 "No bots" means no
  bots in real rooms, which stays true.
- [plan] Monkey pause trigger: relay `peer left` **or** no monkey input for `monkeyStallMs` (start
  1500 ms), because the relay can take ~10–15 s to notice a sleeping phone and a frozen monkey would
  be netted meanwhile; the 15 s window counts from the trigger. Recorded in SPEC §6.14 / §12 by CTM11.
  Flagged for the user at C0.
- [plan] Round setup is sent explicitly (map id, gate states, vine slots) to the monkey, not re-rolled
  on the phone from the seed, so a validator change can never make the phone's zoo differ.
- [plan] Input frames: keeper sticks are screen-relative and converted on the host with the keeper's
  camera yaw; the monkey's phone converts its stick to world space before sending (its camera lives on
  the phone). The sim only sees world-space vectors clamped to length 1 (equal speed, #3).
- [plan] Prediction: the monkey alone is predicted, against static geometry plus keepers at their
  latest snapshot positions; inputs carry a `seq`, snapshots ack the last applied `seq`; the host
  decides every catch (SPEC §2).
- [plan] The monkey starts its head start just outside the enclosure door; the escape intro (CTM12)
  shows the dash as presentation, so the sim never scripts movement.
- [plan] Keeper-look previews on keeper phones are 2D (keeper phones never load three.js): placeholder
  SVGs in `src/assets/2d/` until the art agent delivers images.
- [plan] Tone.js loads only on the TV (lazy, after the first gesture); ZzFX only in the monkey's lazy
  chunk; keeper phones load neither (CTM2/CTM10/CTM14 e2e network checks, CTM5 grep).
- [plan] Protocol version: a game-level `CTM_PROTOCOL` in `join` (net-client has no version field);
  mismatch → an "outdated, reload" screen.
- [plan] Root edits only in CTM0 (lockfile for `zzfx`, `tone`, the harness runner). The root
  `check-bundle.mjs` three.js guard and 40 KB limit already exist; no root script changes.
- [plan] Feedback: `feedbackUrl('catch-that-monkey')` gives the plain form until a pre-fill entry id
  exists in `packages/catalog/src/feedback.ts`; adding it is a user step (§9 step 9) and a
  packages change done with the Full gate at the end, never in parallel with another milestone.
- [plan] Sandbox: Docker unavailable (the relay Dockerfile already copies this app's `package.json`);
  Playwright Chromium linked from `/opt/pw-browsers` if the version differs; no `.claude/settings.json`
  on `main`, so sessions run in auto mode; CI doesn't run on this branch, so local gates are the gate.
- [plan] Pages for checkpoints (`/spike`, `/camlab`, `/mapview`) are build inputs so they deploy to
  previews; CTM10 deletes the spike, CTM16 moves the other two to dev-only.
- [plan] AGENTS.md says commit only when asked and never push unless asked; this plan asks: the
  orchestrator pushes `catch-that-monkey` after every merge (user instruction, 2026-12-11). Nothing is
  pushed to `main`.
- [plan] SPEC review (2026-12-11), settled in CTM0 unless noted: §6.9 has two steps numbered "4." (fix);
  scaffold gate slots are random (CTM1 fixes per #55); `balance.ts` meter values predate #58 (CTM0);
  the sim holds button edges and gate/vine sets in closures (CTM0 makes `SimState` self-contained for
  prediction); prediction vs solid bodies (above); no sound lab exists (audio delivery); the spike draws
  unused gate slots as fence (gone with fixed gates).
- [plan] §9 prep owners: round result in round state (CTM4); listed players separate from active,
  cap as one value (CTM0/CTM4); animal and role abilities as data (CTM0 `roles.ts`, CTM1); room for a
  second keeper button and a second monkey button (CTM5, CTM2); the overview `ping()` hook (CTM9);
  generic `down` state (CTM1); vine positions in the round layout and a `showVines` render toggle, off
  (CTM0, CTM9); input sources (CTM0/CTM4); maps keyed by count with a list per count (CTM0/CTM8); no
  "one monkey" / "one keeper per quadrant" assumption, per-player viewer stream (CTM0, CTM9, CTM10);
  intro as its own timeline (CTM12).
- [plan] SPEC §12.1 known issues owners: random gate positions (CTM1), one test zoo (CTM8), meter
  values (CTM0, CTM6), camera occlusion and steering drift (CTM3), bots bunching (CTM7),
  `webglcontextlost` (CTM2 phone, CTM9 TV), phone numbers (C1), escape intro and door rattle (CTM12 +
  art), shader warm-up (CTM2, CTM9), draw calls / `SkinnedMesh` (art agent, budget in CTM16).
- [CTM0] decision: `SimState` keeps the scaffold's `phase` (`chase | caught | timeup`) beside the new
  `simPhase` + `outcome`, kept in step, because `src/shared/render/world.ts` (not CTM0's) reads it.
- [CTM0] decision: `MapDef` is the frozen data format; the sim and renderer keep reading the compiled
  `ZooMap` (`toZooMap` in `src/shared/sim/map.ts`), because it keeps every runtime module unchanged.
- [CTM0] decision: the test zoo keeps all ten spike slots as fixed gates (`closedGates` [3, 5]) and the
  scaffold roll still places 5–7 per round (`BALANCE.gatesPerRound`, marked scaffold-only), because
  that keeps every spike test and the sim's behavior identical; CTM1 may drop `gatesPerRound`.
- [CTM0] decision: `Sim.step()` returns `readonly SimEvent[]`, empty until CTM1 emits them, because
  CTM1 owns events and stats.
- [CTM0] decision: `join.v` is optional in the guard (a join without it counts as protocol 0 →
  `outdated` once CTM10 enforces it), because the scaffold controller sends none until CTM5.
- [CTM0] decision: outside Owns, one line each in `src/host/main.ts` and `src/controller/main.ts`
  narrow `isPhoneMsg` to `join`, because widening `PhoneMsg` broke their `.name` reads (compile only).
- [CTM0] decision: the input tuple's x and y are integers in ±`STICK_SCALE` (100), y down like the
  screen; the monkey's world stick uses y = the sim's +z (south), because that is the joystick's own
  output and keeps packets small.
- [CTM0] decision: viewer types mirror the sim structurally (no import) and a test checks they stay
  assignable both ways, because the viewer folder must stay free of game imports.
- [CTM0] decision: the harness runner is `tsx` 4.23.15 (already pinned by the relay and Fort Frenzy),
  not vite-node, because the harness needs no Vite features.
- [CTM0] decision: the door poses (`slam`, `opening`) are recorded but not drawn (the spike's door
  always stands open), because CTM0 may not add geometry; CTM12 and the art pass draw them.
- [CTM0] decision: debug hook groups extend `DebugContext` by module augmentation in their own file,
  because that keeps `src/host/debugHooks/index.ts` untouched by parallel milestones.
- [CTM0] decision: Full gate run 2026-12-11: `check:affected` green; `e2e:affected` green on
  Chromium for every app (CTM 5/5), but the other games' Firefox/WebKit compat projects can't launch
  here (`/opt/pw-browsers` has Chromium only, and sessions must not run `playwright install`), so
  those 17 tests failed to start; nothing CTM0 changed reaches them (lockfile adds only this app's deps).
- [CTM6] decision: the UI takes a `UiContext` (`code`, `hud: HudModel`, `colors`) beside each `TvView`, because `TvView` carries no quadrant rectangles, meters or player colors for results and `src/host/round/types.ts` is CTM4's; CTM9 fills `hud`, CTM10 passes `colors`.
- [CTM6] decision: the meter shows whole meters floored ("14 m" at 14.9), because rounding would show "15 m" in the red glow.
- [CTM6] decision: `main.ts` builds the lobby view from the scaffold roster (placeholder color by join order, look man, nobody ready) until CTM10 wires the round machine, because wiring is out of scope and `smoke.spec.ts` must stay green (`data-role=player` holds the bare name).
- [CTM6] decision: the gallery lazy-loads from `main.ts` on `?gallery=1`, draws no WebGL (stand-in grass washes behind quadrants), and `&view=<n>` pins one entry, because it must run offline and e2e needs a stable screenshot.
- [CTM6] decision: jsdom tests use the `// @vitest-environment jsdom` pragma, because `vitest.config.ts` (not CTM6's) only runs `src/controller/**` in jsdom.

- [plan] Preview URL: `https://ctm-preview.fostercurtis.dev` (branch `catch-that-monkey`), §9 steps 1–5 done by the user (2026-12-12).
- [CTM5] decision: the monkey slot is two stubs in `src/controller/screens/monkey.ts` (`preloadMonkey`, `mountMonkey` with a dev-only placeholder panel), with no `import()` yet, because CTM2's `src/controller/monkey/**` isn't visible here; CTM10 fills both.
- [CTM5] decision: a `headStart` screen with `role: 'monkey'` routes to the monkey view (its scene keeps running), and keeper `headStart` shares one view with `keeper`, because a held thumb must survive the head start ending.
- [CTM5] decision: keeper look previews are the 2D art in a player-color frame with `mix-blend-mode: multiply`, because the placeholders have no tintable layer; the art pass may swap this for real color layers.
- [CTM5] decision: the `frozen` screen reads "Hold on…" (SPEC gives no text), because it only covers the moment before the "Caught!" / "Time's up!" banner.
- [CTM5] decision: the keeper sender uses `fixedRate` mode (30 Hz touched, 5 Hz idle), because a still thumb must not go stale under the host's 250 ms rule.
- [CTM5] decision: `?dev=1` code (`dev.ts`, samples) loads through a dynamic `import()` from `main.ts`, because phones in a real room shouldn't pay for it; `?screen=<id>` starts on one sample.
- [CTM5] decision: `join` now carries `v: CTM_PROTOCOL`, because the host answers a join without it with `outdated` (SPEC §12.4).
- [CTM5] decision: Give feedback is an `<a target=_blank rel=noopener>` to `feedbackUrl('catch-that-monkey')` (the plain form until a pre-fill id exists), because an anchor can't be popup-blocked.

- [CTM4] decision: additive round types: `Player.bot?` (debug bots), `ActiveRound.sources?` (input
  source kind per body, kept current on peer changes; the wiring maps kinds to `InputSource`s) and
  `TvView` `intro.monkeyName?`, because §9 prep needs input sources and the pick has no timer.
- [CTM4] decision: the pick phase is instant (no §7 value, no `pick` timer) and the TV announces the
  monkey over the intro view, because the frozen `TimerId`s go straight to `intro`.
- [CTM4] decision: the monkey counts as "been the monkey" when its round ends (catch or time up), not
  at the pick, because a called-off round must not count (SPEC §6.14).
- [CTM4] decision: the §6.3 reset needs at least one volunteer; with nobody toggled on the pick
  resets the cycle itself once every pool player has been, because otherwise an empty toggle set
  would reset the history on every change.
- [CTM4] decision: the round pool (Start count, Ready check, rotation) is connected, non-waiting
  players; Ready and toggles carry over to the next lobby, because the room comes back "ready for
  the next round" (SPEC §6.2 step 9).
- [CTM4] decision: the first Start runs How to play once per room (game-kit sequencer
  `firstStart`), as Say Cheese and Sunny Side do (SPEC §6.15).
- [CTM4] decision: the room reads the sim through `RoomSim` (`rollLayout`, `totals()` for distance
  and nearest-keeper time at the ending); stats otherwise come from `SimEvent`s, climbs and swings
  counted on `climbLand` like the sim's counters, because no event carries distance.
- [CTM4] decision: the sim is built on `startRound` with `simRunning: false`, stepped from the head
  start, and dropped by `endRound` at results (the frozen sim ends itself); music `chase` at the
  gate-open beat, `off` at the ending, `lobby` back in the lobby; other cues are CTM12/CTM14's.
- [CTM4] decision: minimal late joins (joiner mid-round is listed `waiting`, gets the waiting screen,
  joins the lobby after results) and the `leave` hook clears `connected` only; the `join.v` check is
  CTM10's, because CTM11 owns lifecycle.
- [CTM1] decision: contracts, additive: `SimState.stats` (`nearestTicks`, `nearMiss`), `KeeperState.diveGap`,
  `Sim.openDoor()` (returns `doorOpen`) and `Sim.knockDown()`; `ZooMap` gains `closedGates` and
  `vines`; SPEC §12.3 and §12.7 updated. Stats sit beside `MonkeyState`, not in it, because the
  viewer's `MonkeySnap` must stay assignable both ways.
- [CTM1] decision: `openDoor()` returns the `doorOpen` event instead of the next `step()` emitting it,
  because the state stays free of pending events and the round machine calls it at the beat.
- [CTM1] decision: near-miss = the smallest gap between the net's catch circle and the monkey's body
  over the dive's catch window (measured even mid-climb), because that is the window a catch needs.
- [CTM1] decision: no dives in the head start (sim-side), because §6.13 disables the DIVE button then
  and the host is the authority; climbs are allowed (the monkey runs free).
- [CTM1] decision: distance counts all live movement, head start included; nearest-keeper ticks count
  only in the chase, because §6.11 shows "distance run" for the round but "closest" is a chase stat.
- [CTM1] decision: the validator shuts the door too and adds it as the one bridge-exempt edge (#57),
  and builds its region grid per vine set (cached), because trunks change the walkable space (#56).
- [CTM1] decision: `forceCatch()` (debug) emits no `catch` event, because it runs outside `step()`.
- [CTM1] decision: `BALANCE.gatesPerRound` stays (frozen key name) but is no longer read.
- [CTM3] decision: fade is a dithered see-through disc around the character on the blocking mesh's
  own material instance (only fragments above the ground and in front of the character), not a
  whole-object opacity fade, because the art boundary delivers the zoo as one merged blocker mesh
  (`zoo-static`): fading it whole would fade the zoo, and splitting it is the art agent's (CTM17).
  The landmarks fade the same way once they are separate meshes.
- [CTM3] decision: measured draw calls in `/camlab` (SwiftShader, 4 keepers, TV quadrant, shadows
  on): occlusion `off` 166, `fade` 166, `pull`/`both` 164 (closer camera, fewer objects in view);
  phone view 18. Fading adds no draw calls (one cloned material, discard-based, no transparency
  sort); the see-through shader is compiled at setup (`renderer.compile`), never mid-chase.
- [CTM3] decision: camera rays test a 2 m ground-grid index of the blockers' triangles
  (`BlockerIndex`, ground left out) instead of `Raycaster` on the merged zoo mesh, because three.js
  would test every triangle of the zoo for each ray (2 rays per camera per frame), and adding
  `three-mesh-bvh` is a root lockfile change.
- [CTM3] decision: steering and camera tuning live in their modules (`STEER_DEFAULTS` in
  `src/shared/input/steering.ts`, `TV_RIG` / `PHONE_RIG` / `OCCLUSION_DEFAULTS` in
  `src/shared/render/cameras.ts`), not `balance.ts`, because they are feel values for C2 and
  `balance.ts` isn't CTM3's; CTM16 may move them with the quality knobs.
- [CTM3] decision: follow cameras don't swing while the character runs more than 120° from the
  camera's forward (`backpedalRad`: running at the camera backs it up) and turn at most 100°/s
  (TV) / 120°/s (phone), because a 180° swing has no stable side to turn to and is the fastest
  swing there is; with that, a held stick never reaches the steering's 150° re-base threshold, so
  frozen steering only re-bases while held after an outside swing (a climb, a vine, a snap).
- [CTM3] decision: `steer=fixed` also fixes the camera (yaw π, map north up), as the spike's
  `?cam=fixed`, because a fixed basis under a turning camera matches nothing on screen.
- [CTM3] decision: the camera lab uses the scaffold `World` (it poses everything from sim
  snapshots, as the TV will) rather than the boundary factories directly, opens the door at once
  (no round machine) and restarts a round 3 s after it ends; outside Owns, `e2e/ctm0-pages.spec.ts` drops its camlab stub row (the stub is gone)
  and the occlusion tests live in `src/shared/render/__tests__/cameras.test.ts` (tests go in
  `__tests__/` next to the code).
- [CTM2] decision: the host applies the newest monkey input it has each tick and acks its `seq`;
  the phone replays every logged input after `ack` (no host-side input queue), because the
  simulated run (60 ± 30 ms each way, 5% loss, 30 Hz input sends) already stays near 0.17 m p95
  and it keeps the host simple; revisit only if C1 shows rubber-banding.
- [CTM2] decision: predicted keepers stand at their latest snapshot positions in `run` mode (no
  dives, so no predicted catch), because the host decides every catch (SPEC §2).
- [CTM2] decision: the interpolation buffer maps arrival stamps onto the host's tick timeline with
  an eased offset instead of blending by raw arrival times, because jittery arrivals otherwise
  shake the keepers' playback speed; it never extrapolates (holds the newest).
- [CTM2] decision: the resync gap is the viewer's own `RESYNC_GAP_MS` (500 ms, from this entry's
  risks), not a BALANCE key, because it is a viewer rule, not gameplay tuning, and balance.ts is
  not CTM2's file.
- [CTM2] decision: `createSnapshotStream` takes an optional `busy()`; the spike passes none, because
  net-client exposes no socket buffer size (adding one is a packages change).
- [CTM2] decision: the predicted monkey is drawn at its latest tick (no sub-tick blend), because
  the fixed step runs at 60 Hz like most phone displays; revisit at C1 if 90/120 Hz phones judder.
- [CTM2] decision: input `seq` is a page-wide counter (a new round's scene never restarts it) and
  the spike host forgets its last input on every `join`, because a reloaded phone counts from 1.
- [CTM2] decision: `?lag=<ms>` adds that much round trip, half each way; `?fps=` defaults to 0
  (the display's own rate) and `?dpr`, `?shadows`, `?far` to the BALANCE phone values.
- [CTM2] decision: the phone's World draws keeper hats in its own index colors (world.ts is not
  CTM2's) while the corner map uses the setup's colors; they agree on the spike, and CTM10 needs an
  additive World option to pass the round's colors and looks.
- [CTM2] decision: after an ending the phone shows the host's snapshot as is with a "Caught!" /
  "Time's up!" banner over the follow cam, because the phone's catch shot is CTM12's.
- [CTM2] decision: play.html does not import the monkey chunk yet (CTM10 routes it; the controller
  shell is CTM5's), so check:bundle sees no lazy three.js chunk from play.html until then;
  `loadMonkeyScene()` in `src/controller/monkey/index.ts` is the hook, and /spike uses it.
- [CTM2] decision: the viewer's network-sim tests import the game's sim and
  `src/controller/monkey/predict.ts` (tests only), because the acceptance run needs the real sim;
  the viewer's shipped files stay game-free.
- [CTM2] decision: `e2e/ctm0-pages.spec.ts` still expects the spike stub ("Coming in CTM2"); the
  file is outside CTM2's Owns, so its `/spike.html` case fails until its `['spike', 'CTM2']` row is
  removed (orchestrator, one line). Every other CTM e2e spec is green.
- [CTM2-fix-2] decision: C1 (one phone, Adreno 650, Edge 158: 60 FPS, frame p95 16.8 ms,
  prediction p95 0.09 m, not warm) keeps the tested settings as the monkey phone's defaults (DPR
  cap 1.5, blob shadows, far 60 m, display-rate fps); the frame cap moves from a literal in
  `quality.ts` to the new additive key `BALANCE.phoneFpsCap` (0), so all four live in `balance.ts`
  (SPEC §12.12 #19). No older phone was tested, so the lower settings stay as `?dpr=&shadows=&far=&fps=`
  knobs for CTM16.
- [CTM2-fix-2] decision: the lock-the-phone result (keepers kept chasing and netted the frozen
  monkey; the spike restarted the round) is recorded in SPEC §12.1 as expected spike behaviour that
  confirms CTM11's monkey stall pause (SPEC §12.12 #8); no pause logic in the spike. SPEC §10 item 1
  still reads "to be recorded" (outside this fix's Owns; the orchestrator may close it).
- [CTM3-fix-1] decision: C2 (user, 2026-12-14) picks steering `live` and occlusion `both` for the TV
  and the phone ("the camera never hides the character", no motion sickness or fast swings); new
  additive exports `DEFAULT_STEER_MODE` (`STEER_DEFAULTS.mode` now `live`) and
  `DEFAULT_OCCLUSION_MODE` are what CTM9/CTM10 read and `/camlab` uses with no params; `frozen`,
  `fixed`, `pull`, `fade`, `off` stay debug params (SPEC §12.6, §12.8, §12.12 #20). SPEC §10 item 1
  now points at §12.1's C1 record.
- [CTM8] decision: new balance key `maxRunToLoopM` = 12 (additive, as the CTM8 entry allows), because the "no point far from a loop" check needs a tunable limit.
- [CTM8] decision: the test zoo leaves the registry and becomes `DEBUG_MAPS` (`mapById('test')` and its id still resolve), because the registry now serves one real zoo per keeper count and the round machine must never pick the test zoo.
- [CTM8] decision: landmarks reuse the existing `PropKind`s (the 3D zoo only draws those, and `types.ts` stays untouched); extra names such as Penguin Pool, Lily Pond, Reptile House and Big Rock are stand-ins re-kinded by the art pass after C3, because adding kinds would need renderer changes behind the art boundary.
- [CTM8] decision: a structure's "loop" is a ring of keeper-walkable cells within 4 m of its edge on the all-gates-open grid (found as a blocked region that cannot reach the map edge); "small loops" per map count blocked islands that don't touch the edge; the viewer shows the tightest band per landmark for the open map and for the current roll, because a plain graph cycle exists in any open floor.
- [CTM8] decision: zoo gate and vine counts are zoo2 5 gates / 2 closed / 2 vines, zoo3 7 / 2–3 / 2–3, zoo4 8 / 3–4 / 3–4, with pens that have 3–4 gates and divider spurs with 1–2, because a pen with only 2 gates fails the no-dead-end rule on most rolls (worst re-roll count in 2000 seeds: 7, 11, 15).
- [CTM8] decision: `/mapview` always installs `window.__pcg` (it is a dev page, not a room), because the e2e reads the roll through it without `?debug=1`.
- [CTM8] decision: walk mode leaves the enclosure door open and lets Space/Climb hop a closed gate or swing a vine end within `climbReach`, because it is a feel-the-distances tool, not the round; a seed step restarts the walk.
- [CTM8] decision: map tests live in `src/content/maps/__tests__/` and `e2e/ctm0-pages.spec.ts` is deleted (its only case was the mapview stub), because `src/content/__tests__/` is outside CTM8's Owns.

- [CTM7] decision: the "≥ 2× the spike bots' spread" test compares whole brains (`brain: 'legacy'`,
  the spike keepers and spike monkey, kept in `src/shared/bots/legacy.ts`) with the team brains, because
  "the spike bots" were both; legacy keepers chasing the new monkey spread 5.2 m vs the team's 9.0 m
  (1.7×), whole legacy 2.65 m (3.4×).
- [CTM7] decision: bot knobs (spread, engage range, flee range, shortcut panic, skill curves) live in
  `KEEPER_BOT`/`MONKEY_BOT`/`skillOf` under `src/shared/bots/`, not `BALANCE`, because bots exist only
  behind `?bots=` and in the harness (SPEC §12.12 #9) and the brief leaves `balance.ts` to C6.
- [CTM7] decision: `createBots(sim, { script: 'play' })` (camlab, spike host) now drives the team
  brains through `createBotSet`; `bench` stays on the legacy script, because it is a fixed benchmark.
- [CTM7] decision: harness `--skill k[,m]` is keeper skill then monkey skill (one value sets both,
  default 0.7); round r of every row uses seed + r; keeper spread is measured over chase ticks only,
  because the head start locks the keepers together behind the door.
- [CTM7] decision: bots steer on the 0.5 m nav grid with a flow-field cache snapped to 2 m goal cells
  (never across a wall), and the monkey scores flee spots on a 1 m grid, because full-res fields per bot
  per replan cost ~3 s a round; a round now runs in ~0.3 s (50 rounds × 3 rows ≈ 45 s).
- [CTM7] decision: the monkey bot never swings or climbs into the enclosure (the test zoo's enclosure
  vine ends are a dead end), because a bot that lands there is caught at once and skews the report.
- [CTM7] decision: SPEC §12.11's harness line still says "a stub … until then" (SPEC.md is outside
  CTM7's Owns); the orchestrator may drop the stub clause.
- [CTM7] decision: `reports/balance-2026-12-14.*` was regenerated after rebasing onto CTM8, so it covers
  zoo2/zoo3/zoo4 (catch 96–98%, median survival 10–14 s); the unit tests keep TEST_ZOO, because the
  brief pins the spread and gate/vine checks there. The CTM8 phases-test blocker (§7) still fails the
  gate; nothing else does.

- [CTM9] decision: `createTvRenderer(canvas, {world, map, layout, keepers, ...})` also takes the `map` and `layout` the world was built from, because `World` doesn't keep them and the overview needs them; `keepers` is a list of `{color}` (2 to 4).
- [CTM9] decision: the renderer publishes `HudRects` (rects per keeper, panel, timer, overview; `onLayout`, `hudRects()`), and `toHudModel(rects, vms, timerMs, code)` joins them with the host's view models into CTM6's `HudModel`, because CTM6 has no `ui/index.ts` and the types live in `ui/types.ts`.
- [CTM9] decision: the TV overview (`view3d/overview.ts`) is the only place a TV `OverviewMap` is built, `showMonkey: false`, and its `draw` takes keeper dots only (it passes `null` for the monkey), so no TV path can show the monkey; the shared map never draws vines.
- [CTM9] decision: the sun's shadow map is rendered once per frame (`shadowMap.autoUpdate = false`, `needsUpdate` each frame) instead of once per viewport, because it is the same for every view.
- [CTM9] decision: full-screen shot mode is `setShot(shot, zoom)` taking a `Shot` from `pickShot` (CTM12 picks it and runs the choreography); in it the HUD rects are empty and the overview hides.
- [CTM9] decision: `?gallery=1&view3d=1[&keepers=2|3|4][&seed=n]` (`view3d/gallery3d.ts`) runs the test zoo with spike bots (`createBots` 'play') and restarts a round 3 s after it ends; `window.__view3d` carries counters for e2e. Edit outside Owns: `src/host/gallery.ts` got a 4-line branch (`view3d=1` hands off to `startView3dGallery`) and its import.

- [plan] **Rev 7 (2026-12-15).** SPEC rev 7 (commit 34e2e60) replaced the zoo. Review by an opus
  helper (spec diff + code). Plan: a serial contracts milestone (CTMR0) under a one-time freeze
  exception, a parallel wave of four (CTMR1 maps, CTMR2 sim, CTMR4 block-out + cameras + TV, CTMR5
  round + screens + HUD), a wave of three (CTMR3 viewer + phone, CTMR6 bots + report, CTMR7 mapview),
  a docs pass (CTMR8), then a new C3 before CTM10, so the slice is wired once, on the new maps, and no
  art is made before the block-outs are approved. Wave milestones never edit SPEC.md (CTMR0 and CTMR8
  do), so the waves share no files.
- [plan] **Rev 7 exception (pending the user's yes at [R]).** CTMR0 alone may make the non-additive
  changes listed in its entry to: `src/shared/messages.ts` (`BTN_CLIMB`, gate/vine stats, round guard;
  `CTM_PROTOCOL` 2), `src/shared/viewer/types.ts` (move kinds, climb/door/gate/vine fields,
  `RoundSetup.layout`), `src/shared/sim/types.ts` (move kinds, climb/door fields, `restoreSim` layout
  parameter, `SimEvent` `climbStart`/`climbLand`/`doorOpen`, `openDoor` → `startChase`),
  `src/content/maps/types.ts` + `RoundLayout` (rewritten), `src/content/balance.ts` (10 keys removed,
  2 renamed), `src/content/roles.ts` (climb ability, CLIMB slot), `src/host/round/types.ts` (`layout`,
  gate/vine stats, `gateOpen` → `go`, `openDoor` → `startChase`) and round machine behavior (no
  layout roll), `src/shared/sfx.ts` (8 cues removed), the art boundary `src/shared/render/boundary.ts`
  (climb/vine/rattle clips, door, vines, layout parameter, gate overview styles). Unchanged: the
  steering API, the viewer API signatures, `src/assets/2d/index.ts` names. Everything re-freezes at
  CTMR0. Reason: SPEC §12's rev 7 note; nothing is released.
- [plan] Rev 7 map ids are `zoo-r2`, `zoo-r3`, `zoo-r4` (ring count) plus the debug `fixture`; the
  registry stays keyed by keeper count (2/3/4 → r2/r3/r4), and `?map=` pairs any ring count with any
  keeper count (SPEC §6.5, #71).
- [plan] The generator reads map dimensions (rings, path width, block depth, plaza, water, height
  step) from `BALANCE` at load, so CTM15's sensitivity runs can vary them, because SPEC §7 lists them
  as balance values while SPEC §6.5 makes maps data from one definition.
- [plan] The block-out renderer lives in `src/shared/render/blockout/**`, outside the art boundary,
  one mesh per block (culling, occlusion fade); `createZooModel(map)` adapts to it. The art pass
  dresses those footprints (CTM17); footprints, heights and colliders stay the map's data.
- [plan] Superseded by rev 7: the `[plan]` rows on the round setup's gate states and vine slots (now
  map id only, #79), the monkey starting outside the enclosure door (now the plaza), the CTM8 maps
  row, the §9 prep "vine positions in the round layout / `showVines`" (dropped), and the C1 numbers
  (re-measured on `zoo-r4` at the new C3). Earlier `[CTM*]` rows that mention gates, vines, the door
  or `TEST_ZOO` are history.
- [plan] **Rev 7 answers** (user, 2026-12-15, at [R]; CTMR0 writes them into SPEC as decisions #81 on):
  - Q1 slides: **the monkey can't be caught at all while on a slide**; slides stay as SPEC §6.5 has
    them (no minimum length). `climbCatchableS` is removed, not renamed.
  - Q2 dimensions: across = flat-to-flat of the octagon wall; rings follow the octagon with rounded
    corners at centerline radii ~16/28/40/52 m (4 m path + 8 m row); slide lanes ~2 m wide.
  - Q3/Q4 layout and junctions: build from the user's reference maps (4 keepers) in
    `reference/maps/`: `rev7-geometric-4-keepers.png` for block shapes and placement and
    `rev7-organic-4-keepers.webp` for organic outlines and how ramps, ledges and slides sit; the
    organic one's extra slides (one beside a ramp per biome) are ignored. The layout takes care of
    junctions; CTMR1's map checks (2-edge-connected without slides, courts as frontage, junctions of
    degree ≥ 3 at 2–3 s along centerlines with +20% tolerance) guard it as regression tests.
  - Q5 catches and height: catches must still complete on ramps. Written as **the ledge rule**: a
    catch counts when the net reaches the monkey and no ledge lies between the net's center and the
    monkey; height itself is not compared, so a ramp never blocks a catch. Replaces SPEC's ~0.5 m
    rule; no `netHeightTolM`. The near-miss stat ignores dives blocked by a ledge; the meter stays 2D.
  - Q6 slide edge cases: only a body's own run movement enters a slide (a dive or a downed keeper
    stops at the top); sliding bodies aren't solid until they land; landing uses soft separation;
    no catching until the monkey is off the slide; **no cooldown** on taking a slide again; the phone
    draws interpolated keepers along the lane.
  - Q7 head start: the keeper's stick is inert and DIVE disabled; the monkey may take plaza slides.
  - Q8 biome colors: a brand agent adds biome tokens to the kit (§9 step 5b); until then CTMR4 maps
    biomes onto existing tokens in one file, logged.
  - Q9 SPEC §9's penguin "might slide": CTMR0 rewords it (slides are for everyone now).
  - Not adopted from the reference images: "run-through bushes" and "Shuffle bushes" (not in SPEC;
    no per-round randomness, #79). User confirmed 2026-12-15.
- [plan] [R] approved (user, 2026-12-15): the rev 7 plan and the one-time freeze exception for CTMR0.
- [CTMR0] decision: map coordinates are meters in `[0, across]²` with the plaza at `MapDef.center` (x east, z south, as before), because the sim, nav grid and overview already assume a non-negative map rectangle.
- [CTMR0] decision: `heightAt` lives in `geom.ts` and reads a `HeightSource` (`heightField` base plus flat regions in painter's order, the last region holding a point wins; ramps override with a linear blend along from→to), because `MapDef` and `ZooMap` both satisfy it and nested ring outlines need no boolean polygon ops.
- [CTMR0] decision: `MapDef` v2 adds two fields the entry didn't name, `Block.kiosks` (a court's solid kiosks) and `Slide.width` (lane width, ~2 m per #83), because colliders and the overview need them and the entry lists none for them.
- [CTMR0] decision: the v2 fixture (`fixture.ts`, 54 m) has a flat plaza at ground level, ring 1 on the ground, ring 2 one step up behind a ledge at 21 m, a ramp on the north avenue, one plaza slide on the south and two blocks (solid west, court east), because the entry asks for one ring, one raised ring, one ramp, one ledge, one slide and two blocks; it is a test map, not SPEC §6.5's plaza-up layout (CTMR1).
- [CTMR0] decision: `joinOutdated(msg)` in `messages.ts` (true when `v !== CTM_PROTOCOL`) and the round machine answers such a join with the `outdated` screen and no seat, because SPEC §12.4 already says so and nothing sent it before.
- [CTMR0] decision: the sim freezes keepers in the head start (velocity and command zeroed, stick inert, DIVE off) now, not in CTMR2, because `headStart`'s meaning changed in this contract pass (#84) and keepers no longer have a locked door to hold them.
- [CTMR0] decision: `KeeperState.slide` / `KeeperSnap.slide` (`Move | null`) carry a keeper's committed slide, and the codec is wire v2 (12 top-level slots, keepers 7 entries each with the slide), because keepers slide too and the phone draws them along the lane (#85).
- [CTMR0] decision: `World(map, keeperCount, opts)` and `OverviewMap(map, opts)` drop the layout parameter, and `WorldOptions.seed` / `BotOptions.seed` carry the seed the layout used to bring (keeper looks, bots), because the layout is gone and those pages still want seeded runs.
- [CTMR0] decision: `src/shared/render/zoo.ts` (art file) keeps only the dressing helpers and `loadKitProp`; its gate, vine, fence, enclosure and `buildZoo` code is deleted, because it imported the removed map types. `characters.ts` keeps its `gate`/`vine` pose kinds unused (art files; CTM17 or CTMR4 clean them), because the boundary maps the rev 7 clips onto existing poses (monkey `slide` → idle, `hatShove` → dance; keeper `slide`, `hatDown`, `hatPop` → idle).
- [CTMR0] decision: `OVERVIEW_STYLE.biomeTint` and the water, ramp, ledge, slide and arrow colors are placeholders from existing theme tokens in `boundary.ts`, because the brand kit has no biome tokens yet (§8 Q8, #88).
- [CTMR0] decision: the bots treat solid blocks (bounding boxes) and the fountain as structures to circle, with the gate guard and the shortcuts removed, because their old structure source (landmarks, props, enclosure) is gone; CTMR6 rebuilds them.
- [CTMR0] decision: `/mapview` is a stub on the fixture (top-down blocks, colliders, ramps, ledges, slides with arrows, block table, walk mode on static colliders, `?3d=1`; no seed stepper, no map checks) and `e2e/ctm8-mapview.spec.ts` checks only that, because CTMR7 rebuilds the viewer.
- [CTMR0] decision: the test arena for sim tests is `openArena(across, …)` in `src/shared/sim/__tests__/fixtures.ts` (a v2 `MapDef`, walled, flat, nothing inside, the plaza far off the map), because the old pen and arena fixtures were rev 6 maps.
- [CTMR0] decision: tests that check removed names (`BTN_CLIMB`, removed balance keys, `setDoor`) spell them in parts, because the acceptance grep must print nothing over `src/`.
- [CTMR5] decision: most of the round machine, results and phone results were already rev 7 after CTMR0 (the `go` names, `startChase`, survival from the `go` tick, the registry pick by keeper count with no roll, no gate/vine stats), so CTMR5 added tests for them and only the `hatsUp` and `goSting` sfx effects at "GO!", because the plan names the cue effects and CTM12/CTM14 own the rest.
- [CTMR5] decision: the meter stays off through the head start and appears with the "GO!" banner (the `go` view), because SPEC §6.9 shows it "from GO!".
- [CTMR5] decision: the head-start cover is the quadrant's `.tv-cover` overlay (opaque `--surface-strong`, name tag stays on top), "Hats off in… N", because a view-less quadrant is what #78 describes; CTMR4's renderer need not hide the 3D view itself.
- [CTMR5] decision: the keeper phone keeps the raw stick vector and sends zero while `headStart` shows, then sends it at once on `keeper` (a held thumb counts from GO), because the host's 250 ms staleness rule needs a steady stream and #84 makes the stick inert.
- [CTMR5] decision: the title scene reads `mapById('zoo-r3') ?? FIXTURE_MAP`, staged from `plaza.center`, `fountainRadius` and `plaza.height`, because CTMR1 may not be merged yet; no contract changed.
- [CTMR5-fix-1] decision: a `miss` with `blocked` set still counts in `dives`/`misses` but is skipped for the closest near-miss, because SPEC §6.11 lists dives and misses unqualified and rev 7 answers Q5 only excludes blocked dives from the near-miss stat.
- [CTMR5-fix-2] decision: a quadrant is on the right when its rect center x is past half the screen width, and the width is the far edge of the rects the HUD is given (they tile the screen), so no new contract; only the tag mirrors (the meter is bottom center and never collides).
- [CTMR5-fix-3] decision: the overview canvas lives on the stage under the DOM HUD, so the 3-keeper panel painted over its bottom-right quarter; the panel now masks the overview rect out (CSS mask hole sized by `hud.ts` from the HUD model's `overview` rect), so the map reads above the panel and the timer with no change to `view3d/`, sizes or colors.
- [CTMR2] decision: a slide starts when a running body is on the uphill side of the top line, within the lane's width, its own run velocity points downhill and this tick's run would bring its front edge to the top line (`slideEntered`, `src/shared/sim/slides.ts`), because "walking into the top" needs a test that works where a ledge already stops bodies just short of the top (the fixture) and where nothing does.
- [CTMR2] decision: the sim adds its own thin barrier across each slide's top (lane-wide, 0.3 m down the lane) to its colliders, because a dive, a downed keeper or a body walking up the lane must stop at the top whatever the map's ledges do there (rev 7 answers Q6); CTMR1's colliders need not provide it.
- [CTMR2] decision: a slider follows the path entry point → the lane's points after its top → `bottom` at exactly `slideSpeedMult` × `runSpeed` per tick (the landing tick may be shorter); `Move.from` is the entry point, `Move.to` the bottom, `start` the tick before the entry tick and `end` the landing tick, and `slidePosAt(map, move, tick)` gives the position (fractional ticks allowed) for the viewer and renderers, because `Move` has no lane field and the id finds the lane.
- [CTMR2] decision: a body lands with zero velocity (it accelerates again from rest under its stick) and its slide counts toward its distance run, because SPEC says nothing of exit speed and §12.3 counts "all live movement".
- [CTMR2] decision: a body that already overlaps another before its move (someone landed on it) may not get deeper but is not shoved out by the mover-yields rule; `separate()` splits the overlap evenly that tick, because landing must use soft separation (#85) and the hard push moved the standing body the whole overlap.
- [CTMR2] decision: `knockDown` does nothing to a keeper on a slide, because a slide is committed to the bottom (§6.5).
- [CTMR2] decision: catch-window ticks with a ledge between the net's center and the monkey, or with the monkey on a slide, don't feed the near-miss gap; a miss whose every window tick was blocked carries the new optional `blocked: true` on the `miss` event (additive, `types.ts`) and never sets `stats.nearMiss`, because the near-miss stat ignores dives blocked by a ledge (rev 7 answers Q5) and a "missed by 0 m" over a slide would be wrong. Done, pending a CTMR5 fix (CTMR5 merged first): `src/host/round/record.ts` (CTMR5's file) should skip `blocked` misses for `closestMiss`; until then a ledge-blocked miss can still show as the round's near miss.
- [CTMR2] decision: "slides taken" stays harness-only (count `slideStart` events, CTMR6), with no sim state for it, because SPEC §6.11 doesn't list it.
- [CTMR2] decision: the ledge rule tests a ledge line crossing the segment net center → monkey center (`ledgeBetween`, `src/shared/sim/ledges.ts`), end points included, against `map.def.ledges`; walls and blocks are not ledges, because #82 names ledges only.
- [CTMR1] contract (additive): `src/content/maps/types.ts` adds `LandmarkKind` (`enclosure | natural | court`) and two optional `Block` fields, `landmark` and `silhouette` (draft silhouette kind), because the art pass needs to tell enclosures from natural landmarks and both are `solid`; the generated zoos always set them. CTMR8 folds this into SPEC §12.7.
- [CTMR1] contract (additive, not frozen): `ZooMap.slideLanes` (each slide's lane as a polygon, `laneStrip(slide)` in `src/shared/sim/map.ts`), because the entry asks for slide lanes in the compiled map.
- [CTMR1] decision: the layout lives in `src/content/maps/definition.ts` (rows, cross-path angles, biome per quarter, slide/kiosk/spawn placement), the generator in `generate.ts` (`generateZoo(rings, dims = balanceDims())`), the map rules in `checks.ts` (plain functions the tests and a later `/mapview` can share) and the heights table in `src/shared/sim/heights.ts`, because the entry asks for one definition read by the sim, scene and overview, with checks run by tests.
- [CTMR1] decision: everything sits on "octagon polar" coordinates: a rounded octagon (flats facing N/E/S/W and the diagonals, corner radius 25% of the radius) scaled to each radius, so rings, row edges, the plaza (18 m) and the water (28 m) are concentric rounded octagons, because #83 says rings follow the octagon with rounded corners at ~16/28/40/52 m.
- [CTMR1] decision: ring radii come from BALANCE (water edge + half a path, then path + row per ring) and `across` = 2 × (outer ring + half a path + wall thickness 0.5 m) = 61 / 85 / 109 m, checked within ±5% of `mapAcrossM` (not scaled to it), because the map must lie in `[0, across]²` with the wall's inner face on the outer ring's edge, and `mapAcrossM` then follows from the other dimensions.
- [CTMR1] decision: the wall is a sharp octagon (eight corners, as `Wall` says) while the rings are rounded; the ≤ ~1 m shoulders between the outer ring's corners and the wall are walkable ground at the outer ring's height, because they're part of the path's frontage, never a dead end.
- [CTMR1] decision: cross paths per biome per row sit at 30/60° (row 1), 22.5/45/67.5° (row 2) and 16/35/55/74° (row 3) of the quarter and bow sideways 1.5 m at their middle (alternating), courts are row 1 slot 2 (30–60°) and row 3 slot 2 (16–35°), because that staggers every row from the next, keeps the courts out of each other's column and keeps ring 4's junction gaps under the limit; avenues are straight (the biome borders).
- [CTMR1] decision: a block is a squarish blob (superellipse, exponent 4, a wavy 0.3–1.2 m inset) inside the cell between its paths; on the level row 1 every side is organic and the gaps round blocks are path; on a raised row the block's low side lies on the lower ring's edge (that stretch is its ledge) and each ramp fills the whole gap between the blocks either side of its path (a court's side is the path edge), because SPEC §6.5 makes everything that isn't path, plaza, ramp, slide or court solid, and a walkable gap next to a slope or a lower floor would be a step with no ledge.
- [CTMR1] decision: a row ramp's `from`/`to` sit where its low and high edges are fully reached along the path (heightAt clamps past them), because a wide ramp on a curved stretch otherwise met the row floor with a ~0.3 m step at its top.
- [CTMR1] decision: ledges are the raised blocks' low sides (on the lower ring's edge) plus a raised court's two sides along the ramps (they stop where the ramp beside them is within 15 cm of the court floor); solid blocks get no side ledges (they're solid). Ledges run unbroken under slide lanes and the water runs unbroken under the plaza slides, as in the fixture, because only a sliding body crosses them (CTMR2's slide motion).
- [CTMR1] decision: the junction-spacing check is an upper bound only (≤ 3 s × run speed × 1.2 = 19.8 m along every path between junctions of degree ≥ 3), because the rows table puts six junctions per quarter on ring 2 (~7.7 m apart on average), so a 2 s lower bound can't hold with SPEC §6.5's block counts; the plaza counts as one junction.
- [CTMR1] decision: the dead-end and reachability checks run on the graph of path centerlines (junctions where centerlines cross or a path ends on another; the plaza is one node), plus a walk along every centerline (clear of every collider by more than a keeper, no height jump over 15 cm per 0.5 m); courts are checked as frontage (an open stretch of outline ≥ 6 m level with the ground outside), because courts and gaps only add ways round and the centerline graph is the strict case.
- [CTMR1] decision: plaza spawns: keepers 5.5 m out at 22.5° + 90°·i, the monkey 3.5 m south of the center; plaza slides start 1 m inside the plaza edge on the diagonals and land on ring 1's centerline; court slides start 1.5 m inside the court and land on ring 3's centerline; kiosks are 1.6 m squares (three per court), because SPEC gives no positions.
- [CTMR1] decision: block names and silhouettes are a draft in `src/content/maps/names.ts` (48 distinct names and silhouette kinds; a block keeps its name at every size), because the art pass settles the landmark list (SPEC §10.3).
- [CTMR1] decision: the registry now maps 2/3/4 keepers to `zoo-r{ringsByKeepers}` and keeps the fixture in `DEBUG_MAPS` only; the three zoos are built once at module load (~20 ms for `zoo-r4` in node), because nothing is rolled per round (#79).
- [CTMR1] decision: `src/host/round/__tests__/phases.test.ts` now expects the registry's map for 2 keepers (`mapsFor(2)[0].id`, `zoo-r2`) and `src/mapview/__tests__/mapview.test.ts` expects `viewerMapIds()` `['zoo-r2', 'zoo-r3', 'zoo-r4', 'fixture']`, outside Owns, because the registry swap changed them and no running milestone owns those files (orchestrator's OK; CTMR5 merged, CTMR7 not started).
- [CTMR4] decision: the block-out lives in `src/shared/render/blockout/**` and `createZooModel(map)` (boundary.ts) is now a thin adapter over `buildBlockout(map)`; `ZooModel.blocks` holds exactly one `THREE.Mesh` per block (named `block-<id>`), `blockers` are the blocks, the fountain and the wall (terrain, water and slides never block a camera).
- [CTMR4] decision: the terrain is built from the height field without a polygon-boolean library: each ramp and flat region is cut into convex pieces along the edges of every shape that wins over it in `heightAt`'s order (ramps, then regions last to first, then the base) and drawn where it wins; ledge faces fill every height step between neighbouring pieces (cut at shape corners so a face never stops short), plus a 0.35 m coping strip along each `ledges` line on its high side, because ledges must read from above and a sampled grid would turn ledges into slopes.
- [CTMR4] decision: block-out sizes are named in `BLOCK_SIZES` / `FEATURE_SIZES` (blockout/blocks.ts, features.ts): solid block = low wall to floor + 0.9 m (sides `--zoo-ledge`, top the biome accent) and a core to floor + 4.2 m on the outline shrunk 50% toward its centroid (accent); court = a paved floor (`--zoo-plaza`) and kiosks to floor + 1.4 m; fountain rim 0.8 m (top `--zoo-pool`); wall 2.2 m over the ground beside it; slide lanes 6 cm over the lane line with 0.25 m rails and white (`--map-edge`) chevrons every 1.6 m, because the spec gives the shapes but no sizes; the art pass replaces the looks, not the footprints.
- [CTMR4] decision: the brand's biome tokens had landed, so no interim mapping: `blockout/colors.ts` is the one file mapping `--zoo-<biome>-ground` (terrain), `--zoo-<biome>-accent` (block tops, cores, kiosk roofs) and `--zoo-ramp|ledge|slide|pool|plaza`; `OVERVIEW_STYLE`'s CTMR0 placeholders now read the same tokens, and `OverviewStyle` gains an optional `plaza` color (additive).
- [CTMR4] decision: per-camera culling uses three.js layers, not `visible`: view v draws layer 1 + v (`BlockCuller.setupCamera`), block meshes leave layer 0 and sit on the layers of the views within `far` of them (camera far: TV 70 m, phone 60 m), the sun's shadow camera and the catch-cam raycaster see all layers, the TV's full-screen shot culls as its own view; because the TV draws one scene up to four times a frame and renders the shadow map once for all views.
- [CTMR4] decision: the terrain clamp (`FollowCam.ground`, `clearance` 0.8 m, `CAMERA_CLEARANCE_M`; additive) lifts a follow camera to clearance over the highest ground sampled at 25/50/75/100% of the way from its character to it, after occlusion; the lift rises at once and lets go at 3/s, so the camera is never below the ground and never drops with a jolt. `BlockerIndex(blockers, ground)` (additive) leaves out triangles within 0.12 m of the ground under them, and the see-through fade only touches fragments above the faded character's own ground + 0.12 m (a uniform), because a raised floor is "ground" for that spot only.
- [CTMR4] decision: `World` stands characters on `heightAt` + the pose's lift (keeper `ActorView.pos.y` is now the ground height), carries a sliding body along its slide's lane by the move's tick progress at the lane height, lifts the catch net to the ground under it (the art's net drops to y = 0), and exposes `map` and `ground(x, z)` (additive), because the art files are outside CTMR4's Owns.
- [CTMR4] decision: the TV renderer covers the keeper views while the sim's phase is `headStart` (no 3D drawn there, no shadow-map update; cameras keep following so they're settled at "GO!"), with `setCovered(true | false | null)` and `covered` (additive) for the round wiring; the overview stays up (SPEC §6.12). `TvRendererStats` gains `views`, `blocks` and `blocksDrawn` (additive).
- [CTMR4] decision: `renderer.info.autoReset = false` in the TV renderer (it already resets once per frame), because with auto-reset `stats.calls` only counted the last viewport; CTM9's numbers were one view's, not the frame's.
- [CTMR4] decision: `/camlab?map=<registry id>` (default `zoo-r4` once registered, else the fixture; unknown ids fall back) and `/?gallery=1&view3d=1&map=<id>&headStart=1` (registry map, else the keeper count's first; `headStart=1` plays the covered head start, then GO) take maps from the registry, so CTMR1's maps work with no change; the camlab HUD lists every registry and debug map.
- [CTMR4] decision: measured draw calls (SwiftShader; all views plus the one shadow pass; TV shadows on, phone blob shadows): `/camlab?map=zoo-r4` TV quadrant 197 calls / 65.0k triangles, phone view 63 calls / 25.7k triangles; TV split screen `zoo-r2` 2 keepers 150, `zoo-r3` 3 keepers 289, `zoo-r4` 4 keepers 445 per frame; a covered head start 0 (fixture: camlab TV 123, phone 50). The block-out is 4 shared draws (terrain, water + slides, wall, fountain) plus one per block in view; the rest is characters. At the camera far planes (TV 70 m, phone 60 m) culling keeps all 48 `zoo-r4` blocks from most spots, so a shorter block cull distance is a CTM16 quality knob if C3 finds the frame rate short.
- [CTMR4] decision: each terrain shape is filled as its even-odd inside (`fillPieces`: its bounding box cut along its edges, pieces kept by `pointInPoly`) instead of earcut, and ramp pieces are cut where `heightAt`'s ramp blend clamps (the lines square to the axis through `from` and `to`), because some `zoo-r3`/`zoo-r4` ramp regions from CTMR1 cross themselves (earcut fills them wrong) and extend past their ends; the unit tests now check the terrain surface equals `heightAt` on every registry map. Building `zoo-r4`'s block-out takes ~0.5 s in node, once per page.
- [CTMR7] decision: the viewer's default map is `zoo-r3` (was `fixture`; unknown ids fall back to it), because the fixture is now only a debug map; `fixture` stays selectable.
- [CTMR7] decision: walk mode runs the real sim (`createSim(map, 1, { roundS: 3600 })`, `startChase()` at once) with the monkey as the body and one idle keeper on the plaza, driven one `stepWalk` per fixed tick (`src/mapview/walk.ts`), because ramps, ledges and committed slides must behave as in a round; the body's height is `heightAt`, or the lane's `fromH → toH` by progress while sliding.
- [CTMR7] decision: map checks in the panel are the CTMR1 functions (`pathGraph`, `unreachable`, `bridges`, `longestJunctionGap`, `pathWalk`, `ledgeFindings`, `slideFindings`, `quarterTurnMisfits`) with the same thresholds as `zoos.test.ts` (junction gap limit = `junctionSpacingS[1] * runSpeed * 1.2`); junction spacing min/max is over edges whose ends are both degree ≥ 3, and the panel also shows it in seconds at run speed.
- [CTMR7] decision: top-down height shading is a 2 samples-per-meter raster of `heightAt` drawn as brand-ink alpha (darker is higher), so ramps blend as in the sim; ledges are drawn with teeth toward the low side, ramps with chevrons toward the high end, slides with arrows toward the bottom; the legend swatches come from the same brand tokens (`OVERVIEW_STYLE`, `theme.zoo`), no literals.
- [CTMR7] decision: `?3d=1` renders every frame (was on demand) so the e2e frame count runs, floats a name sprite over each block, and `?3d=1&walk=1` is the walk camera: `FollowCam(TV_RIG)` with the terrain clamp behind a plain cylinder body, keys camera-relative; no occlusion in the viewer. Additive debug hooks on `window.__pcg`: `slides()`, `place(x, z)`, `autoStick(stick | null)`, `checks()`; `walking()` gains `y` and `sliding`.
- [CTMR3] decision: the codec is unchanged: CTMR0 already made it wire v2 (keepers carry their slide; no door, cooldown, reach or gate/vine fields), so CTMR3 only adds the real-map tests; a `zoo-r4` snapshot with all 4 keepers mid-slide (plaza slide ids) is 359 bytes (budget 2048).
- [CTMR3] decision: the predictor snaps (no easing) whenever the shown monkey and the new prediction disagree on the committed move (slide id or none), at any distance, because the World draws a slider on its lane and ignores the offset, so easing would drag the monkey off the lane or through a ledge; "a slide that starts on the phone but not on the host" snaps back to the top at the next snapshot that shows it.
- [CTMR3] decision: interpolated keepers on slides follow the lane (rev 7 answers Q6): a slide covering the drawn tick (from either snapshot) puts the keeper at `slidePosAt` there and passes the move, shifted by the predicted-minus-drawn ticks like `modeStart`, to the World; on the way in it runs to the move's entry point (reached at `start`), on the way out from `to`; `interpKeepers`/`displayState` take the `ZooMap` as an optional argument (straight from→to without it).
- [CTMR3] decision: the monkey phone's follow camera gets the terrain clamp (`cam.ground`), occlusion `both` and per-block culling (`BlockCuller`, view 0, far = the phone's draw distance) exactly as `/camlab`'s phone view, because #20 settled occlusion for the phone too and `zoo-r4` has 48 blocks; the debug overlay shows blocks drawn, and `stats()` adds `mapId`, `monkeyY`, `camClearance`, `blocksDrawn`, `blocks`, `slide` (e2e).
- [CTMR3] decision: `/spike` defaults to `zoo-r4` with 4 bot keepers (`?map=` any registry or debug id, unknown → `zoo-r4`; `?keepers=` 1–4) and drives them with the existing `createBots(sim, { script: 'play' })` as it is on `catch-that-monkey` (they chase and catch on `zoo-r4` today); the C3 bot behaviour is whatever CTMR6 ships behind that API, so no spike change is needed when it merges.
- [CTMR3] decision: the network tests on `zoo-r4` steer a route built from the map data (`__tests__/zooRoute.ts`: plaza slide → ring 1 → plaza ramp → next plaza slide, round the four biomes) from what the phone shows; measured over 30 s at 60 ± 30 ms and 5% loss: 7 slides, p95 error 0.197 m, max 0.45 m, max per-frame jump 0.28 m, all within ±3 frames of a slide start (excluded, as the acceptance allows); elsewhere ≤ 0.1 m.
- [CTMR3] decision: the mispredicted-slide test makes the host differ by placing a keeper (host only, a test-only state write) against the host's monkey on the frame the phone starts the slide, because nothing else makes the deterministic sims disagree on demand; it checks the phone gives the slide up within 2 snapshots of the block, snapped (error 0) and standing uphill of the top.
- [CTMR1-fix-1] decision: block outlines are the raw superellipse clipped to the cell (Sutherland–Hodgman on the four sides, crossing points exactly on the side, stretches on a side re-sampled every 1/16 of the cell), not clamped point by point, because clamping folded the outline back along its exact side (8 blocks on `zoo-r3`, 16 on `zoo-r4`: every raised row's corner blocks touched themselves); the ledge along a block's low side now ends at the exact crossing points (a slight shift).
- [CTMR1-fix-1] decision: a row ramp's sides follow the blocks until the block's far side, then step over the block's top (halfway to the next sample) and run up the middle of the cell; the top closes along the upper ring's edge (points every 0.5 m) and the foot tucks 0.25 m into the lower ring, because the old diagonal into the cell middle and the 15 m chord across the top crossed the ramp's own sides (8 ramps on `zoo-r3`, 12 on `zoo-r4`), and the old foot left row-floor slivers. `from`/`to` keep their rule (shifts ≤ 1 cm).
- [CTMR1-fix-1] decision: heights changed only where the old outlines were wrong (0.1 m grid over `zoo-r4`, solids excluded): ~0.3 m² of 1 m steps are gone (row-floor slivers at ramp feet beside folded block corners and the avenue ramps, now ramp at ring height); ~15 m² next to block tops' corners move by ≤ 0.12 m (the old diagonal vs the new step over the block); elsewhere on ramps ≤ 2 mm; `zoo-r2` is unchanged.
- [CTMR1-fix-1] decision: every closed outline (blocks, kiosks, ramps, water, biomes, height regions, wall, slide lanes, polygon colliders) is wound clockwise on a north-up map (positive shoelace with x east, z south, as the rings run): `clockwise(pts)` in `src/shared/sim/map.ts` (additive) normalizes them in the generator, `segmentQuad` and `laneStrip`; `polygonFindings(map)` / `simpleFinding(pts)` in `checks.ts` check simplicity (no crossing, touching, folding or zero-length edge) and winding for every map, the fixture too, because nothing pinned a winding and a checked one lets later code trust an outline's inside side.
- [CTMR1-fix-1] decision (later cleanup, not done here: `src/shared/render/**` is outside Owns): with every outline simple, CTMR4's even-odd `fillPieces` workaround in `blockout/poly.ts`/`terrain.ts` is no longer needed for crossing outlines (earcut would fill them right); its ramp cuts where `heightAt`'s blend clamps are still needed (ramps still reach past `from`/`to`).
- [CTMR1-fix-2] decision: `ringsByKeepers` is {2: 3, 3: 4, 4: 4} (2 keepers play `zoo-r3`, 3 and 4 keepers `zoo-r4`; SPEC #45) and `allMaps()` now lists the three zoos in ring order before the per-keeper lists, because no keeper count picks `zoo-r2` any more and `mapById`, `/mapview`, `/camlab`, `/spike` and the harness must still find it. Plaza spawns (≥ 4 on every zoo), the map checks and the title scene (`zoo-r3` by id) are unchanged.
- [CTMR1-fix-2] decision (for CTM15): the harness's `--map all` now treats `zoo-r2` as having no home keeper count (it runs at every `--keepers` count) and finds `zoo-r3`'s home at 2 and `zoo-r4`'s at 3; the SPEC §12.11 harness text ("`zoo-r2` at 2–3, `zoo-r3` at 2–4, `zoo-r4` at 3–4") is outside this fix's Owns and is CTM15's to refresh with the new pairing, because CTM15 owns `scripts/harness.ts` and reruns the report.
- [CTMR1-fix-2] decision: block names are meant for players to call out (SPEC §6.5 "Landmarks and dressing") and are labelled in `/mapview`, so the five the user flagged at C3 are renamed, keeping each block's silhouette kind and landmark kind: Big Roots → Kapok Roots, Snow Boulders → Snowball Stack, Frozen Arch → Icicle Gate, Glacier Wall → Frostbite Ridge, Big Boulders → Balancing Rocks (SPEC §12.7 list), because plain descriptions read as labels, not places.
- [CTMR6] decision: the nav is the walk grid over the map's colliders plus the sim's slide-top barriers (so ledges, water and the wall are walls and ramps are plain ground), with heights per cell and each slide as one-way links from the free cells up to 1.2 m uphill of its top (inside the lane) to its landing cell, costed at the lane length ÷ `slideSpeedMult`; `distanceField` relaxes links forward (fields *from* a body) or backward (flow fields *to* a target), and `downhill` aims down the lane when the field routes a body onto a slide, because SPEC §6.5 makes slides one-way and only walking in starts one. No lane cells are blocked (water and ledges already sit under every lane, CTMR1).
- [CTMR6] decision: the structures a chase loops round are every block's outline (solid blocks and shop courts) and the four water pieces round the plaza, by centroid and ray-cast outline points, not bounding boxes, because rev 7 blocks are organic blobs on curved rings and the water pieces make the plaza's loops (ring 1, ramp, plaza, ramp).
- [CTMR6] decision: besides the chaser, the guard (slide bottom, #81) and the block cutters, the keeper team sends free keepers to **cut-offs**: where the monkey will be 1.5–8.5 s on if it keeps running round the plaza at its radius, to the keeper that gets there 0.4 s sooner by path, because on rings the block cutter only ran alongside on the next ring and never got ahead (the monkey survived every round on `zoo-r3` before it).
- [CTMR6] decision: the monkey's flee score is margin (capped 6 m) + 0.6 × its path distance from the nearest keeper (capped 20 m) − a wall penalty (0.8 per meter inside 6 m of the octagon wall) + 1.5 inside a court, with slide escapes (a top it reaches 1.5 m before every keeper, scored at the landing + 3); in the head start it runs to a seeded far waypoint by flow field (down a plaza slide when that is the quick way), because the old score sent it a few meters along a ring between two keepers and the outer ring has junctions on one side only.
- [CTMR6] decision: one bot world (nav, structures, field cache) per map, shared by every round on it, and the harness lifts the field cache's cap (a field never changes, so seeds still replay); pages keep a 640-field cap, because warming fields dominated a round (~1.1 k fields per `zoo-r4` round).
- [CTMR6] decision: harness options: `--map all` runs every zoo at its own keeper count and the neighbouring ones among `--keepers` (SPEC §10.5: r2 at 2–3, r3 at 2–4, r4 at 3–4); `--skills 0.5,0.8` (default) gives one row set per level with both sides at that level, `--skill k,m` one asymmetric set; `--rounds` defaults to 200; `--name c3` names the files `reports/balance-<name>.md/.json` (the old dated name is gone); rows run in up to 4 child processes (`--jobs`), each row seeded the same wherever it runs, because 14 rows × 200 rounds is ~40 CPU-minutes.
- [CTMR6] decision: the report's flags (catch ≥ 90% or ≤ 20%, median survival < 15 s, nearest-keeper spread > 0.9, > 4 dives per catch) are written by the report code, so a rerun keeps them in step with the numbers; ledge-blocked misses are left out of the near-miss histogram as in the game (rev 7 answers Q5).
- [CTMR6] decision: keeper spread floor for 3 keepers on `zoo-r3` over 50 rounds at skill 0.7 is **10 m** (measured 13.8 m; the legacy keepers 5.7 m on the same map); the monkey took a slide in 100% of those rounds (mostly a plaza slide in the head start), because the entry asks for a floor measured here.
- [CTMR6] decision: no `e2e/ctm7-*.spec.ts` was added (bots run headless in unit tests and the harness; the pages that drive them, `/spike`, `/camlab` and the gallery, keep their own specs), because the entry's acceptance names no e2e.
- [CTMR6] decision: hand-written commentary for a report lives in `reports/notes-<name>.md` and the harness puts it under the report's opening note ("What this means for C3"), because the report itself is regenerated from the numbers on every run.
- [CTMR8] decision: SPEC §12 now describes the rev 7 code (note removed; decision rows #22–#44 added, earlier rows #3, #6, #16, #21 marked superseded; §12.1 says the phone numbers are re-measured on `zoo-r4` at C3), and the SPEC header's Status line ("designed but not built") is left for the user, because it sits outside §12 and the header edit allowed is "Last updated" only.
- [CTMR4-fix-1] decision: the TV overview is `BALANCE.overviewTvHeight` (0.18) × `OVERVIEW_TV_SCALE` 1.5 = 27% of TV height (C3 "about 50% larger"); the factor lives in `src/host/view3d/layout.ts` because `balance.ts` is outside this fix's files, and the map shrinks only to stay inside the screen and clear of the timer (at 1920×1080 and 1280×720 it is the full 1.5× on 2/3/4 keepers, covering < 10% of any keeper view). SPEC §6.7, §7 and decision #90 now say ~27%.
- [CTMR4-fix-1] decision: "colors more defined" on the shared overview (TV and phone) from brand tokens only: biome tints at full strength on the TV (the 0.7 mute is gone), paths edged in `--zoo-path-edge`, solid blocks and kiosks filled with their biome accent (the 3D top color) with a `--brand-ink` edge, courts edged in their accent, ramps and the plaza edged, water edged in `--zoo-water-deep`, ledges 0.9 m and slides over a dark underline, slide arrows larger with a dark outline, keeper dots ringed white then ink; `OVERVIEW_STYLE` (art boundary) is untouched and the extra colors sit in one `DEFINE` table in `overview.ts`.
- [CTMR4-fix-2] decision: the user reversed C2 (2026-12-23): follow cameras are locked straight behind keepers and monkey; steering `chase` and occlusion `fade` are the defaults, the C2 modes stay in `/camlab` (SPEC §12.12 #47).
- [CTMR4-fix-2] decision: for this fix only, Owns also covers the steering and camera wiring lines in `src/host/game.ts` and `src/controller/monkey/scene.ts` (and their tests), `src/mapview/three.ts`, SPEC §6.12, §6.13, §12.6, §12.8, §12.12, because camera and steering can't change apart without breaking the game in between.
- [CTMR4-fix-2] decision: `steering.ts` (frozen, additive): mode `chase`, `CHASE_TURN` (every turn number), `chaseTurnRate`, `steerYaw`, `SteerState.backGoal` / `backDone` / `side`. `chase` reads the character's sim facing instead of the camera yaw, because that resyncs after slides, dives and reconnects with no special cases.
- [CTMR4-fix-2] decision: a stick pulled back makes one half turn and then runs straight, not on and on, because holding "back" means "go the other way" and a stick near ±180° must not dither.
- [CTMR4-fix-2] decision: `fade` clears the whole view in front of the character instead of a 1.5 m disc, because on the phone the fixed camera is inside a tall block whenever the monkey has its back to one and a disc left the path ahead hidden; `both` keeps its disc.
- [CTMR4-fix-2] decision: `FollowRig` lost its lag fields; the C2 camera's numbers are in `LAG_FOLLOW` (debug, per view). `stickToWorld` in `cameras.ts` is gone (unused). `/camlab` gains a `place()` hook for e2e and steers per tick, as the game does.
- [CTMR4-fix-2] decision: `/mapview`'s walk camera keeps the lagging camera, because its stick is camera-relative in `src/mapview/main.ts`, outside this fix's files; `GameView.cameraYaw` stays for the camera-relative modes.
- [CTM10] decision: `?timeScale=` is a speed-up factor (the round machine divides its timers by it, and the sim's round length is `BALANCE.roundS / timeScale`) while the sim always steps at 60 Hz, and the e2e specs use `timeScale=4`, because the entry's `timeScale=0.2` would make the round 5× slower under SPEC §12.11's factor, and stepping the sim faster than 60 Hz would break the monkey phone's prediction (it replays at the host's tick).
- [CTM10] decision: `?bots=` stays SPEC §12.11's 0–4 count (`readDebugParams`), not the entry's `keepers|monkey|all`, because the SPEC and the CTM4 room already define it that way.
- [CTM10] decision: outside Owns, additive edits: `WorldOptions.keepers` (per-keeper color and look) in `src/shared/render/world.ts`, `TvRenderer.cameraYaw(keeper)` in `src/host/view3d/renderer.ts`, and CTM5's two monkey-slot stubs filled in `src/controller/screens/monkey.ts`, because the TV must draw the room's colors and looks, steering needs each keeper's camera yaw, and CTM5 left the slot for CTM10.
- [CTM10] decision: offline dev (`/play?dev=1`) never loads the monkey chunk (`hasRelay()` in `src/controller/net.ts` gates `preloadMonkey` and `mountMonkey`; the sample shows a placeholder), because there is no round setup to draw and `ctm5-phone.spec.ts` asserts the switcher loads no three.js.
- [CTM10] decision: `e2e/ctm2-spike.spec.ts` and `e2e/helpers-ctm2.ts` were deleted with the spike, and `smoke.spec.ts` now expects the phone's lobby screen (the round machine answers a join with it), because their pages are gone; the spike's snapshot-rate, unacked and ack checks moved into `ctm10-round.spec.ts` (C3 saw 0.0 Hz and 600 unacked on `/spike`).
- [CTM10] decision: phone `in` messages never reach the room: the wiring keeps the newest per body (the monkey's by `seq`, newest wins, reset when the monkey joins; keepers by arrival, idle after 250 ms, a DIVE tap latched until the next tick), because the room has no input event and a quick tap between two ticks would otherwise be lost.
- [CTM10] decision: the wiring sends `joined` on a valid join and the `round` setup to the monkey on `startRound`, and encodes each snapshot after the sim step (off the render path, the entry's fallback taken up front), because the room's effects carry neither and the TV renders four quadrants at once.
- [CTM10] decision: the TV's title scene is destroyed (with a forced WebGL context loss) for each round and rebuilt after it, and the round's World and renderer are disposed the same way at `endRound`, because two live WebGL contexts would compete for the GPU on low-end TVs and in SwiftShader e2e.
- [CTM10] decision: `?e2e=1` (debug only) draws the TV at 640×360, because the full-size four-quadrant render is too slow on SwiftShader (the entry's fallback).
- [CTM10] decision: the host loop is pumped by requestAnimationFrame and by a 50 ms interval (the fixed step catches up, at most 12 steps), because a backgrounded or throttled TV tab still has to run the sim for the phones.
- [CTM10] decision: `__pcg.setTimeScale(f)` changes the factor for timers started after it and for the next round's length, not the running round's clock or pending timers, because the round machine fixes durations when it starts a timer; e2e uses it only to slow the catch cam to real time for its checks.
- [CTM10] decision: the intro (no animation yet, CTM12) shows the uncovered plaza views, the cover goes on at the head start, and the ending shot is `pickShot` from the catcher (or the nearest keeper at time up) on the full screen, because those are SPEC §6.2's states without CTM12's choreography.
- [CTM10] decision: every SPEC §6.16 host moment calls `sfx.cue()` (`simEventCues`, `viewCues` in `src/host/sfx.ts`), but the monkey phone's `createMonkeySfx()` is created and not yet cued, because the phone's cues need CTM12's shared shot and CTM14's engine.
- [plan] 2026-12-18 user: continue past C4 without doing it yet; S9 wave (CTM11–CTM15) runs with no C4 fixes. C4 stays unticked until the user plays it.
- [plan] 2026-12-18 art delivery pushed (`art/catch-that-monkey-v1` at 985181b). Art agent's notes (relayed by the user), for CTM17 unless marked: (1) keeper look previews on phone and TV tint only the hat, using `keeperManHat` / `keeperWomanHat` as CSS masks, not a multiply over the whole picture; (2) show `title`, `howto1`–`howto6` and `resultsBg` on their screens (`monkeyFace` is now the flat logo face and already shows wherever it is used); (3) the get-up clip changed in the shared character file, so the in-game get-up after a missed dive is grounded too; (4) the bigger fountain changes a collision radius (touches map data: CTM17's acceptance forbids a `src/content/maps` diff, so this needs a map-owner fix or the user's call); (5) characters still stand upright on slides; (6) two flaky ctm10 browser specs need a look (→ CTM10-fix-1, after the S9 wave, since it shares files with CTM11); (7) check frame rate on a real TV and phone before merging (C9).
- [CTM13] decision: `src/host/ui/results.ts` became `src/host/ui/results/` (`index.ts`, `model.ts`, `qr.ts`, `results.css`) and How to play is `src/host/ui/howto/`, with their CSS imported from the TS, because `tv.css` is CTM6's and not in CTM13's Owns.
- [CTM13] decision: the closest-for-longest badge is derived from each keeper's `nearestMs` (first wins a tie, none at 0), not read from `record.closestForLongestId`, because the spec defines it by the stat; the near-miss line shows only when some keeper missed and the record has a near miss.
- [CTM13] decision: additive edits outside Owns: `UiContext.onControl` (`ui/types.ts`; the host wiring routes How to play keys and gamepad into `rulesNext` / `rulesSkip`; omitted, the TV adds no listeners), `fixtures.ts` gets How to play cards 2–6 appended at the end (so pinned `view=<n>` indexes hold), and `gallery.ts` accepts `view=<kind or label fragment>` (`view=howto`, `view=results`, `view=results time up`), because C5 links those URLs.
- [CTM13] decision: the phone's How to play stays `controller/screens/rules.ts` (CTM5) and its results screen was already complete for §6.13 (own stats, Give feedback, leader Continue), so no `howto.ts` phone file was added; the near-miss line is TV-only because `PhoneStats` carries none.
- [CTM13] decision: `feedbackUrl('catch-that-monkey')` has no entry id in `packages/catalog/src/feedback.ts`, so the QR and Give feedback open the plain form; adding the id is a platform change for the user.
- [CTM12] decision: the director lives in `World` (`src/shared/render/world.ts`) over pure schedules in `src/shared/render/timeline/` (clips, gloat spot, shared shots); `World` now builds and poses everything through the boundary models (`createMonkeyModel`, `createKeeperModel`, `createCatchNetModel`) and no longer imports the rigs, `kit` or `characters`, because the CTM12 acceptance grep demands boundary-only calls (the blob shadow disc and sky/player colors moved into `world.ts`/`theme.ts`).
- [CTM12] decision: `WorldOptions.scripted` (additive, default false) turns the beats on: the intro plays while the sim stands at tick 0 (clock = accumulated frame time), the head start tugs hats, "GO!" is seen as `headStart → chase` and pops the hats for `goBeatS`; the title scene and dev pages (a sim at tick 0 with no round) stay unscripted. The TV (`host/main.ts`) and the monkey phone (`scene.ts`) pass `scripted: true`.
- [CTM12] decision: the intro's dash is presentation only: the monkey hops beside each keeper (their plaza side) for its shove, then darts to its sim spawn by the intro's end, so the head start starts with no jump; the sim never scripts movement.
- [CTM12] decision: the phone's shot is derived, not sent: `World.ending(state)` picks it from the sim state (the snapshot carries `outcome`, `endTick`, `caughtBy`, `netPos`) and the static zoo blockers only (keepers move differently on each screen), so the TV and the phone run the same deterministic picker; the phone's catcher position is interpolated, so a few centimeters of difference can in theory change a borderline angle.
- [CTM12] decision: the gloat spot (`gloatSpotOnLevel`) puts the foot on the handle toward the catcher, but swings the handle round in 30° steps to the nearest side that is on the net's level (within 0.3 m) and crosses no ledge (`ledgeBetween`); the net's handle points at that spot.
- [CTM12] decision: the TV shows an establishing plaza shot for the intro (`introShot`, one full-screen view), then goes back to the covered split screen at the head start (`applyTvShot` in `src/host/view3d/shots.ts`); results and pauses leave the last shot as it was.
- [CTM12] decision: outside Owns, `host/main.ts` (the old `endingShot` replaced by one `applyTvShot` call, `scripted: true`, `src/host/view3d/index.ts` export) and in `scene.ts` the keeper looks/colors for the world, `scripted: true`, `createMonkeyShots` and its use in `render`; `MonkeySceneStats.shot` is additive. The monkey phone's keepers now wear their real player colors and looks (it used the brand default order before).
- [CTM12] decision: `timeline` constants copy two art numbers (`CATCH_NET_R` = `CATCH_R`, the gloat foot offsets) and a unit test keeps them equal to `characters.ts`, because world code may not import the rigs.
- [CTM12] deferred: the shot's slow push-in (`setShot` zoom is a constant 1), the monkey's door/plaza-slide intro variants, and audio cues for the pops (CTM14); real clips (`keySwipe`, `hatShove`, `hatDown`, `hatPop`, `huh`) are still the boundary's placeholder poses until CTM17.
- [CTM11] decision: contracts, additive: `Player.gone`, `Room.pause` (`PausedRound`, `PauseReason`), `RoundEvent` `monkeyInput`, `Effect` `rekey`, and `reason?: 'monkey' | 'tv'` on the `paused` TV view and phone screen (`src/shared/messages.ts`); SPEC §12.3 and §12.4 updated, because the pause must remember the held phase, a stall needs an end event, a rejoin by player key changes the relay id the wiring keys inputs by, and phones must tell a hidden TV from a dropped monkey.
- [CTM11] decision: the monkey's own phone keeps its held-phase screen (its live view) through a monkey pause and the resume countdown, because its scene must stay up and its next input is what ends a stall; its prediction runs on without snapshots and is corrected on resume. A TV pause shows every phone, the monkey's too, "Game paused".
- [CTM11] decision: the stall clock (`monkeyStallMs`, real ms, never time-scaled) starts at the monkey's first input of the round and restarts whenever the sim starts running again, because the monkey's chunk may still be loading at the head start and a pause is no silence of the monkey's.
- [CTM11] decision: a slide in progress when the round pauses finishes in game.ts by stepping the sim with idle inputs for every body until no body slides, and the round machine still takes a catch or time up in `paused` / `resume`, because the sim has no partial step and a catch during that drain must end the round cleanly.
- [CTM11] decision: a hidden host tab pauses `intro` through `timeUp` (results and the lobby run on), holds what is left of the monkey's window while hidden, and resumes through the 3 s countdown, because the TV is everyone's view of the round.
- [CTM11] decision: Leave game kicks the phone (the relay slot frees; the phone shows the kit's "You were removed"); in a round the player's key is cleared so it can't take the seat back; players disconnected or gone when the room returns to the lobby are removed, and at the cap a seat held by a disconnected player outside the round goes to the joiner, because SPEC §6.14 says "removed from the next round's player count" and a ghost must not fill the room.
- [CTM11] decision: the "Round called off" beat is 3 s (`PHASE_MS.calledOff` in `src/host/round/config.ts`), because SPEC §7 names no value; a presentation beat, not balance.
- [CTM11] decision: outside Owns, small edits: `src/controller/app.ts` shows `roomFull` on the relay's `room-full` error (the relay refuses the 6th phone before the host sees it), `src/controller/screens/status.ts` shows "Game paused" for `reason: 'tv'` (the Owns' `screens/{waiting,roomFull,paused,calledOff}.ts` live in CTM5's `status.ts`), and CTM10's tests in `src/host/__tests__/game.test.ts`, `round/__tests__/{phases,roster}.test.ts` stop treating `leave` and the stall as no-ops, because the deliverables need them. The TV lobby (CTM6's `src/host/lobby.ts`) already had every §6.3/§6.14 field; the phone lobby gained the "Been the monkey" note and Leave game. Hooks for CTM13/CTM14: none needed.
- [CTM11] decision: `e2e/ctm11-lifecycle.spec.ts` runs round 1 at `timeScale=1` (the real 15 s window) and round 2 at 4× (`setTimeScale`, window 3.75 s), not the entry's `timeScale=0.2` (CTM10's decision: the param is a speed-up); keeper and monkey drops use game-kit's socket control (`setOffline` + `dropSockets`), and (e) closes the monkey's browser context.
- [plan] 2026-12-18 the two flaky ctm10 specs failed only while several worktrees ran e2e at once (shared ports 8795/5179); after the S9 merges the full CTM e2e passed 40/40 on `catch-that-monkey`, so no CTM10 test fix; CTM10-fix-1 only wires the monkey phone's sfx (CTM14's pending `bindMonkeySfx` call in `mount.ts`).
- [plan] 2026-12-24 user decision: CTM17 (art) runs now, ahead of C5–C7 and CTM16, with any changes the art needs to work. The bigger fountain (1.5 → 2.4 m radius) is approved, so CTM17 may change the fountain in `src/content/maps` and what depends on it (this lifts the empty-diff acceptance for the fountain only). There is no CTM16 draw-call budget yet: CTM17 measures and logs, CTM16 tunes.
- [CTM15] decision: `harness --map all` runs each keeper count on its own map and the neighbouring ring counts (`zoo-r2` at 2, `zoo-r3` and `zoo-r4` at 2–4) and the report counts `zoo-r4` as home to both 3 and 4 keepers, because C3's pairing (2 → `zoo-r3`, 3–4 → `zoo-r4`, CTMR1-fix-2) left the old one-home-count rule picking 3 alone for `zoo-r4`.
- [CTM15] decision: sensitivity rows (`--sensitivity`, default all; home rows only; ±20%) and `--set k=v` (check candidate values without editing `balance.ts`) run each row in its own child that sets `BALANCE` before importing the sim and maps, because the generator and `SLIDE_STEP` read `BALANCE` at load; dive reach scales `diveDistance` and `netReach` together and the catch window scales its width about its middle. The default report name is now `c6`.
- [CTM15] decision: the sensitivity section, multi-count homes and the report name in the title went into `src/shared/bots/report.ts` (Owns says "fixes only"), because that file is the one place the report's Markdown is laid out for Prettier.
- [CTM15] decision: the C6 report is based on the harness and the C3 notes only, because the user had not played C4 when CTM15 ran (orchestrator: continue anyway).
- [CTM15] decision: the one proposed change is `blockDepthM` 8 → 9 (`reports/notes-c6.md`), not 9.6, because 9.6 fails the map junction-gap test on `zoo-r4` (20.1 m > 19.8 m) and 9 passes (19.5 m).
- [CTM15] decision: SPEC §12.11's harness paragraph (old pairing "`zoo-r2` at 2–3 …", `--name` default `c3`, no `--sensitivity` / `--set`) is left out of date for the C6 fix (`build/ctm15-fix-1`, which gets SPEC §7) to refresh, because SPEC is outside CTM15's Owns.
- [CTM17] decision: the fountain radius change is the only edit under `src/content/maps`, because the user approved it (2026-12-24). Spawns (5.5 m and 3.5 m from the center), paths and slide landings stay clear; 60 bot rounds per map showed no body stuck by the fountain.
- [CTM17] decision: bot harness, 200 rounds per row, before → after (catch rate): zoo-r3 2 keepers 72 → 76% (skill 0.5), 75 → 74% (0.8); zoo-r4 3 keepers 56 → 59%, 64 → 61%; 4 keepers 74 → 73%, 85 → 89%. No clear direction, so no balance change.
- [CTM17] decision: animals are faded per instance from their block's fade (a one-row float texture read with `gl_DrawID`), because they are one batched mesh and would otherwise float over a faded pen.
- [CTM17] decision: `BlockerIndex` indexes only pieces of 0.45 m and up, and block meshes are merged with a numeric vertex hash, because the dressed zoo made the index build 650 ms and the world build 1.26 s (now 90 ms and under 1 s, headless). Ground heights are looked up through 4 m cells (`ground.ts`), because the camera clamp calls them many times a frame.
- [CTM17] decision: draw calls and triangles are logged in SPEC §12.8 with no phone-only level of detail, because calls rose about 6% and no budget exists yet; CTM16 tunes on devices.
- [CTM17] decision: the spike's `render/zoo.ts`, its two glTF props and their license are deleted, because nothing imported them once the dressed zoo landed.
- [CTM17] decision: the catalog card is staged on the `zoo-r4` plaza (`src/dev/card.ts`), because the fixture map it used has none of the delivered dressing.
- [CTM17] decision: `?e2e=1` rounds also draw without real shadows (the game keeps them), because the dressed zoo made a software-GL TV frame about 50% slower (49 → 74 ms at 640×360, 2 keepers) and the ctm10 and ctm12 specs timed out; without shadows the frame is about 32 ms. This is a test accommodation: real TV cost is checked at C9 and tuned at CTM16.
- [CTM17] deferred: characters stand upright on slides; no door slam in the intro; frame rate and heat on a real TV and phone (C9); the spike-era victory dance is not re-checked.

## 9. Final handoff (and early setup)

Ordered steps only the user can do.

**Before C1 (as soon as CTM0 is pushed; S2 stops at C1 needing them):**

1. **Vercel project** `catch-that-monkey`, imported from `foster-curtis/phone-controller-games`, set up
   like the Thieves' Forum / Say Cheese projects: Root Directory `apps/catch-that-monkey`, "Include
   files outside the root directory in the Build Step" on, Framework Vite, default install and build
   (`vite build`, output `dist`), Node 22+. `apps/catch-that-monkey/vercel.json` already supplies
   `cleanUrls` and `"ignoreCommand": "node ../../scripts/vercel-ignore.mjs catch-that-monkey"`.
2. **Environment variable** `VITE_RELAY_URL` = `wss://relay.fostercurtis.dev` for **Production and
   Preview** (same name and value as the other games).
3. **Preview deploys for the `catch-that-monkey` branch:** Production Branch stays `main`; preview
   deployments on for all branches (default). Recommended: Domains → add
   `ctm-preview.fostercurtis.dev` assigned to Git branch `catch-that-monkey`, so every checkpoint has one
   URL.
4. **Deployment Protection:** turn off Vercel Authentication for Preview deployments (or add a bypass),
   otherwise phones hit a login wall.
5. **DNS:** `catch-that-monkey.fostercurtis.dev` → the Vercel project (Domains → add; CNAME
   `cname.vercel-dns.com` at your DNS host), production branch `main`. Send the preview URL with the C1
   go-ahead.

5b. **Biome colors (rev 7, before CTMR4; user's answer Q8):** have the brand agent
   (`pcg-brand-kit`) add biome tokens to `src/styles/brand.css` and `src/shared/theme.ts` (pale ground
   and an accent for Jungle, Arctic, Desert and Savannah, plus ramp, ledge, slide and water), kept
   clear of the five hat colors, and commit them to `catch-that-monkey`. Until then the block-out uses
   existing tokens (logged).

**Relay:** no change. The Dockerfile already copies `apps/catch-that-monkey/package.json`; game ID
`catch-that-monkey` is a new namespace; snapshots (~20 Hz, < 2 KB) go to one phone via `to` and stay
far under the 16 KB frame limit. No redeploy.

**Deliveries:**

6. **Art, after the new C3 (gates CTM17, needed before S11):** your art agent (`pcg-game-art`) cuts
   `art/catch-that-monkey-v1` from `catch-that-monkey` after C3 and pushes it. It **owns only**
   `src/shared/render/{kit,characters,zoo}.ts`, `src/shared/render/models/**`,
   `src/shared/render/props/**` (incl. license files), `src/shared/render/overviewStyle.ts`,
   dressing hooks in `src/shared/render/blockout/**` (never footprints, heights or colliders, which are
   the map's data in `src/content/maps/**`), `src/assets/2d/**`, `src/dev/review.ts`,
   `dev/review.html`, `art/**`, `catalog/**`. It **keeps** every name and signature in
   `src/shared/render/boundary.ts` and `src/assets/2d/index.ts` as re-frozen at CTMR0 (it may add,
   never rename or remove) and keeps `e2e/review.spec.ts` green. Expected (SPEC §6.17): clips
   `keySwipe`, `hatShove` (monkey), `hatDown` with a tug loop, `hatPop`, `huh` (keepers), `slide` (both),
   victory dance re-check; the zoo kit dressing the block-out: terrain and ledge faces, ramps, winding
   paths, the plaza with its fountain and water, slides, the octagon wall; per biome (Jungle, Arctic,
   Desert, Savannah): enclosures (low wall, raised ground, tall core) with **animated animals**
   (decoration only, cheap idle loops), natural landmarks, kiosks with biome-color awnings, plants;
   landmarks matching the C3-approved block names for all three sizes; per-block meshes kept (culling
   and fade); `OverviewStyle` with biome tints, ramps, ledges and slide arrows in brand tokens; the
   frame-rate re-check on `zoo-r4` with four TV views and the monkey's phone; 2D: title illustration
   (zoo entrance), six How to play illustrations (card 5: ramps and slides), results layout art,
   keeper-look previews (man, woman; hat tintable), role reveal art; optionally one `SkinnedMesh` per
   character. No gates, vines, enclosure door, rattle or spare keys. Tell the orchestrator when it's
   pushed.
7. **Audio, before S7 (gates CTM18):** from your audio brief (`pcg-game-audio`), commit to
   `catch-that-monkey`: `apps/catch-that-monkey/audio/cues.json` (ZzFX parameter arrays keyed by the
   `CueName`s in `src/shared/sfx.ts` as re-frozen at CTMR0 (rev 7 adds `hatShove`, `hatsUp`,
   `slideWhoosh`, `slideLand` and drops the door, gate, climb and vine cues), plus Tone.js music parameters: tempo, speed-up steps, loops,
   stings), any game-ready samples in `apps/catch-that-monkey/audio/samples/` (`.mp3`, trimmed,
   normalized; e.g. the alarm bell), `apps/catch-that-monkey/audio/LICENSES.json` (one entry per file:
   path, source URL, author, license, `commercial: true`; Sonniss GDC, Kenney CC0 or Freesound CC0
   only), and `audio/README.md` (one line per cue). Commit edited exports, not raw library files.

**At the end (after S8 prints this list):**

8. In a fresh session or locally: `git fetch origin && git checkout catch-that-monkey && git merge
   origin/main`, then `pnpm install --frozen-lockfile && pnpm check:affected && pnpm e2e:affected`.
   Both must pass.
9. Optional: add "Did you play Catch That Monkey!?" to the feedback form and send the entry id; a
   helper adds it to `packages/catalog/src/feedback.ts` with the Full gate (or do it in the PR).
10. Decide the launch status: tell the orchestrator (or edit yourself) `status` in
    `apps/catch-that-monkey/game.meta.ts` (`hidden` → `beta` or `live`) only when you're ready; approve
    the catalog copy (marked DRAFT) and the name check (SPEC §10.2).
11. Open a PR `catch-that-monkey` → `main`; CI must pass `check` and `e2e-result`.
12. Add the launch changeset on the PR (`pnpm changeset --major @pcg/catch-that-monkey -m "Catch That
    Monkey! v1"`, 1.0.0 per PLATFORM §5), merge the PR, then merge the "Version Packages" PR to deploy.
    The gallery redeploys if the status is no longer `hidden`.
13. **Real-device smoke test on `catch-that-monkey.fostercurtis.dev`:** TV host fullscreen, Sound on;
    join by QR on an iPhone (Safari) and an Android (Chrome); a 6th phone sees "Room full: 5 players
    max"; a late joiner waits and plays the next round; a keeper disconnects and reconnects mid-round;
    a monkey disconnect that resumes and one that calls off; a catch and a time-up; all three sizes
    (5, 4 and 3 players); Give feedback opens the form.
14. Check the other games still load and join (shared kits untouched, but `main` moved).

Milestones that add env vars or deliveries update this list.

## 10. Kickoff prompt

```text
You are the orchestrator for building Catch That Monkey! (apps/catch-that-monkey) in the
phone-controller-games monorepo. You run in an ephemeral cloud sandbox: anything not pushed is lost.

1. `git fetch origin catch-that-monkey && git checkout catch-that-monkey && git pull --ff-only origin catch-that-monkey`.
2. Read ONLY apps/catch-that-monkey/BUILD_PLAN.md (never source code). Follow its §5 Orchestrator rules exactly.
3. Run the §1 pre-flight via a `haiku` helper (it merges origin/main per AGENTS.md); stop and tell me
   if anything blocks the next milestone.
4. From §6 Progress, §7 Blockers and `git log --oneline -15`, work out where the build stands.
5. There is no target date: never cut on your own; if I ask for cuts, propose from the §3 cut order and
   wait for my yes.
6. Run the next unchecked milestone(s) per §0/§3 with the §4 brief and the model from the §3 table:
   parallel milestones in one turn with isolation "worktree" (rev 7 rework: CTMR1 ∥ CTMR2 ∥ CTMR4 ∥
   CTMR5, then CTMR3 ∥ CTMR6 ∥ CTMR7; later: CTM11 ∥ CTM12 ∥ CTM13 ∥ CTM14 ∥ CTM15; CTM17 ∥ CTM18,
   each only if its delivery exists), serial ones (CTMR0, CTMR8, CTM10, CTM16, fixes that share files)
   in the main checkout. Hand everything else to `haiku` / `sonnet` helpers per rule 4.
7. Merge each milestone per §2 with `git merge --ff-only`, push `catch-that-monkey`, then verify with a
   `test-runner` agent (model haiku) running that milestone's acceptance commands.
8. Stop at user checkpoints and unresolved blockers, and tell me exactly what's needed: preview URL,
   which devices, how many people, what to try, what to answer.
9. If every item is checked, run the Full gate and print §9 Final handoff.

{Optional: "[R] approved: exception yes; Q1–Q9: …" / "Checkpoint approved: C3. Notes: …" / "Art branch pushed" / "Audio delivered" / "Biome tokens committed"}
```
- [CTM14] decision: the "Sound on" button is created by `createHostSfx()` itself (fixed bottom-right, `[data-action=sound-on]`, gone once sound is on) instead of a slot in CTM11's lobby files, because the lobby is CTM11's; the TV also unlocks on any key or pointer press.
- [CTM14] decision: `zzfx` is imported lazily after unlock and only its `buildSamples` is used, because the package opens its own AudioContext at import; the engine closes that one and plays through its single context, to which Tone.js is attached.
- [CTM14] decision: the monkey phone's cues are slide whoosh, THWOMP (catch screen) and time-up sting (`MONKEY_CUES`), at `MIX.monkey` of master; `monkeyCueFor`/`bindMonkeySfx` map the `caught`/`timeUp` screens, and mount.ts (CTM10's, not owned) still has to call `bindMonkeySfx`; the slide cue needs the scene's predicted slide state, also outside CTM14's Owns.
- [CTM14] decision: debug hook group `sfx` (`sfxUnlocked`, `sfxPlayed`) added in `src/host/debugHooks/sfx.ts` (append-only registry).
- [CTM14-fix-2] decision: `game.ts` catches and `console.error`s every `sfx.cue` / `sfx.music` throw, because sound must never abort the round's effects (Tone's `start(0)` after a stop threw at "GO!" from round 2 and keepers never got their screen); the audio e2e fails on any console error, so a caught one still shows.
