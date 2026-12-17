// dev/review.html (dev only; SPEC §6.17, art/README.md): art-review sheets. Each row is one
// animation, sampled into N frames across its cycle, rendered side by side so a whole move reads at
// a glance. Also runs the art checks the review asks for and publishes them on `window.__review`:
//   - floor: the lowest vertex of the character (net included) per frame; nothing may go under y=0
//   - netOutside: the share of the caught monkey's vertices outside the catch net's bag
// Params: `anims=a,b,c` (rows, see ANIMS), `frames=N`, `view=three|side|front|back`, `cell=px`.
import * as THREE from 'three';
import {
  CATCH_GETUP_S,
  CATCH_R,
  CatchNet,
  KeeperRig,
  MonkeyRig,
  gloatSpot,
  lerp,
  seg,
  smooth,
  type KeeperLook,
  type KeeperPose,
  type MonkeyPose,
} from '../shared/render/characters';
import { mapById } from '../content/maps';
import { centroid } from '../shared/render/blockout/poly';
import { createZooModel } from '../shared/render/boundary';
import { SPECIES, speciesGeometry, type SpeciesId } from '../shared/render/models/animals';
import { Kit, PALETTE, PLAYER_COLORS } from '../shared/render/kit';
import { heightAt } from '../shared/sim/geom';
import { theme } from '../shared/theme';

const q = new URLSearchParams(location.search);
const FRAMES = Number(q.get('frames') ?? 6);
const VIEW = q.get('view') ?? 'three';
const CELL = Number(q.get('cell') ?? 240);

type Anim = {
  label: string;
  rig: 'monkey' | 'keeper';
  /** Pose at progress p (0..1) through the cycle. */
  pose: (p: number) => MonkeyPose | KeeperPose;
  /** Seconds for one cycle (drives `time` for wobble terms). */
  dur: number;
  height: number;
  /** Extra scenery and per-frame updates. */
  extra?: (s: THREE.Scene, rig: MonkeyRig | KeeperRig) => (p: number, t: number) => void;
  /** Horizontal travel across the cycle (z), for moves that cover ground. */
  travel?: [number, number];
  checkNet?: boolean;
  look?: KeeperLook;
  noFloor?: boolean;
  /** Frame centre along z (default 0). */
  centerZ?: number;
};

const ANIMS: Record<string, Anim> = {
  monkeyIdle: {
    label: 'Monkey idle',
    rig: 'monkey',
    pose: () => ({ kind: 'idle' }),
    dur: 6,
    height: 1.2,
  },
  monkeyRun: {
    label: 'Monkey run',
    rig: 'monkey',
    pose: (p) => ({ kind: 'run', speed: 5.5, stride: p * Math.PI * 2 }),
    dur: 0.5,
    height: 1.2,
  },
  monkeyCaught: {
    label: 'Monkey caught',
    rig: 'monkey',
    pose: (p) => ({ kind: 'caught', t: 0.3 + p * 2 }),
    dur: 2,
    height: 1.2,
    checkNet: true,
  },
  monkeyDance: {
    label: 'Monkey dance',
    rig: 'monkey',
    pose: (p) => ({ kind: 'dance', t: p * 2 }),
    dur: 2,
    height: 1.2,
  },
  keeperIdle: {
    label: 'Keeper idle',
    rig: 'keeper',
    pose: () => ({ kind: 'idle' }),
    dur: 4,
    height: 2.1,
  },
  keeperRun: {
    label: 'Keeper run',
    rig: 'keeper',
    pose: (p) => ({ kind: 'run', speed: 5.5, stride: p * Math.PI * 2 }),
    dur: 0.55,
    height: 1.6,
  },
  keeperDive: {
    label: 'Keeper dive',
    rig: 'keeper',
    pose: (p) => ({ kind: 'dive', p }),
    dur: 0.5,
    height: 2.4,
  },
  keeperGetUp: {
    label: 'Keeper miss: straight into getting up',
    rig: 'keeper',
    pose: (p) => ({ kind: 'getUp', p }),
    dur: 1,
    height: 1.6,
  },
  keeperGloat: {
    label: 'Catcher: foot on the handle, head shake',
    rig: 'keeper',
    pose: (p) => ({ kind: 'gloat', t: p * 0.9 }),
    dur: 0.9,
    height: 1.8,
  },
  catchScene: {
    label: 'Catch: THWOMP, the catcher gets up and gloats',
    rig: 'keeper',
    pose: () => ({ kind: 'idle' }),
    dur: 2.4,
    height: 2.4,
    noFloor: true,
    centerZ: 1.3,
    extra: (s, rig) => {
      const keeper = rig as KeeperRig;
      const monkey = new MonkeyRig();
      const net = new CatchNet();
      s.add(monkey.root, net.root);
      const dir = new THREE.Vector3(0, 0, 1);
      const lie = new THREE.Vector3(0, 0, CATCH_R + 0.3 + 1.2);
      const spot = new THREE.Vector3();
      return (p) => {
        const t = p * 2.4;
        monkey.root.rotation.y = Math.PI / 2;
        monkey.root.position.y = monkey.pose({ kind: 'caught', t: t + 0.3 }, t);
        net.update(new THREE.Vector3(), t + 0.12, new THREE.Vector3(0, 0, 3));
        const yaw = gloatSpot(new THREE.Vector3(), dir, spot);
        const k = smooth(seg(t, CATCH_GETUP_S * 0.45, CATCH_GETUP_S));
        keeper.root.position.set(lerp(lie.x, spot.x, k), 0, lerp(lie.z, spot.z, k));
        keeper.root.rotation.y = lerp(Math.PI, yaw, k);
        const kp: KeeperPose =
          t < CATCH_GETUP_S
            ? { kind: 'getUp', p: t / CATCH_GETUP_S, net: false }
            : { kind: 'gloat', t: t - CATCH_GETUP_S };
        keeper.root.position.y = keeper.pose(kp, t);
      };
    },
  },
  womanIdle: {
    label: 'Keeper (woman) idle',
    rig: 'keeper',
    look: 'woman',
    pose: () => ({ kind: 'idle' }),
    dur: 4,
    height: 2.1,
  },
  womanRun: {
    label: 'Keeper (woman) run',
    rig: 'keeper',
    look: 'woman',
    pose: (p) => ({ kind: 'run', speed: 5.5, stride: p * Math.PI * 2 }),
    dur: 0.55,
    height: 1.8,
  },
  womanDive: {
    label: 'Keeper (woman) dive',
    rig: 'keeper',
    look: 'woman',
    pose: (p) => ({ kind: 'dive', p }),
    dur: 0.5,
    height: 2.4,
  },
  keeperCheer: {
    label: 'Keeper cheer',
    rig: 'keeper',
    pose: (p) => ({ kind: 'cheer', t: p * 0.9 }),
    dur: 0.9,
    height: 2.4,
  },
  keeperSlump: {
    label: 'Keeper slump',
    rig: 'keeper',
    pose: (p) => ({ kind: 'slump', t: p * 2 }),
    dur: 2,
    height: 1.6,
  },
  monkeyKeySwipe: {
    label: 'Monkey key swipe',
    rig: 'monkey',
    pose: (p) => ({ kind: 'keySwipe', t: p * 0.9 }),
    dur: 0.9,
    height: 1.5,
  },
  monkeyHatShove: {
    label: 'Monkey hat shove',
    rig: 'monkey',
    pose: (p) => ({ kind: 'hatShove', t: p * 0.75 }),
    dur: 0.75,
    height: 2.2,
  },
  monkeySlide: {
    label: 'Monkey slide',
    rig: 'monkey',
    pose: (p) => ({ kind: 'slide', p }),
    dur: 0.8,
    height: 1.3,
  },
  introScene: {
    label: 'Intro: swipes the keys, then shoves the hat down',
    rig: 'keeper',
    pose: () => ({ kind: 'idle' }),
    dur: 2.2,
    height: 2.2,
    noFloor: true,
    centerZ: 0.3,
    extra: (s, rig) => {
      const keeper = rig as KeeperRig;
      const monkey = new MonkeyRig();
      s.add(monkey.root);
      return (p) => {
        const t = p * 2.2;
        const shove = t - 1.05;
        // Swipe at the belt, hop round to the front, then up at the hat.
        const k = smooth(seg(t, 0.6, 1.05));
        monkey.root.position.set(lerp(0.35, 0, k), 0, lerp(0.75, 0.62, k));
        monkey.root.rotation.y = lerp(-2.7, Math.PI, k);
        monkey.root.position.y = monkey.pose(
          shove < 0 ? { kind: 'keySwipe', t } : { kind: 'hatShove', t: Math.min(shove, 0.79) },
          t,
        );
        const kp: KeeperPose =
          t < 0.3
            ? { kind: 'idle' }
            : shove < 0.36
              ? { kind: 'huh', t: t - 0.3 }
              : { kind: 'hatDown', t: shove - 0.36 };
        keeper.root.position.y = keeper.pose(kp, t);
      };
    },
  },
  keeperHuh: {
    label: 'Keeper huh?',
    rig: 'keeper',
    look: 'woman',
    pose: (p) => ({ kind: 'huh', t: p * 0.9 }),
    dur: 0.9,
    height: 1.9,
  },
  keeperHatDown: {
    label: 'Keeper hat down: tugging at it',
    rig: 'keeper',
    pose: (p) => ({ kind: 'hatDown', t: p * 1.5 }),
    dur: 1.5,
    height: 1.9,
  },
  womanHatDown: {
    label: 'Keeper (woman) hat down',
    rig: 'keeper',
    look: 'woman',
    pose: (p) => ({ kind: 'hatDown', t: p * 1.5 }),
    dur: 1.5,
    height: 1.9,
  },
  keeperHatPop: {
    label: 'Keeper hat pop (GO!)',
    rig: 'keeper',
    pose: (p) => ({ kind: 'hatPop', p }),
    dur: 0.8,
    height: 2.5,
  },
  keeperSlide: {
    label: 'Keeper slide',
    rig: 'keeper',
    pose: (p) => ({ kind: 'slide', p }),
    dur: 0.8,
    height: 2.5,
  },
};

const ZOO = q.get('zoo');
const names = ZOO
  ? []
  : (q.get('anims') ?? Object.keys(ANIMS).join(',')).split(',').filter((n) => ANIMS[n]);

const canvas = document.createElement('canvas');
document.body.style.margin = '0';
document.body.style.background = theme.color.background.hex;
document.body.appendChild(canvas);
const W = ZOO ? Number(q.get('w') ?? 960) : CELL * FRAMES;
const LABEL = 22;
const H = ZOO ? Number(q.get('h') ?? 540) : names.length * (CELL + LABEL);
canvas.style.width = `${W}px`;
canvas.style.height = `${H}px`;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.setScissorTest(true);
renderer.shadowMap.enabled = true;

function stage(): THREE.Scene {
  const s = new THREE.Scene();
  s.background = new THREE.Color(PALETTE.sky);
  s.add(new THREE.HemisphereLight(0xe8f4ff, 0x9a8a5a, 1.9));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.3);
  sun.position.set(-4, 8, 5);
  sun.castShadow = true;
  s.add(sun);
  const k = new Kit();
  k.cyl(6, 6, 0.2, PALETTE.sand, { y: -0.2 }, 24);
  const ground = k.mesh();
  ground.receiveShadow = true;
  s.add(ground);
  // A thin floor line so anything below y = 0 shows as cut off.
  return s;
}

function camera(height: number, cz = 0): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(34, 1, 0.1, 80);
  const d = 4.2 + Math.max(0, height - 1.6) * 2.2;
  const look = new THREE.Vector3(0, height * 0.5, cz);
  if (VIEW === 'side') c.position.set(d, height * 0.55, cz);
  else if (VIEW === 'front') c.position.set(0, height * 0.6 + 0.3, cz + d);
  else if (VIEW === 'back') c.position.set(0, height * 0.6 + 0.3, cz - d);
  else c.position.set(d * 0.62, height * 0.75 + 0.6, cz + d * 0.78);
  c.lookAt(look);
  return c;
}

const tmp = new THREE.Vector3();
function minY(root: THREE.Object3D): number {
  let m = Infinity;
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.visible) return;
    let vis = true;
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) vis = false;
    if (!vis) return;
    const pos = o.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      tmp.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      if (tmp.y < m) m = tmp.y;
    }
  });
  return m;
}

/** Share of the monkey's vertices outside the dome ellipsoid. */
function outsideNet(monkey: THREE.Object3D, net: CatchNet): number {
  let out = 0;
  let n = 0;
  monkey.updateMatrixWorld(true);
  monkey.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.visible) return;
    const pos = o.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      tmp.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      n++;
      if (!net.contains(tmp)) out++;
    }
  });
  return n ? out / n : 0;
}

const report: Record<string, { floor: number[]; netOutside?: number[] }> = {};
const labelCtx: HTMLDivElement[] = [];

names.forEach((name, row) => {
  const a = ANIMS[name]!;
  report[name] = { floor: [] };
  const lab = document.createElement('div');
  Object.assign(lab.style, {
    position: 'absolute',
    left: '6px',
    top: `${row * (CELL + LABEL) + 3}px`,
    font: '600 14px system-ui, sans-serif',
    color: '#fff',
  });
  lab.textContent = a.label;
  document.body.appendChild(lab);
  labelCtx.push(lab);
  for (let f = 0; f < FRAMES; f++) {
    const p = FRAMES === 1 ? 0.5 : f / (FRAMES - 1);
    const t = p * a.dur;
    const s = stage();
    const rig =
      a.rig === 'monkey'
        ? new MonkeyRig()
        : new KeeperRig(PLAYER_COLORS[row % PLAYER_COLORS.length]!, a.look);
    s.add(rig.root);
    const more = a.extra?.(s, rig);
    if (a.travel) rig.root.position.z = a.travel[0] + (a.travel[1] - a.travel[0]) * p;
    const lift = (rig as MonkeyRig).pose(a.pose(p) as MonkeyPose, t);
    rig.root.position.y = lift;
    rig.root.updateMatrixWorld(true);
    if (a.rig === 'monkey') (rig as MonkeyRig).pose(a.pose(p) as MonkeyPose, t);
    more?.(p, t);
    if (a.checkNet) {
      const net = new CatchNet();
      s.add(net.root);
      net.update(new THREE.Vector3(0, 0, 0), 0.3 + p * 2, new THREE.Vector3(-2.2, 0.35, 1));
      (report[name].netOutside ??= []).push(Number(outsideNet(rig.root, net).toFixed(3)));
    }
    report[name].floor.push(Number(minY(rig.root).toFixed(3)));
    const cam = camera(a.height, a.centerZ);
    cam.aspect = 1;
    cam.updateProjectionMatrix();
    const x = f * CELL;
    const y = H - (row + 1) * (CELL + LABEL);
    renderer.setViewport(x, y, CELL, CELL);
    renderer.setScissor(x, y, CELL, CELL);
    renderer.render(s, cam);
  }
});
if (ZOO === 'animals') animalSheet();
else if (ZOO) zooShot(ZOO);

/** `?zoo=animals`: every species alone, side-on, three-quarter and head-on (`only=a,b`, `t=`, `cell=`). */
function animalSheet(): void {
  const only = q.get('only')?.split(',');
  const ids = (Object.keys(SPECIES) as SpeciesId[]).filter((id) => !only || only.includes(id));
  const VIEWS = [Math.PI / 2, 0.65, 0.04];
  const cols = Number(q.get('cols') ?? 2) * VIEWS.length;
  const rows = Math.ceil((ids.length * VIEWS.length) / cols);
  renderer.setSize(cols * CELL, rows * CELL, false);
  canvas.style.width = `${cols * CELL}px`;
  canvas.style.height = `${rows * CELL}px`;
  const t = Number(q.get('t') ?? 0.4);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  ids.forEach((id, i) => {
    const s = stage();
    const g = speciesGeometry(id);
    const body = new THREE.Mesh(g.body, material);
    const head = new THREE.Mesh(g.head, material);
    body.castShadow = head.castShadow = true;
    const p = SPECIES[id].idle(t);
    head.position.set(...SPECIES[id].neck);
    head.rotation.set(p.nod ?? 0, (p.turn ?? 0) * 0.4, 0, 'YXZ');
    body.add(head);
    s.add(body);
    const box = new THREE.Box3().setFromObject(body);
    const mid = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length();
    const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 60);
    for (const [k, a] of VIEWS.entries()) {
      const d = size * 1.95;
      cam.position.set(
        mid.x + Math.sin(a) * d,
        mid.y + size * [0.2, 0.75, 0.35][k]!,
        mid.z + Math.cos(a) * d,
      );
      cam.lookAt(mid);
      const c = (i * VIEWS.length + k) % cols;
      const row = Math.floor((i * VIEWS.length + k) / cols);
      renderer.setViewport(c * CELL, (rows - 1 - row) * CELL, CELL, CELL);
      renderer.setScissor(c * CELL, (rows - 1 - row) * CELL, CELL, CELL);
      renderer.render(s, cam);
    }
    const lab = document.createElement('div');
    Object.assign(lab.style, {
      position: 'absolute',
      left: `${((i * VIEWS.length) % cols) * CELL + 6}px`,
      top: `${Math.floor((i * VIEWS.length) / cols) * CELL + 4}px`,
      font: '600 14px system-ui, sans-serif',
      color: '#14161a',
    });
    lab.textContent = id;
    document.body.appendChild(lab);
  });
}

/**
 * `?zoo=<map id>`: the dressed zoo from any camera. `cam=x,y,z&look=x,y,z&fov=` is a free camera;
 * `block=<id>` stands at the game's follow distance looking at one block (`from=` degrees round it,
 * 0 = from the plaza side); `who=x,z,yaw;…` puts keepers down for scale, `monkey=x,z,yaw` the monkey.
 */
function zooShot(id: string): void {
  const found = mapById(id);
  // `fountain=` tries another fountain radius (m) without touching the map.
  const map = found && {
    ...found,
    plaza: {
      ...found.plaza,
      fountainRadius: Number(q.get('fountain') ?? found.plaza.fountainRadius),
    },
  };
  if (!map) throw new Error(`No map ${id}`);
  const nums = (key: string) => q.get(key)?.split(',').map(Number);
  const t = Number(q.get('t') ?? 1);
  const s = stage();
  s.remove(s.children.at(-1)!); // the review stand
  const zoo = createZooModel(map);
  zoo.update(t);
  s.add(zoo.root);
  const cam = new THREE.PerspectiveCamera(Number(q.get('fov') ?? 50), W / H, 0.1, 400);
  const block = map.blocks.find((b) => b.id === q.get('block'));
  const target = new THREE.Vector3(...(nums('look') ?? [map.center.x, 0, map.center.z]));
  if (block) {
    const o = centroid(block.outline);
    const a =
      Math.atan2(map.center.x - o.x, map.center.z - o.z) +
      (Number(q.get('from') ?? 0) * Math.PI) / 180;
    const d = Number(q.get('dist') ?? 11);
    target.set(o.x, block.floorHeight + 1.6, o.z);
    cam.position.set(
      o.x + Math.sin(a) * d,
      block.floorHeight + Number(q.get('up') ?? 6.2),
      o.z + Math.cos(a) * d,
    );
  } else cam.position.set(...((nums('cam') ?? [54.5, 60, 110]) as [number, number, number]));
  cam.lookAt(target);
  const put = (root: THREE.Object3D, lift: number, [x, z, yaw]: number[]) => {
    root.position.set(x!, heightAt(map, x!, z!) + lift, z!);
    root.rotation.y = yaw ?? 0;
    s.add(root);
  };
  (q.get('who') ?? '')
    .split(';')
    .filter(Boolean)
    .forEach((w, i) => {
      const k = new KeeperRig(PLAYER_COLORS[i % PLAYER_COLORS.length]!, i % 2 ? 'woman' : 'man');
      put(k.root, k.pose({ kind: 'run', speed: 5.5, stride: 1 + i }, t), w.split(',').map(Number));
    });
  const m = nums('monkey');
  if (m) {
    const rig = new MonkeyRig();
    put(rig.root, rig.pose({ kind: 'run', speed: 5.5, stride: 1.2 }, t), m);
  }
  const sun = s.children.find((o) => o instanceof THREE.DirectionalLight) as THREE.DirectionalLight;
  sun.position.set(target.x - 14, 30, target.z + 16);
  sun.target.position.copy(target);
  s.add(sun.target);
  const box = Number(q.get('shadow') ?? 22);
  Object.assign(sun.shadow.camera, { left: -box, right: box, top: box, bottom: -box, far: 90 });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.08;
  sun.shadow.bias = -0.0015;
  renderer.setViewport(0, 0, W, H);
  renderer.setScissor(0, 0, W, H);
  renderer.render(s, cam);
  report['zoo'] = { floor: [] };
  document.body.dataset['calls'] = String(renderer.info.render.calls);
  document.body.dataset['triangles'] = String(renderer.info.render.triangles);
}
(window as unknown as { __review: unknown }).__review = report;
document.body.dataset.ready = '1';
