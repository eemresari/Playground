// paketle.mjs — `npm run paketle`: çift tıkla açılan uygulama (ADR-0014). Yalnız Node, kabuk komutu yok.
// legacy/app/scripts/paketle.mjs'ten kopyalandı; model/MediaPipe denetimleri F5'te yok.
// 1) vite build --mode paket (her zaman taze; test kancası kodu derlemeden çıkar, ADR-0016 §3, K18)  2) electron-builder (dir hedefi, bu platform için).
// Çıktı: studio/release/ (gitignore'da). Çapraz paketleme yok: Windows paketi Windows'ta, macOS paketi macOS'ta.
import { existsSync, lstatSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shell } from '../electron/config.js';
import { findWords } from '../electron/lib/distScan.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const say = (m) => console.log(`[paketle] ${m}`);
const die = (m) => {
  console.error(`[paketle:error] ${m}`);
  process.exit(1);
};

say(`vite build (--mode ${shell.build.packMode})…`);
const t0 = performance.now();
const { build: viteBuild } = await import('vite');
await viteBuild({ root, mode: shell.build.packMode, logLevel: 'warn' });
for (const page of [shell.protocol.index, shell.projector.page]) {
  if (!existsSync(resolve(root, shell.protocol.distDir, page))) die(`dist/ içinde sayfa yok: ${page}`);
}
// K18: paket derlemesinde test kancası dizgesi 0 olmalı; yoksa paketlenmez (kancalar pakete sızmasın).
const leaks = findWords(resolve(root, shell.protocol.distDir), shell.build.hookStrings);
if (leaks.length) {
  die(`paket derlemesinde test kancası dizgesi kaldı: ${leaks.map((l) => `${l.word} (${l.file})`).join(', ')}`);
}

say(`electron-builder (${process.platform}, dir)…`);
const { build, Platform } = await import('electron-builder');
const { default: config } = await import('../electron-builder.config.mjs');
await build({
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

function dirSize(p) {
  const st = lstatSync(p);
  if (!st.isDirectory()) return st.size;
  return readdirSync(p).reduce((s, n) => s + dirSize(join(p, n)), 0);
}
