import { defineConfig } from 'vite';
import path from 'node:path';

export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@sim': path.resolve(__dirname, 'src/sim'),
      '@input': path.resolve(__dirname, 'src/input'),
      '@crosshair': path.resolve(__dirname, 'src/crosshair'),
      '@render': path.resolve(__dirname, 'src/render'),
      '@scenarios': path.resolve(__dirname, 'src/scenarios'),
      '@ui': path.resolve(__dirname, 'src/ui'),
      '@state': path.resolve(__dirname, 'src/state'),
    },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
