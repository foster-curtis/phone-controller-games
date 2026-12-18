// Tip-off snapshots on the host (SPEC §6.13, §6.17, §12.6): on `tipOpen` the phone's sheet is recorded in
// the sim at once (the hot set at that step, through the `tipOpen` command) with the snapshot's targets,
// then the TV's live canvas is captured, encoded to a 960-px JPEG (TF4 `encodeSnapshot`, quality from
// `balance.tip`) with a hit area per character but the tipper's own, and sent to that phone only: the
// `tipSnapshot` header, then the bytes by blob transfer (TF4). Hit-area `targetId`s are opaque: numbered
// in screen order (left to right), never entity ids, so they say nothing about who joined first.
// The canvas capture is registered by the TV entry (`TIP_SNAPSHOT.capture`, main.ts): Phaser's
// `renderer.snapshot`, since a WebGL canvas reads blank without `preserveDrawingBuffer` (TF4 risk).
import { CONTENT } from '../../content';
import type { Content } from '../../content/types';
import { createBlobSender, type BlobSender } from '../../shared/blob-transfer';
import type { HostMsg } from '../../shared/messages';
import { encodeSnapshot, type SnapshotSource } from '../../shared/viewer/encode';
import type { ScreenBox } from '../../shared/viewer/hits';
import type { HitArea } from '../../shared/viewer/types';
import { FixedCamera, CHAR_UNIT_PX } from '../render/camera';
import type { EntityId, PlayerId, World } from '../sim/types';
import type { HandlerCtx } from './types';

/** A character's box on the 1920 × 1080 TV canvas: 60 rig units tall, about half as wide. */
const CHAR_H = 60 * CHAR_UNIT_PX;
const CHAR_W = 30 * CHAR_UNIT_PX;

/** Activities with no tappable character on screen (walking on or off the map). */
const OFF = new Set(['entering', 'leaving']);

export const TIP_SNAPSHOT: {
  /** The TV canvas as an image or canvas (set by main.ts once the market scene is up). */
  capture: (() => Promise<SnapshotSource>) | null;
} = { capture: null };

/** Hit-area targets for a sheet: screen boxes (in TV canvas px) and their characters. */
export interface SheetTargets {
  boxes: ScreenBox[];
  targets: { targetId: number; character: EntityId }[];
}

/**
 * Every character's screen box but `exclude`'s (the tipper), numbered 1… in screen order (x, then y),
 * so the opaque `targetId` carries nothing about entity ids or join order (SPEC §6.11).
 */
export function sheetTargets(world: World, exclude: EntityId): SheetTargets {
  const camera = new FixedCamera();
  const chars = world.characters
    .filter((c) => c.id !== exclude && !OFF.has(c.activity.k))
    .map((c) => ({ c, at: camera.toScreen({ x: c.x, y: c.y }) }))
    .sort((a, b) => a.at.x - b.at.x || a.at.y - b.at.y || a.c.id - b.c.id);
  const boxes: ScreenBox[] = [];
  const targets: SheetTargets['targets'] = [];
  chars.forEach(({ c, at }, i) => {
    const targetId = i + 1;
    boxes.push({ id: targetId, x: at.x - CHAR_W / 2, y: at.y - CHAR_H, w: CHAR_W, h: CHAR_H });
    targets.push({ targetId, character: c.id });
  });
  return { boxes, targets };
}

// ---- one blob sender for the TV (TF4: one blob in flight per phone) ------------------------------

let sendFn: ((msg: HostMsg, to: PlayerId) => void) | null = null;
const sender: BlobSender = createBlobSender({ send: (to, chunk) => sendFn?.(chunk, to) });
/** Snapshot ids double as blob ids; they start at the wall clock so a TV reload never reuses one. */
let nextTip = Date.now();

export const tipBlobs = (): BlobSender => sender;

/** The last sheet sent to each phone (debug hooks only: `?debug=1` e2e). */
const lastSheets = new Map<
  PlayerId,
  { tip: number; hits: HitArea[]; targets: SheetTargets['targets'] }
>();
export const lastSheet = (player: PlayerId) => lastSheets.get(player) ?? null;

/**
 * A phone tapped Tip guard: records the sheet in the sim now (targets + hot set at the next step),
 * then captures, encodes and sends the snapshot to that phone only.
 */
export async function openTip(
  ctx: HandlerCtx,
  player: PlayerId,
  content: Content = CONTENT,
): Promise<void> {
  const world = ctx.world();
  const me = ctx.character(player);
  if (!world || !me || !ctx.playing() || me.activity.k !== 'free') return;
  const tip = nextTip++;
  const { boxes, targets } = sheetTargets(world, me.id);
  ctx.command({ k: 'tipOpen', player, tip, targets });
  const capture = TIP_SNAPSHOT.capture;
  if (!capture) return; // no TV canvas (tests, stress mode): the sheet still expires on its own
  const t = content.balance.tip;
  const shot = await encodeSnapshot(await capture(), t.snapshotW, {
    boxes,
    quality: t.jpegQuality,
  });
  lastSheets.set(player, { tip, hits: shot.hits, targets });
  ctx.send(
    {
      t: 'tipSnapshot',
      snapshot: { id: tip, w: shot.w, h: shot.h, mime: shot.mime, bytes: shot.blob.size },
      hits: shot.hits,
      fee: t.fee,
      endsInMs: t.snapshotTtlMs,
    },
    player,
  );
  sendFn = ctx.send;
  await sender.add(player, tip, shot.blob);
}
