import { defineConfig } from 'vitest/config';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  test: {
    environment: 'jsdom',
    // jsdom render tests exceed the 5s default when the whole repo runs in parallel
    testTimeout: 15_000,
    include: ['**/*.spec.(ts|tsx)'],
    exclude: ['node_modules/**', '.next/**'],
    globals: true,
    reporters: ['verbose'],
  },
});
