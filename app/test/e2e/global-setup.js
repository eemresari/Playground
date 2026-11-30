// Playwright globalSetup: ön koşulları kontrol eder, eksikse anlaşılır mesajla durur (modelleri indirmez).
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { e2e } from './e2e.config.js';

export default async function globalSetup() {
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

  // 3) Playwright Chromium kurulu mu
  const exe = chromium.executablePath();
  if (!exe || !existsSync(exe)) {
    throw new Error(`[e2e] Playwright Chromium kurulu değil (${exe || 'yol yok'})\n  Önce çalıştır: npx playwright install chromium`);
  }
}
