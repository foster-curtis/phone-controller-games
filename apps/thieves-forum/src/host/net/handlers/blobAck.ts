// `blobAck` (SPEC §12.6, TF4 blob transfer): the phone has every chunk of a tip snapshot; the TV's
// sender forgets it (registry file added by TF14).
import { tipBlobs } from '../snapshot';
import { defineHandler } from '../types';

export default defineHandler({
  t: 'blobAck',
  handle(msg, from) {
    tipBlobs().ack(from, msg);
  },
});
