import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@cryptbone/core': path.resolve(__dirname, '../skeleton/src/index.ts'),
    },
  },
});
