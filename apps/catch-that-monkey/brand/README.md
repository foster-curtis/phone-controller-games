# Catch That Monkey! brand kit

Brand kit for **Catch That Monkey!** (`apps/catch-that-monkey`), the zookeepers-vs-monkey chase game in the phone-controller collection. The layout matches the other games' kits, so it drops into the monorepo the same way:

```
src/styles/brand.css               every visual token as a CSS custom property (source of truth; read-only after setup)
src/shared/theme.ts                typed mirror for the three.js renderer and canvas overlays
src/shared/__tests__/theme.test.ts parity test: theme.ts must match brand.css
brand/                             SVG marks and lockups, head.html, tokens.json, preview.html, previews/
public/                            favicon.ico (16/32/48), apple-icon.png, icon-192/512, icon-maskable-512, site.webmanifest
```

## Direction: "Toy playset" (2026-12-10)

Chunky plastic toy blocks, like the game's low-poly toy art (SPEC §6.0, §6.17) and Nintendo Land's Mario Chase playset. Big rounded type, bright flat colors, and every raised surface has a toy-block bevel.

**Tagline:** "Net him if you can!"

## Family core (unchanged)

Ink `#14161a`, paper `#ffffff`, amber `#e8a33d`, gray `#6b7280`, plus the shared dark surface (`#1a1d23`, `#22262e`), border (`#2e333c`) and muted (`#9aa1ad`) values. Body text is Geist; room codes and numbers are JetBrains Mono. Dark theme only.

## Mark

The cheeky monkey face (big round head, tuft, heart-shaped face, one raised eyebrow, toothy grin) with a dark toy outline, holding the stolen key ring.

| File | Use |
|---|---|
| `brand/mark.svg` | Detailed: face + paw holding the brass and steel keys. 128 px and up (title screen, catalog card, How to play). |
| `brand/mark-simple.svg` | 32 to 64 px. Face only, heavier outline, no brows or nostrils. Also the monkey's results-screen avatar. |
| `brand/mark-small.svg` | 16 px favicon frame, drawn on the pixel grid: ink tile, amber block, face. |
| `brand/mark-square.svg` | Face on the amber toy block on the ink tile: app and PWA icons, 32/48 favicon frames. |
| `brand/mark-maskable.svg` | Maskable PWA icon (block inside the safe zone). |
| `brand/wordmark.svg` / `wordmark-ink.svg` | Block + stacked "CATCH THAT / MONKEY!" for dark / light backgrounds. |
| `brand/wordmark-text.svg` | One-line "CATCH THAT MONKEY!" text alone. |

All text in the marks is converted to outlines, so no font is needed to render them. The overview map's monkey icon is `mark-simple.svg` at keeper-dot size (SPEC §6.7).

## Type

- **Display: Titan One** (one weight), uppercase for titles, banners, buttons and headlines; mixed case for phone names.
- **Body: Geist** 400/600. Names on the TV use Geist 600.
- **Numbers and codes: JetBrains Mono** 600: room codes, the round timer, the distance meter, stats.

All three are OFL. `brand/head.html` loads them from Google Fonts.

## Signature treatment: the toy-block bevel

A lighter top lip and a darker bottom edge as two inset shadows (`.block`, `.block-leaf`, `.block-surface`), plus a hard dark drop under display text (`.raised`, `.raised-paper`). Pressed buttons drop 2 px and lose the bevel. No tilt (Sunny Side), no chamfer or glow (Fort Frenzy), no frame (Say Cheese), no coin edge (Thieves' Forum). In the 3D scene the same idea shows as chunky shapes with a lighter top face and a darker base.

## Color rules

- **Amber = the main action and the keepers' side:** DIVE, Ready, Start, Continue, "KEEPERS WIN!", the logo block.
- **Leaf green `#5cb85c` = the monkey's side only:** the CLIMB button, the "Let me be the monkey!" toggle, the monkey's half of the results screen, "THE MONKEY ESCAPES!". Never a player color or a tag. (`--leaf-text` is the readable tint for green text on ink.)
- **Red `#e05252` = danger only,** plus the distance meter's glow (it means "the monkey is right here"). Not used for scenery or gates.
- **Distance meter (SPEC §6.9):** `.meter` plain white at 15 m and over; `.meter-near` red glow under 15 m; `.meter-close` brighter glow plus a shake under 7 m (no shake under reduced motion).
- **Player colors (`--player-*`), 5 max:** cobalt, crimson, berry, sky, rose from the shared family palette. They go on the keeper's hat, the TV name tag, the overview-map dot and the phone banner. Jade and forest are left out (they vanish on grass), and bone (it vanishes on sand and the khaki uniform). Never on the monkey, never on scenery.
- **Zoo palette (`--zoo-*`), monkey (`--monkey-*`) and keeper (`--keeper-*`) colors** are scene colors for the 3D art and illustrations, carried over from the spike's palette and tidied. They never carry UI state. Gates are slate (`--zoo-gate`) with a brass padlock; open vs. closed reads by shape (closed bars and padlock vs. swung open), not by color. Landmarks get their own colors so players can call them out: gift shop lilac, snack stand banana, aviary teal, roofs terracotta.
- **Biomes and map features (`--zoo-<biome>-*`, `--zoo-ramp` and friends):** see the next section.
- **Overview map (`--map-*`):** walkable light gray, blocked mid gray, gates ink, keeper dots in player colors, on a translucent dark backdrop.

## Biomes and map features (2026-12-15, SPEC §6.5, §6.7)

The 3D scene and the overview map share these. The ground stays pale so hats and map dots stand out; the accent goes on roofs, awnings, signs and plants (and block tops on the map).

| Biome | Ground | Accent | Sign text (contrast) | Why |
|---|---|---|---|---|
| Jungle | `--zoo-jungle-ground` `#d8ecc4` | `--zoo-jungle-accent` `#24661f` | paper (7.0) | Deep canopy green, far darker than the monkey's leaf green. |
| Arctic | `--zoo-arctic-ground` `#ebf6fd` | `--zoo-arctic-accent` `#0a90a4` | ink (4.8) | Cold sea teal: cobalt and sky take up the plain blues, so it leans green. |
| Desert | `--zoo-desert-ground` `#f7d6c4` | `--zoo-desert-accent` `#d4660f` | ink (4.9) | Red-rock orange: a true red would read as the crimson hat or as danger. |
| Savannah | `--zoo-savannah-ground` `#f9e9a0` | `--zoo-savannah-accent` `#f2ce1e` | ink (11.8) | Sunny yellow, lighter and yellower than the keepers' amber. |

| Map feature | Token | Why |
|---|---|---|
| Ramp | `--zoo-ramp` `#dcb78a` | Light plank wood: "you can walk here", both ways. |
| Ledge face | `--zoo-ledge` `#857a6c` | Mid stone, darker than every ground, so a step reads as an edge in all four biomes. |
| Slide | `--zoo-slide` `#a072f4` | Violet, used for nothing else on the map. Paper arrows (3.4, shapes only); ink for text (5.4). |
| Water | `--zoo-pool` `#74e6de` | Pale aqua for the plaza water, fountain and biome pools. |
| Plaza paving | `--zoo-plaza` `#dedad4` | Neutral stone, so the center belongs to no biome. |

**How they were checked:** color difference (CIEDE2000) against the five hat colors and leaf green. Every token is at least 19 from all six; the closest pairs are arctic ground and sky (19.6), arctic accent and sky (20.3), pool and sky (20.7), jungle ground and leaf (21.6), slide and cobalt (21.0), and desert (both tokens) and crimson or rose (21.3). With one color in shade (60% light) the lowest is 12 (arctic accent and sky).

**Limits:**

- With simulated red-green color blindness some pairs drop to 7 to 10 (plaza and rose, ramp and leaf, jungle accent and crimson). Keep the white outline on map dots, and don't let color alone carry meaning: slides have arrows, ramps have planks, ledges have height.
- Sky and rose hats are light, so on pale ground they separate by hue more than by brightness.
- Don't use `--zoo-water` near keepers: it is almost the sky hat color (5.3). Use `--zoo-pool` on the new map. `--zoo-water` is unchanged because existing scenes use it.
- Keep amber for UI. Desert and savannah accents are scenery only and never go on buttons.

## Components (see `brand/preview.html`)

- **Primary button:** amber `.block`, Titan One uppercase label. **Monkey button:** leaf `.block-leaf`. **Secondary:** `.block-surface`.
- **Name tag:** player-color block with a white lip and dark edge, Titan One name.
- **Distance meter:** `.block-surface` chip at the bottom of each quadrant with a `.meter` readout.
- **Results:** headline across the top ("KEEPERS WIN!" amber or "THE MONKEY ESCAPES!" leaf), keepers on the left with tags and stats, the monkey on the right with the simple mark.
- **Phones:** keeper controller (player-color banner, joystick, big amber DIVE); the monkey's screen (timer chip, corner map, round leaf CLIMB over the live view); lobby with the leaf "Let me be the monkey!" toggle and an amber Ready.
- **TV title screen:** the wordmark lockup, the tagline, the room code card and the QR.

## Licensing

The marks and all SVGs are original work for this project. Fonts are OFL (Titan One, Geist, JetBrains Mono).

## Open items

- `tokens.json` does not have the biome and map feature tokens yet. Add them before regenerating `brand.css` from it, or they will be lost.
- The art pass may refine the zoo, monkey and keeper colors; change them here first (tokens.json → brand.css → theme.ts) so the UI and the scene stay in step.
- The marks are a first pass and may change after review.
