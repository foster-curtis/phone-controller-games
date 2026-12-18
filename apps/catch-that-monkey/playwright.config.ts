import { readE2EConfig } from '@pcg/game-kit/e2e';
import { defineConfig, devices } from '@playwright/test';

// E2E: its own relay (2 s player window) + Vite dev server pointed at it, on the ports in
// package.json `pcg.e2e` (unique per app, so `pnpm e2e` can run suites side by side). Ports 5173/8787
// stay free for `pnpm dev:catch-that-monkey`. The TV renders three.js, so Chromium runs WebGL on
// SwiftShader (software GL, as in the spike): CPU-heavy, so the suite is `exclusive` (runs alone).
const { relayPort: RELAY_PORT, webPort: WEB_PORT } = readE2EConfig(
  new URL('./package.json', import.meta.url),
);

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  // Every spec opens a host + several phones against one relay; keep them sequential.
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'list' : [['list']],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          args: [
            '--use-angle=swiftshader',
            '--enable-unsafe-swiftshader',
            '--ignore-gpu-blocklist',
          ],
        },
      },
    },
  ],
  webServer: [
    {
      command: 'pnpm --filter @pcg/relay start',
      url: `http://localhost:${RELAY_PORT}/healthz`,
      env: { PORT: String(RELAY_PORT), PLAYER_RECONNECT_MS: '2000' },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `pnpm exec vite --port ${WEB_PORT} --strictPort`,
      url: `http://localhost:${WEB_PORT}/`,
      env: { VITE_RELAY_URL: `ws://localhost:${RELAY_PORT}` },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
