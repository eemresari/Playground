import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    open: true,
  },
  test: {
    include: ['test/unit/**/*.test.js', 'lab/**/*.lab.test.js'], // lab/: F4 deneme mantığı testleri (build'e girmez)
    environment: 'node',
    passWithNoTests: true, // T3 öncesi boş küme; T3 sonrası kaldırılabilir
  },
  build: {
    outDir: 'dist',
  },
});
