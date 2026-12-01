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
