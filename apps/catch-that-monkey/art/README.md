# Catch That Monkey! art

The art is code (SPEC §5, §6.17, decision #54): every model is built from primitives, merged per object into vertex-colored meshes that share one flat-shaded material, and every animation is posed in code from sim state. So there is no `art/<theme>/` folder of source files; this README is the inventory. Colors come from the brand kit's scene tokens (`--zoo-*`, `--monkey-*`, `--keeper-*`, `--player-*` in `src/styles/brand.css`, mirrored in `src/shared/theme.ts`).

Source: the 3D spike and art passes 1–3 on branch [`art/catch-that-monkey`](https://github.com/foster-curtis/phone-controller-games/tree/art/catch-that-monkey/spikes/catch-that-monkey-3d), `spikes/catch-that-monkey-3d/` ([`RESULTS.md`](https://github.com/foster-curtis/phone-controller-games/blob/art/catch-that-monkey/spikes/catch-that-monkey-3d/RESULTS.md) has every pass, [`README.md`](https://github.com/foster-curtis/phone-controller-games/blob/art/catch-that-monkey/spikes/catch-that-monkey-3d/README.md) the spike's pages and params). The code came over unchanged in look; the only edits were import paths, lint and format, the palette reading `theme.ts` where a token had the same value, and the two glTF props moving out of `public/`.

## Inventory

All paths are under `src/shared/render/`. Status: **reviewed** = Foster reviewed it in the art passes; **spike** = spike art, not yet through an art pass; **missing** = not built.

| Piece                                                                                                                        | File: class / function                                                                                                 | SPEC                        | Status                                                           |
| ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------- | ---------------------------------------------------------------- |
| Monkey (rig, ~1.2 m, 0.66 scale)                                                                                             | `characters.ts`: `MonkeyRig`, `MONKEY_SCALE`                                                                           | §6.8, §6.17, #66            | Reviewed (passes 1–3: tuft, smaller monkey)                      |
| Monkey animations: idle, run, gate climb, vine swing, caught (struggle in the net), victory dance waving the keys            | `MonkeyRig.pose()` (`MonkeyPose`)                                                                                      | §6.8, §6.10, §6.17          | Reviewed; victory dance not re-checked since pass 3              |
| Monkey key ring (held in the dance)                                                                                          | `MonkeyRig` (keys built in the hand)                                                                                   | §6.17                       | Spike                                                            |
| Keeper, man and woman looks, hat in the player color                                                                         | `characters.ts`: `KeeperRig(color, 'man' \| 'woman')`, `KeeperLook`                                                    | §6.13, §6.17, #60, #65      | Reviewed (passes 1–2: organic body, elbows and knees, two looks) |
| Keeper animations: idle, run, dive (leap), get up (after a miss), gloat (foot on the handle), cheer (net on the back), slump | `KeeperRig.pose()` (`KeeperPose`)                                                                                      | §6.9, §6.10, §6.17, #62–#64 | Reviewed (pass 2)                                                |
| Carried net (~0.85 m handle, ~0.68 m hoop, see-through)                                                                      | `characters.ts`: `buildNet()`; `kit.ts`: `netMaterial()`                                                               | §6.17, #66                  | Reviewed (pass 3, back to the pass-2 size)                       |
| Catch net over the caught monkey (~1 m hoop, deep bag)                                                                       | `characters.ts`: `CatchNet`, `CATCH_R`, `gloatSpot()`                                                                  | §6.9, #66                   | Reviewed (pass 3; ≤ 5% of the monkey outside)                    |
| Catch ending timing (THWOMP, get up, gloat)                                                                                  | `world.ts`: `World.update()`, `SLAM_S`; `characters.ts`: `CATCH_GETUP_S`                                               | §6.9, #64                   | Reviewed (pass 2)                                                |
| Primitive kit, shared flat material, blob shadow                                                                             | `kit.ts`: `Kit`, `flatMaterial`, `blobShadow()`, `PALETTE`                                                             | §5, §6.17                   | Spike                                                            |
| Ground, paths, sand, outer scenery                                                                                           | `zoo.ts`: `addGround()`, `addTree()`, `addPalm()`                                                                      | §6.5, §6.17                 | Spike                                                            |
| Hedges, stone walls, wooden fences                                                                                           | `zoo.ts`: `addLine()`                                                                                                  | §6.5                        | Spike                                                            |
| Gates, open and closed (slate; closed: bars, X brace, brass padlock and caps; open: leaves swung open under an arch)         | `zoo.ts`: `addGate()`, `buildGate()`                                                                                   | §6.6, §6.17                 | Reviewed (pass 1, brand palette)                                 |
| Vines (two trunks, a catenary, four always-drawn hanging ropes that follow the monkey's hands)                               | `zoo.ts`: `addVine()`, `buildVine()`, `updateVine()`                                                                   | §6.6, #56                   | Reviewed (pass 1)                                                |
| Monkey enclosure with its door                                                                                               | `zoo.ts`: `addEnclosure()`                                                                                             | §6.5, #57                   | Spike (no lockable-door animation)                               |
| Landmarks: gift shop (lilac, giant gift box), snack stand, fountain, aviary, pond, planter                                   | `zoo.ts`: `addGiftShop()`, `addSnackStand()`, `addFountain()`, `addAviary()`, `addPond()`, `addPlanter()`, `addProp()` | §6.5, §6.17                 | Spike (gift shop recolored in pass 1)                            |
| glTF props (rock, barrels; CC0 Kenney Space Kit, prove the loader only)                                                      | `zoo.ts`: `loadKitProp()`; files in `props/` with `KENNEY-SPACE-KIT-LICENSE.txt`                                       | §5                          | Spike (not zoo art: replace or drop in the art pass)             |
| The whole zoo from map data + the round's layout                                                                             | `zoo.ts`: `buildZoo()`; `world.ts`: `World`                                                                            | §6.5, §6.6                  | Spike                                                            |
| Overview map (2D canvas, gray shapes, gates, keeper dots, monkey-face icon on the phone)                                     | `overview.ts`: `OverviewMap`, `drawMonkeyFace()`                                                                       | §6.7                        | Spike                                                            |
| Follow cameras, catch-cam angle picker                                                                                       | `cameras.ts`: `FollowCam`, `TV_RIG`, `PHONE_RIG`, `pickShot()`                                                         | §6.9, §6.12, §6.13          | Spike (phone camera moved in for the smaller monkey in pass 3)   |
| Perf HUD and bench card (debug, not wired yet)                                                                               | `perf.ts`: `FrameMeter`, `Hud`, `showBenchCard()`                                                                      | §12.1                       | Spike                                                            |
| Test zoo (one map, 64 × 48 m)                                                                                                | `src/shared/sim/zoo.ts`: `TEST_ZOO`                                                                                    | §6.5                        | Spike                                                            |
| Catalog card art                                                                                                             | `catalog/card.jpg`, `catalog/share.webp` from `dev/card.html`                                                          | PLATFORM #9                 | Rendered from this art (`node scripts/render-card.mjs`)          |

### Rev 7 art pass (branch `art/catch-that-monkey-v1`)

| Piece                                                                                                                                 | File (`src/shared/render/`)                                                                                                              | Status                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Clips: key swipe, hat shove, hat down, hat pop, huh, slide (both)                                                                     | `characters.ts`, mapped in `boundary.ts`                                                                                                 | Look approved (pass 1)                                                |
| All 48 blocks by silhouette kind: 24 enclosures, 16 natural landmarks, 8 shop courts                                                  | `models/{jungle,arctic,desert,savannah,courts}.ts`, registry in `models/dress.ts`, shared pieces in `models/common.ts`                   | Style approved (pass 1); pass 2 waiting for review                    |
| 24 animal species, one per enclosure (plus lionesses, and snakes that slither round a track), with idle loops in `ZooModel.update(t)` | `models/species.ts` (what each looks like, and `statue()` to carve one in stone), `models/animals.ts` (`PENS` who stands where, drawing) | All rebuilt as lofted bodies after Foster's notes; waiting for review |
| Ramp planks, wall coping and pillars                                                                                                  | `models/ground.ts`                                                                                                                       | Pass 2                                                                |
| Plaza: compass paving, iron fences, lamp posts with biome banners, planters and the animal fountain                                   | `models/plaza.ts`                                                                                                                        | Design B picked by Foster                                             |
| Detail levels: far views and the shadow pass draw only a block's bigger pieces                                                        | `models/detail.ts`                                                                                                                       | Pass 2                                                                |
| 2D: title, How to play, results, keeper previews, role reveal                                                                         | `src/assets/2d/`                                                                                                                         | Not started                                                           |

Rules for this art (checked by `__tests__/models.test.ts` where marked *):

- Centerpieces leave the animals room: at least half of every pen's ground is open from above.*
- Stone animals only where the live ones are small, low or hard to see (gorilla, fox, tortoise, cobra, meerkat); the rest are habitats.
- Below head height a block stays on its map footprint.*
- Scenery never uses a player color (cobalt, crimson, berry, sky, rose): those are the keepers' hats.*
- Animals are one continuous skin (`tube`, `loft`) with jointed legs and real skull shapes, never balls on posts; markings are painted into the facets.
- Goods on the kiosk roofs are all different things, never one thing in two colors.

The animals share one `BatchedMesh` (one draw call a view where the browser has `WEBGL_multi_draw`, else one per visible part) and stand on their own patch of shade instead of casting shadows.

## Reviewing art

`dev/review.html` is a dev-only page (served by Vite in dev, never built for production):

```sh
pnpm dev:catch-that-monkey
# then open http://localhost:5173/dev/review.html
```

Each row is one animation sampled into frames side by side. Params:

| Param    | Default | What                                                                                                                                                                                                                                |
| -------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `anims`  | all     | Comma-separated rows: `monkeyIdle, monkeyRun, monkeyGate, monkeyVine, monkeyCaught, monkeyDance, keeperIdle, keeperRun, keeperDive, keeperGetUp, keeperGloat, catchScene, womanIdle, womanRun, womanDive, keeperCheer, keeperSlump` |
| `frames` | 6       | Frames per row                                                                                                                                                                                                                      |
| `view`   | `three` | `three`, `side`, `front` or `back`                                                                                                                                                                                                  |
| `cell`   | 240     | Cell size in px                                                                                                                                                                                                                     |

The page runs the art checks and publishes them on `window.__review` (`{ [anim]: { floor: number[], netOutside?: number[] } }`): `floor` is each frame's lowest vertex in meters (nothing may go below the floor by more than 2 cm), `netOutside` the share of the caught monkey's vertices outside the catch net (at most 5%). `e2e/review.spec.ts` checks both on every e2e run. At setup: worst floor −5 mm (keeper get-up), caught monkey 4.9% outside the net, the same as the art branch.

`?zoo=animals` shows every species up close from two angles (`only=lion,tiger`, `cell=`). `?zoo=<map id>` shows the dressed zoo instead of the rows: `block=<block id>` looks at one block from the follow distance (`from=` degrees, `dist=`, `up=`), or `cam=x,y,z&look=x,y,z` is a free camera; `fountain=` tries a fountain radius in meters; `who=x,z,yaw;…` and `monkey=x,z,yaw` put characters down for scale.

`dev/card.html` renders the catalog card (params `cam=x,y,z`, `look=x,y,z`, `t=`, `seed=`); `node scripts/render-card.mjs ["query"]` saves `catalog/card.jpg` and `catalog/share.webp`.

## Gaps against SPEC §6.17 and §6.2

Missing art:

- **Escape intro** (§6.2, §6.17): the monkey's key swipe animation, the enclosure door slamming and locking, the keepers' door rattle during the head start, and their "huh?" react. None exist.
- **Spare-keys beat and gate opening** ("GO!", §6.2): no animation for the keys turning up or the enclosure door opening.
- **Monkey victory dance:** exists from the spike, but hasn't been re-checked since pass 3 shrank the monkey (keys in hand, feet on the floor, reads at quadrant size).
- **The three real maps** (§6.5, one per player count) and their landmark lists: only the spike's one test zoo exists. Landmarks need distinct silhouettes per map ("by the gift shop!").
- **Roofs:** the brand's terracotta `--zoo-roof` isn't used by any model yet.
- **2D** (§6.17): title screen illustration (the TV title uses the live test zoo for now), How to play card illustrations (§6.15), results screen layout, keeper-look previews for the lobby (§6.13), the keeper-in-your-color role reveal.
- **Overview map in brand colors:** it still uses the spike's gray, red (closed) and green (open) gates rather than `--map-*` (`map-walk`, `map-blocked`, ink gates, translucent backdrop). Changing it changes the look, so it was left for the art pass.
- **glTF props:** the rock and barrels are space-kit props proving the loader; replace them with zoo props or drop them.
- **Draw calls:** pass 1's jointed keeper raised the 4-view TV to ~182 calls (headless). Consider one `SkinnedMesh` per character with the same joints as bones.
- **Shader warm-up** (§5): compile every material during the escape intro; not built.

Known spike issues (SPEC §12.1, the spike's `RESULTS.md`):

- Gate **positions** are still random per round (the generator picks 5–7 of 10 slots); decision #55 fixes them per map and only randomizes open/closed. The layout tests test the old behavior.
- One test zoo, not one map per player count (§6.5).
- The distance meter values in `src/content/balance.ts` (`meterFar` 25, `meterNear` 5, a blue-to-red blend) predate decision #58 (plain at 15 m and over, red glow under 15 m, brighter glow and shake under 7 m).
- Follow cameras can be blocked by trees or buildings for a moment (no fade-out or pull-in).
- Camera-relative steering drifts when the camera turns behind the character (compare `?cam=fixed` on the spike).
- Keeper bots bunch up.
- No `webglcontextlost` handling (the phone sleeping or switching apps).
- Phone device numbers (frame rate, heat) are still to be recorded (§10, §12.1).

### 2D art (`src/assets/2d/`)

Every 2D picture is a posed shot of the game's own 3D models, rendered from `dev/review.html?scene=<name>` (`title`, `howto1`–`howto6`, `resultsBg`, `keeperMan`, `keeperWoman`; `w=`/`h=` size, `alpha` for a clear background, `mask=hat` for the keeper's hat alone), then saved as WebP. The monkey face is the exception: a flat cartoon, the brand mark's face (`brand/mark.svg`) without the keys, so the UI matches the logo. The keeper previews have a white hat; `keeperManHat`/`keeperWomanHat` are that hat alone, white on clear, so a screen can tint just the hat in the player color (a CSS mask) instead of multiplying the whole picture.
