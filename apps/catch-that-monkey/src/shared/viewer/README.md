# Viewer

The monkey's private live view (SPEC §2, §4, §12.5): the host's snapshot stream (~15–20 Hz, latest-only), interpolation of the other characters, and the monkey's client-side prediction (the same `src/shared/sim/` code the host runs, injected as functions). No game imports here, so it can move into `@pcg/net-client` once a second game uses live snapshots. Built in CTM2; the API is frozen from then on (additive changes only, BUILD_PLAN §3).

| File           | What                                                                                                                                                                                                  |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `types.ts`     | Frozen formats: `Snapshot`, `RoundSetup`, codec signatures, `SNAPSHOT_BUDGET_BYTES`, `InterpBuffer`, `Predictor`                                                                                      |
| `codec.ts`     | `encodeSnapshot` / `decodeSnapshot`: a 13-slot JSON array, positions in integer cm, angles in integer mrad, enums as indexes; `null` for anything malformed                                           |
| `stream.ts`    | `createSnapshotStream({ send, hz, busy? })`: host side, called every tick, builds and sends only when due, skips while busy, never queues                                                             |
| `interp.ts`    | `createInterpBuffer({ delayMs, tickMs })`: arrival stamps mapped onto the host's tick timeline with a smoothed offset; draws `delayMs` behind, never past the newest snapshot                         |
| `predictor.ts` | `createPredictor({ restore, step, monkey, tick, correction })`: input log by `seq`, replay after `ack`, exponential ease, snap above `snapM`, at an ending, or after a gap > `RESYNC_GAP_MS` (500 ms) |
| `fromSim.ts`   | `snapshotOf(simState, meta)`: host side, structural types (no sim import)                                                                                                                             |
| `netsim.ts`    | `createNetSim({ latency, jitter, loss, seed })`: a seeded, in-order simulated link for tests                                                                                                          |

The game's side lives in `src/controller/monkey/predict.ts` (the predictor over the real sim) and `src/controller/monkey/scene.ts` (the phone scene).
