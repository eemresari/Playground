import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { shell } from './electron/config.js';
import { buildKind } from './electron/lib/freshness.js';
import { copyDecoders } from './scripts/copy-decoders.mjs';
import { copyWasm } from './scripts/copy-wasm.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));

/**
 * İçerik güvenlik politikası (CSP): yalnız üretim derlemesinin HTML'ine meta olarak eklenir (dev'de Vite HMR satır içi
 * betik ve ws kullanır, eklenmez). Varlıklar yerelde (ADR-0006): her şey 'self' (studio://app); satır içi betik yok
 * (projector.html betiği src/projector.js); <style> blokları için style-src 'unsafe-inline'; favicon data:, tarayıcı
 * varlık deposu için blob:. three'nin ScriptableNode'u dışında eval yok → 'unsafe-eval' verilmez.
 * ADR-0020 §4: 'wasm-unsafe-eval' yalnız WebAssembly derlemesi (Draco/Meshopt; JS eval kapalı kalır); varlik: Electron
 * varlık deposu şeması (varlik://depo/<sha256>, yerel; dış origin yok). Draco blob Worker belgenin CSP'sini devralır.
 */
export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: varlik:",
  "media-src 'self' blob: varlik:",
  "font-src 'self' data:",
  "connect-src 'self' blob: data: varlik:",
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

/**
 * Draco çözücüsü kopyası (ADR-0020 §5, F6b planı §0.3/3): `npm run dev/build` predev/prebuild ile de kopyalar; e2e
 * webServer (`npx vite`) ve global-setup `build()` npm kancalarını çalıştırmadığı için eklenti de çağırır.
 */
export function decodersPlugin(copy = copyDecoders) {
  // Dönüş değeri yok: configureServer'ın döndürdüğü işlev "sonra çalışacak kanca" sayılır
  const run = () => {
    copy(root);
  };
  return {
    name: 'studio-decoders',
    buildStart: run,
    configureServer: run,
  };
}

/**
 * MediaPipe wasm kopyası (ADR-0021 §5, F8 T3): decodersPlugin ile aynı gerekçe (npm kancaları e2e webServer/global-setup'ta yok).
 * Paket kurulu değilse (npm install yok) derleme/sunucu düşmez: tek uyarı, vision wasm'sız 'error' durumuna geçer.
 * Modeller ağdan indirildiği için burada değil (scripts/fetch-models.mjs).
 */
export function wasmPlugin(copy = copyWasm, warn = (m) => console.warn(m)) {
  const run = () => {
    try {
      copy(root);
    } catch (e) {
      warn(`[studio-wasm] ${e.message}`);
    }
  };
  return {
    name: 'studio-wasm',
    buildStart: run,
    configureServer: run,
  };
}

/**
 * Derleme kipi damgası (F6 T5): dist/ hangi kipte derlendi → { mode: 'production' | 'paket' }. run.mjs, e2e global-setup
 * ve paketle kip uyuşmazsa yeniden derler (paket derlemesi test kancasızdır; e2e ona girerse kancasız düşer).
 */
export function stampPlugin() {
  let outDir = null;
  let kind = null;
  return {
    name: 'studio-build-stamp',
    apply: 'build',
    configResolved(cfg) {
      outDir = resolve(cfg.root, cfg.build.outDir);
      kind = buildKind(cfg.mode, shell.build.packMode);
    },
    closeBundle() {
      mkdirSync(outDir, { recursive: true });
      writeFileSync(resolve(outDir, shell.build.stampFile), `${JSON.stringify({ mode: kind })}\n`);
    },
  };
}

/**
 * Sürüm etiketi (2026-12-05 kullanıcı isteği: açık uygulamanın hangi sürüm olduğu görünsün): package.json sürümü · git kısa kimliği
 * (commit edilmemiş değişiklik varsa `+`) · derleme zamanı. Git yoksa yalnız sürüm + zaman. Arayüzde başlığın yanında (ui/app.js).
 */
export function versionLabel(now = new Date()) {
  const { version } = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
  let rev = '';
  try {
    const git = (cmd) => execSync(cmd, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    rev = git('git rev-parse --short HEAD') + (git('git status --porcelain') ? '+' : '');
  } catch {
    rev = '';
  }
  const p = (n) => String(n).padStart(2, '0');
  const at = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}:${p(now.getMinutes())}`;
  return { version, rev, at };
}

// `vite build --mode paket` (scripts/paketle.mjs): test kancası kodu derlemeden çıkar (ADR-0016 §3 "paketli sürümde hiç").
// `__STUDIO_TEST_HOOKS__` sabittir; main.js `if (__STUDIO_TEST_HOOKS__ && ...)` ağaç sallamayla dalı ve dinamik içe
// aktarmayı düşürür. Dev, Vitest ve varsayılan derleme (e2e) için true.
export default defineConfig(({ mode }) => ({
  define: {
    __STUDIO_TEST_HOOKS__: JSON.stringify(buildKind(mode, shell.build.packMode) !== shell.build.packMode),
    __STUDIO_VERSION__: JSON.stringify(versionLabel()),
  },
  base: './',
  plugins: [decodersPlugin(), wasmPlugin(), cspPlugin(), stampPlugin()],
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
}));
