// The viewer (SPEC §2, §12.5): the host's snapshot stream, the phone's interpolation and the
// monkey's prediction, extraction-ready (no game imports, BUILD_PLAN §8). Viewer API frozen at CTM2
// (BUILD_PLAN §3): additive changes only.
export * from './types';
export { WIRE_VERSION, decodeSnapshot, encodeSnapshot, wireBytes } from './codec';
export { createSnapshotStream, type SnapshotStream, type SnapshotStreamOptions } from './stream';
export { createInterpBuffer, type InterpBufferImpl, type InterpBufferOptions } from './interp';
export {
  RESYNC_GAP_MS,
  createPredictor,
  type PredictorImpl,
  type PredictorOptions,
} from './predictor';
export { createNetSim, type NetSim, type NetSimOptions } from './netsim';
export { snapshotOf, type SimLike, type SnapshotMeta } from './fromSim';
