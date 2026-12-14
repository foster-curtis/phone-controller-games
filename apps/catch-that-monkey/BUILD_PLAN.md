# BUILD_PLAN: Catch That Monkey!

Orchestration plan for building `apps/catch-that-monkey/SPEC.md` (rev 5) v1. The orchestrator reads
**only this file**. Subagents read their milestone entry, §2, §4, §8 and the spec sections and files
the entry names (from CTM0 on, that includes SPEC §12 Technical design). Commands are POSIX sh, run
from the repo root. `SPEC §` = `apps/catch-that-monkey/SPEC.md`; `PLATFORM §` = `PLATFORM.md`;
`relay SPEC §` = `apps/relay/SPEC.md`. Paths without a prefix are under `apps/catch-that-monkey/`.

**No target date** (user, 2026-12-11). Risk first (the monkey's prediction on a real phone, cameras and
steering, bots), then a playable vertical slice, then growth to the full SPEC §8 scope. The §3 cut
order exists for when the user asks for cuts; the orchestrator never cuts on its own.

**Status: planned (2026-12-11).** Nothing built yet. The scaffold (PR #47) is on `main` and on
`catch-that-monkey`.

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
peel, vine icons, 2-player, 6+ players, more maps, richer intro). Every "v1 prep" hook in §9 is built;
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
| S3 | C1/C2 fixes → **CTM7 ∥ CTM8 ∥ CTM9** (worktrees) | **C3**: the three map layouts in the map viewer + landmark lists (then the art agent starts, §9 step 6) |
| S4 | C3 fixes → **CTM10** (main checkout) | **C4**: vertical slice, 3 people in a room (iOS + Android) |
| S5 | C4 fixes → **CTM11 ∥ CTM12 ∥ CTM13 ∥ CTM14 ∥ CTM15** (worktrees) | **C5**: How to play copy + results screen; **C6**: balance report + proposed §7 values |
| S6 | C5/C6 fixes (incl. approved §7 values) → **CTM16** (main checkout) | **C7**: full rounds, 5 players, all three maps, monkey disconnect + reconnect |
| S7 | C7 fixes → **CTM17 ∥ CTM18** (worktrees; each only if its delivery exists) | **C8**: audio mix on the TV speakers; **C9**: art integration on a TV |
| S8 | C8/C9 fixes → Full gate → print §9 Final handoff | Final handoff printed |

If a delivery is missing at S7, the other milestone runs, the missing one is logged as a Blocker and
its checkpoint waits for a later session. S2 is the widest wave (six worktrees); if a session runs out
of context, it ends after the merges with no checkpoint and the next session resumes the wave.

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
| Bots + harness exist (C6 fixes, CTM15 on) | `pnpm --filter @pcg/catch-that-monkey harness -- --help` exits 0 | CTM15, C6 fixes |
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
- **Append-only registries** (any milestone may append, never reorder or remove; on conflict keep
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
  art boundary (§3 Freeze points) only in CTM0 (adapters) and CTM17. Root files only in CTM0.
- **Versioning:** every milestone that changes shipped code commits a note:
  `pnpm changeset --minor @pcg/catch-that-monkey -m "<one line>"` for new features, `--patch` for fixes
  and tuning. Tests, e2e, Markdown, dev pages and scripts-only changes need none. `game.meta.ts`
  `status` stays `hidden` until the user says otherwise (§9). Never edit `version` or `CHANGELOG.md`.

## 3. Milestones

### Dependency graph

```
CTM0 [C0] ─┬─ CTM1 sim v2 ──────────────────┬─ CTM7 bots + harness ─┐
           ├─ CTM2 viewer + prediction [C1] ─┤                       │
           ├─ CTM3 cameras + steering [C2] ──┼─ CTM8 three maps [C3]─┼─ CTM10 slice [C4] ─┬─ CTM11 lifecycle ───┐
           ├─ CTM4 round machine ────────────┤                       │                    ├─ CTM12 intro+endings│
           ├─ CTM5 phone screens ────────────┼─ CTM9 split screen ───┘                    ├─ CTM13 results+HtP  ├[C5][C6]─ CTM16 hardening [C7] ─┬─ CTM17 art [C9] ─┐
           └─ CTM6 TV DOM UI ────────────────┘                                            ├─ CTM14 audio module │                                 └─ CTM18 audio [C8]┴─ Full gate
                                                                                          └─ CTM15 balance ─────┘
```

Edges: CTM7 needs CTM1 (fixed gates, head start, events); CTM8 needs CTM1 (validator); CTM9 needs
CTM3 (cameras) and CTM6 (overlay components); CTM10 needs CTM1–CTM9 merged and C1–C3 approved; CTM15
needs CTM7 and CTM8; CTM17 needs the art branch (after C3); CTM18 needs the audio delivery and CTM14.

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
| CTM8 | The three maps as data, validator pass, map viewer | sonnet | CTM7, CTM9 | **C3**: layouts + landmark lists | core |
| CTM9 | Split-screen TV renderer (2/3/4 keepers, panel quadrant, overview placement, context loss) | sonnet | CTM7, CTM8 | C3 glance: `/?gallery=1&view3d=1` | core |
| CTM10 | Vertical slice wiring | opus | — (serial) | **C4**: slice, 3 people, real phones | core |
| CTM11 | Lifecycle: full lobby rules, room full, late joins, disconnects, monkey pause/call-off, leave, tab hidden | opus | CTM12–CTM15 | C7 | core |
| CTM12 | Escape intro + gate-open beat timeline; catch cam + gloat; time-up dance; shared-shot on the phone | sonnet | CTM11, CTM13–CTM15 | C7 | core (angle picker polish: cut-if-late) |
| CTM13 | Results screen (all §6.11 stats, feedback QR) + How to play (draft copy) | sonnet | CTM11, CTM12, CTM14, CTM15 | **C5**: How to play copy + results | core |
| CTM14 | Audio module: ZzFX SFX, Tone.js music, ducking, placeholder cues | sonnet | CTM11–CTM13, CTM15 | C8 | SFX core; music cut-if-late |
| CTM15 | Balance report on the three maps at 2/3/4 keepers; proposed §7 values | opus | CTM11–CTM14 | **C6**: report + proposed values | core |
| CTM16 | Hardening: phone quality knobs, couch-friendly host UI, perf budgets, dev pages out of the build | opus | — (serial) | **C7**: full rounds, 5 players, 3 maps | core (gamepad: cut-if-late) |
| CTM17 | Art integration (merge the art agent's branch) | sonnet | CTM18 | **C9**: art on a TV | cut-if-late |
| CTM18 | Audio tuning (delivered cues and samples) | sonnet | CTM17 | **C8**: mix on TV speakers | cut-if-late |

**Cut order** (first dropped first; the orchestrator proposes only when the user asks, and waits for a
yes; consistent with SPEC §8: music before SFX, polish before maps):

1. **CTM18 audio tuning.** Placeholder ZzFX cues ship as they are.
2. **Music** (Tone.js loop, speed-ups, stings) from CTM14. SFX stay.
3. **CTM17 art integration.** Spike art plus the build's placeholder poses ship; the art branch can
   land after launch as its own release.
4. **CTM16 gamepad driving** of the host UI. Keyboard and leader-phone driving stay.
5. **CTM12 polish:** the catch-cam angle picker falls back to its top-down shot; the escape intro
   becomes a 3 s still of the closed door with a caption (the timeline and its hooks stay).
6. **CTM15 report polish** (charts, per-seed tables). The numbers stay.

Never cut: CTM0–CTM11, CTM13, CTM14 SFX, the three maps, prediction, the catch, the monkey pause.

### Freeze points

| Contract | Frozen when merged | Later changes |
| --- | --- | --- |
| `src/shared/messages.ts` (GAME_ID, `CTM_PROTOCOL`, phone→host input + lobby events, host→phone events, limits, guards) | CTM0 | additive only; log under §8; update SPEC §12 wire section |
| Viewer formats `src/shared/viewer/types.ts` (`Snapshot`, `RoundSetup`, codec signatures, `SNAPSHOT_BUDGET_BYTES`, `InterpBuffer`, `Predictor` interfaces) | CTM0 | additive only, logged; SPEC §12 viewer section |
| Sim types `src/shared/sim/types.ts` (`SimState` self-contained, `StickInput`, `Inputs`, `InputSource`, `SimEvent` union, `restoreSim` signature, sim phase fields) | CTM0 | additive only, logged; `SimEvent` append-only |
| Map data format `src/content/maps/types.ts` (`MapDef`: fixed gates, closed-gate range, vine slots + range, enclosure + door, landmarks, boundary, spawns) and `RoundLayout` | CTM0 | additive only, logged; SPEC §12 maps section |
| `src/content/balance.ts` key names (every SPEC §7 value; values are tuning, free) | CTM0 | new keys additive, logged; values free in the file |
| Round types `src/host/round/types.ts` (phases, `Player`, `Room`, active vs listed players, `RoundRecord`, events, effects, `TvView`, per-phone `Screen`) | CTM0 | additive only, logged |
| `src/shared/sfx.ts` (`CueName`, `Sfx` interface, `noopSfx`) | CTM0 | `CueName` append-only |
| **Art boundary** `src/shared/render/boundary.ts` (model factories, `CharacterModel`, clip names, `ZooModel` incl. door states, `CatchNetModel`, `OverviewStyle`) and `src/assets/2d/index.ts` (2D asset names) | CTM0 | additive only; the art agent keeps every name and signature (§9 step 6) |
| Steering API `src/shared/input/steering.ts` | CTM3 | additive only |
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

### CTM10: Vertical slice wiring

- **Goal:** a real round on real phones: lobby → monkey pick → map for the count → head start (keepers
  locked in, no intro animation) → "GO!" → chase with dive, catch window, misses and get-up, gate
  climbs and vine swings → catch cam (plain full-screen shot) or time up → bare results → lobby; delete
  the spike.
- **Read:** SPEC §2, §6.2–§6.9, §6.13, §12 (all); this file §8; `packages/net-client/src/api.ts`;
  `packages/game-kit/src/index.ts` (`createFixedStep`, `watchVisibility`, `createHostWakeLock`,
  `installDebug`); public exports of `src/host/round/index.ts`, `src/shared/viewer/index.ts`,
  `src/host/view3d/index.ts`, `src/host/ui/index.ts`, `src/controller/app.ts`,
  `src/controller/monkey/index.ts`, `src/shared/input/steering.ts`, `src/shared/bots/index.ts`.
- **Depends on:** CTM1–CTM9 merged; C1, C2, C3 approved (their fixes merged).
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
  `window.__pcg` (`code`, `phase`, `room`, `sim`, `forceCatch`, `setTimeScale`, `layout`). Phone:
  `createControllerClient`, `join` with `CTM_PROTOCOL`, the monkey's chunk preloaded on role reveal,
  monkey inputs with `seq`, keeper inputs via the sender.
- **Acceptance:**
  - CTM checks.
  - CTM e2e `e2e/ctm10-round.spec.ts` (`?debug=1&timeScale=0.2&seed=1`): host + 3 phones join, toggle,
    ready; leader Start; one phone gets the monkey screen and loads the chunk; the other two get keeper
    controllers; head start: keepers can't leave the enclosure (sim positions); "GO!"; a scripted keeper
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
  chase work (same speed, pincers, dive feel, catch window fair on the TV), the monkey's phone (smooth?
  could you find vines?), split screen readable from the couch, any stuck screen (which phone, what it
  showed).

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
  phones) on relay `peer left` **or** no monkey input for `monkeyStallMs` (§8), up to 15 s; on return a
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

### CTM12: Escape intro + gate-open beat; catch cam + gloat; time-up dance; shared shot on the phone

- **Goal:** the scripted moments of SPEC §6.2 (steps 4 and 6), §6.9 (catch moment and angle) and §6.10,
  as their own timeline (§9 prep: richer intro), on the TV and the same shot on the monkey's phone.
- **Read:** SPEC §5 (warm-up), §6.2, §6.9, §6.10, §6.12, §6.13 (catch cam on the phone), §6.17
  (animations), §11 #40, #44, #45, #62–#64, #66; contracts `src/shared/render/boundary.ts`;
  `src/shared/render/{world,cameras}.ts`; exports of `src/host/view3d/index.ts`.
- **Depends on:** CTM10; C4 approved.
- **Owns:** `src/shared/render/world.ts` (the director: sim state → clips through the boundary),
  `src/shared/render/timeline/**` (new), `src/host/view3d/shots.ts`, `src/controller/monkey/shots.ts`
  plus the one call that mounts it in `src/controller/monkey/scene.ts`,
  `e2e/ctm12-*.spec.ts`.
- **Deliverables:** intro timeline (~3 s: everyone in the enclosure, `keySwipe`, monkey dashes out,
  door `slam` + lock, keepers `huh`), head-start `rattle` when keepers push the door, gate-open beat
  (~1 s, door `opening`, "GO!"), catch: THWOMP, net over the monkey (big catch net), catcher gets up
  (~0.8 s), steps to `gloatSpot`, foot on the handle, head shake, "Caught!" in the catcher's color;
  `pickShot` framing both at similar scale, aimed high, first unblocked preset, top-down fallback; time
  up: "Time's up!", `dance` waving the keys, nearby keepers `slump`, same picker on the monkey; the
  monkey's phone shows the same shot (shot sent in the snapshot stream or derived from the same
  deterministic picker; logged); all clip calls through the boundary only.
- **Acceptance:**
  - CTM checks; `e2e/review.spec.ts` still green.
  - Unit tests: timeline durations equal `balance.ts`; the picker returns an unblocked shot when one
    exists and top-down when all are blocked (fixture blockers); the gloat spot sits on the handle side.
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
  one side and the monkey on the other, every stat in §6.11 (survival, gates, vines, distance per
  player, catcher highlighted, closest-for-longest badge, dives and misses, closest near-miss "Sam
  missed by 0.4 m"), feedback QR (`feedbackUrl('catch-that-monkey')`), Continue or ~10 s; phone results
  compact with Give feedback; How to play: six cards per §6.15 with drafted copy in
  `src/content/howto.ts` marked DRAFT, illustrations from the 2D manifest placeholders, leader Next /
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
  ducking under THWOMP, alarm and stings, master volumes; the monkey phone plays climb, swing, catch,
  time up only (ZzFX in the monkey chunk); `navigator.audioSession.type = 'playback'` where present.
- **Acceptance:**
  - CTM checks (`play.html` initial JS ≤ 40 KB; no `tone`/`zzfx` in it).
  - Unit tests with a fake `AudioContext`: cue before unlock is a silent no-op; every `CueName` has an
    entry in `src/content/cues.ts`; ducking lowers the music gain during THWOMP and restores it; tempo
    steps at 60 and 30 s; the monkey phone's sfx plays only its four cues.
  - CTM e2e `e2e/ctm14-audio.spec.ts`: Sound on → `__pcg.sfxUnlocked()` true; a round plays with no
    console errors; keeper phones request no `/tone|zzfx/i` URL.
- **Leave out:** final sounds (CTM18), samples, a sound lab.
- **User checkpoint:** C8 (after CTM18; a first listen is optional at C7).

### CTM15: Balance report on the three maps; proposed §7 values

- **Goal:** numbers for the balance checkpoint: the harness on every map at its keeper count (and the
  neighbours, for comparison), with proposed SPEC §7 values.
- **Read:** SPEC §6.5, §6.6, §6.8, §6.9, §7, §10.5; `reports/` from CTM7; harness usage
  (`pnpm --filter @pcg/catch-that-monkey harness -- --help`).
- **Depends on:** CTM7, CTM8 merged (CTM10 not needed).
- **Owns:** `reports/**`, `scripts/harness.ts`, `src/shared/bots/**` (fixes only).
- **Deliverables:** `reports/balance-c6.md`: per map and keeper count, 200 rounds × skills
  {0.5, 0.8}: catch rate, survival median and quartiles, near-miss histogram, dives per catch,
  shortcut use, nearest-keeper spread; sensitivity runs for dive reach, catch window, climb and swing
  times, closed-gate and vine counts (±20%); a proposed §7 table with reasons (target: a bot monkey at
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
  play / Continue; a draw-call test in the gallery (4 keepers ≤ the measured C1/C3 number + 10%);
  `camlab` and `mapview` served only by the dev server (README updated); everything `[plan]` §9 prep
  verified present (a checklist test or grep list).
- **Acceptance:**
  - CTM checks; full CTM e2e.
  - Unit tests: tier step-down logic; keyboard and gamepad map to the same host-control events.
  - `pnpm build:catch-that-monkey && ! ls apps/catch-that-monkey/dist/{camlab,mapview}.html 2>/dev/null`.
- **Leave out:** new features; art; audio tuning.
- **User checkpoint (C7):** TV on its real screen with sound, `<preview>/`. **5 people** (≥1 iPhone,
  ≥1 Android): play rounds on **all three maps** (5, then 4, then 3 players: one or two people sit out
  by leaving, then rejoin), the monkey rotating. During it: lock the monkey's phone for 5 s (resume) and
  once for 20 s (called off); lock a keeper's phone mid-round; a 6th phone tries to join; someone joins
  mid-round. Report: anything stuck, unfair or confusing; the intro and endings; which map feels
  best/worst and why; how hot the monkey's phone got.

### CTM17: Art integration

- **Goal:** merge the art agent's branch and land every art gap-list item (`art/README.md`) the
  delivery covers, with gameplay untouched.
- **Read:** `art/README.md` (as delivered), SPEC §6.17, §12.8; this file §3 Freeze points (art
  boundary), §9 step 6; `e2e/review.spec.ts`.
- **Depends on:** C7 approved; the art branch exists (pre-flight).
- **Owns:** the art boundary's files (`src/shared/render/{kit,characters,zoo,boundary}.ts`,
  `src/shared/render/models/**`, `src/shared/render/props/**`, `src/shared/render/overviewStyle.ts`),
  `src/assets/2d/**`, `src/dev/review.ts`, `dev/review.html`, `art/**`, `catalog/**`,
  `e2e/ctm17-*.spec.ts`.
- **Deliverables:** `git merge origin/art/catch-that-monkey-v1` into the milestone branch; resolve so
  the boundary's names and signatures are unchanged; remove the space-kit props if replaced (and their
  license file); re-render `catalog/card.jpg` and `share.webp` (`node apps/catch-that-monkey/scripts/render-card.mjs`);
  update `art/README.md` statuses.
- **Acceptance:**
  - CTM checks; full CTM e2e incl. `e2e/review.spec.ts` with every new clip in its rows.
  - `git diff catch-that-monkey...HEAD -- apps/catch-that-monkey/src/shared/sim apps/catch-that-monkey/src/host/round apps/catch-that-monkey/src/shared/viewer apps/catch-that-monkey/src/shared/messages.ts` prints nothing.
  - Draw calls in the 4-keeper gallery within the CTM16 budget.
- **Leave out:** gameplay or tuning changes; restyling anything the delivery doesn't cover.
- **User checkpoint (C9):** on the TV: `<preview>/?gallery=1&view3d=1` at 2, 3, 4 keepers, then one
  real round; `<preview>/dev/…` is dev-only, so review strips come from `pnpm dev:catch-that-monkey`
  only if you run it locally. Answer: does every landmark read from the couch, intro and endings,
  anything off-palette.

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
§7 in its Owns for that fix only. Phone numbers from C1 go into SPEC §12.1 via `build/ctm2-fix-<k>`.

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
  outside CTM0 (adapters), CTM17 (art) and CTM18 (audio). Missing art → a dev-only placeholder in your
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
   CTM10, CTM16, fixes that share files) run in the main checkout. Fill the §4 brief from the milestone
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
7. Stop at user checkpoints (C0–C9) and unresolved Blockers. Tell the user exactly what's needed: the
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
  - [ ] User approved C3 (layouts + landmark lists)
- **CTM9**
  - [x] Layouts 2/3/4 + panel + overlay rects + tests
  - [x] Overview placement (no monkey, no vines) + tests
  - [x] Warm-up, context loss, gallery e2e
  - [x] Merged to `catch-that-monkey` and pushed
- **CTM10**
  - [ ] Host wiring (client, room, loop, steering, snapshot stream, effects, debug)
  - [ ] Phone wiring (keeper sender, monkey chunk, seq inputs)
  - [ ] Spike removed; round + guards e2e
  - [ ] Merged to `catch-that-monkey` and pushed
  - [ ] User approved C4 (slice, 3 people in a room)
- **CTM11**
  - [ ] Lobby rules, room full, late joins + tests
  - [ ] Keeper disconnect, monkey pause / resume / call-off, leave, tab hidden + tests
  - [ ] Lifecycle e2e
  - [ ] Merged to `catch-that-monkey` and pushed
- **CTM12**
  - [ ] Intro timeline, rattle, gate-open beat
  - [ ] Catch moment + gloat + angle picker; time-up dance; phone shot
  - [ ] Endings e2e
  - [ ] Merged to `catch-that-monkey` and pushed
- **CTM13**
  - [ ] Results (every stat, QR, Continue) TV + phone
  - [ ] How to play cards (draft copy)
  - [ ] Merged to `catch-that-monkey` and pushed
  - [ ] User approved C5 (copy + results)
- **CTM14**
  - [ ] Engine (unlock, ZzFX, ducking) + tests
  - [ ] Tone.js music with speed-ups (lazy, TV only)
  - [ ] Host + monkey phone sfx wiring + audio e2e
  - [ ] Merged to `catch-that-monkey` and pushed
- **CTM15**
  - [ ] Report on all maps and keeper counts + sensitivity
  - [ ] Proposed §7 table
  - [ ] Merged to `catch-that-monkey` and pushed
  - [ ] User approved C6 (§7 values); values applied
- **CTM16**
  - [ ] Quality tiers + auto step-down
  - [ ] Couch controls (keyboard, gamepad)
  - [ ] Budgets; dev pages out of the build
  - [ ] Merged to `catch-that-monkey` and pushed
  - [ ] User approved C7 (full rounds, 5 players, 3 maps)
- **CTM17**
  - [ ] Art branch merged, boundary intact, review e2e green
  - [ ] Card re-rendered, art README updated
  - [ ] Merged to `catch-that-monkey` and pushed
  - [ ] User approved C9 (art on a TV)
- **CTM18**
  - [ ] Delivered cues and samples wired, licenses checked
  - [ ] Merged to `catch-that-monkey` and pushed
  - [ ] User approved C8 (audio mix)
- [ ] Full gate green (`pnpm check:affected && pnpm e2e:affected`)
- [ ] Final handoff printed

## 7. Blockers

- [CTM8] 2026-12-14: `pnpm check:catch-that-monkey` fails in `src/host/round/__tests__/phases.test.ts` line 72 (CTM4's file, outside CTM8's Owns; my edit was refused): the 3-player round now picks `zoo2`, not `test-zoo-4`, because the registry serves the real zoos (the CTM8 deliverable). Needed from the orchestrator or a CTM4 fix: change `mapId: TEST_ZOO_MAP.id` to `mapId: 'zoo2'` there (or pass `maps: () => [TEST_ZOO_MAP]` to `driver`). It is the only failing test (404 of 405 pass); typecheck, lint, format, build, check:bundle, check:routes, check:changeset and the full CTM e2e (18 tests) pass.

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

**Relay:** no change. The Dockerfile already copies `apps/catch-that-monkey/package.json`; game ID
`catch-that-monkey` is a new namespace; snapshots (~20 Hz, < 2 KB) go to one phone via `to` and stay
far under the 16 KB frame limit. No redeploy.

**Deliveries:**

6. **Art, after C3 (gates CTM17, needed before S7):** your art agent (`pcg-game-art`) cuts
   `art/catch-that-monkey-v1` from `catch-that-monkey` after C3 and pushes it. It **owns only**
   `src/shared/render/{kit,characters,zoo}.ts`, `src/shared/render/models/**`,
   `src/shared/render/props/**` (incl. license files), `src/shared/render/overviewStyle.ts`,
   `src/assets/2d/**`, `src/dev/review.ts`, `dev/review.html`, `art/**`, `catalog/**`. It **keeps** every
   name and signature in `src/shared/render/boundary.ts` and `src/assets/2d/index.ts` (it may add, never
   rename or remove) and keeps `e2e/review.spec.ts` green. Expected: real `keySwipe`, `rattle`, `huh`
   clips and door `slam` / `opening`; the spare-keys beat; victory dance re-check; roofs (`--zoo-roof`);
   landmark models for the C3-approved lists of all three maps; `OverviewStyle` in the `--map-*` brand
   tokens; zoo props replacing the space-kit glTFs (or none); 2D: title illustration, six How to play
   illustrations, results layout art, keeper-look previews (man, woman; hat tintable), role reveal art;
   optionally one `SkinnedMesh` per character. Tell the orchestrator when it's pushed.
7. **Audio, before S7 (gates CTM18):** from your audio brief (`pcg-game-audio`), commit to
   `catch-that-monkey`: `apps/catch-that-monkey/audio/cues.json` (ZzFX parameter arrays keyed by the
   `CueName`s in `src/shared/sfx.ts`, plus Tone.js music parameters: tempo, speed-up steps, loops,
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
    a monkey disconnect that resumes and one that calls off; a catch and a time-up; all three maps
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
   parallel milestones in one turn with isolation "worktree" (S2: CTM1 ∥ CTM2 ∥ CTM3 ∥ CTM4 ∥ CTM5 ∥
   CTM6; S3: CTM7 ∥ CTM8 ∥ CTM9; S5: CTM11 ∥ CTM12 ∥ CTM13 ∥ CTM14 ∥ CTM15; S7: CTM17 ∥ CTM18, each
   only if its delivery exists), serial ones (CTM0, CTM10, CTM16, fixes that share files) in the main
   checkout. Hand everything else to `haiku` / `sonnet` helpers per rule 4.
7. Merge each milestone per §2 with `git merge --ff-only`, push `catch-that-monkey`, then verify with a
   `test-runner` agent (model haiku) running that milestone's acceptance commands.
8. Stop at user checkpoints and unresolved blockers, and tell me exactly what's needed: preview URL,
   which devices, how many people, what to try, what to answer.
9. If every item is checked, run the Full gate and print §9 Final handoff.

{Optional: "Checkpoint approved: C1. Preview URL: https://…" / "C2 notes: …" / "Art branch pushed" / "Audio delivered"}
```
- [CTM9] decision: `createTvRenderer(canvas, {world, map, layout, keepers, ...})` also takes the `map` and `layout` the world was built from, because `World` doesn't keep them and the overview needs them; `keepers` is a list of `{color}` (2 to 4).
- [CTM9] decision: the renderer publishes `HudRects` (rects per keeper, panel, timer, overview; `onLayout`, `hudRects()`), and `toHudModel(rects, vms, timerMs, code)` joins them with the host's view models into CTM6's `HudModel`, because CTM6 has no `ui/index.ts` and the types live in `ui/types.ts`.
- [CTM9] decision: the TV overview (`view3d/overview.ts`) is the only place a TV `OverviewMap` is built, `showMonkey: false`, and its `draw` takes keeper dots only (it passes `null` for the monkey), so no TV path can show the monkey; the shared map never draws vines.
- [CTM9] decision: the sun's shadow map is rendered once per frame (`shadowMap.autoUpdate = false`, `needsUpdate` each frame) instead of once per viewport, because it is the same for every view.
- [CTM9] decision: full-screen shot mode is `setShot(shot, zoom)` taking a `Shot` from `pickShot` (CTM12 picks it and runs the choreography); in it the HUD rects are empty and the overview hides.
- [CTM9] decision: `?gallery=1&view3d=1[&keepers=2|3|4][&seed=n]` (`view3d/gallery3d.ts`) runs the test zoo with spike bots (`createBots` 'play') and restarts a round 3 s after it ends; `window.__view3d` carries counters for e2e. Edit outside Owns: `src/host/gallery.ts` got a 4-line branch (`view3d=1` hands off to `startView3dGallery`) and its import.
