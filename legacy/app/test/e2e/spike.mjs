// T4 spike (Node betiği, Playwright test değil): headless WebGPU modlarını sırayla dener ve 4 ölçütü yazdırır.
// Kullanım: node test/e2e/spike.mjs <mod> [--shot dizin]   (vite dev server e2e.port'ta çalışıyor olmalı)
// Modlar: new-headless | angle-metal | chrome | headed | swiftshader
import { chromium } from '@playwright/test';
import { PNG } from 'pngjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { e2e } from './e2e.config.js';
import { config } from '../../src/config.js';

const MODES = {
  'new-headless': { headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] },
  'shell': { headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] }, // varsayılan headless shell
  'angle-metal': { headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal', '--enable-gpu'] },
  'chrome': { headless: true, channel: 'chrome', args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] },
  'headed': { headless: false, channel: 'chromium', args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--window-position=-3000,0'] },
  'swiftshader': { headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader'] },
};

const mode = process.argv[2] ?? 'new-headless';
const shotDir = resolve(e2e.appRoot, 'test-results/spike');
mkdirSync(shotDir, { recursive: true });
const cfg = MODES[mode];
if (!cfg) throw new Error(`bilinmeyen mod ${mode}`);

const scene = {
  app: 'gommage-projection', version: 3,
  layers: [{ id: 'silhouetteGlow', enabled: true, opacity: 1, params: { breath: 0 } }],
};

const t0 = Date.now();
const browser = await chromium.launch({
  headless: cfg.headless,
  channel: cfg.channel,
  args: [...cfg.args, ...e2e.fakeCameraArgs, `--use-file-for-fake-video-capture=${e2e.paths.fakeVideo}`],
});
const out = { mode, browser: browser.version() };
const errors = [];
try {
  const ctx = await browser.newContext({ viewport: e2e.viewport, permissions: ['camera'] });
  await ctx.addInitScript(({ key, s }) => localStorage.setItem(key, JSON.stringify(s)), { key: config.scene.storageKey, s: scene });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(`http://localhost:${e2e.port}/?testmask=1`);
  await page.waitForFunction(() => window.gommage?.engine?.layers?.list?.length >= 1 && window.gommage.engine.stats?.fps > 0, null, { timeout: 40_000 });
  out.readyMs = Date.now() - t0;

  const popupP = page.waitForEvent('popup', { timeout: 15_000 });
  await page.getByRole('button', { name: /Çıktı penceresi/ }).click();
  const popup = await popupP;
  await page.waitForFunction(() => window.gommage.engine.output.connected, null, { timeout: 15_000 });
  await page.waitForTimeout(3000);

  out.gpu = await page.evaluate(async () => {
    const a = await navigator.gpu?.requestAdapter();
    const info = a?.info ?? (a?.requestAdapterInfo ? await a.requestAdapterInfo() : null);
    const r = window.gommage.engine.renderer;
    return {
      adapter: a ? { vendor: info?.vendor, architecture: info?.architecture, device: info?.device, description: info?.description, isFallback: a.isFallbackAdapter } : null,
      isWebGPUBackend: r.backend?.isWebGPUBackend === true,
      backendCtor: r.backend?.constructor?.name,
    };
  });

  out.video = await page.evaluate(async () => {
    const e = window.gommage.engine, v = e.cam.video;
    const grab = () => { const c = document.createElement('canvas'); c.width = 64; c.height = 36; const x = c.getContext('2d'); x.drawImage(v, 0, 0, 64, 36); const d = x.getImageData(0, 0, 64, 36).data; let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * (i % 997); return s; };
    const a = grab(); const t1 = v.currentTime;
    await new Promise((r) => setTimeout(r, 700));
    const b = grab();
    return { w: v.videoWidth, h: v.videoHeight, source: e.cam.source, readyState: v.readyState, t0: t1, t1: v.currentTime, sigA: a, sigB: b, changed: a !== b, camSize: `${e.cam.width}x${e.cam.height}` };
  });

  out.face = await page.evaluate(() => {
    const e = window.gommage.engine; const f = e.face.face;
    return { valid: f.valid, cx: f.cx, cy: f.cy, rx: f.rx, ry: f.ry, strength: f.strength, faceDim: e.U.faceDim.value };
  });

  out.stats = await page.evaluate(() => { const s = window.gommage.engine.stats; return { fps: s.fps, frameMs: s.frameMs, output: s.output }; });

  // popup ekran görüntüsü
  const png = await popup.screenshot({ path: resolve(shotDir, `${mode}-popup.png`) });
  const img = PNG.sync.read(png);
  let max = 0, lit = 0, sumR = 0, sumG = 0, sumB = 0;
  for (let i = 0; i < img.data.length; i += 4) {
    const m = Math.max(img.data[i], img.data[i + 1], img.data[i + 2]);
    if (m > max) max = m;
    if (m > 8) lit++;
  }
  // baş bölgesi (üst yarı) mı alt yarı mı daha parlak
  const half = (y0, y1) => { let s = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < img.width; x++) { const i = (y * img.width + x) * 4; s += img.data[i] + img.data[i + 1] + img.data[i + 2]; } return s; };
  out.popupShot = { w: img.width, h: img.height, maxChannel: max, litPx: lit, topHalf: half(0, img.height >> 1), bottomHalf: half(img.height >> 1, img.height) };
  // kontrol sayfası (kıyas)
  await page.screenshot({ path: resolve(shotDir, `${mode}-control.png`) });

  // yedek: renderer.readRenderTargetPixelsAsync ile rt
  out.rtRead = await page.evaluate(async () => {
    const e = window.gommage.engine; const rt = e.rt;
    try {
      const w = rt.width, h = rt.height;
      const d = await e.renderer.readRenderTargetPixelsAsync(rt, 0, 0, w, h);
      let max = 0, lit = 0;
      for (let i = 0; i < d.length; i += 4) { const m = Math.max(d[i], d[i + 1], d[i + 2]); if (m > max) max = m; if (m > 0.03) lit++; }
      return { w, h, ctor: d.constructor.name, max, lit };
    } catch (err) { return { error: String(err) }; }
  });
  out.errors = errors;
  out.totalMs = Date.now() - t0;
} catch (e) {
  out.failure = String(e.message ?? e).split('\n').slice(0, 4).join(' | ');
  out.errors = errors;
} finally {
  await browser.close();
}
console.log(JSON.stringify(out, null, 2));
writeFileSync(resolve(shotDir, `${mode}.json`), JSON.stringify(out, null, 2));
