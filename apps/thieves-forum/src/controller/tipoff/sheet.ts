// The real tip-off viewer in the play screen's tip sheet (SPEC §6.13, §6.17 "Tip-off", §12.6; BUILD_PLAN
// §8 [TF5] seam): TF4's `createTipViewer` (snapshot fitted to the screen, tap → nearest suspect
// outlined) adapted to TF5's selection-only `TipViewerFactory` — the TF5 sheet keeps its own fee, SEND
// GUARD and Cancel, so TF4's action bar is hidden. The JPEG arrives by blob transfer: this factory
// listens for `chunk`s on the phone's connection, acks complete blobs, and shows the image once its
// `blobId` (the snapshot id) is complete, whether the chunks come before or after the sheet opens.
// Never imports host code or Phaser.
import './tipoff.css';
import { createBlobReceiver, isChunk } from '../../shared/blob-transfer';
import type { TipViewerFactory } from '../tipViewer';
import { createTipViewer } from './viewer';

/** The slice of the phone's relay client this needs. */
export interface TipChannel {
  onMessage(cb: (data: unknown) => void): () => void;
  send(msg: unknown): void;
}

export function createTipViewerFactory(client: TipChannel): TipViewerFactory {
  /** Completed snapshots by blob id (one sheet at a time; the receiver revokes old URLs). */
  const done = new Map<number, string>();
  let showing: { id: number; setImage(url: string): void } | null = null;
  const receiver = createBlobReceiver({
    onComplete(b) {
      done.set(b.blobId, b.url);
      if (showing?.id === b.blobId) showing.setImage(b.url);
    },
    sendAck: (ack) => client.send(ack),
  });
  client.onMessage((d) => {
    if (isChunk(d)) receiver.receive(d);
  });

  return ({ snapshot, hits, onSelect }) => {
    const wrap = document.createElement('div');
    wrap.className = 'tip-embedded';
    wrap.dataset.tipViewer = 'live';
    const url = done.get(snapshot.id);
    const viewer = createTipViewer({
      parent: wrap,
      snapshot,
      hits,
      fee: 0,
      ...(url ? { url } : {}),
      onSend() {},
      onCancel() {},
    });
    // The stage picks on pointerdown; this runs after it (bubbling) and reports the pick.
    const onTap = () => onSelect(viewer.selected());
    wrap.addEventListener('pointerdown', onTap);
    const me = { id: snapshot.id, setImage: (u: string) => viewer.setImage(u) };
    showing = me;
    return {
      el: wrap,
      feed: (chunk) => void receiver.receive(chunk),
      destroy() {
        wrap.removeEventListener('pointerdown', onTap);
        viewer.destroy();
        wrap.remove();
        if (showing === me) showing = null;
        done.delete(snapshot.id);
      },
    };
  };
}
