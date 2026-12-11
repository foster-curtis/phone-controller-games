// Spike build: tv.html (laptop/TV, four viewports) and phone.html (the monkey's phone). The phone's
// scene is a lazy chunk loaded after a tap, so the initial page and the scene can be measured apart.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const fromRoot = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  build: {
    manifest: true,
    chunkSizeWarningLimit: 1200,
    rolldownOptions: {
      input: {
        index: fromRoot('./index.html'),
        tv: fromRoot('./tv.html'),
        phone: fromRoot('./phone.html'),
        poses: fromRoot('./poses.html'),
        review: fromRoot('./review.html'),
      },
    },
  },
});
