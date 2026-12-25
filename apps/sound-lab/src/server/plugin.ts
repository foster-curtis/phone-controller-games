// Dev-only Vite plugin (PLATFORM decision #14): the Save endpoint, a read endpoint for Revert, and
// a hot-reload event when a bank file changes on disk. `apply: 'serve'`, so a build has none of it.
import { resolve } from 'node:path';
import { BANK_PATH_PATTERN, SAVE_ENDPOINT } from '@pcg/audio-kit';
import type { Plugin } from 'vite';
import { BANK_CHANGED_EVENT, READ_ENDPOINT } from '../lab/protocol';
import { handleSave, readBank } from './saveHandler';

export function soundLabServer(repoRoot: string): Plugin {
  const root = resolve(repoRoot);
  return {
    name: 'sound-lab-server',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(SAVE_ENDPOINT, (req, res) => {
        let body = '';
        req.on('data', (c: Buffer) => (body += c.toString()));
        req.on('end', () => {
          void handleSave(root, req.method ?? '', body).then((r) => {
            res.statusCode = r.ok ? 200 : 400;
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify(r));
          });
        });
      });
      server.middlewares.use(READ_ENDPOINT, (req, res) => {
        const game = new URL(req.url ?? '', 'http://x').searchParams.get('game');
        const r = readBank(root, game ?? '');
        res.statusCode = typeof r === 'string' ? 400 : 200;
        res.setHeader('content-type', 'application/json');
        res.end(
          JSON.stringify(typeof r === 'string' ? { ok: false, error: r } : { ok: true, bank: r }),
        );
      });
    },
    handleHotUpdate({ file, server }) {
      const rel = file.slice(root.length + 1).replace(/\\/g, '/');
      if (!BANK_PATH_PATTERN.test(rel)) return;
      server.ws.send({
        type: 'custom',
        event: BANK_CHANGED_EVENT,
        data: { game: rel.split('/')[1] },
      });
      return []; // handled: the lab swaps the bank in place, no page reload
    },
  };
}
