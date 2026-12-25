// Sound lab (PLATFORM decision #14): local only, never deployed. The server plugin (Save, read,
// bank hot reload) exists in `vite` dev only.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { soundLabServer } from './src/server/plugin';

export default defineConfig({
  plugins: [soundLabServer(fileURLToPath(new URL('../..', import.meta.url)))],
  server: { port: 5173 },
});
