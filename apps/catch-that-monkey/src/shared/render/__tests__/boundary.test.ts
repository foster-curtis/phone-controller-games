// The art boundary (SPEC §12.8, BUILD_PLAN CTMR0): every factory builds, every clip name (rev 7's
// included) returns a model and poses without throwing, and the zoo adapter builds the v2 fixture
// as per-block meshes. Runs in node: the net texture's canvas is a no-op stub (no pixels drawn).
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FIXTURE_MAP } from '../../../content/maps';
import {
  createCatchNetModel,
  createKeeperModel,
  createMonkeyModel,
  createZooModel,
  KEEPER_CLIPS,
  MONKEY_CLIPS,
  OVERVIEW_STYLE,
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
  it('lists the rev 7 clips and none of the removed ones', () => {
    for (const c of ['slide', 'hatShove'])
      expect(MONKEY_CLIPS as readonly string[], c).toContain(c);
    for (const c of ['slide', 'hatDown', 'hatPop'])
      expect(KEEPER_CLIPS as readonly string[], c).toContain(c);
    // Spelled in parts so the CTMR0 removal grep stays clean.
    for (const gone of ['gate' + 'Climb', 'vine' + 'Swing', 'rattle']) {
      expect(MONKEY_CLIPS as readonly string[]).not.toContain(gone);
      expect(KEEPER_CLIPS as readonly string[]).not.toContain(gone);
    }
  });

  it('every clip name returns a model with a pose', () => {
    for (const clip of MONKEY_CLIPS) {
      const m = createMonkeyModel();
      expect(m.root, clip).toBeInstanceOf(THREE.Object3D);
      expect(Number.isFinite(m.pose(clip, { p: 0.5 }, 0.5)), clip).toBe(true);
      m.dispose();
    }
    for (const clip of KEEPER_CLIPS) {
      const k = createKeeperModel('#2f5fd0', 'man');
      expect(k.root, clip).toBeInstanceOf(THREE.Object3D);
      expect(Number.isFinite(k.pose(clip, { p: 0.5, net: true }, 0.5)), clip).toBe(true);
      k.dispose();
    }
  });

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

  it('builds the v2 fixture as one mesh group per block, and updates', async () => {
    const zoo = createZooModel(FIXTURE_MAP);
    expect(zoo.blockers.length).toBeGreaterThan(0);
    expect([...zoo.blocks.keys()].sort()).toEqual(FIXTURE_MAP.blocks.map((b) => b.id).sort());
    for (const g of zoo.blocks.values()) expect(g).toBeInstanceOf(THREE.Object3D);
    expect(zoo).not.toHaveProperty('vines');
    expect(zoo).not.toHaveProperty('set' + 'Door');
    zoo.update(0.5);
    zoo.update(1.5);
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
    for (const c of Object.values(OVERVIEW_STYLE.biomeTint)) expect(c).toMatch(/^#/);
    for (const c of [OVERVIEW_STYLE.water, OVERVIEW_STYLE.ramp, OVERVIEW_STYLE.ledge])
      expect(c).toMatch(/^#/);
    expect(OVERVIEW_STYLE.slide).toMatch(/^#/);
    expect(OVERVIEW_STYLE.slideArrow).toMatch(/^#/);
    expect(OVERVIEW_STYLE).not.toHaveProperty('gateClosed');
    expect(OVERVIEW_STYLE.dotRadiusM).toBeGreaterThan(0);
  });
});
