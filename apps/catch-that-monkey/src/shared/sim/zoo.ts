// The fixture zoo compiled for the sim (SPEC §6.5, §12.7; BUILD_PLAN CTMR0): the one map tests, the
// title scene and the dev pages share until CTMR1's generated zoos land. Its data lives in the map
// registry (src/content/maps/fixture.ts).
import { FIXTURE_MAP } from '../../content/maps/fixture';
import { toZooMap, type ZooMap } from './map';

export const FIXTURE_ZOO: ZooMap = toZooMap(FIXTURE_MAP);
