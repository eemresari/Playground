// Playwright globalSetup: ön koşulları kontrol eder, eksikse anlaşılır mesajla durur (modelleri indirmez).
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { build } from 'vite';
import { shell } from '../../electron/config.js';
import { distStatus } from '../../electron/lib/freshness.js';
import { electronPath } from './helpers/electron.js';
import { e2e } from './e2e.config.js';

/** CLI'daki --project seçimi (yoksa tüm projeler). */
function selectedProjects(config) {
  const argv = process.argv;
  const picked = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--project=')) picked.push(argv[i].slice('--project='.length));
    else if (argv[i] === '--project' && argv[i + 1]) picked.push(argv[++i]);
  }
  return picked.length ? picked : config.projects.map((p) => p.name);
}

export default async function globalSetup(config) {
  const projects = selectedProjects(config);

  // 1) Modeller (test sırasında indirme yok)
  const missing = e2e.paths.models.filter((p) => !existsSync(resolve(e2e.appRoot, p)));
  if (missing.length) {
    throw new Error(`[e2e] Model dosyası eksik: ${missing.join(', ')}\n  Önce çalıştır: npm run fetch-models`);
  }

  // 2) Sahte kamera videosu (yoksa üret)
  if (!existsSync(e2e.paths.fakeVideo)) {
    const mod = await import(pathToFileURL(resolve(e2e.appRoot, 'scripts/make-fake-video.mjs')).href);
    const out = await mod.makeFakeVideo(e2e.paths.fakeVideo);
    console.log(`[e2e] sahte kamera videosu üretildi: ${out}`);
  }

  // 2b) Lab test sesi (bas-2hz.wav; yoksa üret, F4 T1)
  const audio = await import(pathToFileURL(resolve(e2e.appRoot, 'scripts/make-test-audio.mjs')).href);
  if (!existsSync(audio.defaultOut)) {
    console.log(`[e2e] lab test sesi üretildi: ${await audio.makeTestAudio()}`);
  }

  // 2c) Lab fikstürleri (lisanslı görsel, glTF, font; F4 T3). Çevrimdışı test kuralı: indirme TETİKLENMEZ.
  //     Kasıtlı olarak durdurmaz (lab dışı testler fikstürsüz de koşar); yalnız uyarır. Lab spec'leri eksikse kendi
  //     başına anlaşılır şekilde düşer. Kaynak: lab/ ve test/e2e/lab/ dosyası seçiliyse ya da tüm koşu.
  const fx = await import(pathToFileURL(resolve(e2e.appRoot, 'scripts/fetch-lab-fixtures.mjs')).href);
  const missingFx = fx.required.filter((p) => !existsSync(resolve(fx.outDir, p)));
  if (missingFx.length) {
    console.warn(`[e2e] UYARI: lab fikstürleri eksik (${missingFx.join(', ')}). Lab testleri (el-poz, nesneler) düşer.\n  İndir: npm run fetch-lab-fixtures`);
  }

  // 3) Playwright Chromium kurulu mu (yalnız chromium projesi)
  if (projects.includes('chromium')) {
    const exe = chromium.executablePath();
    if (!exe || !existsSync(exe)) {
      throw new Error(`[e2e] Playwright Chromium kurulu değil (${exe || 'yol yok'})\n  Önce çalıştır: npx playwright install chromium`);
    }
  }

  // 4) Electron ikilisi ve dist/ tazeliği (yalnız electron projesi). dist/ üretim modu (studio://) testleri içindir;
  //    eskiyse burada yeniden derlenir (run.mjs ile aynı kural, freshness.js).
  if (projects.includes('electron')) {
    let exe;
    try {
      exe = electronPath();
    } catch (e) {
      throw new Error(`[e2e] Electron ikilisi kurulamadı: ${e.message}\n  Elle: node node_modules/electron/install.js`);
    }
    if (!exe || !existsSync(exe)) throw new Error(`[e2e] Electron ikilisi yok (${exe || 'yol yok'})\n  Önce çalıştır: npm install`);
    const st = distStatus(e2e.appRoot, { distDir: shell.protocol.distDir, index: shell.protocol.index, inputs: shell.buildInputs });
    if (st.stale) {
      console.log(`[e2e] dist/ yeniden derleniyor (${st.reason})`);
      const t = Date.now();
      await build({ root: e2e.appRoot, logLevel: 'warn' });
      console.log(`[e2e] dist/ derlendi ${Date.now() - t} ms`);
    }
  }
}
