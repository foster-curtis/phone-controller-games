# Phone Controller Games — PLATFORM

> Repo-wide spec: what every game and the relay share. Only **decided** items go here.
> Each game's design lives in `apps/<game>/SPEC.md`; the relay and its protocol in [`apps/relay/SPEC.md`](apps/relay/SPEC.md).
> Last updated: 2026-11-17

## 1. Overview

A series of same-room party games. A shared screen (TV/laptop browser) runs the game (the **host**); phones act as controllers via a web page (room code or QR, no install). Host and phones never talk directly: every message goes through one shared, game-agnostic **relay**.

| Game | App | Status |
| --- | --- | --- |
| Sunny Side Slam | `apps/sunny-side` | Shipped (v1) |
| Fort Frenzy | `apps/fort-frenzy` | Shipped (v1) |
| Say Cheese! | `apps/say-cheese` | Shipped (v1) |
| Thieves' Forum | `apps/thieves-forum` | In development |
| Catch That Monkey! | `apps/catch-that-monkey` | In development |

The **Game Gallery** (`apps/gallery`, [games.fostercurtis.dev](https://games.fostercurtis.dev)) is the public home page: one static page with a card per listed game, built from the game catalog (decision #10; design in `apps/gallery/SPEC.md`).

## 2. Architecture (settled)

- **Same-room only.** No remote/online play.
- **Host-authoritative.** Host browser runs the full simulation and rendering.
- **Phones send input state only** (joystick vector + button bits) at ~20–30 Hz or on change. Never discrete move commands.
- **Game-agnostic relay server**: rooms, join codes, host↔phone pairing, message forwarding, reconnects. No game rules. Rooms namespaced by game ID. In-memory only; no accounts, no DB. Spec: [`apps/relay/SPEC.md`](apps/relay/SPEC.md).
- **Transport:** WebSockets. WebRTC DataChannels are a possible later optimization (relay doubles as signaling; WebSocket as fallback, no TURN).

## 3. Phone controller requirements (settled)

- `touch-action: none`, locked viewport
- Wake Lock, re-taken on every return to the page; where it's missing (Android WebView browsers such as DuckDuckGo, plain-http LAN pages), a one-time "Keep your screen on" hint
- Full screen is manual, never automatic (decision #13): a **Full screen** button in the lobby and a small corner icon on the controller (hidden while full screen or launched from the home screen), and a button plus the `F` key on the TV. Where pages can't go full screen (iPhone, so every iOS browser), the phone's button explains Add to Home Screen instead. Comes from the kits, so every game gets it (decision #4).
- Feature detection, never user-agent sniffing; every optional API (Wake Lock, full screen, orientation lock, vibration, motion permission) fails silently.
- Target browsers: phones on Chrome, Firefox, Samsung Internet, DuckDuckGo, Brave and Edge on Android, and Safari, Chrome, Firefox and DuckDuckGo on iOS (all WebKit); the TV on current Chrome, Edge, Firefox and Safari on desktop. E2E covers Chromium, Firefox and WebKit.
- Robust reconnect handling: app-level heartbeat on both ends, so a dead socket is noticed within seconds, and a reconnect on return to the page (relay SPEC §3, §3.1); `?debug=1` on a phone shows a diagnostics overlay with **Copy diagnostics**
- Large, simple controls (players watch the TV)
- No reliance on vibration (unsupported on iOS Safari)
- Gyro, if ever used, needs HTTPS + iOS permission prompt

## 4. Hosting & repo (settled)

- **Relay:** one deployment shared by all games at `relay.fostercurtis.dev` (hosting details: relay SPEC §2).
- **Frontends:** static Vite builds on Vercel, one subdomain of fostercurtis.dev per game. Each game's spec names its domain and its game ID (the relay namespace). The gallery is its own Vercel project at `games.fostercurtis.dev`; besides its own releases, it redeploys when any game's version changes, because the cards show each game's `game.meta.ts` and art (decision #10).
- **Repo:** pnpm monorepo:

```
apps/
  relay/            Node WebSocket server → Fly.io
  <game>/           Vite multi-page app → Vercel
    index.html        host (TV)
    play.html         controller (phone): never loads the host's engine
    game.meta.ts      catalog entry: title, descriptions, card and share art, player range, status
    catalog/          card.jpg (card art) + share.webp (link previews), both 1200×630
    src/host/  src/controller/  src/shared/
    SPEC.md  BUILD_PLAN.md
  gallery/          games.fostercurtis.dev: one static Vite page prerendered from the catalog → Vercel
  sound-lab/        local-only dev tool: tune each game's sound bank by ear, Save writes it (never deployed)
packages/
  net-client/       protocol types + host & controller clients
  controller-kit/   phone platform (Wake Lock, full-screen button, rotate, diagnostics), input widgets, sender, app shell
  game-kit/         fixed-step loop, lerp, seeded RNG, host helpers, Vite plugins (/play, LAN URL)
  catalog/          game catalog: schema, ordered game list, validation, launch URLs
  audio-kit/        TV audio: one AudioContext, busses, ZzFX bank + lint, sequences, lazy Tone.js music host
PLATFORM.md  tsconfig.base.json  pnpm-workspace.yaml
```

- **Game catalog (decision #9):** each game owns its entry in `apps/<game>/game.meta.ts`, which is the one source for its title, short and long description, card art (`image`) and link-share image (`shareImage`), player range (`minPlayers`/`maxPlayers` count people, not phones) and status (`live`, `beta`, `hidden`). `@pcg/catalog` lists the entries in gallery order, validates them and builds launch URLs. Game code takes its title and player limits from `game.meta.ts`, and the gallery and later surfaces (single-domain launch, link previews) read the catalog, so nothing is copied by hand. Every game's Vite build runs `catalogCheck()`, which fails on an invalid entry, a duplicate id, missing card art, or a page `<title>` or manifest name that differs from the catalog title. Launch URLs come only from `gameUrl()` and its `ROUTING` config (today one subdomain of fostercurtis.dev per game, `<id>.fostercurtis.dev`), so moving to single-domain paths is a config change. Card art lives with the game in `apps/<game>/catalog/`, never in the brand kit's `public/` or `brand/`. `packages/catalog/src/games.ts` is the one file in `packages/` allowed to import from `apps/`, and only the `game.meta.ts` files.
- **Feedback survey (decision #11):** players give feedback through one Google Form. Its URLs and the per-game pre-fill entry ids live only in `packages/catalog/src/feedback.ts`; `feedbackUrl(gameId)` builds the link with that game's "Did you play…?" answered Yes. Every game shows it on its final end screen only (a QR on the TV, a **Give feedback** link on the phone that opens a new tab, so the controller stays in the room), and the gallery links the plain form. No analytics or other calls.

- Controller is a separate Vite entry (not a route) so phones never download the host's engine (`check:bundle` enforces this for Phaser). QR → `/play?code=XXXX`.
- Relay lives under `apps/` (deployable), not `packages/`.
- **Shared code:** `packages/` only holds code that two or more apps really use. `@pcg/controller-kit` and `@pcg/game-kit` are extracted with Fort Frenzy, the second game, and Sunny Side moves onto them (decision #4; contents in Fort Frenzy's SPEC §15.1). The rules overview ("How to play") is shared the same way: the kits run the process, each game supplies its cards (decision #12). Game systems only one game uses yet (waves, cards, effects) stay in extraction-ready folders inside that game.
- **Docs:** this file for repo-wide rules; `apps/relay/SPEC.md` for the relay; each game keeps its own `SPEC.md` (design) and `BUILD_PLAN.md` (build plan) in its app folder.
- **Scripts:** per-game root scripts (`dev:<game>`, `dev:lan:<game>`, `build:<game>`, `e2e:<game>`, `check:<game>`). Work on one game runs only that game's build, e2e and check.
- **Affected gate (decision #6):** everything lands on `main` through a PR, and the gate runs over what the changes reach (locally `pnpm check:affected` + `pnpm e2e:affected`; CI enforces it), worked out from git against the merge-base with main, never from a hand-kept list. Packages: the changed ones plus every package that depends on them, so the relay or `packages/` reach every game. Shared config outside any package (lockfile, root config, `scripts/`, `.github/`, any unknown root file) runs everything; root Markdown and `.changeset/` get a format check only. Unit tests: `vitest related` per package, plus every test that reads files from disk; a changed non-code or config file runs the package's whole suite. E2E: each spec's loaded files are recorded per run (the impact map, gitignored `.pcg-cache/`); a change runs the specs that loaded a changed file, and anything the map can't vouch for (no map yet, unrecorded file, shared e2e code) runs the app's whole suite. Suites run side by side on per-app ports (`pcg.e2e` in the app's `package.json`); an `exclusive` suite (Fort Frenzy: CPU- and timing-sensitive) runs alone afterwards. Every suite runs to the end. `pnpm retest` reruns only the failed tests plus specs reached by changes since that app's last run. The full `pnpm check` + `pnpm e2e` is run by hand when wanted.
- **CI (decision #7):** `.github/workflows/ci.yml` runs on PRs to `main`, on pushes to `main`, and by hand (workflow_dispatch, which runs everything; there is no scheduled run). A PR is diffed against the merge-base with `main`, so it covers the whole branch; a push to `main` against its `before`. The `check` job runs each gate as its own step (`check-affected.mjs --only <step>`), then, on PRs, `changeset status` (not for Dependabot or the Version Packages PR). The `plan` job lists the affected apps with an e2e suite, and the `e2e` matrix runs each app's whole suite on its own VM (CI keeps no impact map), uploading traces and reports on failure. `e2e-result` is the single required e2e check whatever the matrix holds. Actions are pinned to commit SHAs; Dependabot (`.github/dependabot.yml`) updates them and the npm dependencies weekly.

## 5. Versioning (settled)

Every app and package carries a semver `version` in its `package.json` and a `CHANGELOG.md`, managed by [Changesets](https://github.com/changesets/changesets) (`.changeset/config.json`). Starting points: `@pcg/sunny-side` and `@pcg/relay` 1.0.0 (live); `@pcg/fort-frenzy`, `@pcg/say-cheese` and the three `packages/` 0.1.0 (pre-launch; each game goes to 1.0.0 at launch).

- **Note with every change.** A change to a package's shipped code adds a changeset (`pnpm changeset`): which packages, which level, one line for the changelog. Tests, fixtures, e2e and Markdown don't count as changes (`changedFilePatterns`). A change that needs no release (a pure refactor) can use `pnpm changeset --empty`.
- **Bump at release (decision #8).** Versions don't move per commit, and nobody runs `pnpm changeset version` by hand. Feature PRs merge to `main` without deploying. On every push to `main`, the release workflow (`.github/workflows/release.yml`, changesets/action) keeps a "Version Packages" PR open from `changeset-release/main` that folds the pending notes into version bumps and changelog entries. Merging it is the deploy: Vercel builds production only for apps whose `version` changed (`scripts/vercel-ignore.mjs`, every game's `vercel.json` `ignoreCommand`), so a version number always names something that shipped. The relay still deploys by hand (`fly deploy` from the repo root) after a Version PR bumps it. Parallel branches never conflict over `package.json` or changelogs, since each note is its own file.
- **Dependents follow.** A bump to a `packages/` library or the relay patch-bumps every app that depends on it, so a game's version changes whenever its shipped code does.
- **Enforced** by `pnpm check:changeset` (`changeset status --since=main`), the last step of each `check:<game>`: it fails when a branch changes a package without a note. The note must be committed or staged (`git add`). CI checks every PR the same way (`changeset status --since=origin/main`), except Dependabot's and the Version Packages PR (which uses the notes up).
- **Dependabot PRs** carry no note. A bump to a runtime `dependencies` entry (e.g. `phaser`) needs a patch note for the apps that ship it, pushed to the Dependabot PR before merging; without one it reaches production only with the next release that bumps that app. Dev-dependency bumps need none.
- **On screen.** Each game shows `v<version>` in a corner of the TV, and on the phone's join and lobby screens (`src/shared/version.ts`), so the build on a TV is easy to name.

What each level means:

| Level | Games | Shared packages and relay |
| --- | --- | --- |
| Major | Breaks compatibility (old phones can't join a new TV, a `PROTOCOL_VERSION` bump, saved runs or settings lost), or a relaunch | A breaking change to a frozen contract (rare: contracts take additive changes only) |
| Minor | A new feature, mode, character, content or screen | A new export, option or message |
| Patch | A bug fix, balance tweak, copy or visual polish | A bug fix or internal change |

## 6. Decision log

| # | Date | Decision | Choice | Why |
| --- | --- | --- | --- | --- |
| 1 | 2026-10-22 | Repo layout | `apps/relay`, `apps/<game>` (multi-page host + controller), `packages/net-client`; kits deferred; relay at `relay.fostercurtis.dev` | Relay contract is the one settled shared boundary; everything else waits for a second consumer. Separate controller entry keeps phone joins fast. (Was Sunny Side #7.) |
| 2 | 2026-10-26 | Spec split | Repo-wide spec at root `PLATFORM.md`; relay at `apps/relay/SPEC.md`; each game's `SPEC.md` + `BUILD_PLAN.md` in its app folder | A second game is starting; the shared architecture and the relay protocol shouldn't live inside one game's spec. |
| 3 | 2026-10-26 | Per-game scripts | `dev:` / `build:` / `e2e:` / `check:<game>`; full `pnpm check` + `pnpm e2e` only before landing on `main` (or after touching shared code) | Work on one game shouldn't pay for, or be blocked by, another game's build and e2e. |
| 4 | 2026-10-27 | Shared kits | Extract `@pcg/controller-kit` and `@pcg/game-kit` with Fort Frenzy; migrate Sunny Side; fullscreen on tap is a platform requirement provided by the kit's app shell (full screen became manual in #13) | The second game shows what's common; one copy instead of two drifting ones, and every controller gets the same phone behavior. |
| 5 | 2026-11-04 | Versioning | Semver per app and package via Changesets: a note with every change, versions bumped on deploy, dependents patch-bumped; `check:changeset` in each `check:<game>`; version shown on TV and phone join/lobby (§5) | Each game needs a version that names what's live and a changelog of major and minor changes. Bumping per commit would make parallel agent branches conflict on every merge. |
| 6 | 2026-11-10 | Affected gate | Gate before `main` is `check:affected` + `e2e:affected` (git diff → packages and dependents; `vitest related`; e2e specs by recorded loaded files); shared config runs everything; e2e suites side by side on per-app ports, `exclusive` ones alone; `pnpm retest` for failed tests plus what a fix reaches; CI runs `check:affected`, no nightly | The full gate grew with every game. Selection comes from git and recorded runs, not a hand-kept list, so it can't go stale, and every gap falls back to running more. Revises #3's "full set before `main`". |
| 7 | 2026-11-10 | CI | Everything lands through PRs. CI on PRs to `main`, pushes to `main` and by hand (full run); PRs diffed against the merge-base, pushes against `before`; one Actions step per gate; changeset check on PRs (not Dependabot or the Version PR); e2e as a per-app matrix (one VM each) behind a single `e2e-result` check; actions pinned to SHAs; weekly grouped Dependabot for actions and npm | A push's own diff can go green after an earlier push failed; the PR's merge-base covers the whole branch. Per-app VMs keep exclusive suites alone for free, and one aggregate check stays required as games are added. |
| 8 | 2026-11-10 | Release | changesets/action keeps a "Version Packages" PR open (PAT-opened so its checks run); merging it is the deploy; Vercel production builds only when the app's version changed; the relay deploys by hand | Nobody has to remember `changeset version`, and production moves only at a release. Revises #5's "versions bumped on deploy" mechanism: bumps still happen once, at release. |
| 9 | 2026-11-10 | Game catalog | Per-game `apps/<game>/game.meta.ts` (id = folder = subdomain, title, short description ≤ 160 chars, plain-text long description, 1200×630 card art and a WebP share image, min/max players, `live`/`beta`/`hidden`); `@pcg/catalog` holds the schema, the ordered list, hand-written validation (no schema library, as in the games' `messages.ts`) and `gameUrl()` with one `ROUTING` config; card art in `apps/<game>/catalog/`; games import title and player limits from their meta file; `catalogCheck()` in every game's Vite build; the catalog's `games.ts` is the one exception to "packages don't import apps" | The gallery, each game's lobby and later surfaces need the same facts, so one typed, validated source keeps them from disagreeing. Each game owns its entry. Building URLs from config makes the later move to single-domain paths a config change. Art beside the game keeps it out of the read-only brand kits and lets any Vite build import it. |
| 10 | 2026-11-10 | Game Gallery | `apps/gallery` (`@pcg/gallery`) at `games.fostercurtis.dev`: one static Vite page prerendered from `@pcg/catalog` at build time by a small Vite plugin, no UI or SSG framework and no Tailwind; its brand kit unpacked read-only like the games'; the only JS is the theme toggle, the lockup animation and Vercel Web Analytics page views (Hobby: no custom events); `vercel-ignore.mjs gallery --catalog` builds production when the gallery's or any game's version changed, and previews when any game's `game.meta.ts` or `catalog/` changed | A static page with almost no JS is the fastest and most accessible way to list a handful of games, and it matches the repo's tooling. Prerendering from the catalog means a new `game.meta.ts` adds a card with no gallery change and hidden games never ship. Meta and art changes bump the game, not the gallery, so the deploy rule follows the games' versions. |
| 11 | 2026-11-11 | Feedback survey | One Google Form for every game; its URLs and pre-fill entry ids (keyed by catalog id) only in `@pcg/catalog` (`feedback.ts`, `feedbackUrl()`); each game's final end screen shows a QR on the TV (client-side `qrcode`, error level L) and a new-tab **Give feedback** link on the phone; the gallery links the plain form from a banner above its footer | The entry ids change if the form is rebuilt, so they live in one file. The catalog already keys per-game facts by id and is the one package the TV, the phone and the gallery all import (game-kit is TV-only, controller-kit phone-only). Final screen only, so it never interrupts a match. |
| 12 | 2026-11-16 | Rules overview kit | The "How to play" process is shared: `@pcg/game-kit` has the sequencer (`openRulesOverview` / `stepRulesOverview`: source `firstStart` or `lobby`, card index, Next / Skip / finish) and a DOM card shell (title, body, note, illustration slot, progress dots, hint, keyboard / gamepad Next / Skip, styled only through `--pcg-rules-*` custom properties); `@pcg/controller-kit` has the phone screen (everyone "Watch the TV", the leader Next / Skip, "Let's play!" on the last card). Each game owns its cards (`RulesCard`: title, body, optional note, an illustration that mounts into the slot), leader gating, when it opens, and its wire messages | Say Cheese had it and Sunny Side needed the same flow: two games, so it moves to the kits (decision #4). The kit never imports Phaser or a game, so one game mounts SVGs and another a Phaser scene. |
| 13 | 2026-11-17 | Controller compatibility | No automatic full screen: a manual button on the phone (lobby + corner icon), on the TV (lobby / pause, plus `F`), and an Add to Home Screen sheet where the API is missing; per-game `/play.webmanifest` (`start_url` `/play`) and home-screen meta tags; shared feature detection in `@pcg/game-kit` (`detectCapabilities`); app-level ping/pong with dead-socket and lifecycle probes (relay SPEC decision #5); keep-screen-on hint; `?debug=1` phone diagnostics; target browsers in §3 | A DuckDuckGo (Android WebView) player kept dropping: no Wake Lock, so the screen slept, and the phone never noticed its socket had died. Automatic full screen did nothing on Apple devices and fired on every tap elsewhere. Notes: `docs/notes/controller-compat.md`. |
| 14 | 2026-12-13 | Audio platform | `@pcg/audio-kit` (TV only, renderer-agnostic): one AudioContext unlocked on the first gesture, master / sfx / music busses with volume and mute persisted per game, per-cue volume / cap / variation / priority, scaled and delayed play, layered sounds and sequences scheduled on the audio clock, ducking, drop-on-pause; a bank file per game at `apps/<game>/src/audio/sounds.ts` (ZzFX arrays, layered, sequences, later files; cue tuning beside it; generated between markers); bank lint (renders headlessly: clipping, silence, NaN, length); music host on Tone.js, lazy-loaded and bound to the kit's context, with next-bar intensity. ZzFX's `buildSamples` is vendored (its module makes its own AudioContext on import). `apps/sound-lab` (`@pcg/sound-lab`) is local only: no Vercel project, not in the catalog, no `play.html` (so bundle, route and e2e checks skip it); it is the one app allowed to import other apps, and only their `src/audio/**` (lint enforces it; nothing imports the lab). Phones never bundle audio code (lint + `check:bundle`). Sunny Side is the pilot (its SPEC §6.10); Fort Frenzy and Say Cheese migrate later | Every game needs the same engine, and sounds are tuned by ear, which agents can't do: the lab lets Foster tune and Save straight into the game's file, and the lint keeps every sound renderable and unclipped headlessly. One context keeps one unlock, one set of busses and one mute for SFX and music. |
