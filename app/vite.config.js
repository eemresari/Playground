import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    open: true,
  },
  test: {
    include: ['test/unit/**/*.test.js'],
    environment: 'node',
    passWithNoTests: true, // T3 öncesi boş küme; T3 sonrası kaldırılabilir
  },
  build: {
    outDir: 'dist',
  },
});
