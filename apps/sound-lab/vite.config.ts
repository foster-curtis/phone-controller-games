// Sound lab (PLATFORM decision #14): local only, never deployed. AU0 skeleton; AU3 adds the Save
// endpoint (dev server only) and the UI.
import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 5173 },
});
