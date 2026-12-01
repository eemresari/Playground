// Playwright globalSetup: ön koşulları kontrol eder, eksikse anlaşılır mesajla durur. Model/fikstür yok (F5'te kamera yok).
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { build } from 'vite';
import { shell } from '../../electron/config.js';
import { distStatus } from '../../electron/lib/freshness.js';
import { electronPath } from './helpers/electron.js';
import { e2e } from './e2e.config.js';
import { makeTestAudio } from '../../scripts/make-test-audio.mjs';
import { makeVisionFixtures, missingVision, visionScope } from '../../scripts/make-vision-fixtures.mjs';
import { makeGeneratedAssets, missingGenerated, missingStored } from '../../scripts/make-asset-fixtures.mjs';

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

  // 0) Ses fikstürü (F7, gitignore'lu): yoksa üretilir (deterministik, ~1 MB, <100 ms)
  const fixture = resolve(e2e.appRoot, e2e.audio.fixture.file);
  if (!existsSync(fixture)) {
    await makeTestAudio(fixture);
    console.log(`[e2e] ses fikstürü üretildi: ${e2e.audio.fixture.file}`);
  }

  // 0b) Varlık fikstürleri (F6b): üretilenler (gitignore'lu, bağımsız Node) yoksa üretilir; depodakiler (WebM/MP4/JPEG/WebP/
  //     Draco/Meshopt GLB, git'te) yoksa anlaşılır hatayla durur: bunları yalnız `--regen` üretir (ffmpeg + gltf-transform).
  const noGen = missingGenerated();
  if (noGen.length) {
    const h = makeGeneratedAssets();
    console.log(`[e2e] varlık fikstürleri üretildi: ${Object.keys(h).length} dosya (${e2e.assets.dirs.generated})`);
  }
  const noStored = missingStored();
  if (noStored.length) {
    throw new Error(
      `[e2e] depodaki varlık fikstürleri eksik (${e2e.assets.dirs.stored}): ${noStored.join(', ')}\n` +
        '  git checkout ile geri getir ya da yeniden üret: node scripts/make-asset-fixtures.mjs --regen (ffmpeg gerekir)',
    );
  }

  // 0c) Vision fikstürleri (F8, gitignore'lu, ağ + ffmpeg): YALNIZ vision/beden-efekt spec'leri için gerekir. Yalnız ilgisiz dosyalar
  //     seçilmişse hiç denenmez; tam koşuda üretmeyi dener ve olmazsa UYARIR (ilgisiz senaryolar çalışır; vision spec'leri fikstür
  //     yokken kendi açık hatasını verir: helpers/vision.js). Vision spec'i açıkça seçilmişse ve strict ise üretilemeyince durur (K18).
  const visionDir = resolve(e2e.appRoot, e2e.vision.dir);
  const scope = visionScope(process.argv);
  if (scope !== 'none' && missingVision(visionDir).length) {
    try {
      const m = await makeVisionFixtures({ dir: visionDir });
      console.log(`[e2e] vision fikstürleri üretildi: ${Object.keys(m).join(', ')} (${e2e.vision.dir})`);
    } catch (e) {
      const msg = `[e2e] vision fikstürleri yok (${e2e.vision.dir}): ${e.message}\n  Elle: node scripts/make-vision-fixtures.mjs`;
      if (e2e.vision.strict && scope === 'targeted') throw new Error(msg);
      console.warn(`${msg}\n  (vision/beden senaryoları fikstürsüz düşer; ilgisiz senaryolar etkilenmez)`);
    }
  }

  // 1) Playwright Chromium kurulu mu (yalnız chromium projesi)
  if (projects.includes('chromium')) {
    const exe = chromium.executablePath();
    if (!exe || !existsSync(exe)) {
      throw new Error(`[e2e] Playwright Chromium kurulu değil (${exe || 'yol yok'})\n  Önce çalıştır: npx playwright install chromium`);
    }
  }

  // 2) Electron ikilisi ve dist/ tazeliği (yalnız electron projesi). dist/ üretim modu (studio://) ve --smoke içindir;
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
