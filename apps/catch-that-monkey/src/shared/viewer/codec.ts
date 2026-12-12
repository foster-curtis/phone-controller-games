// Snapshot codec (SPEC §12.5): a `Snapshot` as a compact JSON array, positions and velocities in
// integer centimeters, angles in integer milliradians, enums as small integers. `decodeSnapshot`
// checks every field and returns null for anything malformed (the phone drops it). Budget:
// SNAPSHOT_BUDGET_BYTES as JSON with 4 keepers. No game imports (BUILD_PLAN §8).
import type {
  DecodeSnapshot,
  EncodeSnapshot,
  KeeperSnap,
  MonkeySnap,
  MoveSnap,
  SnapshotPhase,
  SnapshotWire,
  V2,
} from './types';

/** Wire format version, the array's first element (a change here is a protocol change). */
export const WIRE_VERSION = 1;

const PHASES: readonly SnapshotPhase[] = ['headStart', 'chase', 'frozen'];
const DOORS = ['locked', 'open'] as const;
const KINDS = ['gate', 'vine'] as const;
const MODES = ['run', 'dive', 'down'] as const;
const OUTCOMES = [null, 'caught', 'timeUp'] as const;

/** Meters → integer centimeters; radians → integer milliradians. */
const cm = (v: number): number => Math.round(v * 100) || 0;
const mrad = (v: number): number => Math.round(v * 1000) || 0;
const int = (v: number): number => Math.round(v) || 0;

const encV = (p: V2): [number, number] => [cm(p.x), cm(p.z)];

function encMove(m: MoveSnap | null): unknown[] | 0 {
  if (!m) return 0;
  return [KINDS.indexOf(m.kind), m.id, ...encV(m.from), ...encV(m.to), int(m.start), int(m.end)];
}

function encMonkey(m: MonkeySnap): unknown[] {
  return [
    ...encV(m.pos),
    ...encV(m.vel),
    ...encV(m.cmd),
    mrad(m.facing),
    encMove(m.move),
    int(m.cooldownEnd),
    m.reach ? [KINDS.indexOf(m.reach.kind), m.reach.id, ...encV(m.reach.to)] : 0,
    m.prevButton ? 1 : 0,
    int(m.gatesClimbed),
    int(m.vinesSwung),
    cm(m.distance),
  ];
}

/** Keepers are one flat run of 6 numbers each. */
function encKeepers(ks: readonly KeeperSnap[]): number[] {
  const out: number[] = [];
  for (const k of ks)
    out.push(
      ...encV(k.pos),
      mrad(k.facing),
      MODES.indexOf(k.mode),
      int(k.modeStart),
      k.connected ? 1 : 0,
    );
  return out;
}

export const encodeSnapshot: EncodeSnapshot = (s) => [
  WIRE_VERSION,
  int(s.roundId),
  int(s.tick),
  PHASES.indexOf(s.phase),
  DOORS.indexOf(s.door),
  int(s.clockMs),
  int(s.ack),
  encMonkey(s.monkey),
  encKeepers(s.keepers),
  OUTCOMES.indexOf(s.outcome),
  int(s.endTick),
  int(s.caughtBy),
  s.netPos ? encV(s.netPos) : 0,
];

// ---- decode: every read checks its type; any failure throws Bad, caught once at the top ----

class Bad extends Error {}

const num = (v: unknown): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Bad();
  return v;
};
const str = (v: unknown): string => {
  if (typeof v !== 'string') throw new Bad();
  return v;
};
const arr = (v: unknown, n?: number): unknown[] => {
  if (!Array.isArray(v) || (n !== undefined && v.length !== n)) throw new Bad();
  return v;
};
function pick<T>(list: readonly T[], v: unknown): T {
  const i = num(v);
  if (!Number.isInteger(i) || i < 0 || i >= list.length) throw new Bad();
  return list[i]!;
}
const decV = (x: unknown, z: unknown): V2 => ({ x: num(x) / 100, z: num(z) / 100 });

function decMove(v: unknown): MoveSnap | null {
  if (v === 0) return null;
  const a = arr(v, 8);
  return {
    kind: pick(KINDS, a[0]),
    id: str(a[1]),
    from: decV(a[2], a[3]),
    to: decV(a[4], a[5]),
    start: num(a[6]),
    end: num(a[7]),
  };
}

function decMonkey(v: unknown): MonkeySnap {
  const a = arr(v, 14);
  const reach = a[9] === 0 ? null : arr(a[9], 4);
  return {
    pos: decV(a[0], a[1]),
    vel: decV(a[2], a[3]),
    cmd: decV(a[4], a[5]),
    facing: num(a[6]) / 1000,
    move: decMove(a[7]),
    cooldownEnd: num(a[8]),
    reach: reach
      ? { kind: pick(KINDS, reach[0]), id: str(reach[1]), to: decV(reach[2], reach[3]) }
      : null,
    prevButton: num(a[10]) === 1,
    gatesClimbed: num(a[11]),
    vinesSwung: num(a[12]),
    distance: num(a[13]) / 100,
  };
}

function decKeepers(v: unknown): KeeperSnap[] {
  const a = arr(v);
  if (a.length % 6 !== 0) throw new Bad();
  const out: KeeperSnap[] = [];
  for (let i = 0; i < a.length; i += 6)
    out.push({
      pos: decV(a[i], a[i + 1]),
      facing: num(a[i + 2]) / 1000,
      mode: pick(MODES, a[i + 3]),
      modeStart: num(a[i + 4]),
      connected: num(a[i + 5]) === 1,
    });
  return out;
}

export const decodeSnapshot: DecodeSnapshot = (wire) => {
  try {
    const a = arr(wire, 13);
    if (a[0] !== WIRE_VERSION) return null;
    const net = a[12] === 0 ? null : arr(a[12], 2);
    return {
      roundId: num(a[1]),
      tick: num(a[2]),
      phase: pick(PHASES, a[3]),
      door: pick(DOORS, a[4]),
      clockMs: num(a[5]),
      ack: num(a[6]),
      monkey: decMonkey(a[7]),
      keepers: decKeepers(a[8]),
      outcome: pick(OUTCOMES, a[9]),
      endTick: num(a[10]),
      caughtBy: num(a[11]),
      netPos: net ? decV(net[0], net[1]) : null,
    };
  } catch (e) {
    if (e instanceof Bad) return null;
    throw e;
  }
};

/** JSON size of an encoded snapshot, bytes (UTF-8; ids are ASCII). The debug overlay shows it. */
export function wireBytes(wire: SnapshotWire): number {
  return new TextEncoder().encode(JSON.stringify(wire)).length;
}
