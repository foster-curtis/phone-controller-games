// The art boundary (SPEC §12.8): every factory builds, every clip poses without throwing. Runs in
// node: the net texture's canvas is a no-op stub (no pixels are drawn here).
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateLayout } from '../../sim/layout';
import { toZooMap } from '../../sim/map';
import { TEST_ZOO_MAP } from '../../../content/maps';
import {
  createCatchNetModel,
  createKeeperModel,
  createMonkeyModel,
  createZooModel,
  KEEPER_CLIPS,
  MONKEY_CLIPS,
  OVERVIEW_STYLE,
  type DoorPose,
} from '../boundary';

const TIMES = [0, 0.4, 1.3];

const noop2d = new Proxy({}, { get: () => () => undefined, set: () => true });
const g = globalThis as { document?: unknown };
const hadDocument = 'document' in g;
beforeAll(() => {
  if (!hadDocument)
    g.document = { createElement: () => ({ width: 0, height: 0, getContext: () => noop2d }) };
});
afterAll(() => {
  if (!hadDocument) delete g.document;
});

describe('art boundary (§12.8)', () => {
  it('poses the monkey in every clip', () => {
    const m = createMonkeyModel();
    expect(m.root).toBeInstanceOf(THREE.Object3D);
    for (const clip of MONKEY_CLIPS) {
      for (const t of TIMES) {
        const lift = m.pose(clip, { speed: 4, stride: t * 9, p: t / 1.3 }, t);
        expect(Number.isFinite(lift), `${clip} @ ${t}`).toBe(true);
      }
    }
    const hands = m.hands(new THREE.Vector3());
    expect(Number.isFinite(hands.x)).toBe(true);
    m.dispose();
  });

  it('poses both keeper looks in every clip', () => {
    for (const look of ['man', 'woman'] as const) {
      const k = createKeeperModel('#2f5fd0', look);
      for (const clip of KEEPER_CLIPS) {
        for (const t of TIMES) {
          const lift = k.pose(clip, { speed: 5, stride: t * 9, p: t / 1.3, net: false }, t);
          expect(Number.isFinite(lift), `${look} ${clip} @ ${t}`).toBe(true);
        }
      }
      expect(Number.isFinite(k.hands(new THREE.Vector3()).y)).toBe(true);
      k.dispose();
    }
  });

  it('builds the zoo with its vines and takes every door pose', async () => {
    const layout = generateLayout(toZooMap(TEST_ZOO_MAP), 7);
    const zoo = createZooModel(TEST_ZOO_MAP, layout);
    expect(zoo.blockers.length).toBeGreaterThan(0);
    expect([...zoo.vines.keys()].sort()).toEqual([...layout.vines].sort());
    for (const v of zoo.vines.values()) {
      v.pose(null, 0.5);
      v.pose({ p: 0.5, hands: new THREE.Vector3(1, 2, 3) }, 0.5);
    }
    for (const pose of ['closed', 'slam', 'opening', 'open'] as DoorPose[]) {
      zoo.setDoor(pose, 0.2);
      expect(zoo.door).toBe(pose);
    }
    await zoo.ready;
    zoo.dispose();
  });

  it('drops the catch net and answers the art check', () => {
    const net = createCatchNetModel();
    const at = new THREE.Vector3(3, 0, 4);
    net.update(at, 0.5, new THREE.Vector3(5, 0, 4));
    expect(net.root.visible).toBe(true);
    expect(net.contains(new THREE.Vector3(3, 0.2, 4))).toBe(true);
    net.hide();
    expect(net.root.visible).toBe(false);
    net.dispose();
  });

  it('has an overview style', () => {
    expect(OVERVIEW_STYLE.gateClosed).toMatch(/^#/);
    expect(OVERVIEW_STYLE.dotRadiusM).toBeGreaterThan(0);
  });
});
