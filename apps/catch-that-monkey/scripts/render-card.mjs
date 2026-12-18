// Renders the catalog card art (catalog/card.jpg and catalog/share.webp, 1200×630) from the game's
// own 3D art: starts this app's Vite dev server, opens the dev-only dev/card.html in headless
// Chromium (software WebGL is fine for a still), and saves the two images it publishes.
//   node apps/catch-that-monkey/scripts/render-card.mjs [query, e.g. "cam=41,4,30&t=0.5"]
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const appRoot = fileURLToPath(new URL('..', import.meta.url));
const query = process.argv[2] ?? '';

const server = await createServer({
  root: appRoot,
  configFile: `${appRoot}vite.config.ts`,
  logLevel: 'warn',
  server: { port: 0, host: 'localhost' },
});
await server.listen();
const url = server.resolvedUrls?.local[0];
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(`${url}dev/card.html?${query}`);
  await page.waitForSelector('body[data-ready="1"]', { timeout: 120_000 });
  const card = await page.evaluate(() => window.__card);
  for (const [ext, name] of [
    ['jpg', 'card.jpg'],
    ['webp', 'share.webp'],
  ]) {
    const data = Buffer.from(card[ext].split(',')[1], 'base64');
    writeFileSync(`${appRoot}catalog/${name}`, data);
    console.log(`catalog/${name}: ${(data.length / 1024).toFixed(1)} KB`);
  }
} finally {
  await browser.close();
  await server.close();
}
