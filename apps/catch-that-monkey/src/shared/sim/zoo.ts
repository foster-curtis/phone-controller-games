// The spike's one test zoo (SPEC §6.5), compiled for the sim. Its data lives in the map registry
// (src/content/maps/testZoo.ts, SPEC §12.7); this name stays for the modules and tests that use it.
import { TEST_ZOO_MAP } from '../../content/maps/testZoo';
import { toZooMap, type ZooMap } from './map';

export const TEST_ZOO: ZooMap = toZooMap(TEST_ZOO_MAP);
