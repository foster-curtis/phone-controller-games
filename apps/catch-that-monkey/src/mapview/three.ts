// Map viewer 3D zoo (BUILD_PLAN CTM8, CTMR0, CTMR7, `?3d=1`; SPEC §6.5, §12.7): the block-out zoo from
// the art boundary for one map, with block names floating over each block and two cameras: a
// drag-to-orbit one (renders every frame) and the "walk camera",
// the TV follow rig (`TV_RIG`, terrain clamp on) behind the walk body, rendered each frame it is
// fed. Loaded lazily by main.ts so the 2D viewer stays light.
import * as THREE from 'three';
import type { MapDef } from '../content/maps';
import { createZooModel, type ZooModel } from '../shared/render/boundary';
import { FollowCam, TV_RIG } from '../shared/render/cameras';
import { heightAt, yawOf } from '../shared/sim/geom';
import { font, theme } from '../shared/theme';
import { polyCentroid } from './draw';
import type { WalkView } from './walk';

export interface ThreeView {
  setMap(def: MapDef): void;
  /** Walk camera on or off (off: the orbit camera). */
  setWalkCamera(on: boolean): void;
  /** Walk camera: the body for this frame (renders now); `dt` seconds since the last call. */
  followWalk(body: WalkView, dt: number): void;
  /** The walk camera's forward on the ground (for camera-relative sticks). */
  forward(): { x: number; z: number };
  resize(w: number, h: number): void;
  readonly canvas: HTMLCanvasElement;
  /** Frames rendered and the last frame's draw calls (e2e). */
  stats(): { frames: number; calls: number; triangles: number };
  dispose(): void;
}

export function createThreeView(host: HTMLElement): ThreeView {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.domElement.className = 'mapview-gl';
  host.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(theme.zoo.sky.num);
  scene.add(new THREE.HemisphereLight(0xe8f4ff, 0x9a8a5a, 1.9));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.3);
  scene.add(sun, sun.target);

  const camera = new THREE.PerspectiveCamera(45, 1, 1, 400);
  const follow = new FollowCam(TV_RIG, false, 400, 0);
  // The walk stick is read against this camera (main.ts), so it must trail turns, not lock to them.
  follow.mode = 'lag';
  let walkCam = false;
  let aspect = 1;
  let lastPos: { x: number; z: number } | null = null;
  const marker = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.45, 1.5, 16),
    new THREE.MeshStandardMaterial({ color: theme.players.cobalt.fill.num }),
  );
  marker.visible = false;
  scene.add(marker);
  const labels = new THREE.Group();
  scene.add(labels);
  const target = new THREE.Vector3();
  let yaw = 0;
  let pitch = 0.95;
  let dist = 60;
  let zoo: ZooModel | null = null;
  let curDef: MapDef | null = null;
  let frames = 0;

  const draw = () => {
    camera.position.set(
      target.x + Math.sin(yaw) * Math.cos(pitch) * dist,
      target.y + Math.sin(pitch) * dist,
      target.z + Math.cos(yaw) * Math.cos(pitch) * dist,
    );
    camera.lookAt(target);
    renderer.render(scene, camera);
    frames++;
  };
  /** A name sprite: brand ink on a paper plate, drawn once into a canvas. */
  const nameSprite = (text: string, accent: string): THREE.Sprite => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 96;
    const cg = c.getContext('2d')!;
    cg.fillStyle = theme.color.brandPaper.hex;
    cg.globalAlpha = 0.9;
    cg.beginPath();
    cg.roundRect(4, 4, 504, 88, 20);
    cg.fill();
    cg.globalAlpha = 1;
    cg.strokeStyle = accent;
    cg.lineWidth = 6;
    cg.stroke();
    cg.font = `600 44px ${font.sans}`;
    cg.textAlign = 'center';
    cg.textBaseline = 'middle';
    cg.fillStyle = theme.color.brandInk.hex;
    cg.fillText(text, 256, 50, 480);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
    sp.scale.set(10, 1.875, 1);
    sp.renderOrder = 10;
    return sp;
  };
  const clearLabels = () => {
    for (const ch of [...labels.children]) {
      const sp = ch as THREE.Sprite;
      sp.material.map?.dispose();
      sp.material.dispose();
      labels.remove(sp);
    }
  };
  // The orbit view renders every frame (a block-out is cheap), so the frame count in `stats()` runs.
  let alive = true;
  const request = () => {};
  const loop = () => {
    if (!alive) return;
    if (!walkCam && curDef) draw();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  // Drag to orbit, wheel / pinch-free zoom with the wheel.
  let drag: { x: number; y: number } | null = null;
  const el = renderer.domElement;
  el.style.touchAction = 'none';
  el.addEventListener('pointerdown', (e) => {
    if (walkCam) return;
    drag = { x: e.clientX, y: e.clientY };
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    if (!drag || walkCam) return;
    yaw -= (e.clientX - drag.x) * 0.006;
    pitch = Math.min(1.45, Math.max(0.25, pitch + (e.clientY - drag.y) * 0.005));
    drag = { x: e.clientX, y: e.clientY };
    request();
  });
  const end = () => (drag = null);
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (walkCam) return;
      dist = Math.min(140, Math.max(15, dist * (1 + Math.sign(e.deltaY) * 0.1)));
      request();
    },
    { passive: false },
  );

  return {
    canvas: renderer.domElement,
    setMap(def) {
      if (zoo) {
        scene.remove(zoo.root);
        zoo.dispose();
      }
      zoo = createZooModel(def);
      scene.add(zoo.root);
      clearLabels();
      for (const b of def.blocks) {
        const c = polyCentroid(b.outline);
        const sp = nameSprite(b.name, theme.zoo[`${b.biome}Accent` as const].hex);
        sp.position.set(c.x, b.floorHeight + (b.kind === 'solid' ? 6.5 : 3), c.z);
        labels.add(sp);
      }
      curDef = def;
      follow.ground = (x, z) => heightAt(def, x, z);
      const width = def.across;
      const depth = def.across;
      target.set(width / 2, 0, depth / 2);
      sun.position.set(width / 2 - 22, 40, depth / 2 + 18);
      sun.target.position.copy(target);
      dist = Math.max(width, depth) * 1.05;
      request();
      void zoo.ready.then(request);
    },
    setWalkCamera(on) {
      walkCam = on;
      marker.visible = on;
      lastPos = null;
      if (!on) request();
    },
    followWalk(body, dt) {
      if (!walkCam || !curDef) return;
      const speed = lastPos && dt > 0 ? Math.hypot(body.x - lastPos.x, body.z - lastPos.z) / dt : 0;
      const first = lastPos === null;
      lastPos = { x: body.x, z: body.z };
      marker.position.set(body.x, body.y + 0.75, body.z);
      const at = new THREE.Vector3(body.x, body.y, body.z);
      const facing = yawOf(body.facing);
      follow.setAspect(aspect);
      if (first) follow.snapTo(at, facing);
      else follow.update(at, facing, speed, dt);
      renderer.render(scene, follow.camera);
      frames++;
    },
    forward: () => follow.forward(),
    resize(w, h) {
      renderer.setSize(w, h);
      aspect = w / Math.max(1, h);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      request();
    },
    stats: () => ({
      frames,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    }),
    dispose() {
      alive = false;
      clearLabels();
      zoo?.dispose();
      renderer.dispose();
      el.remove();
    },
  };
}
