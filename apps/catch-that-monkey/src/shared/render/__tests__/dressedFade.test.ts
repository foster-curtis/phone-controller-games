// The see-through fade over the dressed zoo (SPEC §12.8; BUILD_PLAN CTM17): an animal fades with the
// block it stands on, and camera rays skip a block's small pieces.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { mapById } from '../../../content/maps';
import { buildBlockout } from '../blockout';
import { BlockerIndex, clearFades, prepareFade } from '../cameras';
import { BLOCKER_INDICES } from '../models/detail';
import { PENS } from '../models/animals';

const map = mapById('zoo-r4')!;

/** The fades the batched animals' shader would read, after its before-render hook ran. */
function animalFades(mesh: THREE.BatchedMesh): () => number[] {
  const material = mesh.material as THREE.Material;
  const shader = {
    uniforms: {} as Record<string, { value: THREE.DataTexture }>,
    vertexShader: THREE.ShaderLib.lambert.vertexShader,
    fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
  };
  material.onBeforeCompile(shader as never, null as never);
  expect(shader.vertexShader).toContain('vCtmFade = texelFetch');
  expect(shader.fragmentShader).toContain('float ctmFade = vCtmFade');
  const camera = new THREE.PerspectiveCamera();
  return () => {
    mesh.onBeforeRender(
      { coordinateSystem: THREE.WebGLCoordinateSystem } as never,
      new THREE.Scene(),
      camera,
      mesh.geometry,
      material,
      null as never,
    );
    return [...(shader.uniforms['uCtmFades']!.value.image.data as Float32Array)];
  };
}

describe('the fade over dressed blocks', () => {
  it('fades the animals of a faded block, and only those', () => {
    const zoo = buildBlockout(map);
    const mesh = zoo.animals.root.getObjectByName('animals') as THREE.BatchedMesh;
    const read = animalFades(mesh);
    const pen = map.blocks.find((b) => b.silhouette === 'gorilla-rock')!;
    const state = prepareFade(zoo.blocks.get(pen.id)!);
    expect(read().every((f) => f === 0)).toBe(true);
    state.uCtmFade.value = 1;
    const homes = PENS['gorilla-rock']!.homes.length;
    // A body and a head each, for every pen of this kind that is faded (one here).
    expect(read().filter((f) => f === 1)).toHaveLength(homes * 2);
    clearFades();
    expect(read().every((f) => f === 0)).toBe(true);
    zoo.dispose();
  });

  it('leaves small pieces out of the camera-ray index', () => {
    const zoo = buildBlockout(map);
    let all = 0;
    let rayed = 0;
    for (const block of zoo.blocks.values()) {
      const count = block.geometry.index!.count;
      const used = block.geometry.userData[BLOCKER_INDICES] as number;
      expect(used).toBeGreaterThan(0);
      expect(used).toBeLessThanOrEqual(count);
      all += count / 3;
      rayed += used / 3;
    }
    expect(rayed).toBeLessThan(all);
    const index = new BlockerIndex([...zoo.blocks.values()]);
    expect(index.triangleCount).toBeLessThanOrEqual(rayed);
    zoo.dispose();
  });
});
