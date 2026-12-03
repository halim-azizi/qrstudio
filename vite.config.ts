import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 4201,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
