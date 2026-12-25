// Bar-line math for the music host (SPEC §6.10.6: intensity changes land on the next bar).

/**
 * Audio-clock time of the first bar line strictly after `now`, for a song whose bar 0 started at
 * `start` (seconds). Before the song starts, that is `start` itself.
 */
export function nextBarTime(now: number, start: number, bpm: number, beatsPerBar = 4): number {
  if (now < start) return start;
  const bar = (beatsPerBar * 60) / bpm;
  if (!(bar > 0) || !Number.isFinite(bar)) return now;
  return start + (Math.floor((now - start) / bar) + 1) * bar;
}
