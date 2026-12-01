import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));

/**
 * İçerik güvenlik politikası (CSP): yalnız üretim derlemesinin HTML'ine meta olarak eklenir (dev'de Vite HMR satır içi
 * betik ve ws kullanır, eklenmez). Varlıklar yerelde (ADR-0006): her şey 'self' (studio://app); satır içi betik yok
 * (projector.html betiği src/projector.js); <style> blokları için style-src 'unsafe-inline'; favicon data:, ileride
 * video/doku için blob:. three'nin ScriptableNode'u dışında eval yok → 'unsafe-eval' verilmez.
 */
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self' blob: data:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/** Üretim HTML'ine CSP meta etiketi (head başına, diğer etiketlerden önce). */
export function cspPlugin(policy = CSP) {
  return {
    name: 'studio-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }],
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [cspPlugin()],
  server: {
    port: 5280, // eski uygulamadan ayrı (ADR-0016 §4); e2e portu 5299 playwright.config.js'te
    strictPort: true,
  },
  test: {
    include: ['test/unit/**/*.test.js'],
    environment: 'node',
  },
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        index: resolve(root, 'index.html'),
        projector: resolve(root, 'projector.html'),
      },
    },
  },
});
