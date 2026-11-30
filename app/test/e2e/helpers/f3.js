// F3 ortak yardımcıları: ölçüm dosyası (test-results/f3-metrics.json), yüz oranı, köşe kontrolü.
// Ölçümler test düşürmez; rapora girer. Playwright her koşuda test-results/ klasörünü temizler → dosya o koşunun ölçümüdür.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { expect } from '@playwright/test';
import { e2e } from '../e2e.config.js';
import { config } from '../../../src/config.js';
import { cornerPatches, geometry, rect, stats } from './pixels.js';

export const metricsPath = resolve(e2e.appRoot, 'test-results/f3-metrics.json');

/** f3-metrics.json'a { [proje]: { [anahtar]: değer } } birleştirerek yazar (workers=1: yarış yok). */
export function recordMetric(project, key, value) {
  mkdirSync(dirname(metricsPath), { recursive: true });
  let all = {};
  if (existsSync(metricsPath)) {
    try {
      all = JSON.parse(readFileSync(metricsPath, 'utf8'));
    } catch {
      all = {};
    }
  }
  all[project] = { ...all[project], [key]: value };
  writeFileSync(metricsPath, JSON.stringify(all, null, 2));
}

/** Test annotation'ı + ölçüm dosyası + konsol satırı. */
export function report(testInfo, key, value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  testInfo.annotations.push({ type: key, description: text });
  recordMetric(testInfo.project.name, key, value);
  console.log(`[${testInfo.project.name}] ${key} = ${text}`);
}

/** Yüz çekirdeği/gövde lineer luma oranı (face.spec.js ile aynı bölgeler). */
export function faceRatioOf(img) {
  const g = geometry(img.w, img.h);
  const core = stats(img, g.faceEllipse(e2e.thresholds.faceCoreScale));
  const tp = e2e.thresholds.torsoPatch;
  const torso = stats(img, rect(0.5, config.mask.testShape.torsoY, tp, tp));
  return { ratio: core.linLuma / torso.linLuma, core, torso };
}

/** 4 köşe yaması: maks. kanal 0 olmalı. */
export function expectCornersBlack(img, name) {
  const rows = [], bad = [];
  for (const c of cornerPatches()) {
    const st = stats(img, c);
    rows.push(`${c.name}: maks=${st.max} sıfırdışı=${st.nonZero}/${st.n}`);
    if (st.max !== 0) bad.push(`${c.name} maks. kanal=${st.max}`);
  }
  console.log(`[${name}] ${rows.join(' | ')}`);
  expect(bad, `${name}: saf siyah olmayan köşe yamaları`).toEqual([]);
}

/** Gövde merkez yaması (normalize, v aşağı) istatistiği; dx: gövde merkezinden yatay kayma (normalize). */
export function torsoPatchAt(img, dx = 0, size = e2e.thresholds.torsoPatch) {
  return stats(img, rect(0.5 + dx, config.mask.testShape.torsoY, size, size));
}

/** engine.stats'tan ort. fps ve frameMs (pollMs aralıkla, sampleMs boyunca). */
export async function sampleFps(page, sampleMs = e2e.waits.fpsSampleMs, pollMs = e2e.waits.fpsPollMs) {
  const samples = [];
  const t0 = Date.now();
  while (Date.now() - t0 < sampleMs) {
    samples.push(await page.evaluate(() => { const s = window.gommage.engine.stats; return [s.fps, s.frameMs]; }));
    await page.waitForTimeout(pollMs);
  }
  const avg = (i) => samples.reduce((x, v) => x + v[i], 0) / samples.length;
  return { fps: avg(0), frameMs: avg(1), samples: samples.length };
}
