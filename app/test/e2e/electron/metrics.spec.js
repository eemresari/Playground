// E24, E25 (K16, K17, K18): açılış süreleri, Electron FPS, tek komut (--smoke). Yalnız electron projesi. Ölçümler f3-metrics.json'a.
import { test, expect } from '../helpers/studio.js';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { launchElectron, fakeCameraSwitches, waitForProjector, shellState } from '../helpers/electron.js';
import { collectConsole } from '../helpers/console.js';
import { report, sampleFps, metricsPath } from '../helpers/f3.js';
import { e2e } from '../e2e.config.js';

const E = e2e.electron;
const fake = (list) => ({ STUDIO_FAKE_DISPLAYS: JSON.stringify(list) });

/** Bir açılışı ölçer: başlatma → pencere, → studioReady, → projektör bağlı (ana süreç saatine göre, ms). */
async function measureStartup(env) {
  const el = await launchElectron({ env });
  try {
    const errors = collectConsole(el.app.context());
    const origin = await el.app.evaluate(() => performance.timeOrigin); // ana süreç başlangıcı (epoch ms)
    const deadline = Date.now() + E.startup.waitMs;
    let t = {};
    while (Date.now() < deadline) {
      t = await shellState(el.app, 'timings');
      if (t.ready !== undefined) break;
      await new Promise((r) => setTimeout(r, E.startup.pollMs));
    }
    expect(t.ready, `studioReady ${E.startup.waitMs} ms içinde gelmedi`).toBeDefined();
    const page = await el.app.firstWindow();
    const info = await page.evaluate(() => ({ backend: document.documentElement.dataset.studioBackend, url: location.protocol + '//' + location.host }));
    // autoOpen (ikinci ekran): projektör penceresi kendiliğinden açılır
    const pop = await waitForProjector(el.app, e2e.timeouts.popup);
    await pop.waitForSelector('body.connected', { timeout: e2e.timeouts.popup });
    const projectorMs = Math.round(Date.now() - origin);
    return { windowMs: t.window, readyMs: t.ready, projectorMs, backend: info.backend, origin: info.url, errors: [...errors, ...el.mainErrors] };
  } finally {
    await el.close();
  }
}

test.describe('Electron ölçümleri', () => {
  test.setTimeout(e2e.timeouts.electronTest * 3);

  test('E24a açılış süresi: üretim modu (sıcak) ve dev modu (K16)', async ({}, testInfo) => {
    const env = fake(E.fakeDisplays.two);
    const prod = [];
    for (let i = 0; i < E.startup.runs; i++) prod.push(await measureStartup({ ...env, STUDIO_URL: '' }));
    const dev = [];
    for (let i = 0; i < E.startup.devRuns; i++) dev.push(await measureStartup({ ...env, STUDIO_URL: `http://localhost:${e2e.port}/` }));
    const row = (r) => ({ windowMs: r.windowMs, readyMs: r.readyMs, projectorMs: r.projectorMs });
    report(testInfo, 'E24_startup', { production: prod.map(row), dev: dev.map(row), targetReadyMs: E.startup.readyTargetMs });
    for (const r of prod) {
      expect(r.origin, 'üretim modu protokolü').toBe('studio://app');
      expect(r.backend, 'dataset.studioBackend').toBe('webgpu');
      expect(r.readyMs, `üretim açılışı ${r.readyMs} ms ≤ ${E.startup.readyMaxMs}`).toBeLessThanOrEqual(E.startup.readyMaxMs);
    }
    for (const r of dev) expect(r.backend).toBe('webgpu');
    expect([...prod, ...dev].flatMap((r) => r.errors), 'konsol/ana süreç hatası').toEqual([]);
  });

  test('E24b Electron FPS: varsayılan sahne + 1280×720 projektör, 5 s ortalama (K17)', async ({ studio }, testInfo) => {
    const s = await studio.open({ env: fake(E.fakeDisplays.one) });
    const freq = await s.electron.app.evaluate(({ screen }) => screen.getPrimaryDisplay().displayFrequency);
    const inner = await s.popup.evaluate(() => [innerWidth, innerHeight]);
    expect(inner, 'projektör penceresi 1280×720 olmalı').toEqual([E.projector.windowedSize.width, E.projector.windowedSize.height]);
    const f = await sampleFps(s.page);
    let chromium = null;
    try { chromium = JSON.parse(readFileSync(metricsPath, 'utf8')).chromium?.E3_fps5s ?? null; } catch { /* chromium koşulmadı */ }
    report(testInfo, 'E24_fps', { fps: +f.fps.toFixed(1), frameMs: +f.frameMs.toFixed(3), displayFrequency: freq, ratio: +(f.fps / freq).toFixed(3), chromiumHeadlessE3: chromium, samples: f.samples });
    expect(freq, 'displayFrequency okunamadı').toBeGreaterThan(0);
    expect(f.fps, `fps ${f.fps.toFixed(1)} ≥ ${E.fpsRatioMin} × ${freq} Hz`).toBeGreaterThanOrEqual(E.fpsRatioMin * freq);
  });

  test('E25 tek komut: node electron/run.mjs --smoke 30 s içinde 0 ile çıkar, "[studio] hazır" yazar (K18)', async ({}, testInfo) => {
    const userData = mkdtempSync(join(tmpdir(), 'studio-smoke-'));
    try {
      const env = { ...process.env, STUDIO_E2E: '1', STUDIO_USER_DATA: userData, STUDIO_E2E_SWITCHES: fakeCameraSwitches() };
      delete env.ELECTRON_RUN_AS_NODE;
      const r = await runSmoke(process.execPath, [resolve(e2e.appRoot, 'electron/run.mjs'), '--smoke'], env);
      console.log(`[E25] çıkış=${r.code} süre=${r.ms} ms\n${r.out.trim()}`);
      const m = r.out.match(E.smoke.pattern);
      report(testInfo, 'E25_smoke', { exitCode: r.code, wallMs: r.ms, readyMs: m ? Number(m[1]) : null, line: r.out.split('\n').find((l) => l.includes('hazır'))?.trim() });
      expect(r.timedOut, `${E.smoke.timeoutMs} ms içinde bitmedi`).toBe(false);
      expect(r.code, `çıkış kodu\n${r.out}`).toBe(0);
      expect(m, '"[studio] hazır <ms>" satırı yok').not.toBeNull();
      expect(r.out, 'çıktıda [studio:error]').not.toContain('[studio:error]');
    } finally {
      rmSync(userData, { recursive: true, force: true, maxRetries: 3 });
    }
  });

  const packaged = resolve(e2e.appRoot, E.packagedMac);
  test('E25b paketli uygulama (T8, macOS .app): --smoke 0 ile çıkar, "[studio] hazır" yazar', async ({}, testInfo) => {
    test.skip(process.platform !== 'darwin' || !existsSync(packaged), 'paketli macOS uygulaması yok (npm run paketle)');
    const userData = mkdtempSync(join(tmpdir(), 'studio-pkg-'));
    try {
      const env = { ...process.env, STUDIO_E2E: '1', STUDIO_USER_DATA: userData, STUDIO_E2E_SWITCHES: fakeCameraSwitches() };
      delete env.ELECTRON_RUN_AS_NODE;
      const r = await runSmoke(packaged, ['--smoke'], env);
      console.log(`[E25b] çıkış=${r.code} süre=${r.ms} ms\n${r.out.trim()}`);
      const m = r.out.match(E.smoke.pattern);
      report(testInfo, 'E25b_packagedSmoke', { exitCode: r.code, wallMs: r.ms, readyMs: m ? Number(m[1]) : null });
      expect(r.timedOut).toBe(false);
      expect(r.code, `çıkış kodu\n${r.out}`).toBe(0);
      expect(m, '"[studio] hazır <ms>" satırı yok').not.toBeNull();
    } finally {
      rmSync(userData, { recursive: true, force: true, maxRetries: 3 });
    }
  });
});

/** Kabuksuz spawn; çıktı (stdout+stderr) toplanır, zaman aşımında öldürülür. */
function runSmoke(cmd, args, env) {
  return new Promise((done) => {
    const t0 = Date.now();
    const child = spawn(cmd, args, { cwd: e2e.appRoot, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, E.smoke.timeoutMs);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('error', (e) => { out += `spawn hatası: ${e.message}\n`; });
    child.on('close', (code) => { clearTimeout(timer); done({ code, out, ms: Date.now() - t0, timedOut }); });
  });
}
