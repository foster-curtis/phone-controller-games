// Two entries (PLATFORM §4, SPEC §4): index.html is the TV host, play.html the phone controller.
// dev/*.html (the art review page and the card-art render) are served by `vite` only: they are not
// build inputs, so they never reach Vercel. The checkpoint pages spike.html (CTM2), camlab.html
// (CTM3) and mapview.html (CTM8) are build inputs so they deploy to previews (SPEC §12.11); CTM10
// deletes the spike and CTM16 moves the other two to dev-only.
import { fileURLToPath } from 'node:url';
import { catalogCheck } from '@pcg/catalog/vite';
import { lanUrl, playRoute, webApp } from '@pcg/game-kit/vite';
import { defineConfig } from 'vite';

const fromRoot = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [playRoute(), lanUrl(), webApp(), catalogCheck()],
  server: { host: true, port: 5173 },
  preview: { port: 4173 },
  // The spike's two CC0 glTF props (src/shared/render/props/) are imported as asset URLs.
  assetsInclude: ['**/*.glb'],
  build: {
    manifest: true,
    // three.js alone is ~700 KB minified; it ships to the TV (and later the monkey's lazy chunk).
    chunkSizeWarningLimit: 1200,
    rolldownOptions: {
      input: {
        host: fromRoot('./index.html'),
        controller: fromRoot('./play.html'),
        spike: fromRoot('./spike.html'),
        camlab: fromRoot('./camlab.html'),
        mapview: fromRoot('./mapview.html'),
      },
    },
  },
});
