// Typed mirror of src/styles/brand.css for the three.js renderer and canvas overlays (the DOM uses the CSS
// custom properties directly), SPEC §5, §6.0. brand.css is the source of truth (read-only brand kit);
// __tests__/theme.test.ts fails if any value here drifts from it. Token names are fixed; new tokens are additive.

export interface ColorToken {
  /** `#rrggbb` (CSS, canvas). */
  readonly hex: string;
  /** `0xRRGGBB` (three.js colors, vertex colors). */
  readonly num: number;
}

export interface TranslucentColorToken extends ColorToken {
  /** 0..1 */
  readonly alpha: number;
}

export interface PlayerColorToken {
  readonly fill: ColorToken;
  /** Text/icon color on top of `fill`. */
  readonly on: ColorToken;
}

export interface TypeStyle {
  /** px */
  readonly size: number;
  /** px (unitless CSS line-heights are multiplied out). */
  readonly lineHeight: number;
  /** A full font stack from `font`. */
  readonly family: string;
  readonly weight: 400 | 600;
  /** px */
  readonly letterSpacing: number;
  readonly uppercase: boolean;
}

/** The 5 player colors, in brand order (`--player-<id>` in brand.css). */
export const PLAYER_COLOR_IDS = ['cobalt', 'crimson', 'berry', 'sky', 'rose'] as const;
export type PlayerColorId = (typeof PLAYER_COLOR_IDS)[number];

/** `--font-*` stacks. The first family in each is the Google Fonts family from brand/head.html. */
export const font = {
  display: '"Titan One", "Arial Rounded MT Bold", ui-rounded, sans-serif',
  sans: '"Geist", ui-sans-serif, system-ui, sans-serif',
  mono: '"JetBrains Mono", ui-monospace, monospace',
} as const;

export const theme = {
  font,
  /** Every opaque `--<name>` UI color, camelCased (aliases resolved). */
  color: {
    brandInk: { hex: '#14161a', num: 0x14161a },
    brandPaper: { hex: '#ffffff', num: 0xffffff },
    brandAmber: { hex: '#e8a33d', num: 0xe8a33d },
    brandGray: { hex: '#6b7280', num: 0x6b7280 },
    background: { hex: '#14161a', num: 0x14161a },
    foreground: { hex: '#ffffff', num: 0xffffff },
    surface: { hex: '#1a1d23', num: 0x1a1d23 },
    surfaceStrong: { hex: '#22262e', num: 0x22262e },
    border: { hex: '#2e333c', num: 0x2e333c },
    borderControl: { hex: '#6b7280', num: 0x6b7280 },
    muted: { hex: '#9aa1ad', num: 0x9aa1ad },
    accent: { hex: '#e8a33d', num: 0xe8a33d },
    accentOn: { hex: '#14161a', num: 0x14161a },
    accentText: { hex: '#e8a33d', num: 0xe8a33d },
    amberLip: { hex: '#f6c46e', num: 0xf6c46e },
    amberEdge: { hex: '#b97a22', num: 0xb97a22 },
    leaf: { hex: '#5cb85c', num: 0x5cb85c },
    leafOn: { hex: '#14161a', num: 0x14161a },
    leafLip: { hex: '#86d486', num: 0x86d486 },
    leafEdge: { hex: '#3d8b3d', num: 0x3d8b3d },
    leafText: { hex: '#7fd07f', num: 0x7fd07f },
    surfaceLip: { hex: '#2e333c', num: 0x2e333c },
    surfaceEdge: { hex: '#0e1013', num: 0x0e1013 },
    select: { hex: '#ffffff', num: 0xffffff },
    danger: { hex: '#e05252', num: 0xe05252 },
    dangerOn: { hex: '#14161a', num: 0x14161a },
    success: { hex: '#3fb98a', num: 0x3fb98a },
    presenceOff: { hex: '#5a6270', num: 0x5a6270 },
    meter: { hex: '#ffffff', num: 0xffffff },
    meterNear: { hex: '#e05252', num: 0xe05252 },
    meterClose: { hex: '#ff6b6b', num: 0xff6b6b },
    mapWalk: { hex: '#d7dae0', num: 0xd7dae0 },
    mapBlocked: { hex: '#6b7280', num: 0x6b7280 },
    mapGate: { hex: '#14161a', num: 0x14161a },
    mapEdge: { hex: '#ffffff', num: 0xffffff },
  },
  /** Translucent `--<name>` colors. */
  translucent: {
    scrim: { hex: '#0a0b0d', num: 0x0a0b0d, alpha: 0.72 },
    mapBackdrop: { hex: '#14161a', num: 0x14161a, alpha: 0.55 },
    meterGlow: { hex: '#e05252', num: 0xe05252, alpha: 0.55 },
    meterGlowClose: { hex: '#ff6b6b', num: 0xff6b6b, alpha: 0.9 },
  },
  /** `--zoo-*` */
  zoo: {
    sky: { hex: '#bfe6ff', num: 0xbfe6ff },
    sand: { hex: '#f3dca6', num: 0xf3dca6 },
    path: { hex: '#e9c98a', num: 0xe9c98a },
    pathEdge: { hex: '#c7a66b', num: 0xc7a66b },
    grass: { hex: '#8fd16a', num: 0x8fd16a },
    grassDark: { hex: '#6fbf4f', num: 0x6fbf4f },
    hedge: { hex: '#4f9f3c', num: 0x4f9f3c },
    hedgeLight: { hex: '#62b84b', num: 0x62b84b },
    foliage: { hex: '#5cc04a', num: 0x5cc04a },
    foliageDark: { hex: '#3f9a35', num: 0x3f9a35 },
    trunk: { hex: '#8a5428', num: 0x8a5428 },
    wood: { hex: '#b9783f', num: 0xb9783f },
    woodDark: { hex: '#8a5428', num: 0x8a5428 },
    stone: { hex: '#c9b9a0', num: 0xc9b9a0 },
    stoneDark: { hex: '#a8957a', num: 0xa8957a },
    water: { hex: '#4fb7e8', num: 0x4fb7e8 },
    waterDeep: { hex: '#2f8fd0', num: 0x2f8fd0 },
    gate: { hex: '#4a5563', num: 0x4a5563 },
    gateLight: { hex: '#6b7787', num: 0x6b7787 },
    padlock: { hex: '#ffc83a', num: 0xffc83a },
    vine: { hex: '#3fae3a', num: 0x3fae3a },
    vineLight: { hex: '#8be05a', num: 0x8be05a },
    giftShop: { hex: '#8e6cc8', num: 0x8e6cc8 },
    snackStand: { hex: '#ffd23f', num: 0xffd23f },
    aviary: { hex: '#3cc7c0', num: 0x3cc7c0 },
    roof: { hex: '#d9774a', num: 0xd9774a },
    awningStripe: { hex: '#ffffff', num: 0xffffff },
    // Biomes and map features (SPEC §6.5), for the 3D scene and the overview map.
    jungleGround: { hex: '#d8ecc4', num: 0xd8ecc4 },
    jungleAccent: { hex: '#24661f', num: 0x24661f },
    arcticGround: { hex: '#ebf6fd', num: 0xebf6fd },
    arcticAccent: { hex: '#0a90a4', num: 0x0a90a4 },
    desertGround: { hex: '#f7d6c4', num: 0xf7d6c4 },
    desertAccent: { hex: '#d4660f', num: 0xd4660f },
    savannahGround: { hex: '#f9e9a0', num: 0xf9e9a0 },
    savannahAccent: { hex: '#f2ce1e', num: 0xf2ce1e },
    ramp: { hex: '#dcb78a', num: 0xdcb78a },
    ledge: { hex: '#857a6c', num: 0x857a6c },
    slide: { hex: '#a072f4', num: 0xa072f4 },
    pool: { hex: '#74e6de', num: 0x74e6de },
    plaza: { hex: '#dedad4', num: 0xdedad4 },
  },
  /** `--monkey-*` */
  monkey: {
    fur: { hex: '#9a5a2c', num: 0x9a5a2c },
    furDark: { hex: '#7a4220', num: 0x7a4220 },
    face: { hex: '#f5c99a', num: 0xf5c99a },
    mouth: { hex: '#5a1e14', num: 0x5a1e14 },
    eye: { hex: '#14161a', num: 0x14161a },
    keysBrass: { hex: '#ffc83a', num: 0xffc83a },
    keysSteel: { hex: '#dfe3e8', num: 0xdfe3e8 },
  },
  /** `--keeper-*` */
  keeper: {
    shirt: { hex: '#d8c08a', num: 0xd8c08a },
    shirtDark: { hex: '#b9a06a', num: 0xb9a06a },
    trousers: { hex: '#3a4f6e', num: 0x3a4f6e },
    skin: { hex: '#f2c29a', num: 0xf2c29a },
    boot: { hex: '#5a3a22', num: 0x5a3a22 },
    net: { hex: '#fff6e0', num: 0xfff6e0 },
    netHandle: { hex: '#b9783f', num: 0xb9783f },
  },
  /** `--player-<id>` and `--player-<id>-on` */
  players: {
    cobalt: {
      fill: { hex: '#2f63c4', num: 0x2f63c4 },
      on: { hex: '#ffffff', num: 0xffffff },
    },
    crimson: {
      fill: { hex: '#c23b3b', num: 0xc23b3b },
      on: { hex: '#ffffff', num: 0xffffff },
    },
    berry: {
      fill: { hex: '#a8327f', num: 0xa8327f },
      on: { hex: '#ffffff', num: 0xffffff },
    },
    sky: {
      fill: { hex: '#7cc4f2', num: 0x7cc4f2 },
      on: { hex: '#14161a', num: 0x14161a },
    },
    rose: {
      fill: { hex: '#f2a0b8', num: 0xf2a0b8 },
      on: { hex: '#14161a', num: 0x14161a },
    },
  } satisfies Record<PlayerColorId, PlayerColorToken>,
  /** `--space-*`, px */
  space: {
    1: 4,
    2: 8,
    3: 12,
    4: 16,
    6: 24,
    8: 32,
    12: 48,
    tvSafe: 96,
  },
  /** `--radius*`, px (`base` is `--radius`) */
  radius: {
    base: 10,
    card: 14,
    panel: 18,
    pill: 999,
    mark: 14,
  },
  /** `--bevel-*`, px: the toy-block bevel */
  bevel: {
    lip: 4,
    edge: 6,
    lipSmall: 3,
    edgeSmall: 4,
  },
  /** Type classes in brand.css (`.title`, `.button`, ...) */
  type: {
    title: {
      size: 96,
      lineHeight: 96,
      family: font.display,
      weight: 400,
      letterSpacing: 1,
      uppercase: true,
    },
    banner: {
      size: 56,
      lineHeight: 56,
      family: font.display,
      weight: 400,
      letterSpacing: 1,
      uppercase: true,
    },
    h2: {
      size: 32,
      lineHeight: 35.2,
      family: font.display,
      weight: 400,
      letterSpacing: 0.5,
      uppercase: true,
    },
    namePhone: {
      size: 16,
      lineHeight: 16,
      family: font.display,
      weight: 400,
      letterSpacing: 0.5,
      uppercase: false,
    },
    button: {
      size: 18,
      lineHeight: 18,
      family: font.display,
      weight: 400,
      letterSpacing: 1,
      uppercase: true,
    },
    nameTv: {
      size: 22,
      lineHeight: 22,
      family: font.sans,
      weight: 600,
      letterSpacing: 0,
      uppercase: false,
    },
    body: {
      size: 18,
      lineHeight: 26,
      family: font.sans,
      weight: 400,
      letterSpacing: 0,
      uppercase: false,
    },
    label: {
      size: 16,
      lineHeight: 20,
      family: font.sans,
      weight: 600,
      letterSpacing: 0,
      uppercase: false,
    },
    caption: {
      size: 14,
      lineHeight: 20,
      family: font.sans,
      weight: 400,
      letterSpacing: 0,
      uppercase: false,
    },
    meter: {
      size: 28,
      lineHeight: 28,
      family: font.mono,
      weight: 600,
      letterSpacing: 0,
      uppercase: false,
    },
    codeTv: {
      size: 64,
      lineHeight: 64,
      family: font.mono,
      weight: 600,
      letterSpacing: 8,
      uppercase: false,
    },
    code: {
      size: 24,
      lineHeight: 24,
      family: font.mono,
      weight: 600,
      letterSpacing: 4,
      uppercase: false,
    },
  } satisfies Record<string, TypeStyle>,
} as const;
