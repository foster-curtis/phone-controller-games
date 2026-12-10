# Catch That Monkey! · 3D rendering spike

A throwaway spike for `apps/catch-that-monkey/SPEC.md` §5. Can three.js give a chunky low-poly toy
look that runs smoothly, with four split-screen views on the TV and one live view on a phone? This
is **not** the game: there is no relay, networking, lobby or catalog entry, and this branch never
merges to `main`. Findings are in [RESULTS.md](RESULTS.md). Headless screenshots are in
[screens/](screens/).

## Run it at home

From the repo root, with the laptop and phone on the same Wi-Fi:

```sh
git fetch origin
git checkout spike/catch-that-monkey-3d
pnpm install
pnpm spike:ctm
```

`pnpm spike:ctm` builds the spike, prints gzipped sizes, and serves the production build with
`vite preview --host` on port 4173 (set `PORT=` to change it). It prints:

- the **laptop URLs** (`http://localhost:4173/…`) to open on the laptop, which plays the TV;
- the **phone URL** with your LAN IP (`http://192.168.x.x:4173/phone.html?hud=1`) and a **QR
  code** in the terminal: scan it with the phone camera.

`http://localhost:4173/` is an index page that links every URL below. If the phone can't load the
page, allow Node through the laptop firewall (macOS asks on the first run), or check that both
devices are on the same network and not on a guest network with client isolation.

For development with hot reload: `pnpm --filter @pcg/ctm-spike dev` (Vite on :5173 with `--host`).
Measure with `pnpm spike:ctm` instead: the dev server's unbundled modules skew frame times.

## User checkpoint

1. **Laptop as TV:** open `tv.html?keepers=4&hud=1` full screen, play keeper 1 with the keyboard for a minute, then `?bench=1`. Repeat with `?keepers=2` and `?keepers=3`. Report FPS and p95 frame time from the summary card, and whether it feels smooth.
2. **Phone as the monkey:** scan the QR, open `phone.html?hud=1`, run around for a minute, climb a gate, swing a vine, then `?bench=1`. Report the numbers, whether the phone gets warm in 2–3 minutes, and how the joystick feels.
3. **The look:** does the monkey read as a charming, cheeky monkey at quadrant size and phone size? Do gates (open vs. closed) and vines read at a glance? Does the dive with the net swing read? Does the catch cam (`?catch=1`) land?
4. **Verdict:** three.js (A) or fall back to the three-quarter SVG rigs (B), per SPEC §5.

Notes for the steps:

- Step 1 bench URLs: `tv.html?keepers=4&bench=1`, `tv.html?keepers=2&bench=1`,
  `tv.html?keepers=3&bench=1`. Add `&hud=1` to see the live numbers too. Press F11 (or
  Ctrl+Cmd+F on macOS) for full screen before the bench starts, or press **Run again** on the card.
- Step 2 bench URL: `phone.html?bench=1` (tap Start, or use `phone.html?bench=1&autostart=1`). The bench plays itself; don't touch the
  joystick.
- The summary card shows FPS, median, p95 and p99 frame time, the worst frame, frames over 33 ms,
  draw calls, triangles, DPR and the GPU string. **Copy** puts a one-line summary on the clipboard
  (on the phone it may need a long-press instead). **Run again** restarts the bench.
- Close other tabs and plug the laptop in: battery saver caps the frame rate on many laptops.
- On iPhone, Safari caps at 60 fps (more on ProMotion only with a setting); 60 fps is the target.

## Controls

| Page                  | Who you play             | Controls                                                                                                                                                                                  |
| --------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tv.html`             | Keeper 1 (Sam, blue hat) | WASD + Space to dive, or a gamepad (left stick + A). **R** restarts.                                                                                                                      |
| `tv.html?monkey=keys` | The monkey               | Arrows + Enter (climb). All keepers are bots; quadrant 1 follows the monkey. **R** restarts.                                                                                              |
| `phone.html`          | The monkey               | Floating joystick on the left half, **CLIMB** on the right (lit next to a closed gate or vine). Tap the end banner to restart. On a laptop: WASD/arrows + Space or Enter. **R** restarts. |

Other keepers are bots, and with `?bench=1` everyone is. Bots wait 4 s before they start chasing, as a stand-in for the head start.
On the TV, the monkey is a bot unless you use `?monkey=keys`. Climbing is committed: once started,
it finishes, and a keeper can net the monkey during the first 0.3 s.

## Pages and query params

| Page         | What                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------ |
| `index.html` | Link page.                                                                                       |
| `tv.html`    | The TV: one WebGL renderer, split screen by keeper count, overview map in the middle.            |
| `phone.html` | The monkey's phone: a tiny Start screen, then the lazily loaded 3D scene.                        |
| `poses.html` | Every monkey and keeper animation side by side. `?t=0.6` freezes time, `?back=1` shows the back. |

| Param       | Pages        | Default (TV / phone) | What                                                                                       |
| ----------- | ------------ | -------------------- | ------------------------------------------------------------------------------------------ |
| `keepers`   | both         | 4                    | 2 (halves), 3 (three quadrants + a panel with the timer, logo and room code) or 4.         |
| `hud`       | both         | off                  | FPS, median/p95 frame time, draw calls, triangles, DPR, settings and the GPU string.       |
| `bench`     | both         | off                  | 30 s scripted chase (gate climb, vine swing, a missed dive, a catch), then a summary card. |
| `catch`     | both         | off                  | Force a catch 3 s in, to see the catch cam.                                                |
| `round`     | both         | 90                   | Round length in seconds (5–600). `?round=10` shows the time-up victory dance quickly.      |
| `seed`      | both         | 1                    | Seeds the gate states and vine placement. The zoo itself never changes.                    |
| `dpr`       | both         | 1.5 / 1.5            | Device-pixel-ratio cap. Below.                                                             |
| `shadows`   | both         | on / off             | Real shadow maps, or blob shadows. `?shadows=0` / `?shadows=1`.                            |
| `far`       | both         | 70 / 45              | Camera far plane in meters; fog ends there.                                                |
| `aa`        | both         | on / on              | MSAA. `?aa=0` to turn it off.                                                              |
| `cam`       | both         | follow               | `?cam=fixed` keeps cameras north-up (no turning with the character), for comparison.       |
| `monkey`    | `tv.html`    |                      | `?monkey=keys` gives you the monkey (arrows + Enter).                                      |
| `autostart` | `phone.html` | off                  | Skip the Start tap (used by the smoke test).                                               |

Why these defaults:

- **`dpr` 1.5 on both.** A 4K TV or a Retina laptop at DPR 2–3 would render 2–4× the pixels for
  little visible gain at couch distance. Phones are 3× DPR: 1.5 halves the pixel cost while the flat
  colors stay crisp. Try `?dpr=1` and `?dpr=2` if the bench is borderline.
- **Shadows on for the TV, off for the phone.** The TV renders one shadow map per frame and shares
  it across all four views. On the phone, the blob shadows under characters do most of the work for
  much less GPU time. `?shadows=1` on the phone measures the difference.
- **`far` 70 m on the TV, 45 m on the phone.** The TV camera sits higher and sees further. The test zoo is
  64 × 48 m; fog hides the far plane on the phone, which cuts the triangles drawn.
- **MSAA on for both.** It's cheap on phone tile GPUs and jaggies show up on flat-shaded edges. If
  the phone struggles, `?aa=0` is the first knob to try after `dpr`.

## Checks

```sh
pnpm --filter @pcg/ctm-spike typecheck
npx eslint spikes/catch-that-monkey-3d      # from the repo root
pnpm --filter @pcg/ctm-spike test           # Vitest: sim, layout validator, boundary rules
pnpm --filter @pcg/ctm-spike build          # Vite build + gzipped sizes
pnpm --filter @pcg/ctm-spike e2e            # Playwright smoke, software WebGL; writes screens/
```

The smoke test uses the sandbox's preinstalled Chromium (`/opt/pw-browsers/chromium`) when it exists.
Elsewhere, run `pnpm --filter @pcg/ctm-spike exec playwright install chromium` once. Headless frame
rates come from a software GPU and mean nothing.

## Layout

```
src/sim/      plain TS: balance values, test zoo, nav grid, seeded gates/vines, sim, bots (+ tests)
src/render/   three.js: primitive kit, zoo, character rigs, cameras, overview map, HUD/bench card, world
src/common/   params, game loop wrapper, shared CSS
src/tv/       tv.html entry
src/phone/    phone.html entry (Start screen) + scene.ts (lazy chunk)
src/poses/    poses.html entry
public/kit/   two CC0 glTF props (Kenney Space Kit) proving the loader path
scripts/      serve.mjs (pnpm spike:ctm), sizes.mjs (gzipped sizes after build)
e2e/          Playwright smoke
screens/      smoke screenshots (committed)
```
