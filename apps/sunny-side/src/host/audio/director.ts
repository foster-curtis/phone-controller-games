// Host audio director (SPEC §6.10.3, §6.10.6): turns sim events, snapshot edges, match events and
// the round clock into engine cues and music changes, per the cue map in ./cues. Pure TS (no DOM, no
// Phaser): sim/ and match/ stay audio-free and the director only reads what they emit.
import type { AudioEngine, MusicHost, Song } from '@pcg/audio-kit';
import type { MatchEvent, MatchView } from '../match/types';
import type { SimEvent, SimSnapshot } from '../sim/types';
import { STEP_MS } from '../match/config';
import type { CueId } from '../../audio/sounds';
import {
  BOIL_OVER_EGGS,
  BUMP_SPEED,
  COUNTDOWN_DUCK_DB,
  DUCK,
  KO_DELAY_MS,
  SHRINK_WARN_LEAD_MS,
  SLAM_TICKS,
  SLAM_TICK_PITCH,
} from './cues';

export interface AudioDirectorDeps {
  engine: Pick<AudioEngine, 'play' | 'duck' | 'setPaused' | 'stopAll'>;
  music: Pick<MusicHost, 'play' | 'setIntensity' | 'setLevel' | 'stop' | 'sting'>;
  song: Song;
  /** Match `COUNTDOWN_MS`: the live countdown length. */
  countdownMs: number;
  /** `SIM_CONFIG.arena.holdMs`: full-size pan time before the shrink. */
  holdMs: number;
  /** The countdown cue's `nominalMs` from the bank tuning (what `timeScale` stretches). */
  countdownNominalMs: number;
  /** Called with each cue id that was started (the debug ring buffer). */
  onCue?(id: CueId): void;
}

export interface AudioDirector {
  /** Once per fixed sim step, with that step's events (maybe none) and its raw snapshot. */
  onSimEvents(events: readonly SimEvent[], snapshot: SimSnapshot): void;
  onMatchEvent(event: MatchEvent, view: MatchView): void;
  /** Starts the lobby music for the current phase (call once after the music host loads). */
  startMusic(view: MatchView): void;
  /** Host tab hidden: drop pending SFX and play nothing until visible again. */
  setPaused(paused: boolean): void;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Fade-out of the loop before a sting: about one bar. */
const barMs = (song: Song) => ((song.beatsPerBar ?? 4) * 60_000) / song.bpm;

type MusicState = 'stopped' | 'lobby' | 'round';

export function createAudioDirector(deps: AudioDirectorDeps): AudioDirector {
  const { engine, music, song } = deps;
  let paused = false;
  let musicState: MusicState = 'stopped';
  let intensity = 0;

  // Round state, reset at each countdown.
  let steps = 0;
  let shrinkFired = false;
  let warned = false;
  let ringOuts = 0;
  let wasShrinking = false;
  let prevCharge = new Map<string, number>();
  let prevMax = new Set<string>();
  let prevWindup = new Map<string, number>();

  const play = (id: CueId, opts?: Parameters<AudioEngine['play']>[1]) => {
    if (paused) return;
    if (engine.play(id, opts) !== false) deps.onCue?.(id);
  };

  const raise = (level: number) => {
    if (level <= intensity) return;
    intensity = level;
    music.setIntensity(level);
  };

  const resetRound = () => {
    steps = 0;
    shrinkFired = false;
    warned = false;
    ringOuts = 0;
    wasShrinking = false;
    intensity = 0;
    prevCharge = new Map();
    prevMax = new Set();
    prevWindup = new Map();
  };

  const toLobbyMusic = () => {
    if (musicState === 'lobby') return;
    musicState = 'lobby';
    intensity = 0;
    music.play(song, { intensity: 0, level: 'lobby' });
  };

  const onPhase = (phase: MatchView['phase']) => {
    switch (phase) {
      case 'lobby':
      case 'rules':
        toLobbyMusic();
        return;
      case 'countdown': {
        resetRound();
        if (musicState === 'stopped') music.play(song, { intensity: 0, level: 'full' });
        else {
          music.setLevel('full');
          music.setIntensity(0);
        }
        musicState = 'round';
        // The music dips for the whole countdown so the boom on "go" lands cleanly.
        if (!paused) engine.duck(COUNTDOWN_DUCK_DB, deps.countdownMs);
        play('countdown', { timeScale: deps.countdownMs / deps.countdownNominalMs });
        return;
      }
      case 'playing':
        return; // the countdown's last step is the burner_ignite boom
      case 'results':
      case 'matchEnd':
        musicState = 'stopped';
        music.stop(barMs(song));
        if (!paused) music.sting(phase === 'results' ? 'round' : 'match');
        return;
    }
  };

  return {
    onSimEvents(events, snap) {
      if (paused) return;
      steps++;
      for (const e of events) {
        switch (e.type) {
          case 'collision': {
            const { min, full } = BUMP_SPEED;
            if (e.speed < min) break;
            play('egg_bump', { amount: clamp01((e.speed - min) / (full - min)) });
            break;
          }
          case 'slam':
            play('slam_release', { amount: clamp01(e.charge) });
            break;
          case 'eliminated':
            ringOuts++;
            play(shrinkFired ? 'ring_out_hot' : 'ring_out');
            engine.duck(DUCK.db, DUCK.ms);
            break;
          case 'ghostSpawned':
            play('ghost_spawn');
            break;
          case 'pulse':
            play('ghost_pulse');
            break;
          case 'shrinkStart':
            shrinkFired = true;
            play('shrink_start');
            raise(1);
            break;
          case 'dash':
            break;
        }
      }

      // Snapshot edges: this step's snapshot against the last.
      const charge = new Map<string, number>();
      const max = new Set<string>();
      for (const egg of snap.eggs) {
        const before = prevCharge.get(egg.id) ?? 0;
        charge.set(egg.id, egg.slamCharge);
        SLAM_TICKS.forEach((t, i) => {
          if (before < t && egg.slamCharge >= t) play('slam_tick', { pitch: SLAM_TICK_PITCH[i] });
        });
        if (egg.slamMax) {
          max.add(egg.id);
          if (!prevMax.has(egg.id)) play('slam_max');
        }
      }
      const windup = new Map<string, number>();
      for (const g of snap.ghosts) {
        windup.set(g.id, g.windup);
        if ((prevWindup.get(g.id) ?? 0) === 0 && g.windup > 0) play('ghost_windup');
      }
      prevCharge = charge;
      prevMax = max;
      prevWindup = windup;

      // The round clock: the sim has no pre-shrink signal, so count fixed play steps.
      if (!warned && steps * STEP_MS >= deps.holdMs - SHRINK_WARN_LEAD_MS) {
        warned = true;
        if (!shrinkFired) play('shrink_warn');
      }

      // Music: boil over at the last eggs (after someone rang out) or when the shrink bottoms out.
      if (ringOuts > 0 && snap.eggs.length <= BOIL_OVER_EGGS) raise(2);
      if (wasShrinking && !snap.arena.shrinking) raise(2);
      wasShrinking = snap.arena.shrinking;
    },

    onMatchEvent(e, view) {
      switch (e.type) {
        case 'phase':
          onPhase(e.phase);
          break;
        case 'score':
          if (e.reason === 'knockout') play('score_ko', { delayMs: KO_DELAY_MS });
          else {
            play('score_survivor');
            if (!paused) engine.duck(DUCK.db, DUCK.ms);
          }
          break;
        case 'emoji':
          play('emoji_pop');
          break;
        case 'joined':
          if (view.phase === 'lobby') play('player_join');
          break;
        case 'ready':
          if (view.phase === 'lobby' && e.ready) play('ready');
          break;
        default:
          break;
      }
    },

    startMusic(view) {
      if (view.phase === 'lobby' || view.phase === 'rules') toLobbyMusic();
    },

    setPaused(p) {
      if (p === paused) return;
      paused = p;
      engine.setPaused(p);
      if (p) engine.stopAll();
    },
  };
}
