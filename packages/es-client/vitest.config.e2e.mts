import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.e2e.spec.ts'],
    reporters: ['verbose'],
    // The suite skips itself when ES_E2E_TARGETS is not set; `pnpm test:e2e` starts the containers and sets it.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
