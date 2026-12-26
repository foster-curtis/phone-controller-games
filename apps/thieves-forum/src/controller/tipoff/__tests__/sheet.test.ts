// The tip sheet's real viewer (SPEC §6.13, §6.17, §12.6; BUILD_PLAN TF14): blob chunks on the phone's
// connection become the snapshot image (before or after the sheet opens) and are acked; a tap reports
// the outlined suspect to the TF5 sheet, whose own SEND GUARD sends it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bytesToBase64, chunkBase64 } from '../../../shared/blob-transfer';
import type { HitArea, TipSnapshot } from '../../../shared/viewer/types';
import { createTipViewerFactory, type TipChannel } from '../sheet';

const snapshot: TipSnapshot = { id: 42, w: 960, h: 540, mime: 'image/jpeg', bytes: 3 };
const hits: HitArea[] = [{ targetId: 5, x: 100, y: 100, w: 40, h: 60 }];

function channel() {
  let listener: ((d: unknown) => void) | null = null;
  const sent: unknown[] = [];
  const ch: TipChannel = {
    onMessage(cb) {
      listener = cb;
      return () => (listener = null);
    },
    send: (m) => void sent.push(m),
  };
  const deliver = (blobId: number) => {
    const parts = chunkBase64(bytesToBase64(new Uint8Array([1, 2, 3])));
    parts.forEach((b64, i) => listener?.({ t: 'chunk', blobId, i, n: parts.length, b64 }));
  };
  return { ch, sent, deliver };
}

afterEach(() => document.body.replaceChildren());

describe('createTipViewerFactory', () => {
  it('shows the image when its blob completes, and acks it', () => {
    URL.createObjectURL = vi.fn(() => 'blob:snap');
    const { ch, sent, deliver } = channel();
    const viewer = createTipViewerFactory(ch)({ snapshot, hits, onSelect() {} });
    document.body.append(viewer.el);
    const img = viewer.el.querySelector<HTMLImageElement>('[data-role=snapshot]')!;
    expect(img.getAttribute('src')).toBeNull();
    deliver(42);
    expect(img.getAttribute('src')).toBe('blob:snap');
    expect(sent).toEqual([{ t: 'blobAck', blobId: 42 }]);
    // Embedded: TF4's own action bar is hidden by CSS (the TF5 sheet has the fee, SEND and Cancel).
    expect(viewer.el.classList.contains('tip-embedded')).toBe(true);
  });

  it('a blob that arrived before the sheet opened shows at once', () => {
    URL.createObjectURL = vi.fn(() => 'blob:early');
    const { ch, deliver } = channel();
    const make = createTipViewerFactory(ch);
    deliver(42);
    const viewer = make({ snapshot, hits, onSelect() {} });
    expect(viewer.el.querySelector('[data-role=snapshot]')!.getAttribute('src')).toBe('blob:early');
  });

  it('a tap reports the nearest suspect', () => {
    const { ch } = channel();
    const onSelect = vi.fn();
    const viewer = createTipViewerFactory(ch)({ snapshot, hits, onSelect });
    document.body.append(viewer.el);
    const stage = viewer.el.querySelector<HTMLElement>('[data-role=stage]')!;
    stage.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 960, height: 540, right: 960, bottom: 540 }) as DOMRect;
    stage.dispatchEvent(
      new MouseEvent('pointerdown', { clientX: 120, clientY: 130, bubbles: true }),
    );
    expect(onSelect).toHaveBeenLastCalledWith(5);
    viewer.destroy();
    expect(document.body.children).toHaveLength(0);
  });
});
