import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    // Keep fonts and polish assets as same-origin static files rather than data URIs.
    assetsInlineLimit: 0,
  },
  resolve: {
    alias: [
      { find: /^@cryptbone\/core$/, replacement: path.resolve(__dirname, '../skeleton/src/index.ts') },
      // Shared skeleton UI (tokens, themes, components).
      { find: /^@cryptbone\/core\/ui\//, replacement: path.resolve(__dirname, '../skeleton/ui') + '/' },
    ],
  },
});
