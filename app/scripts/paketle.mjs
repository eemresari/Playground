// paketle.mjs — `npm run paketle`: çift tıkla açılan uygulama (ADR-0014). Yalnız Node, kabuk komutu yok.
// 1) modeller var mı  2) vite build (her zaman taze)  3) electron-builder (dir hedefi, bu platform için).
// Çıktı: app/release/ (gitignore'da). Çapraz paketleme yok: Windows paketi Windows'ta, macOS paketi macOS'ta.
import { existsSync, readdirSync, lstatSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shell } from '../electron/config.js';
import { missingModels } from '../electron/lib/freshness.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const say = (m) => console.log(`[paketle] ${m}`);
const die = (m) => {
  console.error(`[paketle:error] ${m}`);
  process.exit(1);
};

const missing = missingModels(root, shell.requiredModels);
if (missing.length) die(`model eksik: ${missing.join(', ')}. Önce bir kez: npm run fetch-models`);
if (!existsSync(resolve(root, 'public/mediapipe/wasm'))) die('MediaPipe wasm yok. Önce: npm run copy-wasm');

say('vite build…');
const t0 = performance.now();
const { build: viteBuild } = await import('vite');
await viteBuild({ root, logLevel: 'warn' });
for (const p of shell.requiredModels.map((m) => m.replace(/^public\//, ''))) {
  if (!existsSync(resolve(root, shell.protocol.distDir, p))) die(`dist/ içinde model yok: ${p}`);
}

say(`electron-builder (${process.platform}, dir)…`);
const { build, Platform } = await import('electron-builder');
const { default: config } = await import('../electron-builder.config.mjs');
const outputs = await build({
  targets: Platform.current().createTarget('dir'),
  config,
  projectDir: root,
  publish: 'never',
});
say(`bitti ${Math.round((performance.now() - t0) / 1000)} s`);

const out = resolve(root, config.directories.output);
for (const entry of readdirSync(out, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const dir = join(out, entry.name);
  const app = readdirSync(dir).find((n) => /\.app$|\.exe$/.test(n));
  if (app) say(`${join(dir, app)}  (${(dirSize(dir) / 1e6).toFixed(0)} MB)`);
}
void outputs;

function dirSize(p) {
  const st = lstatSync(p);
  if (!st.isDirectory()) return st.size;
  return readdirSync(p).reduce((s, n) => s + dirSize(join(p, n)), 0);
}
