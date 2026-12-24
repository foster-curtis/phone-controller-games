# Catch That Monkey! art

The art is code (SPEC §5, §6.17, decision #54): every model is built from primitives, merged per object into vertex-colored meshes that share one flat-shaded material, and every animation is posed in code from sim state. So there is no `art/<theme>/` folder of source files; this README is the inventory. Colors come from the brand kit's scene tokens (`--zoo-*`, `--monkey-*`, `--keeper-*`, `--player-*` in `src/styles/brand.css`, mirrored in `src/shared/theme.ts`).

Source: the 3D spike and art passes 1–3 on branch [`art/catch-that-monkey`](https://github.com/foster-curtis/phone-controller-games/tree/art/catch-that-monkey/spikes/catch-that-monkey-3d), `spikes/catch-that-monkey-3d/` ([`RESULTS.md`](https://github.com/foster-curtis/phone-controller-games/blob/art/catch-that-monkey/spikes/catch-that-monkey-3d/RESULTS.md) has every pass, [`README.md`](https://github.com/foster-curtis/phone-controller-games/blob/art/catch-that-monkey/spikes/catch-that-monkey-3d/README.md) the spike's pages and params). The code came over unchanged in look; the only edits were import paths, lint and format, the palette reading `theme.ts` where a token had the same value, and the two glTF props moving out of `public/` (both were dropped at CTM17, with the spike's test zoo in `zoo.ts`: the zoo is now the map's footprints in `blockout/` dressed by `models/`).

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
| Overview map (2D canvas, keeper dots, monkey-face icon on the phone)                                     | `overview.ts`: `OverviewMap`, `drawMonkeyFace()`                                                                       | §6.7                        | In the game                                                            |
| Follow cameras, catch-cam angle picker                                                                                       | `cameras.ts`: `FollowCam`, `TV_RIG`, `PHONE_RIG`, `pickShot()`                                                         | §6.9, §6.12, §6.13          | Spike (phone camera moved in for the smaller monkey in pass 3)   |
| Perf HUD and bench card (debug, not wired yet)                                                                               | `perf.ts`: `FrameMeter`, `Hud`, `showBenchCard()`                                                                      | §12.1                       | Spike                                                            |
| Catalog card art                                                                                                             | `catalog/card.jpg`, `catalog/share.webp` from `dev/card.html`                                                          | PLATFORM #9                 | Re-rendered on the dressed plaza at CTM17          |

### Rev 7 art pass (branch `art/catch-that-monkey-v1`)

| Piece                                                                                                                                 | File (`src/shared/render/`)                                                                                                              | Status                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Clips: key swipe, hat shove, hat down, hat pop, huh, slide (both)                                                                     | `characters.ts`, mapped in `boundary.ts`                                                                                                 | Look approved (pass 1)                                                |
| All 48 blocks by silhouette kind: 24 enclosures, 16 natural landmarks, 8 shop courts                                                  | `models/{jungle,arctic,desert,savannah,courts}.ts`, registry in `models/dress.ts`, shared pieces in `models/common.ts`                   | In the game (CTM17); pass 2 look to be reviewed at C9                    |
| 24 animal species, one per enclosure (plus lionesses, and snakes that slither round a track), with idle loops in `ZooModel.update(t)` | `models/species.ts` (what each looks like, and `statue()` to carve one in stone), `models/animals.ts` (`PENS` who stands where, drawing) | In the game (CTM17); lofted bodies to be reviewed at C9 |
| Ramp planks, wall coping and pillars                                                                                                  | `models/ground.ts`                                                                                                                       | Pass 2                                                                |
| Plaza: compass paving, iron fences, lamp posts with biome banners, planters and the animal fountain                                   | `models/plaza.ts`                                                                                                                        | Design B picked by Foster                                             |
| Detail levels: far views and the shadow pass draw only a block's bigger pieces                                                        | `models/detail.ts`                                                                                                                       | Pass 2                                                                |
| 2D: title, How to play, results, keeper previews, role reveal                                                                         | `src/assets/2d/`                                                                                                                         | In the game (CTM17); to be reviewed at C9                                                           |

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
| `anims`  | all     | Comma-separated rows: every key of `ANIMS` in `src/dev/review.ts` |
| `frames` | 6       | Frames per row                                                                                                                                                                                                                      |
| `view`   | `three` | `three`, `side`, `front` or `back`                                                                                                                                                                                                  |
| `cell`   | 240     | Cell size in px                                                                                                                                                                                                                     |

The page runs the art checks and publishes them on `window.__review` (`{ [anim]: { floor: number[], netOutside?: number[] } }`): `floor` is each frame's lowest vertex in meters (nothing may go below the floor by more than 2 cm), `netOutside` the share of the caught monkey's vertices outside the catch net (at most 5%). `e2e/review.spec.ts` checks both on every e2e run. At setup: worst floor −5 mm (keeper get-up), caught monkey 4.9% outside the net, the same as the art branch.

`?zoo=animals` shows every species up close from two angles (`only=lion,tiger`, `cell=`). `?zoo=<map id>` shows the dressed zoo instead of the rows: `block=<block id>` looks at one block from the follow distance (`from=` degrees, `dist=`, `up=`), or `cam=x,y,z&look=x,y,z` is a free camera; `fountain=` tries a fountain radius in meters; `who=x,z,yaw;…` and `monkey=x,z,yaw` put characters down for scale.

`dev/card.html` renders the catalog card (params `cam=x,y,z`, `look=x,y,z`, `t=`, `seed=`); `node scripts/render-card.mjs ["query"]` saves `catalog/card.jpg` and `catalog/share.webp`.

## Gaps after CTM17

- **Placeholders left:** characters stand upright on slides; the "Sound on" and audio cues are CTM18's.
- **Escape intro** (§6.2): the clips exist (key swipe, hat shove, hat down, hat pop, huh); the enclosure door slamming and the keepers' door rattle are not built.
- **Monkey victory dance:** from the spike, not re-checked since pass 3 shrank the monkey.
- **Roofs:** the brand's terracotta `--zoo-roof` isn't used by any model.
- **Draw calls:** measured at CTM17 (SPEC §12.8); CTM16 tunes.
- **Phone device numbers** (frame rate, heat) are still to be recorded on real hardware (§10, §12.1).

### 2D art (`src/assets/2d/`)

Every 2D picture is a posed shot of the game's own 3D models, rendered from `dev/review.html?scene=<name>` (`title`, `howto1`–`howto6`, `resultsBg`, `keeperMan`, `keeperWoman`; `w=`/`h=` size, `alpha` for a clear background, `mask=hat` for the keeper's hat alone), then saved as WebP. The monkey face is the exception: a flat cartoon, the brand mark's face (`brand/mark.svg`) without the keys, so the UI matches the logo. The keeper previews have a white hat; `keeperManHat`/`keeperWomanHat` are that hat alone, white on clear, so a screen can tint just the hat in the player color (a CSS mask) instead of multiplying the whole picture.

In the game the hat masks are used by `src/shared/keeperLook.ts` (phone lobby and role reveal, TV lobby rows), the title art sits behind the TV title, the How to play pictures on their cards and `resultsBg`, dimmed, behind the results.
