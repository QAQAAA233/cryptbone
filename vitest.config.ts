import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@cryptbone/core': path.resolve(__dirname, 'skeleton/src/index.ts'),
    },
  },
  test: {
    include: [
      'skeleton/tests/**/*.test.ts',
      'app-1-wraithtrace/tests/**/*.test.ts',
      'app-2-cryptcraft/tests/**/*.test.ts',
      'mcp-server/tests/**/*.test.ts',
    ],
  },
});
