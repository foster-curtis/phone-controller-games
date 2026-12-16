// Block-out colors (SPEC §6.5 "the ground stays pale in each biome's color; strong color goes on
// roofs…", §6.0; BUILD_PLAN CTMR4, §8 Q8): the one place the block-out maps the brand kit's biome
// and map-feature tokens (`--zoo-<biome>-ground/-accent`, `--zoo-ramp|ledge|slide|pool|plaza`) onto
// what it draws. No literals: everything comes from `theme.ts`.
import type { BiomeId } from '../../../content/maps/types';
import { theme } from '../../theme';

export interface BiomeColors {
  /** Pale ground under the paths. */
  ground: number;
  /** Strong color on block tops, cores and kiosks. */
  accent: number;
}

export const BIOME_COLORS: Readonly<Record<BiomeId, BiomeColors>> = {
  jungle: { ground: theme.zoo.jungleGround.num, accent: theme.zoo.jungleAccent.num },
  arctic: { ground: theme.zoo.arcticGround.num, accent: theme.zoo.arcticAccent.num },
  desert: { ground: theme.zoo.desertGround.num, accent: theme.zoo.desertAccent.num },
  savannah: { ground: theme.zoo.savannahGround.num, accent: theme.zoo.savannahAccent.num },
};

export const FEATURE_COLORS = {
  ramp: theme.zoo.ramp.num,
  /** Ledge faces, the coping along a ledge's top, block and wall sides. */
  ledge: theme.zoo.ledge.num,
  slide: theme.zoo.slide.num,
  /** Direction chevrons on a slide lane. */
  chevron: theme.color.mapEdge.num,
  water: theme.zoo.pool.num,
  /** The plaza, court floors and the fountain's rim. */
  plaza: theme.zoo.plaza.num,
} as const;
