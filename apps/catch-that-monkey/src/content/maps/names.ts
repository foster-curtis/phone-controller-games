// Draft callout names for every block (SPEC §6.5 "Landmarks and dressing": each block's landmark has
// its own silhouette and name so players can call it out). DRAFT: the art pass (SPEC §10.3) settles
// the landmark list per biome. Rows and slots follow the layout definition (definition.ts): row 1
// enclosure, court, enclosure; row 2 enclosure, natural, enclosure, natural; row 3 enclosure, court,
// natural, enclosure, natural, clockwise. Smaller zoos use the inner rows, so a block keeps its name
// at every size. Silhouette kinds are distinct across the whole zoo.
import type { BiomeId, LandmarkKind } from './types';

export interface BlockNameDef {
  name: string;
  /** Draft silhouette kind for the art pass. */
  silhouette: string;
  landmark: LandmarkKind;
}

const e = (name: string, silhouette: string): BlockNameDef => ({
  name,
  silhouette,
  landmark: 'enclosure',
});
const n = (name: string, silhouette: string): BlockNameDef => ({
  name,
  silhouette,
  landmark: 'natural',
});
const c = (name: string, silhouette: string): BlockNameDef => ({
  name,
  silhouette,
  landmark: 'court',
});

/** Names by biome, then row (index 0 = row 1), then slot clockwise. */
export const BLOCK_NAMES: Readonly<Record<BiomeId, readonly (readonly BlockNameDef[])[]>> = {
  jungle: [
    [
      e('Gorilla Grove', 'gorilla-rock'),
      c('Banana Stand', 'market-stalls'),
      e('Parrot Perch', 'aviary-dome'),
    ],
    [
      e('Tiger Temple', 'temple-ruin'),
      n('Kapok Roots', 'giant-roots'),
      e('Orangutan Towers', 'rope-towers'),
      n('Bamboo Thicket', 'bamboo-clump'),
    ],
    [
      e('Hippo Wallow', 'mud-pool'),
      c('Jungle Café', 'hut-cafe'),
      n('Vine Falls', 'waterfall'),
      e('Tapir Trail', 'log-shelter'),
      n('Strangler Fig', 'giant-tree'),
    ],
  ],
  arctic: [
    [
      e('Penguin Point', 'ice-floe'),
      c('Ice Cream Corner', 'kiosk-row'),
      e('Seal Rock', 'seal-rock'),
    ],
    [
      e('Polar Bear Peak', 'ice-cliff'),
      n('Snowball Stack', 'snow-boulders'),
      e('Walrus Beach', 'pebble-beach'),
      n('Icicle Gate', 'ice-arch'),
    ],
    [
      e('Arctic Fox Den', 'den-mound'),
      c('Igloo Café', 'igloo'),
      n('Frostbite Ridge', 'glacier'),
      e('Puffin Cliffs', 'sea-stack'),
      n('Ice Spikes', 'ice-spikes'),
    ],
  ],
  desert: [
    [
      e('Tortoise Garden', 'shell-dome'),
      c('Cactus Cantina', 'adobe-stalls'),
      e('Snake House', 'coil-tower'),
    ],
    [
      e('Lizard Lounge', 'basking-rocks'),
      n('Red Mesa', 'mesa'),
      e('Komodo Keep', 'stone-keep'),
      n('Cactus Patch', 'cactus-field'),
    ],
    [
      e('Gila Gulch', 'canyon-pen'),
      c('Oasis Bazaar', 'tent-bazaar'),
      n('Rock Arch', 'rock-arch'),
      e('Camel Corral', 'corral-dunes'),
      n('Hoodoo Spires', 'hoodoos'),
    ],
  ],
  savannah: [
    [
      e('Giraffe Heights', 'tall-trees'),
      c('Safari Snacks', 'safari-tents'),
      e('Zebra Plains', 'grass-plain'),
    ],
    [
      e('Lion Rock', 'pride-rock'),
      n('Balancing Rocks', 'boulder-pile'),
      e('Elephant Waterhole', 'waterhole'),
      n('Termite Mounds', 'termite-mounds'),
    ],
    [
      e('Rhino Range', 'mud-wallow'),
      c('Lookout Café', 'lookout-tower'),
      n('Baobab Tree', 'baobab'),
      e('Meerkat Mound', 'burrow-mound'),
      n('Acacia Grove', 'acacia'),
    ],
  ],
};
