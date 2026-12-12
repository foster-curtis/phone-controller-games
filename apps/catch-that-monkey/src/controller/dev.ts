// Offline dev mode (`play.html?dev=1`, AGENTS.md; SPEC §6.13): no relay. The controller-kit local
// client drives the real app, the harness shows a live input-tuple readout and a switcher row with a
// sample of every screen, plus overlay toggles. `?screen=<id>` starts on one sample (e2e, screenshots).
// The lobby works offline: color, look, toggle and ready taps update the sample as the host would.
import { createDevHarness, createLocalClient } from '@pcg/controller-kit';
import {
  CTM_PROTOCOL,
  isPhoneMsg,
  type LobbyState,
  type PhoneMsg,
  type PhoneScreen,
} from '../shared/messages';
import { PLAYER_COLOR_IDS } from '../shared/theme';
import { createApp, type App } from './app';
import { SAMPLES, SAMPLE_IDS } from './samples';

const OVERLAY_ROWS = ['reconnecting', 'hostAway', 'rotate', 'kicked', 'closed'] as const;

/** The lobby after one phone tap, as the host would answer it (so the offline lobby feels live). */
export function applyLobbyIntent(lobby: LobbyState, m: PhoneMsg): LobbyState {
  const players = lobby.players.map((p) => {
    if (p.id !== lobby.you) return p;
    switch (m.t) {
      case 'color':
        return { ...p, color: m.color };
      case 'look':
        return m.look === 'random' ? p : { ...p, look: m.look };
      case 'monkeyToggle':
        return { ...p, monkeyToggle: m.on };
      case 'ready':
        return { ...p, ready: m.ready };
      default:
        return p;
    }
  });
  return { ...lobby, players, lookRandom: m.t === 'look' ? m.look === 'random' : lobby.lookRandom };
}

export function startDev(root: HTMLElement, search: string = location.search): App {
  const client = createLocalClient();
  const dev = createDevHarness(root);
  let shown: PhoneScreen | null = null;

  const show = (s: PhoneScreen) => {
    shown = s;
    client.emit({ t: 'screen', screen: s });
  };

  const app = createApp({
    root: dev.stage,
    client,
    code: 'DEVV',
    onSent: (m) => {
      if (m.t === 'in') dev.setReadout(m.s);
      else if (shown?.kind === 'lobby')
        show({ kind: 'lobby', lobby: applyLobbyIntent(shown.lobby, m) });
      else if (m.t === 'rulesNext' && shown?.kind === 'rules')
        show({ ...shown, card: Math.min(shown.card + 1, shown.cards - 1) });
    },
  });
  // The fake host answers the join like the real one.
  const send = client.send.bind(client);
  client.send = (d: unknown) => {
    send(d);
    if (isPhoneMsg(d) && d.t === 'join' && d.v === CTM_PROTOCOL)
      queueMicrotask(() => client.emit({ t: 'joined', name: d.name }));
  };
  dev.setReadout('[0, 0, 0, 0]');

  dev.addRow(
    'screen',
    SAMPLE_IDS.map((id) => ({ id, onClick: () => show(SAMPLES[id]!()) })),
  );
  dev.addRow(
    'color',
    PLAYER_COLOR_IDS.map((c) => ({
      id: c,
      onClick: () =>
        shown?.kind === 'lobby' &&
        show({ ...shown, lobby: applyLobbyIntent(shown.lobby, { t: 'color', color: c }) }),
    })),
  );
  dev.addRow(
    'overlay',
    OVERLAY_ROWS.map((name) => ({
      id: name,
      onClick: () => {
        const on = !app.overlays().includes(name);
        if (name === 'reconnecting') client.setStatus(on ? 'reconnecting' : 'open');
        else if (name === 'hostAway') client.setHostStatus(on ? 'away' : 'present');
        else app.setOverlay(name, on);
      },
    })),
  );

  const start = new URLSearchParams(search).get('screen');
  if (start && SAMPLES[start]) show(SAMPLES[start]());
  return app;
}
