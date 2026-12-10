// poses.html: every animation the spike's success test asks for (SPEC §5), side by side, live.
// Monkey: idle, run, gate climb, vine swing, caught, victory dance. Keeper: idle, run, dive,
// down after a miss, get up. `?t=` freezes time (seconds) for screenshots; `?back=1` shows the
// characters from behind (how the phone sees the monkey).
import * as THREE from 'three';
import '../common/style.css';
import {
  CatchNet,
  KeeperRig,
  MonkeyRig,
  type KeeperPose,
  type MonkeyPose,
} from '../render/characters';
import { Kit, PALETTE, PLAYER_COLORS } from '../render/kit';

const q = new URLSearchParams(location.search);
const frozen = q.has('t') ? Number(q.get('t')) : null;
const back = q.get('back') === '1';

const canvas = document.createElement('canvas');
canvas.className = 'gl';
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.setScissorTest(true);
renderer.shadowMap.enabled = true;

type Cell = {
  label: string;
  scene: THREE.Scene;
  cam: THREE.PerspectiveCamera;
  tick: (t: number) => void;
};

function stage(): THREE.Scene {
  const s = new THREE.Scene();
  s.background = new THREE.Color(PALETTE.sky);
  s.add(new THREE.HemisphereLight(0xe8f4ff, 0x9a8a5a, 1.9));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.3);
  sun.position.set(-4, 8, 5);
  sun.castShadow = true;
  s.add(sun);
  const k = new Kit();
  k.cyl(2.2, 2.3, 0.2, PALETTE.sand, { y: -0.2 }, 16);
  const ground = k.mesh();
  ground.receiveShadow = true;
  s.add(ground);
  return s;
}

function camFor(height: number): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(36, 1, 0.1, 50);
  const d = 4.4 + Math.max(0, height - 1.6) * 2.4;
  const z = back ? -d : d;
  c.position.set(d * 0.32, height + 1.3, z);
  c.lookAt(0, height * (height > 2 ? 0.7 : 0.55), 0);
  return c;
}

function monkeyCell(
  label: string,
  pose: (t: number) => MonkeyPose,
  extra?: (s: THREE.Scene, m: MonkeyRig) => (t: number) => void,
  frameHeight = 1.2,
): Cell {
  const scene = stage();
  const m = new MonkeyRig();
  scene.add(m.root);
  const more = extra?.(scene, m);
  return {
    label,
    scene,
    cam: camFor(frameHeight),
    tick: (t) => {
      m.root.position.y = m.pose(pose(t), t);
      more?.(t);
    },
  };
}

function keeperCell(label: string, pose: (t: number) => KeeperPose, color: string): Cell {
  const scene = stage();
  const k = new KeeperRig(color);
  scene.add(k.root);
  return {
    label,
    scene,
    cam: camFor(1.6),
    tick: (t) => {
      k.root.position.y = k.pose(pose(t), t);
    },
  };
}

// A short gate prop for the climb cell.
function gateProp(s: THREE.Scene): void {
  const k = new Kit();
  for (let i = 0; i < 5; i++) k.box(0.09, 1.6, 0.09, PALETTE.red, { x: -0.9 + i * 0.45, y: 0.25 });
  k.box(2, 0.16, 0.12, PALETTE.red, { y: 1.7 });
  k.box(0.36, 0.42, 0.14, PALETTE.yellow, { y: 1.0, z: 0.1 });
  const m = k.mesh();
  m.rotation.y = Math.PI / 2;
  s.add(m);
}

const cycle = (t: number, len: number) => (t % len) / len;
const cells: Cell[] = [
  monkeyCell('Monkey · idle', () => ({ kind: 'idle' })),
  monkeyCell('Monkey · run', (t) => ({ kind: 'run', speed: 5.5, stride: t * 12.6 })),
  monkeyCell(
    'Monkey · gate climb',
    (t) => ({ kind: 'gate', p: Math.min(1, cycle(t, 2.2) * 1.4) }),
    (s, m) => {
      gateProp(s);
      return (t) => {
        const p = Math.min(1, cycle(t, 2.2) * 1.4);
        m.root.position.z = -1.1 + 2.2 * p;
      };
    },
    2.6,
  ),
  monkeyCell(
    'Monkey · vine swing',
    (t) => ({ kind: 'vine', p: Math.min(1, cycle(t, 2.4) * 1.3) }),
    (s, m) => {
      const rope = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 1, 5).translate(0, -0.5, 0),
        new THREE.MeshLambertMaterial({ color: PALETTE.vine }),
      );
      s.add(rope);
      const anchor = new THREE.Vector3(0, 6, 0);
      return (t) => {
        const p = Math.min(1, cycle(t, 2.4) * 1.3);
        m.root.position.z = -1.6 + 3.2 * p;
        m.root.updateMatrixWorld(true);
        m.pose({ kind: 'vine', p }, t);
        const dir = m.handsWorld.clone().sub(anchor);
        rope.visible = p > 0.1 && p < 0.88;
        rope.position.copy(anchor);
        rope.scale.set(1, dir.length(), 1);
        rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.normalize());
      };
    },
    3.6,
  ),
  monkeyCell(
    'Monkey · caught',
    (t) => ({ kind: 'caught', t }),
    (s) => {
      const net = new CatchNet();
      s.add(net.root);
      return (t) =>
        net.update(new THREE.Vector3(0, 0, 0), (t % 3) + 0.2, new THREE.Vector3(-2, 0.3, 1));
    },
  ),
  monkeyCell('Monkey · victory dance', (t) => ({ kind: 'dance', t })),
  keeperCell('Keeper · idle', () => ({ kind: 'idle' }), PLAYER_COLORS[0]),
  keeperCell(
    'Keeper · run',
    (t) => ({ kind: 'run', speed: 5.5, stride: t * 11 }),
    PLAYER_COLORS[1],
  ),
  keeperCell(
    'Keeper · dive (net swing)',
    (t) => ({ kind: 'dive', p: Math.min(1, cycle(t, 1.4) * 2) }),
    PLAYER_COLORS[2],
  ),
  keeperCell(
    'Keeper · down after a miss',
    (t) => ({ kind: 'down', t, getUp: 0 }),
    PLAYER_COLORS[3],
  ),
  keeperCell(
    'Keeper · get up',
    (t) => ({ kind: 'down', t, getUp: Math.min(1, cycle(t, 1.6) * 1.5) }),
    PLAYER_COLORS[0],
  ),
  keeperCell('Keeper · cheer (catch)', (t) => ({ kind: 'cheer', t }), PLAYER_COLORS[1]),
];

const labels = cells.map((c) => {
  const el = document.createElement('div');
  el.className = 'tag';
  el.style.position = 'fixed';
  el.style.background = '#2b1d12';
  el.textContent = c.label;
  document.body.appendChild(el);
  return el;
});

function frame(now: number): void {
  requestAnimationFrame(frame);
  const W = window.innerWidth;
  const H = window.innerHeight;
  renderer.setSize(W, H, false);
  const cols = W > H ? 6 : 3;
  const rows = Math.ceil(cells.length / cols);
  const cw = W / cols;
  const ch = H / rows;
  const t = frozen ?? now / 1000;
  cells.forEach((c, i) => {
    const x = (i % cols) * cw;
    const y = Math.floor(i / cols) * ch;
    c.tick(t);
    c.cam.aspect = cw / ch;
    c.cam.updateProjectionMatrix();
    renderer.setViewport(x, H - y - ch, cw, ch);
    renderer.setScissor(x, H - y - ch, cw, ch);
    renderer.render(c.scene, c.cam);
    Object.assign(labels[i]!.style, {
      left: `${x + 6}px`,
      top: `${y + 6}px`,
      fontSize: '12px',
      padding: '2px 8px',
    });
  });
}
requestAnimationFrame(frame);
