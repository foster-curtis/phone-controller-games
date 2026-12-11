# 3D spike results (provisional, pending device numbers)

Spike for `apps/catch-that-monkey/SPEC.md` §5: three.js (A) or the three-quarter SVG rigs (B).
Everything below was measured or seen in the cloud sandbox: headless Chromium on SwiftShader, a
software GPU. **No frame rate here is a result.** The device numbers from the README's "User
checkpoint" decide A vs. B.

## What was built

- **A plain-TS sim** (`src/sim/`) that both pages run from the same seed: fixed 60 Hz step,
  kinematic circle bodies with equal top speed (5.5 m/s), solid bodies (the mover yields, then a
  symmetric soft-separation pass), static collision against hedges, walls, fences, closed gates,
  buildings and vine trunks. Committed gate climbs (1.25 s) and vine swings (1.5 s), catchable
  in the first 0.3 s. A 2 s climb cooldown. A keeper dive (0.5 s, 1.3 m lunge) with a catch window
  at 20–80% of the dive, ending in a 1 s miss recovery (down, then get up). Time-up and caught
  phases. All values from §7 are in `src/sim/balance.ts`. The sim has no three.js, DOM or net
  imports, and a unit test enforces that.
- **One fixed test zoo** (64 × 48 m): the monkey enclosure with its door; a gift shop, snack stand,
  fountain, aviary and pond; fences that make three wings; 10 gate slots and 4 vine slots. Each round,
  the seeded RNG picks 5–7 gates (a third to a half closed) and 2 vines, and the validator rerolls
  until there are no cut-off areas, no dead-end wings, and nothing in front of the door
  (`src/sim/layout.ts`, tested over 150 seeds with an independent flood fill).
- **Bots:** keepers chase (keeper 1 directly, the others flank) and dive in reach. The monkey picks
  waypoints away from keepers and takes gate and vine shortcuts. A `bench` script makes the 30 s
  chase repeatable: a gate climb, a vine swing, a deliberate missed dive at 15 s, then the catch.
- **`tv.html`:** one `WebGLRenderer`, scissored viewports for 2 (halves), 3 (three quadrants plus a
  panel with the big timer, a placeholder logo and a fake room code) or 4 keepers. Each quadrant has
  a name tag in the keeper's color and a distance meter (meters, blue to red). The overview map sits
  in the center (2D canvas: gray shapes, closed gates as red bars, open gates as green posts,
  keeper dots, never the monkey). Keeper 1 uses the keyboard or a gamepad.
- **`phone.html`:** a 1.8 KB Start screen, then the 3D scene as a lazy chunk. Landscape layout with
  a floating joystick, a CLIMB button that lights only next to a closed gate or vine and shows the
  cooldown as a ring, the round timer, and a corner overview map with a monkey-face icon.
- **Toy look:** everything is procedural primitives, merged per object into vertex-colored meshes
  sharing one flat-shaded Lambert material, so draw calls stay low. Closed gates are red with a
  white X and a yellow padlock; open gates swing open under a green arch. Vines are thick green
  catenaries with leaves, hung between two trunks. The keeper's hat is tinted by a material swap.
  The net is see-through (an alpha-tested canvas texture). Two CC0 glTF props (a rock and barrels)
  go through `GLTFLoader` to prove that path.
- **Animations** (procedural, posed every frame from sim state): monkey idle, run, gate climb,
  vine swing, caught (struggling in the net), victory dance waving the keys; keeper idle, run, dive
  (jump, overhead net swing, land), down, get up, cheer, slump. `poses.html` shows them all.
- **Catch cam:** after a catch the catcher finishes the swing for 0.3 s, then the TV cuts to one
  full-screen shot: preset side-on angles, three raycast probes per candidate, two distances, and a
  top-down fallback. The net drops over the monkey with a squash, and "Caught!" appears in the
  keeper's color. The phone shows the same shot. `?catch=1` forces one; R restarts.
- **Measuring:** `?hud=1` (FPS, median and p95 frame time, draw calls, triangles, DPR, settings, GPU
  string); knobs `?dpr= ?shadows= ?far= ?aa=`; `?bench=1` runs the 30 s chase and ends with a summary
  card (verdict, FPS, median/p95/p99, worst frame, frames over 33 ms, draw calls, triangles).
- **Checks:** typecheck, ESLint (the repo config, no changes), 25 Vitest tests, a build that prints
  gzipped sizes, and a 10-test Playwright smoke that fails on any console error, page error or HTTP
  error. Screenshots are in `screens/`.

## Headless measurements (software GPU, for scale only)

| Scene                      | Draw calls | Triangles | Notes                                            |
| -------------------------- | ---------- | --------- | ------------------------------------------------ |
| TV, 4 views, shadows on    | ~225       | ~97k      | Shadow pass once per frame, shared by all views. |
| Phone, 1 view, blob shadow | ~17–58     | ~17–20k   | Varies with where the camera looks; fog at 45 m. |

- Draw calls and triangles are what matter from headless runs. Both are well within budget for a
  mid-range phone (a few hundred calls and a few hundred thousand triangles is the usual
  comfortable limit) and a laptop iGPU.
- The phone's scene chunk loaded and showed its first frame in ~30–50 ms locally after the Start
  tap. On a real phone over Wi-Fi, expect the 179 KB gzipped download plus a shader compile.
- SwiftShader runs the TV page at ~6 FPS and the phone page somewhat faster. That's a CPU rasterizer
  and means nothing for real hardware.

## Sizes (gzip level 9, from `pnpm --filter @pcg/ctm-spike build`)

| What                    | Gzipped                      | Raw      |
| ----------------------- | ---------------------------- | -------- |
| `tv.html` JS            | 179.6 KB (181.1 KB with CSS) | 694.7 KB |
| `phone.html` initial JS | 1.8 KB (3.3 KB with CSS)     | 7.4 KB   |
| Phone lazy scene chunk  | 178.7 KB (179.3 KB with CSS) | 690.0 KB |
| `kit/rock_largeA.glb`   | 4.5 KB                       | 12.9 KB  |
| `kit/barrel.glb`        | 1.4 KB                       | 4.5 KB   |

Three.js is ~150 KB of each chunk (`characters` holds most of the shared three.js code). That is
about the same as Phaser, so the keeper phones' bundle rule (no engine on `play.html`) is unaffected:
only the monkey's phone loads this chunk, and only after its Start tap. Nothing was tree-shaken by
hand: importing only the used three.js classes, or dropping `GLTFLoader` from the phone, would save
some of that.

## Assets

| File                                      | Source                                                                                                                                   | Licence |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| `public/kit/rock_largeA.glb`              | Kenney **Space Kit** 2.0 (kenney.nl/assets/space-kit), via the npm package `@anabis/kenney-space-kit-mirror@2.0.0`, an unofficial mirror | CC0 1.0 |
| `public/kit/barrel.glb`                   | Same                                                                                                                                     | CC0 1.0 |
| `public/kit/KENNEY-SPACE-KIT-LICENSE.txt` | Kenney's original `License.txt` from the same package                                                                                    | -       |
| Everything else                           | Procedural primitives written in this spike (`src/render/kit.ts`, `zoo.ts`, `characters.ts`)                                             | Ours    |

Only those two files were vendored from the package. The sandbox has no route to kenney.nl or
quaternius.com, so I only searched npm. npm has no mirror of a zoo- or nature-themed kit (Kenney
Nature Kit, Quaternius animals), which is why the props are a rock and barrels from a space kit:
they prove the loader path, not the art direction. No download was refused, and I didn't try
another way around.

## What was hard

- **The catch cam.** The first version shot from behind the catcher's feet or through a wall.
  It now picks side-on angles relative to the monkey→catcher line, checks three probe rays per
  angle, and turns the monkey to face the camera. Cameras in a 3D zoo need occlusion rules
  everywhere: follow cameras can still be blocked by a tree or a building for a moment (no
  fade-out or pull-in yet).
- **Readable climbs and swings.** A gate climb and a vine swing are committed moves along a fixed
  line. Making them read in 3D needs the character's hands on the bar or vine, a clear arc, and a
  camera that doesn't spin. The swing is a scripted "smile" curve, not a pendulum.
- **Procedural rigs are fiddly.** The net in the dive pointed backward into the ground until arm
  angles were computed in world space rather than relative to a pitched torso. Real skinned rigs
  remove this class of bug.
- **Camera-relative steering with follow cameras.** The stick maps to the camera's forward, so
  when the camera turns behind the character, a held direction drifts. It feels natural in short
  tests; `?cam=fixed` is there to compare against north-up.
- **Four views on one screen.** Splitting the screen is easy (scissor), but each quadrant is small
  and the monkey is only a few dozen pixels tall at the default camera distance. The monkey's silhouette and
  colors carry it; detail does not.
- **Spec ambiguities met in 3D** (judgment calls, not decisions):
  - Unused gate slots are drawn and treated as fence. The spec doesn't say what an empty slot is.
  - Vine trunks are solid colliders (two trunks per vine, 1 m to one side of the span). The spec
    doesn't say whether vines have trunks or what they block.
  - The enclosure is a cul-de-sac by design (one door). The no-dead-ends validator checks
    regions joined by gates, so it can't see geometric cul-de-sacs inside one region.
  - The keepers' head start is only a 4 s bot delay. There is no key-swipe intro or door rattle.
  - Keeper bots bunch up when they chase; real players will spread out.
  - The distance meter's blue→red blend goes through purple at mid range.

## Moving to production art

- **Format:** glTF/GLB everywhere, loaded with `GLTFLoader`, Draco or meshopt compressed, textures as
  small palette atlases (or vertex colors) so the flat toy look keeps draw calls low. The loader
  path works today (the two Kenney props).
- **Zoo kit:** Kenney's Nature Kit, Fantasy Town and similar CC0 packs, plus Quaternius, cover trees,
  fences, rocks and buildings. Gates, the enclosure and landmark buildings probably need custom
  modeling (or AI-generated static props, cleaned up) in the same palette. Merge static props per
  region at load time, as the spike does with primitives.
- **Keepers:** one humanoid mesh with a separate hat (or shorts) material for the player color, rigged
  and animated on Mixamo (run, idle, a dive/jump, fall, get up, cheer, slump). The dive with an
  overhead net swing likely needs one custom clip or an additive arm layer on top of a Mixamo jump;
  attach the net to the hand bone. Use `AnimationMixer` with crossfades driven by sim state.
- **The monkey:** the hardest asset. Mixamo's auto-rigger needs a humanoid, and a monkey with
  a long tail doesn't fit. Options: model a stylized biped monkey (big head, long arms) that
  Mixamo will accept and add the tail as a few extra bones animated procedurally (as the spike
  does); or rig and animate it by hand in Blender (8 clips: idle, run, climb, swing, caught, victory
  dance, key swipe, plus a hop); or start from an AI-generated mesh and rig it by hand. Budget real
  artist or animator time for this one character.
- **Performance budget for the art:** keep each character under ~5k triangles and one or two
  materials, at most four skinned characters per frame (one monkey and up to four keepers), and
  the whole zoo in a few dozen draw calls after merging.

## Phone risks

- **Thermals and battery.** A 3D scene at 60 fps for a 90 s round, many rounds in a row, may get
  the phone warm and trigger throttling. That's what step 2 of the checkpoint looks for. Knobs if
  it does: `dpr` 1.25 or 1, `aa` off, a 30 fps cap, a shorter far plane.
- **Low-end Android GPUs** (Mali, older Adreno) are the weak spot; an iPhone will likely be fine.
  The spike has no device-tier detection yet.
- **First load.** 179 KB gzipped plus shader compile after the Start tap, on venue Wi-Fi. Fine on a
  decent connection; preloading after the monkey is picked (during the intro) would hide it.
- **Losing the WebGL context** when the phone sleeps or switches apps. The spike doesn't handle
  `webglcontextlost`; the game must.
- **Touch and orientation.** Landscape lock and fullscreen fail silently on iOS Safari, and the spike
  has no "rotate your phone" prompt: in portrait the view is just narrow. A joystick with a 56 px radius under a thumb may need tuning.
- **The camera at phone size.** A third-person camera close to the monkey in a zoo of hedges and
  buildings can clip into walls. The spike doesn't pull the camera in when it is blocked.

## Recommendation (provisional)

**A: three.js**, if the device numbers hold. From the sandbox, the spike meets every part of the
success test that can be judged without a real GPU: four viewports and the phone view render from
one shared scene; the draw call and triangle counts are small; the monkey runs, climbs and swings;
the keeper dives and swings the net; gates and vines read at a glance in the screenshots; and the
toy look comes from primitives alone, so kit and AI-made assets only need to match it. The bundle
cost (~180 KB gzipped) only lands on the TV and the monkey's phone.

What the device numbers need to show to confirm A:

- **Laptop as TV, `?bench=1` with 4 keepers:** p95 ≤ 20 ms (the card says "smooth"), FPS ≥ 55, and few or no
  frames over 33 ms. 2 and 3 keepers should be no worse.
- **Phone, `?bench=1`:** p95 ≤ 20 ms at the default `dpr` 1.5, or at least at `?dpr=1` without
  `aa`; still smooth after 2–3 minutes; not uncomfortably warm.
- **Look:** you can tell it's a cheeky monkey at quadrant and phone size, open vs. closed gates
  read at a glance, and the dive and catch cam feel good.

Switch to **B** if the phone's p95 stays above ~33 ms even at `?dpr=1&aa=0`, if it throttles or
gets hot within a few minutes, or if the monkey doesn't read at quadrant size even with better art.
A laptop that struggles at 4 views but is fine at `?dpr=1` is still A (lower the TV default).

## Draft for SPEC "§12 Spike result"

> **§12 Spike result (draft, fill in after device testing).** A throwaway three.js spike
> (`spike/catch-that-monkey-3d`, `spikes/catch-that-monkey-3d/`) rendered one hand-built test zoo
> with procedural low-poly primitives (flat shading, vertex colors, one material), a split-screen
> TV for 2, 3 and 4 keepers from one `WebGLRenderer` with scissored viewports, and the monkey's
> phone view as a lazily loaded 179 KB (gzipped) chunk behind a 2 KB Start screen. A plain-TS sim
> with the §7 starting values drove both pages from one seed. The test covered gate climbs, vine
> swings, the keeper's dive and net swing, and a catch cam with raycast angle picking.
> Headless: ~225 draw calls and ~97k triangles for four TV views with shadows; ~20–60 draw calls
> and ~20k triangles on the phone. Device results: laptop (_model, browser_) 4 views
> _FPS / p95 ms_, 3 views _…_, 2 views _…_; phone (_model_) _FPS / p95 ms_ at DPR _…_,
> warm after 3 min: _yes/no_. Look: _monkey reads / doesn't read at quadrant size; gates and vines
> read at a glance: yes/no_. **Decision: _A (three.js) / B (SVG rigs)_**, because _…_.
> Carried into the build: _phone defaults (DPR 1.5, blob shadows, far 45 m, MSAA), catch-cam
> angle picking, the layout validator; production art as glTF with Mixamo keepers and a
> custom-rigged monkey_.

## Art pass 1 (2026-12-10, branch `art/catch-that-monkey`)

Foster's notes on the spike art, and what changed:

- **Keepers are organic, with elbows and knees.** Lathe torso (hips, belly, chest, rounded shoulders), capsule limbs with ball joints, a rounder head and hat. Arms are shoulder → elbow → hand, legs hip → knee → ankle, and every keeper animation was redone with them (idle, run, dive, down, get up, cheer, slump, after the catch).
- **Net:** handle cut from 1.75 m to 0.84 m, and the net is a child of the right hand, so it's in the hand in every animation. The cheer slings a copy across the back.
- **Catch net:** radius 0.8 → 1.2 m, dome 1.35 → 1.45× tall; the caught monkey pushes out at the sides instead of straight up. `review.html` measures it: ≤ 1% of the monkey's vertices are outside the dome (the tail tip). The catcher slides back during the THWOMP so the bigger net lands past the hands, not over the head.
- **Vines:** each vine span now has a row of four hanging ropes that are always drawn (end ropes hang low as the "grab here" cue). The monkey swings hand over hand along them like monkey bars; the held rope follows the hands and the others sway and swing back after a let-go. No rope pops in or out.
- **Dive:** crouch and raise the net behind the head, jump, whip it up and over the head as an extension of the arms, land on the belly with the net flat on the ground ahead.
- **Nothing under the floor:** the keeper rig has a ground clamp over contact points (torso, head, hat brim, elbows, hands, knees, toes and heels, the net's hoop and bag). Lying and getting-up poses are grounded exactly; everything else can only be lifted. `review.html` reports each frame's lowest vertex: keepers ≥ −5 mm.
- **Get up:** belly → hands and knees → one knee up → standing, grounded throughout.
- **Monkey tuft:** soft rounded locks and a curl instead of spiky cones.
- **Brand palette:** player colors are the brand kit's five (cobalt, crimson, berry, sky, rose); gates are slate in both states with brass padlocks and post caps on closed gates (open vs. closed reads by shape: bars, X brace and padlock vs. leaves swung open under an arch); the gift shop is lilac.

Cost: the keeper is more parts (separate upper arm, forearm, thigh, shin and boot), so draw calls rose (182 vs. 99 per frame on the 4-keeper TV view in the headless run, shadow pass included). For the build, consider one `SkinnedMesh` per character (one draw call each) with these same joints as bones.

`review.html` (new): frame strips of every animation plus the floor and net checks. `?anims=keeperDive,keeperGetUp&frames=8&view=side|front|back|three&cell=200`; results on `window.__review`.

## Art pass 2 (2026-12-10)

- **Dive is a leap, not a trip:** crouch and swing the arms back, spring forward off both legs with the arms and net thrust out ahead, stretch out flat in the air (peak ~0.6 m), then drop onto the belly with the net slapping the ground ahead.
- **No lying still after a miss:** the `down` pose is gone; a miss goes straight into `getUp` over the whole recovery (~1 s): belly → hands and knees → one knee up → standing, with a quick dazed head shake at the start.
- **New catch ending:** at the THWOMP the catcher lets go (the handle drops onto the ground, pointing back toward the catcher), gets up (0.8 s), steps over and plants the left foot on the handle, hands on hips, looking down at the monkey and shaking the head (`gloat`). The catch cam frames the monkey and the catcher's spot side-on at a similar depth, aimed a little high so the "Caught!" title clears both heads. Catch cam lengthened to 3 s so the head shake reads.
- **Keeper looks:** `KeeperRig(color, 'man' | 'woman')`. Same uniform, rig and animations; the woman has a nipped-in waist, slightly narrower shoulders, fuller hips, lashes and a ponytail; the man has short hair and sideburns. The spike rolls one per keeper from the seed (the game: picked in the lobby, random by default).

## Art pass 3 (2026-12-10): one net size, smaller monkey

- **Catch net:** hoop ~1.04 m across with a deep rounded bag (~1.2 m), replacing the 2.4 m dome.
- **Smaller monkey:** scaled to 0.66 (~1.2 m with the tuft, about 60% of a keeper). Caught, it sits hunched and pushes up at the mesh; ≤ 5% of its vertices poke out of the bag (hand and tail tips mid-wriggle), checked by `review.html` against the bag's real shape.
- The monkey's phone camera moved in to match (back 5.0 → 4.2 m, height 3.9 → 3.2 m).
- **Revised (Foster):** the carried net goes back to its pass-2 size (hoop ~0.68 m, 0.5 m bag); only the net over a caught monkey uses the bigger size above. The monkey stays at 0.66 scale.
