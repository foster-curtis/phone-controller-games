# Catch That Monkey!

Two to four zookeepers chase one escaped monkey around a zoo. The keepers play on the TV in split
screen; the monkey plays on its own phone with a live third-person 3D view. The first game in the
repo built on three.js (no Phaser). Design: [`SPEC.md`](SPEC.md). Repo rules: [`AGENTS.md`](../../AGENTS.md).

**Status: setup.** The app is scaffolded and wired into the repo, but there is no gameplay yet: the
build plan (`BUILD_PLAN.md`, next) adds the round flow, networking, prediction and audio.

## What's here

| Path                           | What                                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `index.html`, `src/host/`      | TV: opens a room, DOM title/lobby (wordmark, tagline, code, QR, names) over the live three.js test zoo  |
| `play.html`, `src/controller/` | Phone: join by code and name, "Connected, watch the TV". No three.js (keeper phones never load it)      |
| `src/shared/sim/`              | The chase sim from the spike: movement, collision, map model, layout validator, nav grid, bots, tests   |
| `src/shared/render/`           | The code-built 3D art and renderer pieces: kit, characters, zoo, world, cameras, overview map, perf HUD |
| `src/shared/viewer/`           | Empty: the monkey's snapshot stream, interpolation and prediction go here (SPEC §2, §4)                 |
| `src/content/balance.ts`       | Every tuning value (SPEC §7), from the spike                                                            |
| `src/shared/theme.ts`          | Brand tokens for three.js and canvas (mirrors the read-only `src/styles/brand.css`)                     |
| `dev/`, `src/dev/`             | Dev-only pages: `review.html` (art review and checks), `card.html` (catalog card render)                |
| `art/README.md`                | Art inventory, how to review art, gap list                                                              |
| `game.meta.ts`, `catalog/`     | Catalog entry (hidden) and card art                                                                     |

`src/shared/` holds the sim and render code because the TV and the monkey's phone (a lazy chunk,
SPEC §3) both run them. The sim is plain TS: ESLint gives `src/shared/sim/**` the same no-DOM and
determinism rules as other games' `src/host/sim/**`, and a unit test checks it imports no three.js
or networking code.

## Commands

From the repo root:

```sh
pnpm dev:catch-that-monkey       # relay :8787 + Vite :5173 (TV at /, phones at /play)
pnpm check:catch-that-monkey     # typecheck, lint, format, test, build, bundle, routes, changeset
pnpm e2e:catch-that-monkey       # Playwright: lobby smoke + art review checks (software WebGL)
node apps/catch-that-monkey/scripts/render-card.mjs   # re-render catalog/card.jpg + share.webp
```

The art review page: run `pnpm dev:catch-that-monkey` and open
`http://localhost:5173/dev/review.html` (params in [`art/README.md`](art/README.md)).

`check:bundle` keeps three.js out of `play.html`'s initial JS: only a lazily imported chunk (the
monkey's scene, later) may contain it, and the 40 KB limit counts the initial JS only.

## The spike

The sim and art came from the 3D spike and three art passes on branch
[`art/catch-that-monkey`](https://github.com/foster-curtis/phone-controller-games/tree/art/catch-that-monkey/spikes/catch-that-monkey-3d)
(never merged):
[`RESULTS.md`](https://github.com/foster-curtis/phone-controller-games/blob/art/catch-that-monkey/spikes/catch-that-monkey-3d/RESULTS.md)
and
[`README.md`](https://github.com/foster-curtis/phone-controller-games/blob/art/catch-that-monkey/spikes/catch-that-monkey-3d/README.md).
Its `tv.html` and `phone.html` (split screen, catch cam, monkey view, bench) stayed on that branch:
the build rebuilds them on the real round flow.

| Spike                                                            | Here                                       |
| ---------------------------------------------------------------- | ------------------------------------------ |
| `src/sim/{geom,map,nav,layout,sim,bots,zoo}.ts` + tests          | `src/shared/sim/`                          |
| `src/sim/balance.ts`                                             | `src/content/balance.ts`                   |
| `src/render/{kit,characters,zoo,world,cameras,overview,perf}.ts` | `src/shared/render/`                       |
| `public/kit/*.glb` + licence                                     | `src/shared/render/props/` (asset imports) |
| `review.html`, `src/review/main.ts`                              | `dev/review.html`, `src/dev/review.ts`     |
| `tv.html`, `phone.html`, `poses.html`, `src/common/`             | Not brought over                           |

The spike already used game-kit's fixed-step loop and seeded RNG (`rngStream`), so nothing was
swapped.

## Known gaps for the build plan

Carried as-is from the spike (behavior unchanged in this setup):

- Gate positions are random per round; SPEC decision #55 fixes them per map (only open/closed is
  random). `src/shared/sim/layout.ts` and its tests still pick 5–7 of 10 slots.
- One test zoo (`TEST_ZOO`, sized for 4 keepers), not one map per player count (SPEC §6.5).
- `balance.ts`'s distance meter values (`meterFar`, `meterNear`, a blue-to-red blend) predate
  decision #58 (15 m / 7 m thresholds).
- SPEC §12.1 known issues: follow cameras can be blocked by trees or buildings; camera-relative
  steering drifts when the camera turns; keeper bots bunch up; no escape intro or door rattle.
- No `webglcontextlost` handling; no phone device numbers yet (SPEC §10).

The art gap list is in [`art/README.md`](art/README.md#gaps-against-spec-617-and-62).
