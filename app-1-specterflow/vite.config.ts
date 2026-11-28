import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^@cryptbone\/core$/, replacement: path.resolve(__dirname, '../skeleton/src/index.ts') },
      // Shared skeleton UI (tokens, themes, components).
      { find: /^@cryptbone\/core\/ui\//, replacement: path.resolve(__dirname, '../skeleton/ui') + '/' },
    ],
  },
});
