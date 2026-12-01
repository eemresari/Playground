// lab/vision/vite.config.js: T1 spike derlemesi (uygulamanın Vite yapılandırmasından bağımsız; build girdisi değil).
// Kök = lab/vision, public/ = wasm + modeller (setup.mjs kopyalar), çıktı = .tmp/dist. Worker biçimi 'es' (module worker).
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root: here,
  base: './',
  publicDir: 'public',
  worker: { format: 'es' },
  build: { outDir: '.tmp/dist', emptyOutDir: true, target: 'esnext', minify: false },
  server: { fs: { allow: ['../..'] } },
});
