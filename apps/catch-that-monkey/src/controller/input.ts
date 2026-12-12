// The keeper's input sender (SPEC §12.6): `[x, y, buttons, seq]` through controller-kit's
// `createInputSender` at its default fixed rates (30 Hz touched, 5 Hz idle, so a still thumb never
// goes stale under the host's 250 ms rule). Keepers send seq 0; the monkey's counter is CTM2's.
import { createInputSender, type InputSender } from '@pcg/controller-kit';
import { BTN_DIVE, type InputTuple, type PhoneMsg } from '../shared/messages';

export type InputSlot = 'x' | 'y' | 'buttons' | 'seq';

export { BTN_DIVE };

export function createPhoneSender(send: (msg: PhoneMsg) => void): InputSender<InputSlot> {
  return createInputSender<InputSlot>(
    {
      layout: ['x', 'y', 'buttons', 'seq'],
      analog: ['x', 'y'],
      buttons: { slot: 'buttons' },
      mode: { kind: 'fixedRate' },
    },
    (tuple) => send({ t: 'in', s: tuple as InputTuple }),
  );
}
