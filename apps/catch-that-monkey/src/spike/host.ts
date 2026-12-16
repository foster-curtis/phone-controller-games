// Prediction spike, TV/laptop side (SPEC §2, §12.5; BUILD_PLAN CTM2, CTMR3): opens a room, runs the
// sim on `zoo-r4` (`?map=` any registry or debug map id; `?keepers=` 1–4, default 4) with bot keepers
// (the existing `createBots` API, `play` brains), takes the first phone as the monkey, sends it the round
// setup and streams snapshots to it alone at BALANCE.snapshotHz. Each round opens with the head start
// (keepers frozen on the plaza, BALANCE.headStartS), then the chase starts. Shows the code, a QR to the phone
// page and the debug numbers, plus the overview map (with the monkey: this is a dev page). A new
// round starts a few seconds after each ending. `window.__pcg`: code, sim state, stream stats (e2e).
import { createFixedStep, installDebug, qrMatrix, relayUrl } from '@pcg/game-kit';
import { createHostClient } from '@pcg/net-client';
import { BALANCE, ticks } from '../content/balance';
import { mapById, ZOO_R4 } from '../content/maps';
import {
  GAME_ID,
  MAX_PLAYERS,
  isPhoneMsg,
  type HostMsg,
  type InputTuple,
} from '../shared/messages';
import { PLAYER_COLORS } from '../shared/render/kit';
import { OverviewMap } from '../shared/render/overview';
import { createBots, type Bots } from '../shared/sim/bots';
import { toZooMap } from '../shared/sim/map';
import { createSim, IDLE } from '../shared/sim/sim';
import type { Inputs, Sim } from '../shared/sim/types';
import { PLAYER_COLOR_IDS } from '../shared/theme';
import { snapshotOf } from '../shared/viewer/fromSim';
import { createSnapshotStream } from '../shared/viewer/stream';
import type { RoundSetup } from '../shared/viewer/types';
import { wireBytes } from '../shared/viewer/codec';

const TICK_MS = 1000 / BALANCE.tickHz;
/** Hold an ending this long, then start a new round. */
const NEXT_ROUND_MS = 4000;
/** The C3 phone re-check runs the 4-keeper zoo unless `?map=` names another (unknown ids fall back). */
export const SPIKE_DEFAULT_MAP = ZOO_R4.id;
/** The head start (§6.2 step 5): the keepers stay frozen on the plaza, then the chase starts (no intro here). */
const HEAD_START_TICKS = ticks(BALANCE.headStartS);

function qrSvg(text: string): SVGSVGElement {
  const { size, modules } = qrMatrix(text);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const pad = 2;
  svg.setAttribute('viewBox', `${-pad} ${-pad} ${size + pad * 2} ${size + pad * 2}`);
  svg.setAttribute('class', 'spike-qr');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Phone QR code');
  let d = '';
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) if (modules[y * size + x]) d += `M${x} ${y}h1v1h-1z`;
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

export function startHost(): void {
  const q = new URLSearchParams(location.search);
  const keeperCount = Math.max(1, Math.min(4, Number(q.get('keepers')) || 4));
  const map = toZooMap(mapById(q.get('map') ?? SPIKE_DEFAULT_MAP) ?? ZOO_R4);
  const baseSeed = Number(q.get('seed')) || 1;

  document.body.dataset.spike = 'host';
  const page = document.createElement('main');
  page.className = 'spike-host';
  page.innerHTML = `
    <section class="spike-join">
      <h1>Prediction spike</h1>
      <p class="spike-code" data-spike="code">····</p>
      <div class="spike-qr-box"></div>
      <p class="spike-link"></p>
      <p class="spike-hint">Scan with the phone, turn it sideways and run. Add <code>&amp;predict=0</code> to compare without prediction, <code>&amp;lag=150</code> for extra round trip. On this page, <code>?map=zoo-r2|zoo-r3|zoo-r4|fixture</code> picks the zoo and <code>?keepers=1–4</code> the bots.</p>
    </section>
    <section class="spike-view"><div class="spike-map"></div><pre class="spike-numbers" data-spike="numbers"></pre></section>`;
  document.body.append(page);
  const codeEl = page.querySelector<HTMLElement>('.spike-code')!;
  const qrBox = page.querySelector<HTMLElement>('.spike-qr-box')!;
  const linkEl = page.querySelector<HTMLElement>('.spike-link')!;
  const mapBox = page.querySelector<HTMLElement>('.spike-map')!;
  const numbers = page.querySelector<HTMLElement>('.spike-numbers')!;

  const client = createHostClient({
    url: relayUrl(import.meta.env.VITE_RELAY_URL),
    game: GAME_ID,
    maxPlayers: MAX_PLAYERS,
  });

  // ── The round ──
  let roundId = 0;
  let sim: Sim;
  let bots: Bots;
  let setup: RoundSetup;
  let overview: OverviewMap;
  let endedAt = -1;
  let monkeyId: string | null = null;
  let latest: InputTuple | null = null;
  let ack = 0;
  let inputs = 0;
  const inputTimes: number[] = [];
  const stream = createSnapshotStream({
    send: (s) => {
      if (monkeyId) client.send({ t: 'snap', s } satisfies HostMsg, monkeyId);
    },
    hz: BALANCE.snapshotHz,
  });

  function newRound(): void {
    roundId++;
    const seed = baseSeed + roundId - 1;
    sim = createSim(map, keeperCount);
    bots = createBots(sim, { script: 'play', humanMonkey: true, humanKeepers: [], seed });
    setup = {
      roundId,
      mapId: map.id,
      keepers: sim.state.keepers.map((_, i) => ({
        name: `Bot ${i + 1}`,
        color: PLAYER_COLOR_IDS[i % PLAYER_COLOR_IDS.length]!,
        look: i % 2 ? 'woman' : 'man',
      })),
      seed,
      roundTicks: sim.state.roundTicks,
    };
    endedAt = -1;
    stream.reset();
    overview = new OverviewMap(map, {
      showMonkey: true,
      height: Math.round(Math.min(window.innerHeight * 0.6, 420)),
      translucent: false,
    });
    mapBox.replaceChildren(overview.canvas);
    if (monkeyId) client.send({ t: 'round', setup } satisfies HostMsg, monkeyId);
  }
  newRound();

  client.onMessage((from, data) => {
    if (!isPhoneMsg(data)) return;
    if (data.t === 'join') {
      if (monkeyId !== null && monkeyId !== from) return; // one monkey; others just watch nothing
      monkeyId = from;
      latest = null; // a reloaded phone counts its seq from 1 again
      client.send({ t: 'joined', name: data.name } satisfies HostMsg, from);
      client.send({ t: 'round', setup } satisfies HostMsg, from);
      stream.reset();
      return;
    }
    if (data.t === 'in' && from === monkeyId) {
      inputs++;
      inputTimes.push(performance.now());
      if (!latest || data.s[3] > latest[3]) latest = data.s;
    }
  });
  client.onPeer((change) => {
    if (change.event === 'left' && change.playerId === monkeyId) {
      monkeyId = null;
      latest = null;
    }
  });
  client.onRoom((room) => {
    codeEl.textContent = room.code;
    const url = `${location.origin}/spike?code=${room.code}&debug=1`;
    qrBox.replaceChildren(qrSvg(url));
    linkEl.textContent = url;
  });

  // ── The loop: the host is the only simulation (§2) ──
  const loop = createFixedStep({ stepMs: TICK_MS, maxSteps: 8 });
  let last = -1;
  function tick(): void {
    const now = performance.now();
    if (sim.state.simPhase === 'frozen') {
      if (endedAt < 0) endedAt = now;
      else if (now - endedAt > NEXT_ROUND_MS) newRound();
    }
    const input: Inputs = { monkey: IDLE, keepers: sim.state.keepers.map(() => IDLE) };
    if (latest) {
      input.monkey = { x: latest[0] / 100, z: latest[1] / 100, button: (latest[2] & 2) !== 0 };
      ack = latest[3];
    }
    bots.fill(input);
    sim.step(input);
    if (sim.state.simPhase === 'headStart' && sim.state.tick >= HEAD_START_TICKS) sim.startChase();
    stream.offer(now, () =>
      snapshotOf(sim.state, {
        roundId,
        ack,
        tickMs: TICK_MS,
        headStartLeftMs: Math.max(0, (HEAD_START_TICKS - sim.state.tick) * TICK_MS),
      }),
    );
  }
  let nextNumbers = 0;
  function frame(now: number): void {
    requestAnimationFrame(frame);
    loop.advance(last < 0 ? 0 : now - last, tick);
    last = now;
    const s = sim.state;
    overview.draw(
      s.keepers.map((k, i) => ({ pos: k.pos, color: PLAYER_COLORS[i % PLAYER_COLORS.length]! })),
      s.monkey.pos,
    );
    if (now < nextNumbers) return;
    nextNumbers = now + 250;
    while (inputTimes.length && now - inputTimes[0]! > 2000) inputTimes.shift();
    const st = stats();
    numbers.textContent = [
      `room ${client.code ?? '…'} · ${client.status} · relay RTT ${st.rttMs === null ? '–' : `${Math.round(st.rttMs)} ms`}`,
      `monkey phone ${monkeyId ?? 'none yet'} · inputs ${(inputTimes.length / 2).toFixed(1)}/s · last seq ${latest?.[3] ?? '–'}`,
      `snapshots sent ${st.sent} · ${BALANCE.snapshotHz} Hz target · last ${st.bytes} B`,
      `round ${roundId} · tick ${s.tick} · ${s.simPhase}${s.outcome ? ` (${s.outcome})` : ''}`,
      `monkey ${s.monkey.pos.x.toFixed(2)}, ${s.monkey.pos.z.toFixed(2)}`,
      `map ${map.id} · ${keeperCount} bot keepers · seed ${setup.seed}`,
    ].join('\n');
  }
  requestAnimationFrame(frame);

  function stats() {
    return {
      sent: stream.sent,
      bytes: stream.last ? wireBytes(stream.last) : 0,
      inputs,
      rttMs: client.getStats().rttMs,
      monkeyId,
      roundId,
      mapId: map.id,
    };
  }

  installDebug({
    code: () => client.code,
    state: () => sim.state,
    stats,
  });
  void client.start().catch((e: unknown) => {
    console.error('Catch That Monkey! spike: could not open a room', e);
    codeEl.textContent = 'no relay';
  });
}
