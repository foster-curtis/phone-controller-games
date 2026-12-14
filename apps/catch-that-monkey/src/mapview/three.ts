// Map viewer 3D zoo (BUILD_PLAN CTM8, `?3d=1`): the zoo from the art boundary for one map and one
// roll, with a drag-to-orbit camera. Loaded lazily by main.ts so the 2D viewer stays light.
// Renders on demand (on a new roll, a resize or a camera move), not every frame.
import * as THREE from 'three';
import type { MapDef, RoundLayout } from '../content/maps';
import { createZooModel, type ZooModel } from '../shared/render/boundary';
import { theme } from '../shared/theme';

export interface ThreeView {
  setRoll(def: MapDef, layout: RoundLayout): void;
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
  const target = new THREE.Vector3();
  let yaw = 0;
  let pitch = 0.95;
  let dist = 60;
  let zoo: ZooModel | null = null;
  let frames = 0;
  let queued = false;

  const draw = () => {
    queued = false;
    camera.position.set(
      target.x + Math.sin(yaw) * Math.cos(pitch) * dist,
      target.y + Math.sin(pitch) * dist,
      target.z + Math.cos(yaw) * Math.cos(pitch) * dist,
    );
    camera.lookAt(target);
    renderer.render(scene, camera);
    frames++;
  };
  const request = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(draw);
  };

  // Drag to orbit, wheel / pinch-free zoom with the wheel.
  let drag: { x: number; y: number } | null = null;
  const el = renderer.domElement;
  el.style.touchAction = 'none';
  el.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY };
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    if (!drag) return;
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
      dist = Math.min(140, Math.max(15, dist * (1 + Math.sign(e.deltaY) * 0.1)));
      request();
    },
    { passive: false },
  );

  return {
    canvas: renderer.domElement,
    setRoll(def, layout) {
      if (zoo) {
        scene.remove(zoo.root);
        zoo.dispose();
      }
      zoo = createZooModel(def, layout);
      scene.add(zoo.root);
      const { width, depth } = def.boundary;
      target.set(width / 2, 0, depth / 2);
      sun.position.set(width / 2 - 22, 40, depth / 2 + 18);
      sun.target.position.copy(target);
      dist = Math.max(width, depth) * 1.05;
      request();
      void zoo.ready.then(request);
    },
    resize(w, h) {
      renderer.setSize(w, h);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      request();
    },
    stats: () => ({
      frames,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    }),
    dispose() {
      zoo?.dispose();
      renderer.dispose();
      el.remove();
    },
  };
}
