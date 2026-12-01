// F4 lab e2e yardımcısı (T1b): lab sayfasını açar, window.lab.ready'yi bekler, ortak kontroller (K4 dış istek = 0,
// K5 konsol (fixture), K6 REVISION, K7 gerçek WebGPU) ve ölçüm kaydı (test-results/f4-lab.json + annotation).
// Sözleşme: app/lab/README.md "window.lab". Sayfa kendini onaylamaz; eşik kararı testte (burada ve spec'lerde).
//
// Kullanım:
//   const lab = await openLab(studio, 'ses', 'kaynak=dosya');   // ready + ok + REVISION kontrol edildi
//   lab.assertRealWebGPU();                                      // yalnız render denemelerinde
//   const v = lab.result.values; lab.record('E29_ses', { ... });
//   await lab.finish();                                          // test sonunda: K4 (dış istek = 0) + ölçüm kaydı
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { test, expect } from '@playwright/test';
import { e2e } from '../e2e.config.js';

export const labMetricsPath = resolve(e2e.appRoot, e2e.lab.metricsFile);

/** f4-lab.json'a { [proje]: { [anahtar]: değer } } birleştirerek yazar (workers=1: yarış yok). */
export function recordLab(project, key, value) {
  mkdirSync(dirname(labMetricsPath), { recursive: true });
  let all = {};
  if (existsSync(labMetricsPath)) {
    try {
      all = JSON.parse(readFileSync(labMetricsPath, 'utf8'));
    } catch {
      all = {};
    }
  }
  all[project] = { ...all[project], [key]: value };
  writeFileSync(labMetricsPath, JSON.stringify(all, null, 2));
}

/** Belirli proje için daha önce kaydedilmiş ölçüm (ör. 'bos' tabanı; bos.spec.js alfabetik ilk koşar). Yoksa null. */
export function readLab(project, key) {
  try {
    return JSON.parse(readFileSync(labMetricsPath, 'utf8'))?.[project]?.[key] ?? null;
  } catch {
    return null;
  }
}

/** lab/ altındaki deneme klasörleri (index.html olan, `_shared` hariç), sıralı. Dizin sayfası listesiyle karşılaştırmak için. */
export function labDirs() {
  const root = resolve(e2e.appRoot, 'lab');
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('_') && existsSync(resolve(root, d.name, 'index.html')))
    .map((d) => d.name)
    .sort();
}

/** metrics[etiket] → rapora uygun kısa özet (ms değerleri 3 hane). */
export function summarizeMetric(m) {
  const r = (v) => (v == null ? null : +v.toFixed(3));
  return {
    frames: m.frames,
    fps: r(m.fps),
    cpuMs: { p50: r(m.cpuMs.p50), p95: r(m.cpuMs.p95), mean: r(m.cpuMs.mean) },
    intervalMs: { p50: r(m.intervalMs.p50), p95: r(m.intervalMs.p95) },
    gpuMs: m.gpuMs ? { p50: r(m.gpuMs.p50), p95: r(m.gpuMs.p95), n: m.gpuMs.n } : null,
    gpuRejected: m.gpuRejected,
  };
}

/** Uygulama origin'i dışına giden istek mi (http/https/ws/wss; data:/blob:/about: sayılmaz). */
export function isExternalRequest(url, origin) {
  if (!/^(https?|wss?):/i.test(url)) return false;
  const u = new URL(url);
  const o = new URL(origin);
  return u.host !== o.host;
}

/**
 * Lab sayfasını açar. ad '' → /lab/ (dizin sayfası); aksi halde /lab/<ad>/. query '?' sonrası.
 * Dönen nesne: { s, page, result, external, errorsSoFar, record, assertRealWebGPU, finish, loadMs }
 */
export async function openLab(studio, ad = '', query = '') {
  const testInfo = test.info();
  testInfo.setTimeout(e2e.lab.testTimeoutMs);
  const origin = `http://localhost:${e2e.port}`;
  const external = [];
  const onRequest = (req) => {
    if (isExternalRequest(req.url(), origin)) external.push(req.url());
  };
  const path = `${e2e.lab.base}${ad ? `${ad}/` : ''}${query ? `?${query}` : ''}`;
  const t0 = Date.now();
  const s = await studio.openPage(path, { onRequest });
  const page = s.page;
  await page.waitForFunction(() => window.lab, null, { timeout: e2e.lab.readyTimeoutMs });
  const result = await Promise.race([
    page.evaluate(() => window.lab.ready),
    new Promise((_, rej) => setTimeout(() => rej(new Error(`lab.ready ${e2e.lab.readyTimeoutMs} ms içinde çözülmedi (${path})`)), e2e.lab.readyTimeoutMs)),
  ]);
  const loadMs = Date.now() - t0;
  const readyAt = Date.now();
  expect(result.ok, `lab.ready ok=false (${path}): ${result.error}`).toBe(true);
  expect(result.threeRevision, 'THREE.REVISION (K6: tek sürüm 0.181.x)').toBe(e2e.lab.revision);

  const project = testInfo.project.name;
  const lab = {
    s, page, result, external, loadMs, path, origin,
    /** Ölçümü kaydet (f4-lab.json + annotation + konsol). Test düşürmez. */
    record(key, value) {
      const text = JSON.stringify(value);
      testInfo.annotations.push({ type: key, description: text });
      recordLab(project, key, value);
      console.log(`[${project}] ${key} = ${text}`);
    },
    /** K7: backend webgpu, adaptör swiftshader/fallback değil (render denemelerinde). */
    assertRealWebGPU() {
      expect(result.backend, `backend webgpu olmalı (sessiz WebGL düşüşü olmamalı): ${result.backend}`).toBe('webgpu');
      expect(result.adapter, 'navigator.gpu adaptörü yok').not.toBeNull();
      expect(result.adapter.architecture, 'yazılımsal adaptör (SwiftShader): channel "chromium" gerekli').not.toBe('swiftshader');
      expect(result.adapter.isFallbackAdapter, 'fallback (yazılımsal) adaptör').not.toBe(true);
    },
    /** metrics[etiket] kısa özetleri (test düşürmez). */
    summarizeMetrics() {
      return Object.fromEntries(Object.entries(result.metrics ?? {}).map(([k, m]) => [k, summarizeMetric(m)]));
    },
    /**
     * Pozitif kontrol: dış istek sayacı gerçekten yakalıyor mu. Ulaşılamaz .invalid adrese fetch atar, sayacı doğrular,
     * sonra sayaçtan ve konsol hatalarından kendi izini siler (gerçek trafik oluşmaz). K4 ölçümünden SONRA çağır.
     */
    async proveObserver() {
      const url = e2e.electron.network.controlUrl;
      const before = external.length;
      await page.evaluate((u) => fetch(u).catch(() => {}), url);
      await page.waitForTimeout(300);
      expect(external.slice(before).some((u) => u.startsWith(url)), 'dış istek sayacı kontrol isteğini yakalamadı').toBe(true);
      external.length = before;
      for (let i = s.errors.length - 1; i >= 0; i--) if (/studio-e2e-kontrol\.invalid|ERR_NAME_NOT_RESOLVED|Failed to fetch/.test(s.errors[i])) s.errors.splice(i, 1);
    },
    /** K4: ready'den en az offlineObserveMs sonra dış istek sayısı 0 olmalı. Test sonunda bir kez çağır. */
    async finish() {
      const wait = e2e.lab.offlineObserveMs - (Date.now() - readyAt);
      if (wait > 0) await page.waitForTimeout(wait);
      lab.record(`lab_${ad || 'index'}_offline`, { observeMs: e2e.lab.offlineObserveMs, external: external.length });
      expect(external, `K4: uygulama origin'i (${origin}) dışına istek yapılmamalı`).toEqual([]);
    },
  };
  return lab;
}
