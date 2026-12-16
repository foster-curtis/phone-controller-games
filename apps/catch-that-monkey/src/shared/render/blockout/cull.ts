// Per-camera distance culling of blocks (SPEC §6.17 "draw only what is near each camera", §12.8;
// BUILD_PLAN CTMR4). The TV draws one scene up to four times a frame, so visibility can't be one
// flag: each view gets its own three.js layer (1 + view), each block mesh is on the layers of the
// views that are near enough to see it, and the sun's shadow camera sees every layer (the shadow map
// is rendered once a frame for all views). Block meshes leave layer 0, so a camera only sees blocks
// once `setupCamera` has given it its view layer.
import * as THREE from 'three';

/** Views a culler can serve (layers 1..MAX_VIEWS; three.js has 32 layers). */
export const MAX_VIEWS = 8;

interface Entry {
  obj: THREE.Object3D;
  center: THREE.Vector3;
  radius: number;
}

export class BlockCuller {
  private readonly entries: Entry[] = [];

  constructor(blocks: Iterable<THREE.Object3D>) {
    const box = new THREE.Box3();
    const sphere = new THREE.Sphere();
    for (const obj of blocks) {
      obj.updateWorldMatrix(true, true);
      box.setFromObject(obj);
      if (box.isEmpty()) continue;
      box.getBoundingSphere(sphere);
      this.entries.push({ obj, center: sphere.center.clone(), radius: sphere.radius });
      obj.traverse((o) => {
        o.layers.disableAll();
        for (let v = 0; v < MAX_VIEWS; v++) o.layers.enable(1 + v);
      });
    }
  }

  /** Lets `camera` see everything on layer 0 plus the blocks culled for `view`. */
  static setupCamera(camera: THREE.Camera, view: number): void {
    camera.layers.set(0);
    camera.layers.enable(1 + view);
  }

  get count(): number {
    return this.entries.length;
  }

  /**
   * Culls for one view: blocks whose nearest point lies farther than `far` from `eye` (on the
   * ground plane) leave that view's layer. Returns how many stay.
   */
  update(view: number, eye: THREE.Vector3Like, far: number): number {
    const layer = 1 + view;
    let shown = 0;
    for (const e of this.entries) {
      const d = Math.hypot(e.center.x - eye.x, e.center.z - eye.z) - e.radius;
      const on = d <= far;
      if (on) shown++;
      e.obj.traverse((o) => (on ? o.layers.enable(layer) : o.layers.disable(layer)));
    }
    return shown;
  }

  /** Is this block on `view`'s layer now? */
  visibleIn(view: number, obj: THREE.Object3D): boolean {
    return obj.layers.isEnabled(1 + view);
  }
}
