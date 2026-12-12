// The monkey's lazy scene chunk, from the controller's side (SPEC §3, §12.10): a tiny loader with
// no three.js in it. `loadMonkeyScene()` starts the dynamic import (call it the moment the role
// screen says monkey, so it loads during the escape intro) and resolves to `mountMonkeyScene`.
// Everything heavy (three.js, the World, the sim for prediction, the viewer) lives behind it.
import type { mountMonkeyScene as Mount } from './scene';

export type { MonkeyClient, MonkeyScene, MonkeySceneOptions, MonkeySceneStats } from './scene';
export type { Quality } from './quality';

let loading: Promise<{ mountMonkeyScene: typeof Mount }> | null = null;

/** Starts (once) and returns the scene chunk's import. */
export function loadMonkeyScene(): Promise<{ mountMonkeyScene: typeof Mount }> {
  loading ??= import('./scene');
  return loading;
}
