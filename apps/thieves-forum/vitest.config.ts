// Unit tests (AGENTS.md): src/controller/** runs in jsdom, everything else in node.
import { configDefaults, defineConfig } from 'vitest/config';

const exclude = [...configDefaults.exclude, '**/.claude/worktrees/**', 'e2e/**'];

export default defineConfig({
  test: {
    passWithNoTests: true,
    // Off (TF14-fix-1): Vitest's on-disk transform cache (node_modules/.vitest-cache) keys a module on
    // its own source, so `import.meta.glob` registries (net/handlers, net/context, debugHooks) kept the
    // file list from when they were first cached and missed handlers added later.
    fsModuleCache: false,
    // Process brand.css so `brand.css?raw` returns its source (theme.test.ts); other CSS stays stubbed.
    css: { include: [/styles[\\/]brand\.css/] },
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: ['src/**/*.test.ts'],
          exclude: [...exclude, 'src/controller/**'],
        },
      },
      {
        extends: true,
        test: {
          name: 'controller',
          environment: 'jsdom',
          include: ['src/controller/**/*.test.ts'],
          exclude,
        },
      },
    ],
  },
});
