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
import { Kit, PALETTE, PLAYER_COLORS } from '../shared/render/kit';
import { buildGate, buildVine, updateVine } from '../shared/render/zoo';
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
  /** Horizontal travel across the cycle (z), for climbs and swings. */
  travel?: [number, number];
  checkNet?: boolean;
  look?: KeeperLook;
  noFloor?: boolean;
  /** Frame centre along z (default 0). */
  centerZ?: number;
};

const vineSlot = {
  id: 'v',
  over: 'x',
  a: { x: 0, z: -3 },
  b: { x: 0, z: 3 },
  trunkSide: 1 as const,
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
  monkeyGate: {
    label: 'Monkey gate climb',
    rig: 'monkey',
    pose: (p) => ({ kind: 'gate', p }),
    dur: 1.25,
    height: 2.4,
    travel: [-1.2, 1.2],
    extra: (s) => {
      s.add(buildGate('closed', 0));
      return () => {};
    },
  },
  monkeyVine: {
    label: 'Monkey vine swing',
    rig: 'monkey',
    pose: (p) => ({ kind: 'vine', p }),
    dur: 1.5,
    height: 5.6,
    travel: [-3, 3],
    extra: (s, rig) => {
      const v = buildVine(vineSlot);
      s.add(v.root);
      return (p, t) => updateVine(v.rig, t, { p, hands: (rig as MonkeyRig).handsWorld });
    },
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
};

const names = (q.get('anims') ?? Object.keys(ANIMS).join(',')).split(',').filter((n) => ANIMS[n]);

const canvas = document.createElement('canvas');
document.body.style.margin = '0';
document.body.style.background = theme.color.background.hex;
document.body.appendChild(canvas);
const W = CELL * FRAMES;
const LABEL = 22;
const H = names.length * (CELL + LABEL);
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
(window as unknown as { __review: unknown }).__review = report;
document.body.dataset.ready = '1';
