// Smoke test for the spike (README "Checks"): Chromium with software WebGL. Headless frame rates
// are meaningless; this checks that every page renders without console errors and saves screens.
import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

const PORT = 4179;
// The cloud sandbox has a preinstalled Chromium that may not match this Playwright's version.
const sandboxChromium = '/opt/pw-browsers/chromium';

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  fullyParallel: true,
  workers: 3,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'off',
    launchOptions: {
      executablePath: existsSync(sandboxChromium) ? sandboxChromium : undefined,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], deviceScaleFactor: 1 } }],
  webServer: {
    command: `pnpm exec vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/tv.html`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
